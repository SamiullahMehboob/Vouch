import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { DelegationRegistry } from "../typechain-types";
import { buildAllowlistTree, DAYS_MASK, normalizeReference, refHash, SEED_SCOPES } from "@dl/shared";

const ZERO_BYTES32 = ethers.ZeroHash;
const ZERO_ADDRESS = ethers.ZeroAddress;

const ReasonCode = {
  OK: 0n,
  NOT_FOUND: 1n,
  REVOKED: 2n,
  EXPIRED: 3n,
  NOT_YET_VALID: 4n,
  PENDING_APPROVAL: 5n,
  TRIGGER_NOT_FIRED: 6n,
  WRONG_DELEGATE: 7n,
  WRONG_SCOPE: 8n,
  OVER_LIMIT: 9n,
  OVER_TOTAL_LIMIT: 10n,
  OVER_PERIOD_LIMIT: 11n,
  CONSUMED: 12n,
  OUTSIDE_TIME_WINDOW: 13n,
  NOT_IN_ALLOWLIST: 14n,
  PARENT_INVALID: 15n,
  PAUSED: 16n,
} as const;

const Status = {
  NONE: 0n,
  PENDING_APPROVAL: 1n,
  PENDING_TRIGGER: 2n,
  ACTIVE: 3n,
  NOT_STARTED: 4n,
  EXPIRED: 5n,
  REVOKED: 6n,
  CONSUMED: 7n,
} as const;

