import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

/**
 * Property / Fuzz-style invariant tests for DelegationRegistry:
 * - usedTotal never exceeds totalLimit
 * - usesCount never exceeds maxUses
 * - child sub-delegation authority never exceeds parent's remaining budget or expiry
 */
describe("DelegationRegistry Invariants (Property/Fuzz)", function () {
  function prng(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0xffffffff;
    };
  }

  it("enforces usedTotal <= totalLimit and usesCount <= maxUses across 20 randomized runs", async function () {
    const [deployer, grantor, delegate, verifier] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("DelegationRegistry");
    const registry = await Factory.deploy();
    await registry.registerScope("APPROVE_PAYMENT", true, false, true);
    await registry.grantRole(await registry.VERIFIER_ROLE(), verifier.address);

    const scopeId = await registry.computeScopeId(deployer.address, "APPROVE_PAYMENT");
    const rand = prng(20261128);

    for (let run = 0; run < 20; run++) {
      const now = await time.latest();
      const limitPerUse = Math.floor(rand() * 100) + 10;
      const totalLimit = limitPerUse * (Math.floor(rand() * 4) + 1);
      const maxUses = Math.floor(rand() * 5) + 1;

      const tx = await registry.connect(grantor).createDelegation({
        delegate: delegate.address,
        scopeId,
        parentId: 0,
        validFrom: 0,
        validUntil: now + 3600,
        maxUses,
        limitPerUse,
        totalLimit,
        detailsHash: ethers.keccak256(ethers.toUtf8Bytes(`run-${run}`)),
        canSubDelegate: false,
        allowlistRoot: ethers.ZeroHash,
        coSigner: ethers.ZeroAddress,
        triggerOracle: ethers.ZeroAddress,
        periodSeconds: 0,
        periodLimit: 0,
        allowedDaysMask: 0,
        startMinute: 0,
        endMinute: 0,
        utcOffsetMinutes: 0,
      });
      const receipt = await tx.wait();
      const ev = receipt!.logs
        .map((l) => registry.interface.parseLog(l))
        .find((e) => e?.name === "Created");
      const id = ev!.args.id;

      for (let step = 0; step < 6; step++) {
        const amt = Math.floor(rand() * (limitPerUse * 2)) + 1;
        const [valid] = await registry.verify(
          id,
          delegate.address,
          scopeId,
          amt,
          ethers.ZeroHash,
          []
        );
        if (valid) {
          await registry
            .connect(verifier)
            .recordUse(
              id,
              delegate.address,
              amt,
              ethers.ZeroHash,
              [],
              ethers.keccak256(ethers.toUtf8Bytes(`use-${run}-${step}`))
            );
        } else {
          await expect(
            registry
              .connect(verifier)
              .recordUse(
                id,
                delegate.address,
                amt,
                ethers.ZeroHash,
                [],
                ethers.keccak256(ethers.toUtf8Bytes(`fail-${run}-${step}`))
              )
          ).to.be.reverted;
        }

        const d = await registry.getDelegation(id);
        expect(d.usedTotal).to.be.lte(d.totalLimit);
        expect(d.usesCount).to.be.lte(d.maxUses);
      }
    }
  });

  it("guarantees child authority never exceeds parent remaining budget or expiry", async function () {
    const [deployer, grantor, delegate, subDelegate, verifier] =
      await ethers.getSigners();
    const Factory = await ethers.getContractFactory("DelegationRegistry");
    const registry = await Factory.deploy();
    await registry.registerScope("APPROVE_PAYMENT", true, false, true);
    await registry.grantRole(await registry.VERIFIER_ROLE(), verifier.address);
    const scopeId = await registry.computeScopeId(deployer.address, "APPROVE_PAYMENT");

    const now = await time.latest();
    const pTx = await registry.connect(grantor).createDelegation({
      delegate: delegate.address,
      scopeId,
      parentId: 0,
      validFrom: 0,
      validUntil: now + 3600,
      maxUses: 4,
      limitPerUse: 100,
      totalLimit: 300,
      detailsHash: ethers.keccak256(ethers.toUtf8Bytes("parent")),
      canSubDelegate: true,
      allowlistRoot: ethers.ZeroHash,
      coSigner: ethers.ZeroAddress,
      triggerOracle: ethers.ZeroAddress,
      periodSeconds: 0,
      periodLimit: 0,
      allowedDaysMask: 0,
      startMinute: 0,
      endMinute: 0,
      utcOffsetMinutes: 0,
    });
    const pReceipt = await pTx.wait();
    const parentId = pReceipt!.logs
      .map((l) => registry.interface.parseLog(l))
      .find((e) => e?.name === "Created")!.args.id;

    // Exceeding parent totalLimit (301 > 300) must revert
    await expect(
      registry.connect(delegate).createDelegation({
        delegate: subDelegate.address,
        scopeId,
        parentId,
        validFrom: 0,
        validUntil: now + 1800,
        maxUses: 2,
        limitPerUse: 100,
        totalLimit: 301,
        detailsHash: ethers.keccak256(ethers.toUtf8Bytes("bad-child")),
        canSubDelegate: false,
        allowlistRoot: ethers.ZeroHash,
        coSigner: ethers.ZeroAddress,
        triggerOracle: ethers.ZeroAddress,
        periodSeconds: 0,
        periodLimit: 0,
        allowedDaysMask: 0,
        startMinute: 0,
        endMinute: 0,
        utcOffsetMinutes: 0,
      })
    ).to.be.reverted;

    // Exceeding parent validUntil must revert
    await expect(
      registry.connect(delegate).createDelegation({
        delegate: subDelegate.address,
        scopeId,
        parentId,
        validFrom: 0,
        validUntil: now + 7200,
        maxUses: 2,
        limitPerUse: 100,
        totalLimit: 150,
        detailsHash: ethers.keccak256(ethers.toUtf8Bytes("bad-expiry")),
        canSubDelegate: false,
        allowlistRoot: ethers.ZeroHash,
        coSigner: ethers.ZeroAddress,
        triggerOracle: ethers.ZeroAddress,
        periodSeconds: 0,
        periodLimit: 0,
        allowedDaysMask: 0,
        startMinute: 0,
        endMinute: 0,
        utcOffsetMinutes: 0,
      })
    ).to.be.reverted;
  });
});
