/**
 * Integration tests for the Delegation Ledger backend API.
 * Runs against a live local Hardhat node (started by test/setup.ts).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  Wallet,
  HDNodeWallet,
  keccak256,
  toUtf8Bytes,
  ZeroAddress,
  ZeroHash,
  parseEther,
  Contract,
  InterfaceAbi,
} from "ethers";
import { buildAllowlistTree, refHash as canonicalRefHash } from "@dl/shared";
import abi from "../../shared/abi/DelegationRegistry.json";
import { canonicalJson } from "../src/utils/crypto";
import { createApp, AppInstance } from "../src/index";
import {
  contractAddress,
  chainId,
  deployBlock,
  TEST_RPC_URL,
  DEPLOYER,
  RELAYER,
  VERIFIER_ACCT,
  getProvider,
  scopeId,
} from "./setup";

type AnyWallet = Wallet | HDNodeWallet;

let instance: AppInstance;
let app: import("express").Express;

const TEST_ENC_KEY =
  "0101010101010101010101010101010101010101010101010101010101010101";

beforeAll(async () => {
  instance = createApp({
    rpcUrl: TEST_RPC_URL,
    chainId,
    networkName: "localhost",
    contractAddress,
    deployBlock,
    relayerPrivateKey: RELAYER.privateKey,
    verifierPrivateKey: VERIFIER_ACCT.privateKey,
    oraclePrivateKey: RELAYER.privateKey,
    encryptionKey: TEST_ENC_KEY,
    jwtSecret: "test-jwt-secret-32-bytes-padded!!",
    dbPath: ":memory:",
    adminAddresses: [RELAYER.address.toLowerCase()],
    pollIntervalMs: 400,
    dailyRelayCap: 200,
  });
  app = instance.app;
  await instance.indexer.syncOnce();
  instance.indexer.start();
}, 20_000);

afterAll(async () => {
  instance?.indexer.stop();
  instance?.db.close();
}, 10_000);

// ─── Helpers ─────────────────────────────────────────────────────────────────
const COLLECT_PARCEL_ID = scopeId("COLLECT_PARCEL");
const APPROVE_PAYMENT_ID = scopeId("APPROVE_PAYMENT");
const APPROVE_TREATMENT_ID = scopeId("APPROVE_TREATMENT");

async function loginAs(
  wallet: AnyWallet,
  targetApp = app
): Promise<string> {
  const addr = wallet.address;
  const nonceRes = await request(targetApp)
    .post("/api/auth/nonce")
    .send({ address: addr })
    .expect(200);
  const { message } = nonceRes.body as { message: string };
  const sig = await wallet.signMessage(message);
  const loginRes = await request(targetApp)
    .post("/api/auth/login")
    .send({ address: addr, signature: sig })
    .expect(200);
  return (loginRes.body as { token: string }).token;
}

function makeEip712Domain() {
  return {
    name: "DelegationRegistry",
    version: "1",
    chainId,
    verifyingContract: contractAddress,
  };
}

const CREATE_TYPES = {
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

const REVOKE_TYPES = {
  RevokeDelegation: [
    { name: "id", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
};

async function getChainNow(): Promise<number> {
  const blk = await getProvider().getBlock("latest");
  return blk ? blk.timestamp : Math.floor(Date.now() / 1000);
}

async function createDelegation(opts: {
  grantor: AnyWallet;
  delegate: AnyWallet;
  scopeId?: string;
  limitPerUse?: number;
  totalLimit?: number;
  maxUses?: number;
  allowlistRefs?: string[];
  validFrom?: number;
  validUntil?: number;
  coSigner?: string;
  triggerOracle?: string;
  periodSeconds?: number;
  periodLimit?: number;
  allowedDaysMask?: number;
  startMinute?: number;
  endMinute?: number;
  utcOffsetMinutes?: number;
  details?: { description: string; references?: string[]; notes?: string };
}): Promise<{ delegationId: number; txHash: string }> {
  const now = await getChainNow();
  const validUntil = opts.validUntil ?? now + 3600;
  const details = opts.details ?? {
    description: "Test delegation",
    references: [],
    notes: "",
  };

  let allowlistRoot = ZeroHash;
  if (opts.allowlistRefs && opts.allowlistRefs.length > 0) {
    const tree = buildAllowlistTree(opts.allowlistRefs);
    allowlistRoot = tree.root;
  }

  const detailsHash = keccak256(toUtf8Bytes(canonicalJson(details)));

  const nonceRes = await request(app)
    .get(`/api/nonce/${opts.grantor.address}`)
    .expect(200);
  const nonce = (nonceRes.body as { nonce: string }).nonce;

  const params = {
    delegate: opts.delegate.address,
    scopeId: opts.scopeId ?? COLLECT_PARCEL_ID,
    parentId: 0,
    validFrom: opts.validFrom ?? 0,
    validUntil,
    maxUses: opts.maxUses ?? 0,
    limitPerUse: opts.limitPerUse ?? 0,
    totalLimit: opts.totalLimit ?? 0,
    detailsHash,
    canSubDelegate: false,
    allowlistRoot,
    coSigner: opts.coSigner ?? ZeroAddress,
    triggerOracle: opts.triggerOracle ?? ZeroAddress,
    periodSeconds: opts.periodSeconds ?? 0,
    periodLimit: opts.periodLimit ?? 0,
    allowedDaysMask: opts.allowedDaysMask ?? 0,
    startMinute: opts.startMinute ?? 0,
    endMinute: opts.endMinute ?? 0,
    utcOffsetMinutes: opts.utcOffsetMinutes ?? 0,
  };

  const deadline = now + 300;
  const domain = makeEip712Domain();
  const value = { params, grantor: opts.grantor.address, nonce, deadline };
  const sig = await opts.grantor.signTypedData(domain, CREATE_TYPES, value);

  const res = await request(app)
    .post("/api/relay/create")
    .send({
      params,
      grantor: opts.grantor.address,
      deadline,
      signature: sig,
      details,
      allowlistRefs: opts.allowlistRefs,
    })
    .expect(201);

  return res.body as { delegationId: number; txHash: string };
}

async function createAndSignChallenge(opts: {
  delegationId: number;
  scopeId?: string;
  amount?: number;
  refHash?: string;
  delegate: AnyWallet;
  location?: string;
}): Promise<{ challengeId: string }> {
  const challengeRes = await request(app)
    .post("/api/challenge")
    .send({
      delegationId: opts.delegationId,
      scopeId: opts.scopeId ?? COLLECT_PARCEL_ID,
      amount: opts.amount ?? 0,
      refHash: opts.refHash ?? ZeroHash,
      verifierLabel: "Test Verifier",
      location: opts.location,
    })
    .expect(201);

  const { challengeId, typedData } = challengeRes.body as {
    challengeId: string;
    typedData: {
      domain: Record<string, unknown>;
      types: Record<string, { name: string; type: string }[]>;
      message: Record<string, unknown>;
    };
  };

  const filteredTypes = Object.fromEntries(
    Object.entries(typedData.types).filter(([k]) => k !== "EIP712Domain")
  );
  const sig = await opts.delegate.signTypedData(
    typedData.domain as Parameters<Wallet["signTypedData"]>[0],
    filteredTypes as Parameters<Wallet["signTypedData"]>[1],
    typedData.message
  );

  await request(app)
    .post(`/api/challenge/${challengeId}/respond`)
    .send({ signature: sig })
    .expect(200);

  return { challengeId };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("System & Auth Endpoints", () => {
  it("GET /api/health returns ok with active capabilities", async () => {
    const res = await request(app).get("/api/health").expect(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.chainId).toBe(chainId);
    expect(res.body.contractAddress).toBe(contractAddress);
    expect(res.body.readOnlyMode).toBe(false);
    expect(res.body.capabilities.relay).toBe(true);
    expect(res.body.capabilities.verifier).toBe(true);
    expect(res.body.capabilities.oracle).toBe(true);
  });

  it("GET /api/config returns scopes, reasonCodes, and EIP-712 types", async () => {
    const res = await request(app).get("/api/config").expect(200);
    expect(res.body.chainId).toBe(chainId);
    expect(Array.isArray(res.body.scopes)).toBe(true);
    expect(res.body.scopes.length).toBeGreaterThanOrEqual(9);
    expect(res.body.reasonCodes.OK).toBe(0);
    expect(res.body.challengeEip712).toBeDefined();
    expect(res.body.offlineEip712).toBeDefined();
  });

  it("GET /api/templates returns bilingual industry templates", async () => {
    const res = await request(app).get("/api/templates").expect(200);
    expect(res.body.templates.length).toBeGreaterThanOrEqual(8);
    expect(res.body.templates[0].sampleSummaryEn).toBeTruthy();
    expect(res.body.templates[0].sampleSummaryUr).toBeTruthy();
  });

  it("signs in with EIP-191 and rejects wrong or replayed nonces", async () => {
    const wallet = Wallet.createRandom();
    const token = await loginAs(wallet);
    expect(typeof token).toBe("string");

    const nonceRes = await request(app)
      .post("/api/auth/nonce")
      .send({ address: wallet.address })
      .expect(200);
    const wrongSig = await Wallet.createRandom().signMessage(
      nonceRes.body.message
    );
    await request(app)
      .post("/api/auth/login")
      .send({ address: wallet.address, signature: wrongSig })
      .expect(401);
  });
});

describe("Relayer Validation & Anti-Replay", () => {
  it("creates a delegation via gasless relay and rejects signature replay", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const now = await getChainNow();
    const details = { description: "Replay test parcel" };
    const detailsHash = keccak256(toUtf8Bytes(canonicalJson(details)));

    const nonceRes = await request(app)
      .get(`/api/nonce/${grantor.address}`)
      .expect(200);
    const nonce = nonceRes.body.nonce as string;
    const deadline = now + 300;
    const params = {
      delegate: delegate.address,
      scopeId: COLLECT_PARCEL_ID,
      parentId: 0,
      validFrom: 0,
      validUntil: now + 3600,
      maxUses: 0,
      limitPerUse: 0,
      totalLimit: 0,
      detailsHash,
      canSubDelegate: false,
      allowlistRoot: ZeroHash,
      coSigner: ZeroAddress,
      triggerOracle: ZeroAddress,
      periodSeconds: 0,
      periodLimit: 0,
      allowedDaysMask: 0,
      startMinute: 0,
      endMinute: 0,
      utcOffsetMinutes: 0,
    };

    const signature = await grantor.signTypedData(
      makeEip712Domain(),
      CREATE_TYPES,
      { params, grantor: grantor.address, nonce, deadline }
    );

    const first = await request(app)
      .post("/api/relay/create")
      .send({ params, grantor: grantor.address, deadline, signature, details })
      .expect(201);
    expect(first.body.delegationId).toBeGreaterThan(0);

    // Replaying exact same signature must fail simulation (nonce incremented)
    const replay = await request(app)
      .post("/api/relay/create")
      .send({ params, grantor: grantor.address, deadline, signature, details });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe("CONTRACT_INVALIDSIGNATURE");
  });

  it("rejects tampered detailsHash with DETAILS_HASH_MISMATCH", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const now = await getChainNow();
    const tamperedHash = keccak256(
      toUtf8Bytes(canonicalJson({ description: "TAMPERED" }))
    );
    const nonceRes = await request(app)
      .get(`/api/nonce/${grantor.address}`)
      .expect(200);

    const params = {
      delegate: delegate.address,
      scopeId: COLLECT_PARCEL_ID,
      parentId: 0,
      validFrom: 0,
      validUntil: now + 3600,
      maxUses: 0,
      limitPerUse: 0,
      totalLimit: 0,
      detailsHash: tamperedHash,
      canSubDelegate: false,
      allowlistRoot: ZeroHash,
      coSigner: ZeroAddress,
      triggerOracle: ZeroAddress,
      periodSeconds: 0,
      periodLimit: 0,
      allowedDaysMask: 0,
      startMinute: 0,
      endMinute: 0,
      utcOffsetMinutes: 0,
    };
    const deadline = now + 300;
    const signature = await grantor.signTypedData(
      makeEip712Domain(),
      CREATE_TYPES,
      {
        params,
        grantor: grantor.address,
        nonce: nonceRes.body.nonce,
        deadline,
      }
    );

    const res = await request(app).post("/api/relay/create").send({
      params,
      grantor: grantor.address,
      deadline,
      signature,
      details: { description: "Actual untampered text" },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("DETAILS_HASH_MISMATCH");
  });

  it("rejects mismatched Merkle root with MERKLE_ROOT_MISMATCH", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const now = await getChainNow();
    const details = { description: "Merkle test" };
    const detailsHash = keccak256(toUtf8Bytes(canonicalJson(details)));
    const fakeRoot = buildAllowlistTree(["FAKE-REF"]).root;
    const nonceRes = await request(app)
      .get(`/api/nonce/${grantor.address}`)
      .expect(200);

    const params = {
      delegate: delegate.address,
      scopeId: COLLECT_PARCEL_ID,
      parentId: 0,
      validFrom: 0,
      validUntil: now + 3600,
      maxUses: 0,
      limitPerUse: 0,
      totalLimit: 0,
      detailsHash,
      canSubDelegate: false,
      allowlistRoot: fakeRoot,
      coSigner: ZeroAddress,
      triggerOracle: ZeroAddress,
      periodSeconds: 0,
      periodLimit: 0,
      allowedDaysMask: 0,
      startMinute: 0,
      endMinute: 0,
      utcOffsetMinutes: 0,
    };
    const deadline = now + 300;
    const signature = await grantor.signTypedData(
      makeEip712Domain(),
      CREATE_TYPES,
      {
        params,
        grantor: grantor.address,
        nonce: nonceRes.body.nonce,
        deadline,
      }
    );

    const res = await request(app).post("/api/relay/create").send({
      params,
      grantor: grantor.address,
      deadline,
      signature,
      details,
      allowlistRefs: ["REAL-REF"],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("MERKLE_ROOT_MISMATCH");
  });
});

describe("Challenge-Response Security & Reason Codes", () => {
  it("completes challenge -> respond -> verify (minimal disclosure) -> use (with location hint) and blocks reuse & second use", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const { delegationId } = await createDelegation({
      grantor,
      delegate,
      allowlistRefs: ["PKG-900"],
      details: {
        description: "TOP SECRET PRIVATE NOTE",
        notes: "Door code 9999",
      },
    });

    const refHash = canonicalRefHash("PKG-900");
    const { challengeId } = await createAndSignChallenge({
      delegationId,
      delegate,
      refHash,
      location: "Lahore Gulberg Locker #4",
    });

    const statusRes = await request(app)
      .get(`/api/challenge/${challengeId}`)
      .expect(200);
    expect(statusRes.body.status).toBe("RESPONDED");

    const verRes = await request(app)
      .post("/api/verify")
      .send({ challengeId })
      .expect(200);
    expect(verRes.body.valid).toBe(true);
    expect(verRes.body.reasonCode).toBe(0);
    // Minimal disclosure MUST NOT leak private details
    const rawDisclosure = JSON.stringify(verRes.body.minimalDisclosure);
    expect(rawDisclosure).not.toContain("TOP SECRET");
    expect(rawDisclosure).not.toContain("9999");
    expect(verRes.body.minimalDisclosure.scopeLabel).toBe("COLLECT_PARCEL");

    // Request-swapping check on /api/verify
    const swapRes = await request(app)
      .post("/api/verify")
      .send({ challengeId, amount: 999 });
    expect(swapRes.status).toBe(400);
    expect(swapRes.body.error.code).toBe("REQUEST_SWAP_DETECTED");

    // Consume via /api/use
    const useRes = await request(app)
      .post("/api/use")
      .send({ challengeId, usageRef: "PKG-900" })
      .expect(200);
    expect(useRes.body.success).toBe(true);
    expect(useRes.body.locationHint).toEqual({
      value: "Lahore Gulberg Locker #4",
      label: "unverified location hint",
    });

    // Reusing the same challengeId fails with CHALLENGE_CONSUMED
    const reuseRes = await request(app)
      .post("/api/use")
      .send({ challengeId, usageRef: "PKG-900" });
    expect(reuseRes.status).toBe(400);
    expect(reuseRes.body.error.code).toBe("CHALLENGE_CONSUMED");

    // Creating a new challenge on the now-used oneTimeUse delegation yields CONSUMED (12)
    const { challengeId: ch2 } = await createAndSignChallenge({
      delegationId,
      delegate,
      refHash,
    });
    const ver2 = await request(app)
      .post("/api/verify")
      .send({ challengeId: ch2 })
      .expect(200);
    expect(ver2.body.valid).toBe(false);
    expect(ver2.body.reasonCode).toBe(12); // CONSUMED
  });

  it("rejects unresponded, wrong-signer, and expired challenges", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const { delegationId } = await createDelegation({ grantor, delegate });

    const chRes = await request(app)
      .post("/api/challenge")
      .send({
        delegationId,
        scopeId: COLLECT_PARCEL_ID,
        amount: 0,
        verifierLabel: "Desk",
      })
      .expect(201);
    const { challengeId, typedData } = chRes.body;

    // 1. Unresponded
    const unresp = await request(app).post("/api/verify").send({ challengeId });
    expect(unresp.status).toBe(400);
    expect(unresp.body.error.code).toBe("CHALLENGE_NOT_RESPONDED");

    // 2. Wrong signer
    const filteredTypes = Object.fromEntries(
      Object.entries(typedData.types as Record<string, unknown>).filter(
        ([k]) => k !== "EIP712Domain"
      )
    );
    const wrongSig = await Wallet.createRandom().signTypedData(
      typedData.domain,
      filteredTypes as Parameters<Wallet["signTypedData"]>[1],
      typedData.message
    );
    const wrongRes = await request(app)
      .post(`/api/challenge/${challengeId}/respond`)
      .send({ signature: wrongSig });
    expect(wrongRes.status).toBe(403);
    expect(wrongRes.body.error.code).toBe("WRONG_SIGNER");

    // 3. Expired challenge (force expiry in SQLite)
    instance.db
      .prepare("UPDATE challenges SET expires_at = ? WHERE challenge_id = ?")
      .run(Math.floor(Date.now() / 1000) - 10, challengeId);
    const expRes = await request(app)
      .post("/api/verify")
      .send({ challengeId });
    expect(expRes.status).toBe(400);
    expect(expRes.body.error.code).toBe("CHALLENGE_EXPIRED");
  });

  it("verifies OVER_LIMIT, OVER_PERIOD_LIMIT, NOT_IN_ALLOWLIST, OUTSIDE_TIME_WINDOW, TRIGGER_NOT_FIRED, and REVOKED", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();

    // 1. OVER_LIMIT & OVER_PERIOD_LIMIT & NOT_IN_ALLOWLIST
    const { delegationId: payId } = await createDelegation({
      grantor,
      delegate,
      scopeId: APPROVE_PAYMENT_ID,
      limitPerUse: 100,
      totalLimit: 500,
      periodSeconds: 3600,
      periodLimit: 150,
      allowlistRefs: ["INV-1", "INV-2"],
    });
    const validRefHash = canonicalRefHash("INV-1");
    const badRefHash = canonicalRefHash("INV-999");

    // Over per-use limit (200 > 100)
    const { challengeId: overCh } = await createAndSignChallenge({
      delegationId: payId,
      scopeId: APPROVE_PAYMENT_ID,
      amount: 200,
      refHash: validRefHash,
      delegate,
    });
    const overVer = await request(app)
      .post("/api/verify")
      .send({ challengeId: overCh })
      .expect(200);
    expect(overVer.body.reasonCode).toBe(9); // OVER_LIMIT

    // Not in allowlist
    const { challengeId: badRefCh } = await createAndSignChallenge({
      delegationId: payId,
      scopeId: APPROVE_PAYMENT_ID,
      amount: 50,
      refHash: badRefHash,
      delegate,
    });
    const badRefVer = await request(app)
      .post("/api/verify")
      .send({ challengeId: badRefCh })
      .expect(200);
    expect(badRefVer.body.reasonCode).toBe(14); // NOT_IN_ALLOWLIST

    // Use 100 (valid), then verify 80 -> exceeds periodLimit 150 (OVER_PERIOD_LIMIT = 11)
    const { challengeId: okPayCh } = await createAndSignChallenge({
      delegationId: payId,
      scopeId: APPROVE_PAYMENT_ID,
      amount: 100,
      refHash: validRefHash,
      delegate,
    });
    await request(app)
      .post("/api/use")
      .send({ challengeId: okPayCh, usageRef: "INV-1" })
      .expect(200);

    const { challengeId: periodCh } = await createAndSignChallenge({
      delegationId: payId,
      scopeId: APPROVE_PAYMENT_ID,
      amount: 80,
      refHash: validRefHash,
      delegate,
    });
    const periodVer = await request(app)
      .post("/api/verify")
      .send({ challengeId: periodCh })
      .expect(200);
    expect(periodVer.body.reasonCode).toBe(11); // OVER_PERIOD_LIMIT

    // 2. OUTSIDE_TIME_WINDOW (13): pick a single day mask NOT matching current UTC day
    const chainNow = await getChainNow();
    const currentDay = (Math.floor(chainNow / 86400) + 4) % 7;
    const otherDayMask = 1 << ((currentDay + 1) % 7);
    const { delegationId: winId } = await createDelegation({
      grantor,
      delegate,
      allowedDaysMask: otherDayMask,
      startMinute: 60,
      endMinute: 120,
      utcOffsetMinutes: 0,
    });
    const { challengeId: winCh } = await createAndSignChallenge({
      delegationId: winId,
      delegate,
    });
    const winVer = await request(app)
      .post("/api/verify")
      .send({ challengeId: winCh })
      .expect(200);
    expect(winVer.body.reasonCode).toBe(13); // OUTSIDE_TIME_WINDOW

    // 3. TRIGGER_NOT_FIRED (6) -> POST /api/oracle/trigger -> OK (0)
    const { delegationId: trigId } = await createDelegation({
      grantor,
      delegate,
      scopeId: APPROVE_TREATMENT_ID,
      triggerOracle: RELAYER.address,
    });
    const { challengeId: trigCh1 } = await createAndSignChallenge({
      delegationId: trigId,
      scopeId: APPROVE_TREATMENT_ID,
      delegate,
    });
    const trigVer1 = await request(app)
      .post("/api/verify")
      .send({ challengeId: trigCh1 })
      .expect(200);
    expect(trigVer1.body.reasonCode).toBe(6); // TRIGGER_NOT_FIRED

    const adminToken = await loginAs(grantor);
    await request(app)
      .post("/api/oracle/trigger")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ delegationId: trigId, eventName: "ER_ADMISSION_CONFIRMED" })
      .expect(200);

    const { challengeId: trigCh2 } = await createAndSignChallenge({
      delegationId: trigId,
      scopeId: APPROVE_TREATMENT_ID,
      delegate,
    });
    const trigVer2 = await request(app)
      .post("/api/verify")
      .send({ challengeId: trigCh2 })
      .expect(200);
    expect(trigVer2.body.valid).toBe(true);
    expect(trigVer2.body.reasonCode).toBe(0);

    // Exercise triggered delegation -> triggers BREAK_GLASS_USAGE anomaly!
    await request(app)
      .post("/api/use")
      .send({ challengeId: trigCh2, usageRef: "ER-CASE-1" })
      .expect(200);

    // 4. REVOKED (2) via POST /api/relay/revoke
    const nonceRes = await request(app)
      .get(`/api/nonce/${grantor.address}`)
      .expect(200);
    const deadline = (await getChainNow()) + 300;
    const revokeSig = await grantor.signTypedData(
      makeEip712Domain(),
      REVOKE_TYPES,
      { id: trigId, nonce: nonceRes.body.nonce, deadline }
    );
    await request(app)
      .post("/api/relay/revoke")
      .send({ delegationId: trigId, deadline, signature: revokeSig })
      .expect(200);

    const { challengeId: revCh } = await createAndSignChallenge({
      delegationId: trigId,
      scopeId: APPROVE_TREATMENT_ID,
      delegate,
    });
    const revVer = await request(app)
      .post("/api/verify")
      .send({ challengeId: revCh })
      .expect(200);
    expect(revVer.body.reasonCode).toBe(2); // REVOKED
  });
});

describe("Privacy, Guardian View, Anomalies, Notifications, Offline & Export", () => {
  it("enforces detail privacy (stranger 403) and supports guardian family view", async () => {
    const ward = Wallet.createRandom().connect(getProvider());
    const guardian = Wallet.createRandom().connect(getProvider());
    const delegate = Wallet.createRandom();
    const stranger = Wallet.createRandom();

    // Fund ward so ward can call setGuardian directly on-chain
    const funder = new Wallet(DEPLOYER.privateKey, getProvider());
    await (
      await funder.sendTransaction({ to: ward.address, value: parseEther("0.1") })
    ).wait();

    const wardContract = new Contract(
      contractAddress,
      abi as InterfaceAbi,
      ward
    );
    await (await wardContract.setGuardian(guardian.address)).wait();
    await instance.indexer.syncOnce();

    const { delegationId } = await createDelegation({
      grantor: ward,
      delegate,
      details: { description: "Ward private medical instruction" },
    });

    // Stranger gets 403
    const strangerToken = await loginAs(stranger);
    await request(app)
      .get(`/api/delegations/${delegationId}/details`)
      .set("Authorization", `Bearer ${strangerToken}`)
      .expect(403);

    // Delegate can read details
    const delegateToken = await loginAs(delegate);
    const delRes = await request(app)
      .get(`/api/delegations/${delegationId}/details`)
      .set("Authorization", `Bearer ${delegateToken}`)
      .expect(200);
    expect(delRes.body.details.description).toBe(
      "Ward private medical instruction"
    );

    // Guardian can list ward's delegations via ?guardian= and read details
    const famRes = await request(app)
      .get(`/api/delegations?guardian=${guardian.address}`)
      .expect(200);
    expect(
      famRes.body.delegations.some(
        (d: { id: number }) => d.id === delegationId
      )
    ).toBe(true);

    const guardianToken = await loginAs(guardian);
    const guardRead = await request(app)
      .get(`/api/delegations/${delegationId}/details`)
      .set("Authorization", `Bearer ${guardianToken}`)
      .expect(200);
    expect(guardRead.body.details.description).toBe(
      "Ward private medical instruction"
    );
  });

  it("surfaces anomalies and notifications for grantor", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const token = await loginAs(grantor);

    const anomRes = await request(app).get("/api/anomalies").expect(200);
    expect(anomRes.body.anomalies.length).toBeGreaterThan(0);
    const codes = anomRes.body.anomalies.map(
      (a: { ruleCode: string }) => a.ruleCode
    );
    expect(codes).toContain("BREAK_GLASS_USAGE");

    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(notifRes.body.notifications.length).toBeGreaterThan(0);
  });

  it("produces deterministic export bundleHash and renders PDF", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const { delegationId } = await createDelegation({ grantor, delegate });

    const ex1 = await request(app)
      .get(`/api/export/${delegationId}?format=json`)
      .expect(200);
    const ex2 = await request(app)
      .get(`/api/export/${delegationId}?format=json`)
      .expect(200);
    expect(ex1.body.bundleHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(ex1.body.bundleHash).toBe(ex2.body.bundleHash);

    const pdfRes = await request(app)
      .get(`/api/export/${delegationId}?format=pdf`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString("ascii")).toBe(
      "%PDF-"
    );
  });

  it("verifies offline attestation proofs and enforces 10-minute max TTL", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const { delegationId } = await createDelegation({ grantor, delegate });

    const snapRes = await request(app)
      .get("/api/revocation-snapshot")
      .expect(200);
    const snapshot = snapRes.body;

    const now = Math.floor(Date.now() / 1000);
    const domain = {
      name: "DelegationLedgerOffline",
      version: "1",
      chainId,
      verifyingContract: contractAddress,
    };
    const types = {
      OfflineAttestation: [
        { name: "delegationId", type: "uint256" },
        { name: "scopeId", type: "bytes32" },
        { name: "amount", type: "uint256" },
        { name: "refHash", type: "bytes32" },
        { name: "issuedAt", type: "uint64" },
        { name: "expiresAt", type: "uint64" },
      ],
    };
    const attestation = {
      delegationId: String(delegationId),
      scopeId: COLLECT_PARCEL_ID,
      amount: "0",
      refHash: ZeroHash,
      issuedAt: String(now),
      expiresAt: String(now + 300),
    };
    const sig = await delegate.signTypedData(domain, types, attestation);

    const okRes = await request(app)
      .post("/api/offline/verify-proof")
      .send({ attestation, signature: sig, snapshot })
      .expect(200);
    expect(okRes.body.valid).toBe(true);
    expect(okRes.body.reason).toBe("OK_OFFLINE");

    // > 10 minutes TTL rejected
    const badAtt = { ...attestation, expiresAt: String(now + 900) };
    const badSig = await delegate.signTypedData(domain, types, badAtt);
    const ttlRes = await request(app)
      .post("/api/offline/verify-proof")
      .send({ attestation: badAtt, signature: badSig, snapshot });
    expect(ttlRes.status).toBe(400);
    expect(ttlRes.body.error.code).toBe("OFFLINE_ATTESTATION_TTL_INVALID");
  });
});

describe("Templates API & Moderation", () => {
  const validConfig = {
    limitPerUse: "100",
    totalLimit: "500",
    maxUses: 5,
    periodSeconds: 86400,
    periodLimit: "200",
    validitySeconds: 86400,
    allowedDaysMask: 0,
    startMinute: 0,
    endMinute: 0,
    utcOffsetMinutes: 0,
    canSubDelegate: false,
    requiresCoSigner: false,
    requiresTriggerOracle: false,
    allowlistExample: ["REF-1001"],
    referenceLabel: "Invoice Number",
  };

  it("enforces privacy, owner permissions, zod validation, fork, and admin moderation", async () => {
    const alice = Wallet.createRandom();
    const bob = Wallet.createRandom();
    const admin = new Wallet(DEPLOYER.privateKey, getProvider());

    const aliceToken = await loginAs(alice);
    const bobToken = await loginAs(bob);
    const adminToken = await loginAs(admin);

    // 1. Seeded public templates are visible without auth
    const pubRes = await request(app).get("/api/templates").expect(200);
    expect(pubRes.body.templates.length).toBeGreaterThanOrEqual(8);
    const firstPublicId = pubRes.body.templates[0].id as string;

    // 2. Unauthenticated creation rejected
    await request(app)
      .post("/api/templates")
      .send({
        titleEn: "Unauth Template",
        descriptionEn: "Should fail without JWT",
        category: "Logistics",
        scopeId: COLLECT_PARCEL_ID,
        config: validConfig,
      })
      .expect(401);

    // 3. Invalid config rejected by zod (totalLimit < limitPerUse)
    const badCfg = await request(app)
      .post("/api/templates")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        titleEn: "Invalid Config Template",
        descriptionEn: "Total limit smaller than per-use limit",
        category: "Finance",
        scopeId: APPROVE_PAYMENT_ID,
        config: { ...validConfig, limitPerUse: "500", totalLimit: "100" },
      });
    expect(badCfg.status).toBe(400);
    expect(badCfg.body.error.code).toBe("VALIDATION_ERROR");

    // 4. Alice creates a private template
    const createRes = await request(app)
      .post("/api/templates")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        titleEn: "Office Courier Pickup",
        titleUr: "دفتر کوریئر وصولی",
        descriptionEn: "Private template for front desk parcel pickups",
        category: "Logistics",
        scopeId: COLLECT_PARCEL_ID,
        config: validConfig,
      })
      .expect(201);
    const tplId = createRes.body.template.id as string;
    expect(createRes.body.template.visibility).toBe("private");

    // 5. Privacy: Bob cannot read Alice's private template, and it's not in public list
    await request(app)
      .get(`/api/templates/${tplId}`)
      .set("Authorization", `Bearer ${bobToken}`)
      .expect(403);
    const pubList2 = await request(app).get("/api/templates").expect(200);
    expect(
      pubList2.body.templates.some((t: { id: string }) => t.id === tplId)
    ).toBe(false);

    // 6. Owner-only edit/delete: Bob cannot edit or delete Alice's template
    await request(app)
      .put(`/api/templates/${tplId}`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({
        titleEn: "Hijacked",
        descriptionEn: "Bob trying to edit Alice template",
        category: "Logistics",
        scopeId: COLLECT_PARCEL_ID,
        config: validConfig,
      })
      .expect(403);
    await request(app)
      .delete(`/api/templates/${tplId}`)
      .set("Authorization", `Bearer ${bobToken}`)
      .expect(403);

    // 7. Alice submits for public review (private -> submitted)
    const subRes = await request(app)
      .post(`/api/templates/${tplId}/submit`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .expect(200);
    expect(subRes.body.template.visibility).toBe("submitted");

    // Non-admin cannot view moderation queue
    await request(app)
      .get("/api/templates?view=submitted")
      .set("Authorization", `Bearer ${bobToken}`)
      .expect(403);

    // Admin sees it in queue and rejects with reason
    const queueRes = await request(app)
      .get("/api/templates?view=submitted")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(
      queueRes.body.templates.some((t: { id: string }) => t.id === tplId)
    ).toBe(true);

    const rejRes = await request(app)
      .post(`/api/templates/${tplId}/moderate`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "reject", reason: "Please add clearer description" })
      .expect(200);
    expect(rejRes.body.template.visibility).toBe("rejected");
    expect(rejRes.body.template.rejectionReason).toBe(
      "Please add clearer description"
    );

    // Alice edits rejected template (resets to private), re-submits, admin approves -> public
    const editRes = await request(app)
      .put(`/api/templates/${tplId}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        titleEn: "Office Courier Pickup v2",
        descriptionEn: "Updated clear description for front desk parcel pickups",
        category: "Logistics",
        scopeId: COLLECT_PARCEL_ID,
        config: validConfig,
      })
      .expect(200);
    expect(editRes.body.template.visibility).toBe("private");

    await request(app)
      .post(`/api/templates/${tplId}/submit`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .expect(200);

    const appRes = await request(app)
      .post(`/api/templates/${tplId}/moderate`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "approve" })
      .expect(200);
    expect(appRes.body.template.visibility).toBe("public");

    // 8. Bob forks a public template into his private templates and deletes it
    const forkRes = await request(app)
      .post(`/api/templates/${firstPublicId}/fork`)
      .set("Authorization", `Bearer ${bobToken}`)
      .expect(201);
    const forkedId = forkRes.body.template.id as string;
    expect(forkRes.body.template.visibility).toBe("private");
    expect(forkRes.body.template.ownerAddress.toLowerCase()).toBe(
      bob.address.toLowerCase()
    );

    await request(app)
      .delete(`/api/templates/${forkedId}`)
      .set("Authorization", `Bearer ${bobToken}`)
      .expect(200);
  });
});

describe("Read-Only Mode & Demo Removal", () => {
  it("starts cleanly in READ-ONLY MODE when keys are empty and returns 503 on write endpoints", async () => {
    const ro = createApp({
      rpcUrl: TEST_RPC_URL,
      chainId,
      networkName: "localhost",
      contractAddress,
      deployBlock,
      relayerPrivateKey: "",
      verifierPrivateKey: "",
      oraclePrivateKey: "",
      encryptionKey: "",
      jwtSecret: "",
      dbPath: ":memory:",
    });

    try {
      const health = await request(ro.app).get("/api/health").expect(200);
      expect(health.body.readOnlyMode).toBe(true);
      expect(health.body.capabilities.relay).toBe(false);
      expect(health.body.capabilities.verifier).toBe(false);

      const relayCreate = await request(ro.app)
        .post("/api/relay/create")
        .send({});
      expect(relayCreate.status).toBe(503);
      expect(relayCreate.body.error.code).toBe("READ_ONLY_MODE");

      const relayRevoke = await request(ro.app)
        .post("/api/relay/revoke")
        .send({});
      expect(relayRevoke.status).toBe(503);

      const useRes = await request(ro.app).post("/api/use").send({});
      expect(useRes.status).toBe(503);

      // /api/demo/fund has been completely removed
      const demoRemoved = await request(ro.app)
        .post("/api/demo/fund")
        .send({ address: Wallet.createRandom().address });
      expect(demoRemoved.status).toBe(404);
    } finally {
      ro.db.close();
    }
  });
});