const CREATE_EIP712_TYPES = {
  CreateDelegation: [
    { name: "params", type: "DelegationParams" },
    { name: "grantor", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
  DelegationParams: [
    { name: "delegate", type: "address" },
    { name: "scopeId", type: "bytes32" },
    { name: "parentId", type: "uint256" },
    { name: "validFrom", type: "uint64" },
    { name: "validUntil", type: "uint64" },
    { name: "maxUses", type: "uint32" },
    { name: "limitPerUse", type: "uint256" },
    { name: "totalLimit", type: "uint256" },
    { name: "detailsHash", type: "bytes32" },
    { name: "canSubDelegate", type: "bool" },
    { name: "allowlistRoot", type: "bytes32" },
    { name: "coSigner", type: "address" },
    { name: "triggerOracle", type: "address" },
    { name: "periodSeconds", type: "uint64" },
    { name: "periodLimit", type: "uint256" },
    { name: "allowedDaysMask", type: "uint8" },
    { name: "startMinute", type: "uint16" },
    { name: "endMinute", type: "uint16" },
    { name: "utcOffsetMinutes", type: "int16" },
  ],
};

const REVOKE_EIP712_TYPES = {
  RevokeDelegation: [
    { name: "id", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
};

function scopeIdOf(owner: string, name: string): string {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(["address", "string"], [owner, name])
  );
}

async function defaultParams(
  delegate: string,
  scopeId: string,
  overrides: Partial<DelegationRegistry.DelegationParamsStruct> = {}
): Promise<DelegationRegistry.DelegationParamsStruct> {
  const now = BigInt(await time.latest());
  return {
    delegate,
    scopeId,
    parentId: 0n,
    validFrom: 0n,
    validUntil: now + 86400n * 7n,
    maxUses: 0n,
    limitPerUse: 0n,
    totalLimit: 0n,
    detailsHash: ethers.keccak256(ethers.toUtf8Bytes("encrypted-offchain-details")),
    canSubDelegate: false,
    allowlistRoot: ZERO_BYTES32,
    coSigner: ZERO_ADDRESS,
    triggerOracle: ZERO_ADDRESS,
    periodSeconds: 0n,
    periodLimit: 0n,
    allowedDaysMask: 0n,
    startMinute: 0n,
    endMinute: 0n,
    utcOffsetMinutes: 0n,
    ...overrides,
  };
}

describe("DelegationRegistry", function () {
  let registry: DelegationRegistry;
  let admin: HardhatEthersSigner;
  let grantor: HardhatEthersSigner;
  let delegate: HardhatEthersSigner;
  let subDelegate: HardhatEthersSigner;
  let leafDelegate: HardhatEthersSigner;
  let coSigner: HardhatEthersSigner;
  let oracle: HardhatEthersSigner;
  let guardian: HardhatEthersSigner;
  let verifier: HardhatEthersSigner;
  let witness: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let relayer: HardhatEthersSigner;

  let SCOPE_PARCEL: string;
  let SCOPE_DOCUMENT: string;
  let SCOPE_PAYMENT: string;
  let SCOPE_REPORTS: string;
  let SCOPE_TREATMENT: string;
  let SCOPE_GUEST: string;
  let SCOPE_AI: string;

  beforeEach(async function () {
    [
      admin,
      grantor,
      delegate,
      subDelegate,
      leafDelegate,
      coSigner,
      oracle,
      guardian,
      verifier,
      witness,
      stranger,
      relayer,
    ] = await ethers.getSigners();

    SCOPE_PARCEL = scopeIdOf(admin.address, "COLLECT_PARCEL");
    SCOPE_DOCUMENT = scopeIdOf(admin.address, "COLLECT_DOCUMENT");
    SCOPE_PAYMENT = scopeIdOf(admin.address, "APPROVE_PAYMENT");
    SCOPE_REPORTS = scopeIdOf(admin.address, "VIEW_REPORTS");
    SCOPE_TREATMENT = scopeIdOf(admin.address, "APPROVE_TREATMENT");
    SCOPE_GUEST = scopeIdOf(admin.address, "GUEST_ACCESS");
    SCOPE_AI = scopeIdOf(admin.address, "AI_AGENT_PURCHASE");

    const Factory = await ethers.getContractFactory("DelegationRegistry");
    registry = await Factory.deploy();
    await registry.waitForDeployment();

    for (const s of SEED_SCOPES) {
      await registry.registerScope(
        s.name,
        s.requiresLimit,
        s.oneTimeUse,
        s.allowSubDelegation
      );
    }

    await registry.grantRole(await registry.VERIFIER_ROLE(), verifier.address);
    await registry.grantRole(await registry.WITNESS_ROLE(), witness.address);
  });

  async function eip712Domain() {
    const net = await ethers.provider.getNetwork();
    return {
      name: "DelegationRegistry",
      version: "1",
      chainId: net.chainId,
      verifyingContract: await registry.getAddress(),
    };
  }

  describe("Scope Registry & Admin Controls", function () {
    it("registers all seed scopes under deployer namespace and lists them", async function () {
      const ids = await registry.listScopeIds();
      expect(ids.length).to.equal(SEED_SCOPES.length);
      const paymentScope = await registry.getScope(SCOPE_PAYMENT);
      expect(paymentScope.owner).to.equal(admin.address);
      expect(paymentScope.name).to.equal("APPROVE_PAYMENT");
      expect(paymentScope.requiresLimit).to.equal(true);
      expect(paymentScope.oneTimeUse).to.equal(false);
      expect(paymentScope.allowSubDelegation).to.equal(true);
      expect(paymentScope.active).to.equal(true);
    });

    it("allows anyone to register valid scopes with per-owner cap, ownership checks, and verifiedOrg", async function () {
      // Stranger can register their own scope with same name under their namespace
      await expect(
        registry.connect(stranger).registerScope("COLLECT_PARCEL", false, true, false)
      ).to.emit(registry, "ScopeRegistered");
      const strangerScopeId = await registry.computeScopeId(stranger.address, "COLLECT_PARCEL");
      expect(strangerScopeId).to.not.equal(SCOPE_PARCEL);

      // Name validation: < 3 chars, invalid chars rejected
      await expect(
        registry.connect(stranger).registerScope("AB", false, false, false)
      ).to.be.revertedWithCustomError(registry, "InvalidScopeName");
      await expect(
        registry.connect(stranger).registerScope("BAD SPACE!", false, false, false)
      ).to.be.revertedWithCustomError(registry, "InvalidScopeName");

      // Duplicate in same namespace rejected
      await expect(
        registry.connect(stranger).registerScope("COLLECT_PARCEL", false, true, false)
      ).to.be.revertedWithCustomError(registry, "ScopeAlreadyRegistered");

      const unknownScope = scopeIdOf(admin.address, "NON_EXISTENT");
      await expect(
        registry.setScopeActive(unknownScope, false)
      ).to.be.revertedWithCustomError(registry, "ScopeNotFound");

      // Non-owner cannot deactivate admin's scope, but owner can deactivate own scope, and admin can deactivate any
      await expect(
        registry.connect(stranger).setScopeActive(SCOPE_REPORTS, false)
      ).to.be.revertedWithCustomError(registry, "NotScopeOwnerOrAdmin");

      await expect(registry.connect(stranger).setScopeActive(strangerScopeId, false))
        .to.emit(registry, "ScopeActiveChanged")
        .withArgs(strangerScopeId, false);

      await expect(registry.setScopeActive(SCOPE_REPORTS, false))
        .to.emit(registry, "ScopeActiveChanged")
        .withArgs(SCOPE_REPORTS, false);

      const p = await defaultParams(delegate.address, SCOPE_REPORTS);
      await expect(
        registry.connect(grantor).createDelegation(p)
      ).to.be.revertedWithCustomError(registry, "ScopeNotActive");

      // verifiedOrg flag
      await expect(registry.connect(stranger).setVerifiedOrg(stranger.address, true))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      await expect(registry.setVerifiedOrg(stranger.address, true))
        .to.emit(registry, "VerifiedOrgChanged")
        .withArgs(stranger.address, true);
      expect(await registry.verifiedOrg(stranger.address)).to.equal(true);
    });

    it("enforces admin pause/unpause and maxDuration updates", async function () {
      await expect(
        registry.connect(stranger).pause()
      ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

      await expect(
        registry.connect(stranger).setMaxDuration(1000)
      ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

      await expect(
        registry.setMaxDuration(0)
      ).to.be.revertedWithCustomError(registry, "InvalidMaxDuration");

      await expect(registry.setMaxDuration(86400n * 30n))
        .to.emit(registry, "MaxDurationUpdated");

      const now = BigInt(await time.latest());
      const tooLong = await defaultParams(delegate.address, SCOPE_REPORTS, {
        validUntil: now + 86400n * 31n,
      });
      await expect(
        registry.connect(grantor).createDelegation(tooLong)
      ).to.be.revertedWithCustomError(registry, "DurationExceedsMax");

      const p = await defaultParams(delegate.address, SCOPE_REPORTS);
      await registry.connect(grantor).createDelegation(p);

      await registry.pause();
      const [valid, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(valid).to.equal(false);
      expect(reason).to.equal(ReasonCode.PAUSED);

      await expect(
        registry.connect(grantor).createDelegation(p)
      ).to.be.revertedWithCustomError(registry, "EnforcedPause");

      await expect(
        registry
          .connect(verifier)
          .recordUse(1n, delegate.address, 0n, ZERO_BYTES32, [], ZERO_BYTES32)
      ).to.be.revertedWithCustomError(registry, "EnforcedPause");

      await registry.unpause();
      const [validAfter, reasonAfter] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(validAfter).to.equal(true);
      expect(reasonAfter).to.equal(ReasonCode.OK);
    });
  });

  describe("Creation & EIP-712 Relayer Signatures", function () {
    it("creates direct delegation starting at ID 1 and indexes grantor/delegate", async function () {
      const p = await defaultParams(delegate.address, SCOPE_REPORTS);
      await expect(registry.connect(grantor).createDelegation(p))
        .to.emit(registry, "Created")
        .withArgs(1n, grantor.address, delegate.address, SCOPE_REPORTS, 0n);

      const d = await registry.getDelegation(1n);
      expect(d.grantor).to.equal(grantor.address);
      expect(d.delegate).to.equal(delegate.address);
      expect(d.scopeId).to.equal(SCOPE_REPORTS);
      expect(await registry.getStatus(1n)).to.equal(Status.ACTIVE);
      expect(await registry.getDelegationsByGrantor(grantor.address)).to.deep.equal([1n]);
      expect(await registry.getDelegationsByDelegate(delegate.address)).to.deep.equal([1n]);
      expect(await registry.getChain(1n)).to.deep.equal([1n]);
      expect(await registry.getChain(999n)).to.deep.equal([]);
    });

    it("rejects invalid creation parameters", async function () {
      await expect(
        registry
          .connect(grantor)
          .createDelegation(await defaultParams(ZERO_ADDRESS, SCOPE_REPORTS))
      ).to.be.revertedWithCustomError(registry, "InvalidDelegate");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(await defaultParams(grantor.address, SCOPE_REPORTS))
      ).to.be.revertedWithCustomError(registry, "InvalidDelegate");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_PAYMENT, { limitPerUse: 0n })
          )
      ).to.be.revertedWithCustomError(registry, "LimitRequired");

      const now = BigInt(await time.latest());
      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, { validUntil: now - 10n })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidValidityWindow");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              validFrom: now + 500n,
              validUntil: now + 500n,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidValidityWindow");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              coSigner: grantor.address,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidCoSigner");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              coSigner: delegate.address,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidCoSigner");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              periodSeconds: 3600n,
              periodLimit: 0n,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidPeriodConfig");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              periodSeconds: 0n,
              periodLimit: 100n,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidPeriodConfig");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              allowedDaysMask: 128n,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidTimeWindow");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              allowedDaysMask: 0n,
              startMinute: 60n,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidTimeWindow");

      await expect(
        registry
          .connect(grantor)
          .createDelegation(
            await defaultParams(delegate.address, SCOPE_REPORTS, {
              allowedDaysMask: DAYS_MASK.MONDAY,
              startMinute: 500n,
              endMinute: 500n,
            })
          )
      ).to.be.revertedWithCustomError(registry, "InvalidTimeWindow");
    });

    it("creates delegation via EIP-712 signature and rejects replay/expired/wrong signer", async function () {
      const p = await defaultParams(delegate.address, SCOPE_AI, {
        limitPerUse: 100n,
        totalLimit: 500n,
      });
      const nonce = await registry.nonces(grantor.address);
      const deadline = BigInt(await time.latest()) + 3600n;
      const domain = await eip712Domain();

      const sig = await grantor.signTypedData(domain, CREATE_EIP712_TYPES, {
        params: p,
        grantor: grantor.address,
        nonce,
        deadline,
      });

      await expect(
        registry.connect(relayer).createDelegationWithSig(p, grantor.address, deadline, sig)
      )
        .to.emit(registry, "Created")
        .withArgs(1n, grantor.address, delegate.address, SCOPE_AI, 0n);

      expect(await registry.nonces(grantor.address)).to.equal(1n);

      // Replay must fail
      await expect(
        registry.connect(relayer).createDelegationWithSig(p, grantor.address, deadline, sig)
      ).to.be.revertedWithCustomError(registry, "InvalidSignature");

      // Wrong grantor claimed must fail
      await expect(
        registry.connect(relayer).createDelegationWithSig(p, stranger.address, deadline, sig)
      ).to.be.revertedWithCustomError(registry, "InvalidSignature");

      // Expired deadline must fail
      const expiredDeadline = BigInt(await time.latest()) - 1n;
      const expiredSig = await grantor.signTypedData(domain, CREATE_EIP712_TYPES, {
        params: p,
        grantor: grantor.address,
        nonce: 1n,
        deadline: expiredDeadline,
      });
      await expect(
        registry
          .connect(relayer)
          .createDelegationWithSig(p, grantor.address, expiredDeadline, expiredSig)
      ).to.be.revertedWithCustomError(registry, "SignatureExpired");
    });
  });

  describe("Verification ReasonCodes, One-Time Use, Limits & Period Resets", function () {
    it("handles NOT_FOUND, NOT_YET_VALID, EXPIRED, WRONG_DELEGATE, WRONG_SCOPE", async function () {
      expect(await registry.getStatus(1n)).to.equal(Status.NONE);
      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.NOT_FOUND);

      const now = BigInt(await time.latest());
      const p = await defaultParams(delegate.address, SCOPE_REPORTS, {
        validFrom: now + 1000n,
        validUntil: now + 5000n,
      });
      await registry.connect(grantor).createDelegation(p);

      expect(await registry.getStatus(1n)).to.equal(Status.NOT_STARTED);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.NOT_YET_VALID);

      await time.increaseTo(now + 1000n);
      expect(await registry.getStatus(1n)).to.equal(Status.ACTIVE);

      // Wrong delegate
      [ok, reason] = await registry.verify(
        1n,
        stranger.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.WRONG_DELEGATE);

      // Wrong scope (e.g. APPROVE_TREATMENT never granted)
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_TREATMENT,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.WRONG_SCOPE);

      // Expired at validUntil
      await time.increaseTo(now + 5000n);
      expect(await registry.getStatus(1n)).to.equal(Status.EXPIRED);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.EXPIRED);
    });

    it("enforces oneTimeUse even if caller passes maxUses > 1 or 0, consuming on 2nd use", async function () {
      const p = await defaultParams(delegate.address, SCOPE_PARCEL, { maxUses: 5n });
      await registry.connect(grantor).createDelegation(p);

      const stored = await registry.getDelegation(1n);
      expect(stored.maxUses).to.equal(1n);

      const usageRef1 = ethers.keccak256(ethers.toUtf8Bytes("parcel-pickup-1"));
      await expect(
        registry
          .connect(verifier)
          .recordUse(1n, delegate.address, 0n, ZERO_BYTES32, [], usageRef1)
      ).to.emit(registry, "Used");

      expect(await registry.getStatus(1n)).to.equal(Status.CONSUMED);
      const [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PARCEL,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.CONSUMED);

      await expect(
        registry
          .connect(verifier)
          .recordUse(1n, delegate.address, 0n, ZERO_BYTES32, [], usageRef1)
      )
        .to.be.revertedWithCustomError(registry, "DelegationInvalid")
        .withArgs(1n, ReasonCode.CONSUMED);
    });

    it("enforces per-use, total, and rolling periodic limits including reset after time travel", async function () {
      const p = await defaultParams(delegate.address, SCOPE_PAYMENT, {
        limitPerUse: 100n,
        totalLimit: 250n,
        periodSeconds: 3600n,
        periodLimit: 150n,
      });
      await registry.connect(grantor).createDelegation(p);

      // Over per-use limit
      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        101n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.OVER_LIMIT);

      // Use 90 -> ok
      await registry
        .connect(verifier)
        .recordUse(1n, delegate.address, 90n, ZERO_BYTES32, [], ZERO_BYTES32);

      // Next 70 exceeds periodLimit (90 + 70 = 160 > 150) while within limitPerUse and totalLimit
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        70n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.OVER_PERIOD_LIMIT);

      // Travel 1 hour -> period resets without writing during verify()
      await time.increase(3600);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        100n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(true);
      expect(reason).to.equal(ReasonCode.OK);

      // Use 100 -> total becomes 190
      await registry
        .connect(verifier)
        .recordUse(1n, delegate.address, 100n, ZERO_BYTES32, [], ZERO_BYTES32);

      // Try 70 -> 190 + 70 = 260 > 250 (OVER_TOTAL_LIMIT)
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        70n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.OVER_TOTAL_LIMIT);

      // Advance another period so periodic budget resets, then consume remaining 60
      await time.increase(3600);
      await registry
        .connect(verifier)
        .recordUse(1n, delegate.address, 60n, ZERO_BYTES32, [], ZERO_BYTES32);
      expect(await registry.getStatus(1n)).to.equal(Status.CONSUMED);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        1n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.CONSUMED);
    });
  });

  describe("Time Windows & Timezone Offsets", function () {
    it("enforces allowedDaysMask, [startMinute, endMinute), and utcOffsetMinutes", async function () {
      // Pick a known Monday 2030-01-07 00:00:00 UTC? Let's advance to a deterministic future Monday.
      const current = BigInt(await time.latest());
      // Find next Monday 00:00 UTC: day 0 = Thursday (1970-01-01)
      const dayNum = current / 86400n;
      const dow = (dayNum + 4n) % 7n; // 0=Sun, 1=Mon, ...
      const daysUntilMon = (8n - dow) % 7n || 7n;
      const mondayMidnightUtc = (dayNum + daysUntilMon) * 86400n;

      await time.increaseTo(mondayMidnightUtc);

      // Allow Monday (bit 1) from 09:00 (540) to 17:00 (1020) in UTC+2 (+120 mins)
      const p = await defaultParams(delegate.address, SCOPE_GUEST, {
        validUntil: mondayMidnightUtc + 86400n * 14n,
        allowedDaysMask: DAYS_MASK.MONDAY,
        startMinute: 540n,
        endMinute: 1020n,
        utcOffsetMinutes: 120n,
      });
      await registry.connect(grantor).createDelegation(p);

      // At 06:59 UTC => 08:59 local (minute 539) -> outside
      await time.increaseTo(mondayMidnightUtc + 6n * 3600n + 59n * 60n);
      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_GUEST,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.OUTSIDE_TIME_WINDOW);

      // At 07:00 UTC => 09:00 local (minute 540, inclusive) -> inside
      await time.increaseTo(mondayMidnightUtc + 7n * 3600n);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_GUEST,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(true);

      // At 15:00 UTC => 17:00 local (minute 1020, exclusive) -> outside
      await time.increaseTo(mondayMidnightUtc + 15n * 3600n);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_GUEST,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.OUTSIDE_TIME_WINDOW);

      // Negative UTC offset check: Tuesday 01:00 UTC with UTC-3 (-180 mins) is Monday 22:00 local -> wrong hour;
      // Tuesday 01:00 UTC with UTC-12 (-720 mins) is Monday 13:00 local -> allowed if UTC-12!
      const pNeg = await defaultParams(delegate.address, SCOPE_GUEST, {
        validUntil: mondayMidnightUtc + 86400n * 14n,
        allowedDaysMask: DAYS_MASK.MONDAY,
        startMinute: 720n, // 12:00
        endMinute: 900n, // 15:00
        utcOffsetMinutes: -720n, // UTC-12
      });
      await registry.connect(grantor).createDelegation(pNeg);
      await time.increaseTo(mondayMidnightUtc + 86400n + 3600n); // Tuesday 01:00 UTC = Monday 13:00 UTC-12
      [ok, reason] = await registry.verify(
        2n,
        delegate.address,
        SCOPE_GUEST,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(true);

      // Wrong day (Tuesday local)
      await time.increaseTo(mondayMidnightUtc + 86400n + 12n * 3600n);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_GUEST,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.OUTSIDE_TIME_WINDOW);
    });
  });

  describe("Allowlist Merkle Proofs (@dl/shared)", function () {
    it("verifies valid Merkle proofs, rejects wrong refs/proofs, and allows any ref when root=0", async function () {
      const tree = buildAllowlistTree(["VENDOR-ACME", "VENDOR-BETA", "LOCKER-42"]);
      const p = await defaultParams(delegate.address, SCOPE_AI, {
        limitPerUse: 500n,
        allowlistRoot: tree.root,
      });
      await registry.connect(grantor).createDelegation(p);

      const proofAcme = tree.proofFor("VENDOR-ACME");
      const hashAcme = tree.hashFor("VENDOR-ACME");
      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_AI,
        100n,
        hashAcme,
        proofAcme
      );
      expect(ok).to.equal(true);
      expect(reason).to.equal(ReasonCode.OK);

      // Wrong ref with ACME's proof
      const hashWrong = tree.hashFor("VENDOR-EVIL");
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_AI,
        100n,
        hashWrong,
        proofAcme
      );
      expect(reason).to.equal(ReasonCode.NOT_IN_ALLOWLIST);

      // Zero refHash
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_AI,
        100n,
        ZERO_BYTES32,
        proofAcme
      );
      expect(reason).to.equal(ReasonCode.NOT_IN_ALLOWLIST);

      // Invalid proof
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_AI,
        100n,
        hashAcme,
        []
      );
      expect(reason).to.equal(ReasonCode.NOT_IN_ALLOWLIST);

      // Root 0 accepts any ref
      const pAny = await defaultParams(delegate.address, SCOPE_AI, {
        limitPerUse: 500n,
        allowlistRoot: ZERO_BYTES32,
      });
      await registry.connect(grantor).createDelegation(pAny);
      [ok, reason] = await registry.verify(
        2n,
        delegate.address,
        SCOPE_AI,
        100n,
        hashWrong,
        []
      );
      expect(ok).to.equal(true);
    });

    it("regression: 1-leaf COLLECT_PARCEL tree with normalizeReference + refHash", async function () {
      const oneLeaf = buildAllowlistTree(["TRACK-PK-1001"]);
      const p = await defaultParams(delegate.address, SCOPE_PARCEL, {
        allowlistRoot: oneLeaf.root,
      });
      await registry.connect(grantor).createDelegation(p);

      const exactHash = refHash("TRACK-PK-1001");
      const exactProof = oneLeaf.proofFor("TRACK-PK-1001");
      console.log("    [Step 2 Regression] 1-leaf root:", oneLeaf.root);
      console.log("    [Step 2 Regression] refHash:", exactHash);
      console.log("    [Step 2 Regression] proof:", JSON.stringify(exactProof));

      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PARCEL,
        0n,
        exactHash,
        exactProof
      );
      expect(ok).to.equal(true);
      expect(reason).to.equal(ReasonCode.OK);

      // Different case + extra spaces -> normalized to same refHash -> ALLOWED
      expect(normalizeReference("  track-pk-1001  ")).to.equal("track-pk-1001");
      const messyHash = refHash("  track-pk-1001  ");
      const messyProof = oneLeaf.proofFor("  track-pk-1001  ");
      expect(messyHash).to.equal(exactHash);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PARCEL,
        0n,
        messyHash,
        messyProof
      );
      expect(ok).to.equal(true);

      // Different text -> NOT_IN_ALLOWLIST
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PARCEL,
        0n,
        refHash("TRACK-PK-9999"),
        exactProof
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.NOT_IN_ALLOWLIST);

      // Empty ref when allowlist exists -> NOT_IN_ALLOWLIST
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PARCEL,
        0n,
        refHash("   "),
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.NOT_IN_ALLOWLIST);

      // Empty ref when NO allowlist exists (root = 0) -> OK
      const noAllowlist = await defaultParams(delegate.address, SCOPE_PARCEL, {
        allowlistRoot: ZERO_BYTES32,
      });
      await registry.connect(grantor).createDelegation(noAllowlist);
      [ok, reason] = await registry.verify(
        2n,
        delegate.address,
        SCOPE_PARCEL,
        0n,
        refHash(""),
        []
      );
      expect(ok).to.equal(true);
    });
  });

  describe("Co-Signer & Conditional Trigger Flows", function () {
    it("enforces coSigner approval before activation", async function () {
      const p = await defaultParams(delegate.address, SCOPE_PAYMENT, {
        limitPerUse: 100n,
        coSigner: coSigner.address,
      });
      await registry.connect(grantor).createDelegation(p);

      expect(await registry.getStatus(1n)).to.equal(Status.PENDING_APPROVAL);
      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        50n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.PENDING_APPROVAL);

      await expect(
        registry.connect(stranger).approve(1n)
      ).to.be.revertedWithCustomError(registry, "NotCoSigner");

      await expect(registry.connect(coSigner).approve(1n))
        .to.emit(registry, "Approved")
        .withArgs(1n, coSigner.address);

      await expect(
        registry.connect(coSigner).approve(1n)
      ).to.be.revertedWithCustomError(registry, "AlreadyApproved");

      expect(await registry.getStatus(1n)).to.equal(Status.ACTIVE);
      [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        50n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(true);
    });

    it("enforces triggerOracle activation and inherits via ancestor check", async function () {
      const p = await defaultParams(delegate.address, SCOPE_PAYMENT, {
        limitPerUse: 100n,
        canSubDelegate: true,
        triggerOracle: oracle.address,
      });
      await registry.connect(grantor).createDelegation(p);

      expect(await registry.getStatus(1n)).to.equal(Status.PENDING_TRIGGER);
      let [ok, reason] = await registry.verify(
        1n,
        delegate.address,
        SCOPE_PAYMENT,
        50n,
        ZERO_BYTES32,
        []
      );
      expect(reason).to.equal(ReasonCode.TRIGGER_NOT_FIRED);

      // Cannot sub-delegate while parent trigger is unfired
      const parentD = await registry.getDelegation(1n);
      const childP = await defaultParams(subDelegate.address, SCOPE_PAYMENT, {
        parentId: 1n,
        validUntil: parentD.validUntil,
        limitPerUse: 50n,
      });
      await expect(
        registry.connect(delegate).createDelegation(childP)
      ).to.be.revertedWithCustomError(registry, "ParentNotValid");

      await expect(
        registry.connect(stranger).fireTrigger(1n)
      ).to.be.revertedWithCustomError(registry, "NotTriggerOracle");

      await expect(registry.connect(oracle).fireTrigger(1n))
        .to.emit(registry, "TriggerFired")
        .withArgs(1n, oracle.address);

      await expect(
        registry.connect(oracle).fireTrigger(1n)
      ).to.be.revertedWithCustomError(registry, "TriggerAlreadyFired");

      expect(await registry.getStatus(1n)).to.equal(Status.ACTIVE);

      // Now sub-delegation succeeds
      await registry.connect(delegate).createDelegation(childP);
      [ok, reason] = await registry.verify(
        2n,
        subDelegate.address,
        SCOPE_PAYMENT,
        50n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(true);
    });
  });

  describe("Revocation, Guardians & Witness Attestations", function () {
    it("allows grantor or guardian to revoke directly or via EIP-712, rejecting strangers", async function () {
      await expect(
        registry.connect(grantor).setGuardian(grantor.address)
      ).to.be.revertedWithCustomError(registry, "CannotBeOwnGuardian");

      await expect(registry.connect(grantor).setGuardian(guardian.address))
        .to.emit(registry, "GuardianSet")
        .withArgs(grantor.address, ZERO_ADDRESS, guardian.address);

      expect(await registry.guardianOf(grantor.address)).to.equal(guardian.address);
      expect(await registry.wardsOf(guardian.address)).to.deep.equal([grantor.address]);

      const p = await defaultParams(delegate.address, SCOPE_REPORTS);
      await registry.connect(grantor).createDelegation(p);
      await registry.connect(grantor).createDelegation(p);

      // Stranger cannot revoke
      await expect(
        registry.connect(stranger).revoke(1n)
      ).to.be.revertedWithCustomError(registry, "NotAuthorizedToRevoke");

      // Guardian revokes ID 1
      await expect(registry.connect(guardian).revoke(1n))
        .to.emit(registry, "Revoked");
      expect(await registry.getStatus(1n)).to.equal(Status.REVOKED);

      // Double revoke fails
      await expect(
        registry.connect(grantor).revoke(1n)
      ).to.be.revertedWithCustomError(registry, "AlreadyRevoked");

      // Guardian revokes ID 2 via EIP-712 revokeWithSig
      const domain = await eip712Domain();
      const deadline = BigInt(await time.latest()) + 3600n;
      const guardianNonce = await registry.nonces(guardian.address);
      const sig = await guardian.signTypedData(
        domain,
        REVOKE_EIP712_TYPES,
        { id: 2n, nonce: guardianNonce, deadline }
      );
      await expect(registry.connect(relayer).revokeWithSig(2n, deadline, sig))
        .to.emit(registry, "Revoked");

      expect(await registry.getStatus(2n)).to.equal(Status.REVOKED);
      const [ok, reason] = await registry.verify(
        2n,
        delegate.address,
        SCOPE_REPORTS,
        0n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.REVOKED);
    });

    it("maintains wardsOf accurately with swap-pop on guardian changes and clearing", async function () {
      await registry.connect(grantor).setGuardian(guardian.address);
      await registry.connect(delegate).setGuardian(guardian.address);
      await registry.connect(subDelegate).setGuardian(guardian.address);

      expect(await registry.wardsOf(guardian.address)).to.deep.equal([
        grantor.address,
        delegate.address,
        subDelegate.address,
      ]);

      // Remove middle ward (delegate) -> swap-pop puts subDelegate in index 1
      await registry.connect(delegate).setGuardian(ZERO_ADDRESS);
      expect(await registry.wardsOf(guardian.address)).to.deep.equal([
        grantor.address,
        subDelegate.address,
      ]);

      // Remove first ward (grantor) -> swap-pop puts subDelegate in index 0
      await registry.connect(grantor).setGuardian(stranger.address);
      expect(await registry.wardsOf(guardian.address)).to.deep.equal([subDelegate.address]);
      expect(await registry.wardsOf(stranger.address)).to.deep.equal([grantor.address]);
    });

    it("records witness attestations only by WITNESS_ROLE", async function () {
      const p = await defaultParams(delegate.address, SCOPE_DOCUMENT);
      await registry.connect(grantor).createDelegation(p);

      const noteHash = ethers.keccak256(ethers.toUtf8Bytes("consulate-notary-seal-42"));
      await expect(
        registry.connect(stranger).attestWitness(1n, noteHash)
      ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

      await expect(
        registry.connect(witness).attestWitness(999n, noteHash)
      ).to.be.revertedWithCustomError(registry, "DelegationNotFound");

      await expect(registry.connect(witness).attestWitness(1n, noteHash))
        .to.emit(registry, "WitnessAttested")
        .withArgs(1n, witness.address, noteHash);

      expect(await registry.witnessCount(1n)).to.equal(1n);
    });

    it("restricts recordUse, logDenied, and flagDispute to authorized roles/grantor", async function () {
      const p = await defaultParams(delegate.address, SCOPE_REPORTS);
      await registry.connect(grantor).createDelegation(p);

      const usageRef = ethers.keccak256(ethers.toUtf8Bytes("usage-1"));
      await expect(
        registry
          .connect(stranger)
          .recordUse(1n, delegate.address, 0n, ZERO_BYTES32, [], usageRef)
      ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

      await expect(
        registry
          .connect(stranger)
          .logDenied(1n, delegate.address, ReasonCode.WRONG_SCOPE, usageRef)
      ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

      await expect(
        registry
          .connect(verifier)
          .logDenied(1n, delegate.address, ReasonCode.WRONG_SCOPE, usageRef)
      ).to.emit(registry, "Denied");

      await expect(
        registry.connect(stranger).flagDispute(1n, usageRef)
      ).to.be.revertedWithCustomError(registry, "NotGrantor");

      await expect(registry.connect(grantor).flagDispute(1n, usageRef))
        .to.emit(registry, "Disputed");
    });
  });

  describe("Sub-Delegation, Lazy Cascade Revocation & Ancestor Accounting", function () {
    it("supports depth 3 chain, propagates usage to all ancestors, and enforces lazy revocation", async function () {
      const tree = buildAllowlistTree(["INV-1", "INV-2"]);
      const now = BigInt(await time.latest());
      const rootP = await defaultParams(delegate.address, SCOPE_PAYMENT, {
        validFrom: now,
        validUntil: now + 86400n * 10n,
        maxUses: 5n,
        limitPerUse: 100n,
        totalLimit: 300n,
        periodSeconds: 3600n,
        periodLimit: 200n,
        canSubDelegate: true,
        allowlistRoot: tree.root,
        allowedDaysMask: DAYS_MASK.ALL_DAYS,
        startMinute: 0n,
        endMinute: 1440n,
        utcOffsetMinutes: 0n,
      });
      await registry.connect(grantor).createDelegation(rootP); // ID 1 (depth 1)

      const childP = await defaultParams(subDelegate.address, SCOPE_PAYMENT, {
        parentId: 1n,
        validFrom: now,
        validUntil: now + 86400n * 5n,
        maxUses: 3n,
        limitPerUse: 80n,
        totalLimit: 200n,
        periodSeconds: 3600n,
        periodLimit: 150n,
        canSubDelegate: true,
        allowlistRoot: tree.root,
        allowedDaysMask: DAYS_MASK.ALL_DAYS,
        startMinute: 0n,
        endMinute: 1440n,
        utcOffsetMinutes: 0n,
      });
      await registry.connect(delegate).createDelegation(childP); // ID 2 (depth 2)

      const grandChildP = await defaultParams(leafDelegate.address, SCOPE_PAYMENT, {
        parentId: 2n,
        validFrom: now,
        validUntil: now + 86400n * 3n,
        maxUses: 2n,
        limitPerUse: 60n,
        totalLimit: 120n,
        periodSeconds: 3600n,
        periodLimit: 100n,
        canSubDelegate: true,
        allowlistRoot: tree.root,
        allowedDaysMask: DAYS_MASK.ALL_DAYS,
        startMinute: 0n,
        endMinute: 1440n,
        utcOffsetMinutes: 0n,
      });
      await registry.connect(subDelegate).createDelegation(grandChildP); // ID 3 (depth 3)

      expect(await registry.getChain(3n)).to.deep.equal([3n, 2n, 1n]);

      // Depth 4 must revert
      const depth4P = await defaultParams(stranger.address, SCOPE_PAYMENT, {
        parentId: 3n,
        validFrom: now,
        validUntil: now + 86400n,
        maxUses: 1n,
        limitPerUse: 10n,
        totalLimit: 10n,
        periodSeconds: 3600n,
        periodLimit: 10n,
        allowlistRoot: tree.root,
        allowedDaysMask: DAYS_MASK.ALL_DAYS,
        startMinute: 0n,
        endMinute: 1440n,
        utcOffsetMinutes: 0n,
      });
      await expect(
        registry.connect(leafDelegate).createDelegation(depth4P)
      ).to.be.revertedWithCustomError(registry, "MaxChainDepthExceeded");

      // Record use of 60 on grandchild (ID 3)
      const proof1 = tree.proofFor("INV-1");
      const hash1 = tree.hashFor("INV-1");
      await registry
        .connect(verifier)
        .recordUse(3n, leafDelegate.address, 60n, hash1, proof1, ZERO_BYTES32);

      // Verify all 3 levels accumulated usage
      expect((await registry.getDelegation(3n)).usedTotal).to.equal(60n);
      expect((await registry.getDelegation(2n)).usedTotal).to.equal(60n);
      expect((await registry.getDelegation(1n)).usedTotal).to.equal(60n);
      expect((await registry.getDelegation(3n)).usesCount).to.equal(1n);
      expect((await registry.getDelegation(2n)).usesCount).to.equal(1n);
      expect((await registry.getDelegation(1n)).usesCount).to.equal(1n);

      // Lazy cascade revocation: revoke root (ID 1)
      await registry.connect(grantor).revoke(1n);

      // Child & grandchild storage untouched (revoked == false), yet verify returns PARENT_INVALID
      expect((await registry.getDelegation(3n)).revoked).to.equal(false);
      const [ok, reason] = await registry.verify(
        3n,
        leafDelegate.address,
        SCOPE_PAYMENT,
        10n,
        hash1,
        proof1
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.PARENT_INVALID);
    });

    it("rejects all sub-delegation constraint violations", async function () {
      const treeA = buildAllowlistTree(["A1"]);
      const treeB = buildAllowlistTree(["B1"]);
      const now = BigInt(await time.latest());

      const parentP = await defaultParams(delegate.address, SCOPE_PAYMENT, {
        validFrom: now + 100n,
        validUntil: now + 86400n * 5n,
        maxUses: 4n,
        limitPerUse: 100n,
        totalLimit: 300n,
        periodSeconds: 3600n,
        periodLimit: 150n,
        canSubDelegate: true,
        allowlistRoot: treeA.root,
        allowedDaysMask: DAYS_MASK.WEEKDAYS,
        startMinute: 540n,
        endMinute: 1020n,
        utcOffsetMinutes: 60n,
      });
      await registry.connect(grantor).createDelegation(parentP);
      await time.increaseTo(now + 100n);

      const baseChild = () =>
        defaultParams(subDelegate.address, SCOPE_PAYMENT, {
          parentId: 1n,
          validFrom: now + 100n,
          validUntil: now + 86400n * 4n,
          maxUses: 2n,
          limitPerUse: 50n,
          totalLimit: 100n,
          periodSeconds: 3600n,
          periodLimit: 100n,
          allowlistRoot: treeA.root,
          allowedDaysMask: DAYS_MASK.MONDAY,
          startMinute: 600n,
          endMinute: 900n,
          utcOffsetMinutes: 60n,
        });

      // Non-delegate caller
      await expect(
        registry.connect(stranger).createDelegation(await baseChild())
      ).to.be.revertedWithCustomError(registry, "NotParentDelegate");

      // Wrong scope
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), scopeId: SCOPE_AI })
      ).to.be.revertedWithCustomError(registry, "ScopeMismatch");

      // Bigger limitPerUse
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), limitPerUse: 101n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentLimit");

      // Bigger totalLimit (or 0 when parent limited)
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), totalLimit: 301n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentLimit");
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), totalLimit: 0n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentLimit");

      // Bigger maxUses (or 0)
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), maxUses: 5n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentLimit");
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), maxUses: 0n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentLimit");

      // Bigger periodLimit (or 0)
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), periodLimit: 151n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentLimit");

      // Longer validity window
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), validUntil: now + 86400n * 6n })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentBounds");

      // Different allowlist root
      await expect(
        registry
          .connect(delegate)
          .createDelegation({ ...(await baseChild()), allowlistRoot: treeB.root })
      ).to.be.revertedWithCustomError(registry, "ChildAllowlistMismatch");

      // Wider time windows (mask=0, Sunday not in weekdays, wider minutes, different offset)
      await expect(
        registry.connect(delegate).createDelegation({
          ...(await baseChild()),
          allowedDaysMask: 0n,
          startMinute: 0n,
          endMinute: 0n,
        })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentWindow");

      await expect(
        registry.connect(delegate).createDelegation({
          ...(await baseChild()),
          allowedDaysMask: DAYS_MASK.SUNDAY,
        })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentWindow");

      await expect(
        registry.connect(delegate).createDelegation({
          ...(await baseChild()),
          startMinute: 500n,
        })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentWindow");

      await expect(
        registry.connect(delegate).createDelegation({
          ...(await baseChild()),
          utcOffsetMinutes: 0n,
        })
      ).to.be.revertedWithCustomError(registry, "ChildExceedsParentWindow");

      // Scope / parent canSubDelegate false
      await registry.connect(grantor).createDelegation(
        await defaultParams(delegate.address, SCOPE_PAYMENT, {
          limitPerUse: 100n,
          canSubDelegate: false,
        })
      ); // ID 2
      await expect(
        registry.connect(delegate).createDelegation(
          await defaultParams(subDelegate.address, SCOPE_PAYMENT, {
            parentId: 2n,
            limitPerUse: 50n,
          })
        )
      ).to.be.revertedWithCustomError(registry, "SubDelegationNotAllowed");
    });
  });

  describe("Edge Cases & Coverage Completeness", function () {
    it("covers DelegationNotFound across lifecycle calls and revokeWithSig by grantor", async function () {
      await expect(registry.connect(coSigner).approve(999n)).to.be.revertedWithCustomError(
        registry,
        "DelegationNotFound"
      );
      await expect(registry.connect(oracle).fireTrigger(999n)).to.be.revertedWithCustomError(
        registry,
        "DelegationNotFound"
      );
      await expect(registry.connect(grantor).revoke(999n)).to.be.revertedWithCustomError(
        registry,
        "DelegationNotFound"
      );
      await expect(
        registry.connect(grantor).flagDispute(999n, ZERO_BYTES32)
      ).to.be.revertedWithCustomError(registry, "DelegationNotFound");

      const domain = await eip712Domain();
      const deadline = BigInt(await time.latest()) + 3600n;
      const sigMissing = await grantor.signTypedData(domain, REVOKE_EIP712_TYPES, {
        id: 999n,
        nonce: 0n,
        deadline,
      });
      await expect(
        registry.connect(relayer).revokeWithSig(999n, deadline, sigMissing)
      ).to.be.revertedWithCustomError(registry, "DelegationNotFound");

      await expect(
        registry.connect(grantor).createDelegation(
          await defaultParams(delegate.address, SCOPE_PAYMENT, {
            parentId: 999n,
            limitPerUse: 10n,
          })
        )
      ).to.be.revertedWithCustomError(registry, "DelegationNotFound");

      // RevokeWithSig by grantor + expired + invalid sig
      await registry.connect(grantor).createDelegation(
        await defaultParams(delegate.address, SCOPE_REPORTS)
      );
      const expired = BigInt(await time.latest()) - 1n;
      const sigExpired = await grantor.signTypedData(domain, REVOKE_EIP712_TYPES, {
        id: 1n,
        nonce: 0n,
        deadline: expired,
      });
      await expect(
        registry.connect(relayer).revokeWithSig(1n, expired, sigExpired)
      ).to.be.revertedWithCustomError(registry, "SignatureExpired");

      const badSig = await stranger.signTypedData(domain, REVOKE_EIP712_TYPES, {
        id: 1n,
        nonce: 0n,
        deadline,
      });
      await expect(
        registry.connect(relayer).revokeWithSig(1n, deadline, badSig)
      ).to.be.revertedWithCustomError(registry, "InvalidSignature");

      const grantorSig = await grantor.signTypedData(domain, REVOKE_EIP712_TYPES, {
        id: 1n,
        nonce: 0n,
        deadline,
      });
      await expect(registry.connect(relayer).revokeWithSig(1n, deadline, grantorSig))
        .to.emit(registry, "Revoked")
        .withArgs(1n, grantor.address, await time.latest().then((t) => BigInt(t) + 1n));
    });

    it("covers invalid window bounds, parent state checks, and ancestor runtime checks", async function () {
      await expect(
        registry.connect(grantor).createDelegation(
          await defaultParams(delegate.address, SCOPE_GUEST, {
            allowedDaysMask: DAYS_MASK.MONDAY,
            startMinute: 0n,
            endMinute: 1441n,
          })
        )
      ).to.be.revertedWithCustomError(registry, "InvalidTimeWindow");

      await expect(
        registry.connect(grantor).createDelegation(
          await defaultParams(delegate.address, SCOPE_GUEST, {
            allowedDaysMask: DAYS_MASK.MONDAY,
            startMinute: 0n,
            endMinute: 60n,
            utcOffsetMinutes: -721n,
          })
        )
      ).to.be.revertedWithCustomError(registry, "InvalidTimeWindow");

      await expect(
        registry.connect(grantor).createDelegation(
          await defaultParams(delegate.address, SCOPE_GUEST, {
            allowedDaysMask: DAYS_MASK.MONDAY,
            startMinute: 0n,
            endMinute: 60n,
            utcOffsetMinutes: 841n,
          })
        )
      ).to.be.revertedWithCustomError(registry, "InvalidTimeWindow");

      // Parent unapproved / revoked / consumed cannot be sub-delegated
      const now = BigInt(await time.latest());
      await registry.connect(grantor).createDelegation(
        await defaultParams(delegate.address, SCOPE_PAYMENT, {
          validFrom: now,
          validUntil: now + 86400n * 5n,
          limitPerUse: 100n,
          totalLimit: 100n,
          periodSeconds: 3600n,
          periodLimit: 50n,
          maxUses: 2n,
          canSubDelegate: true,
          coSigner: coSigner.address,
        })
      ); // ID 1
      await expect(
        registry.connect(delegate).createDelegation(
          await defaultParams(subDelegate.address, SCOPE_PAYMENT, {
            parentId: 1n,
            validUntil: now + 86400n,
            limitPerUse: 50n,
            totalLimit: 50n,
            periodSeconds: 3600n,
            periodLimit: 50n,
            maxUses: 1n,
          })
        )
      ).to.be.revertedWithCustomError(registry, "ParentNotValid");

      // Approve ID 1, create child ID 2 with periodLimit=50, use 40 on parent directly, then child tries 20 -> PARENT_INVALID (ancestor period limit)
      await registry.connect(coSigner).approve(1n);
      await registry.connect(delegate).createDelegation(
        await defaultParams(subDelegate.address, SCOPE_PAYMENT, {
          parentId: 1n,
          validUntil: now + 86400n,
          limitPerUse: 50n,
          totalLimit: 100n,
          periodSeconds: 3600n,
          periodLimit: 50n,
          maxUses: 2n,
        })
      ); // ID 2

      await registry
        .connect(verifier)
        .recordUse(1n, delegate.address, 40n, ZERO_BYTES32, [], ZERO_BYTES32);

      const [ok, reason] = await registry.verify(
        2n,
        subDelegate.address,
        SCOPE_PAYMENT,
        20n,
        ZERO_BYTES32,
        []
      );
      expect(ok).to.equal(false);
      expect(reason).to.equal(ReasonCode.PARENT_INVALID);
    });
  });

  describe("Property / Fuzz Invariants", function () {
    it("maintains usedTotal <= totalLimit and child authority <= parent authority across randomized runs", async function () {
      // Seeded deterministic PRNG (mulberry32)
      let seed = 0x1337cafe;
      const rand = () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const randInt = (min: number, max: number) =>
        Math.floor(rand() * (max - min + 1)) + min;

      for (let round = 0; round < 10; round++) {
        const now = BigInt(await time.latest());
        const pLimitPerUse = BigInt(randInt(20, 100));
        const pTotalLimit = BigInt(randInt(100, 300));
        const pMaxUses = BigInt(randInt(3, 8));
        const pPeriodLimit = BigInt(randInt(40, 150));

        const parentTx = await registry.connect(grantor).createDelegation(
          await defaultParams(delegate.address, SCOPE_PAYMENT, {
            validFrom: now,
            validUntil: now + 86400n * 10n,
            maxUses: pMaxUses,
            limitPerUse: pLimitPerUse,
            totalLimit: pTotalLimit,
            periodSeconds: 3600n,
            periodLimit: pPeriodLimit,
            canSubDelegate: true,
          })
        );
        const parentReceipt = await parentTx.wait();
        const parentCreated = parentReceipt!.logs
          .map((l) => registry.interface.parseLog(l))
          .find((e) => e?.name === "Created");
        const parentId = parentCreated!.args.id as bigint;

        const cLimitPerUse = BigInt(randInt(1, Number(pLimitPerUse)));
        const cTotalLimit = BigInt(randInt(1, Number(pTotalLimit)));
        const cMaxUses = BigInt(randInt(1, Number(pMaxUses)));
        const cPeriodLimit = BigInt(randInt(1, Number(pPeriodLimit)));

        const childTx = await registry.connect(delegate).createDelegation(
          await defaultParams(subDelegate.address, SCOPE_PAYMENT, {
            parentId,
            validFrom: now,
            validUntil: now + 86400n * 5n,
            maxUses: cMaxUses,
            limitPerUse: cLimitPerUse,
            totalLimit: cTotalLimit,
            periodSeconds: 3600n,
            periodLimit: cPeriodLimit,
          })
        );
        const childReceipt = await childTx.wait();
        const childCreated = childReceipt!.logs
          .map((l) => registry.interface.parseLog(l))
          .find((e) => e?.name === "Created");
        const childId = childCreated!.args.id as bigint;

        const parentD = await registry.getDelegation(parentId);
        const childD = await registry.getDelegation(childId);
        const parentR = await registry.getRules(parentId);
        const childR = await registry.getRules(childId);

        // Invariant 2: child authority never exceeds parent's
        expect(childD.limitPerUse).to.be.lte(parentD.limitPerUse);
        expect(childD.totalLimit).to.be.lte(parentD.totalLimit - parentD.usedTotal);
        expect(childD.maxUses).to.be.lte(parentD.maxUses - parentD.usesCount);
        expect(childR.periodLimit).to.be.lte(parentR.periodLimit);
        expect(childD.validFrom).to.be.gte(parentD.validFrom);
        expect(childD.validUntil).to.be.lte(parentD.validUntil);

        // Attempt randomized uses & time advances
        for (let step = 0; step < 6; step++) {
          if (rand() > 0.6) {
            await time.increase(randInt(600, 4000));
          }
          const attemptAmount = BigInt(randInt(1, Number(pLimitPerUse) + 20));
          const [valid] = await registry.verify(
            childId,
            subDelegate.address,
            SCOPE_PAYMENT,
            attemptAmount,
            ZERO_BYTES32,
            []
          );
          if (valid) {
            await registry
              .connect(verifier)
              .recordUse(
                childId,
                subDelegate.address,
                attemptAmount,
                ZERO_BYTES32,
                [],
                ZERO_BYTES32
              );
          } else {
            await expect(
              registry
                .connect(verifier)
                .recordUse(
                  childId,
                  subDelegate.address,
                  attemptAmount,
                  ZERO_BYTES32,
                  [],
                  ZERO_BYTES32
                )
            ).to.be.revertedWithCustomError(registry, "DelegationInvalid");
          }

          // Invariant 1: usedTotal never exceeds totalLimit on child or parent
          const curChild = await registry.getDelegation(childId);
          const curParent = await registry.getDelegation(parentId);
          expect(curChild.usedTotal).to.be.lte(curChild.totalLimit);
          expect(curParent.usedTotal).to.be.lte(curParent.totalLimit);
        }
      }
    });
  });
});
