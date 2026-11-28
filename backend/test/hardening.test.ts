/**
 * Backend Hardening Tests:
 * - SQL-injection style inputs safely handled via parameterized SQL
 * - Revocation-race latency check (revoke -> immediate verify returns REVOKED)
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { Wallet, keccak256, toUtf8Bytes, ZeroAddress, ZeroHash } from "ethers";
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

let instance: AppInstance;
let app: import("express").Express;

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
    encryptionKey:
      "0101010101010101010101010101010101010101010101010101010101010101",
    jwtSecret: "hardening-test-jwt-secret-32-bytes!",
    dbPath: ":memory:",
    pollIntervalMs: 300,
  });
  app = instance.app;
  await instance.indexer.syncOnce();
}, 20_000);

afterAll(() => {
  instance?.indexer.stop();
  instance?.db.close();
});

describe("Security Hardening & Revocation Race", () => {
  it("safely rejects or neutralizes SQL-injection style query params", async () => {
    const r1 = await request(app).get(
      "/api/delegations?grantor=' OR 1=1 --"
    );
    expect(r1.status).toBe(400);

    const r2 = await request(app).get(
      "/api/activity?delegationId=1; DROP TABLE delegations_cache;--"
    );
    expect(r2.status).toBe(400);

    // Verify table still exists
    const stats = await request(app).get("/api/stats").expect(200);
    expect(stats.body.totalDelegations).toBeGreaterThanOrEqual(0);
  });

  it("enforces immediate REVOKED after revokeWithSig (revocation-race latency)", async () => {
    const grantor = new Wallet(DEPLOYER.privateKey, getProvider());
    const delegate = Wallet.createRandom();
    const blk = await getProvider().getBlock("latest");
    const now = blk ? blk.timestamp : Math.floor(Date.now() / 1000);
    const details = { description: "Revocation race check" };
    const detailsHash = keccak256(toUtf8Bytes(canonicalJson(details)));

    const nonceRes = await request(app)
      .get(`/api/nonce/${grantor.address}`)
      .expect(200);
    const domain = {
      name: "DelegationRegistry",
      version: "1",
      chainId,
      verifyingContract: contractAddress,
    };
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
    const params = {
      delegate: delegate.address,
      scopeId: scopeId("COLLECT_PARCEL"),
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
    const sig = await grantor.signTypedData(domain, CREATE_TYPES, {
      params,
      grantor: grantor.address,
      nonce: nonceRes.body.nonce,
      deadline: now + 300,
    });
    const created = await request(app)
      .post("/api/relay/create")
      .send({
        params,
        grantor: grantor.address,
        deadline: now + 300,
        signature: sig,
        details,
      })
      .expect(201);
    const id = created.body.delegationId;

    // Issue + sign challenge BEFORE revoking
    const ch = await request(app)
      .post("/api/challenge")
      .send({
        delegationId: id,
        scopeId: scopeId("COLLECT_PARCEL"),
        amount: 0,
        verifierLabel: "Race Kiosk",
      })
      .expect(201);
    const ft = Object.fromEntries(
      Object.entries(ch.body.typedData.types as Record<string, unknown>).filter(
        ([k]) => k !== "EIP712Domain"
      )
    );
    const chSig = await delegate.signTypedData(
      ch.body.typedData.domain,
      ft as Parameters<Wallet["signTypedData"]>[1],
      ch.body.typedData.message
    );
    await request(app)
      .post(`/api/challenge/${ch.body.challengeId}/respond`)
      .send({ signature: chSig })
      .expect(200);

    // Revoke and immediately verify
    const rNonce = await request(app)
      .get(`/api/nonce/${grantor.address}`)
      .expect(200);
    const rSig = await grantor.signTypedData(
      domain,
      {
        RevokeDelegation: [
          { name: "id", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      { id, nonce: rNonce.body.nonce, deadline: now + 300 }
    );
    const t0 = Date.now();
    await request(app)
      .post("/api/relay/revoke")
      .send({ delegationId: id, deadline: now + 300, signature: rSig })
      .expect(200);
    const ver = await request(app)
      .post("/api/verify")
      .send({ challengeId: ch.body.challengeId })
      .expect(200);
    const latencyMs = Date.now() - t0;

    expect(ver.body.valid).toBe(false);
    expect(ver.body.reasonCode).toBe(2); // REVOKED
    expect(latencyMs).toBeLessThan(5000);
  });
});
