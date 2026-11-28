#!/usr/bin/env tsx
/**
 * e2e-local.ts — Full Parcel Pickup Scenario (3 Throwaway Wallets)
 * ================================================================
 * Generates 3 ephemeral wallets IN MEMORY (Grantor, Delegate, Verifier — never saved).
 * If E2E_BASE_URL is not already running, self-bootstraps an ephemeral local Hardhat
 * node, deploys DelegationRegistry + seed scopes, grants VERIFIER_ROLE to the
 * throwaway Verifier wallet, and starts the Express backend in-process.
 *
 * Usage: npm run e2e:local
 */

import * as child_process from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as path from "path";
import {
  Contract,
  ContractFactory,
  HDNodeWallet,
  InterfaceAbi,
  JsonRpcProvider,
  keccak256,
  toUtf8Bytes,
  Wallet,
  ZeroAddress,
  ZeroHash,
} from "ethers";
import { buildAllowlistTree, SEED_SCOPES } from "@dl/shared";
import { canonicalJson } from "../src/utils/crypto";
import { createApp, AppInstance } from "../src/index";

type AnyWallet = Wallet | HDNodeWallet;

// Standard Hardhat local node account #0 (publicly known deterministic local-only dev account)
const LOCAL_DEV_ACCOUNT_0_PK =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

let pass = 0;
let fail = 0;

function ok(label: string, detail?: string): void {
  console.log(`  ✅ ${label}${detail ? " — " + detail : ""}`);
  pass++;
}
function ko(label: string, err?: unknown): void {
  console.error(`  ❌ ${label}${err ? ": " + String(err) : ""}`);
  fail++;
}

async function waitForRpc(url: string, retries = 40): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_chainId",
          params: [],
        }),
      });
      if (r.ok) return;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Local Hardhat node failed to start");
}

function scopeId(name: string): string {
  return keccak256(toUtf8Bytes(name));
}

async function main(): Promise<void> {
  console.log("\n══════════════════════════════════════════════════════");
  console.log("   Delegation Ledger — E2E Parcel Scenario");
  console.log("══════════════════════════════════════════════════════\n");

  let hhProc: child_process.ChildProcess | null = null;
  let server: http.Server | null = null;
  let appInstance: AppInstance | null = null;

  // 3 ephemeral throwaway wallets in memory (never written to disk)
  const grantorRaw = Wallet.createRandom();
  const delegateRaw = Wallet.createRandom();
  const verifierRaw = Wallet.createRandom();

  let baseUrl = process.env["E2E_BASE_URL"] ?? "http://127.0.0.1:3001";
  let rpcUrl = process.env["RPC_URL"] ?? "http://127.0.0.1:8545";
  let deployerPk = process.env["RELAYER_PRIVATE_KEY"] || LOCAL_DEV_ACCOUNT_0_PK;

  // Check if an external server is already running
  let externalUp = false;
  try {
    const r = await fetch(`${baseUrl}/api/health`);
    if (r.ok) externalUp = true;
  } catch {
    externalUp = false;
  }

  try {
    if (!externalUp) {
      console.log("Bootstrapping ephemeral local Hardhat node + Backend API...");
      const rootDir = path.resolve(__dirname, "../..");
      const contractsDir = path.join(rootDir, "contracts");
      const e2eRpcPort = 8547;
      rpcUrl = `http://127.0.0.1:${e2eRpcPort}`;

      hhProc = child_process.spawn(
        "npx",
        ["hardhat", "node", "--port", String(e2eRpcPort)],
        {
          cwd: contractsDir,
          env: {
            ...process.env,
            XDG_CONFIG_HOME: "/tmp/hh-cfg-e2e",
            XDG_DATA_HOME: "/tmp/hh-data-e2e",
          },
          stdio: ["ignore", "pipe", "pipe"],
        }
      );
      await waitForRpc(rpcUrl);

      const bootProvider = new JsonRpcProvider(rpcUrl, 31337, {
        staticNetwork: true,
        batchMaxCount: 1,
        cacheTimeout: -1,
      });
      const deployer = new Wallet(deployerPk, bootProvider);

      // Fund throwaway verifier wallet from Hardhat account #0 so it can submit recordUse/logDenied
      await (
        await deployer.sendTransaction({
          to: verifierRaw.address,
          value: BigInt("1000000000000000000"),
        })
      ).wait();

      const artifactPath = path.join(
        contractsDir,
        "artifacts/contracts/DelegationRegistry.sol/DelegationRegistry.json"
      );
      const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8")) as {
        abi: InterfaceAbi;
        bytecode: string;
      };
      const factory = new ContractFactory(
        artifact.abi,
        artifact.bytecode,
        deployer
      );
      const contract = await factory.deploy();
      await contract.waitForDeployment();
      const contractAddress = await contract.getAddress();
      const deployReceipt = await contract.deploymentTransaction()?.wait();
      const deployBlock = deployReceipt?.blockNumber ?? 1;

      for (const s of SEED_SCOPES) {
        await (
          await (contract as Contract).registerScope(
            s.name,
            s.requiresLimit,
            s.oneTimeUse,
            s.allowSubDelegation
          )
        ).wait();
      }

      const verifierRole = keccak256(toUtf8Bytes("VERIFIER_ROLE"));
      await (
        await (contract as Contract).grantRole(verifierRole, verifierRaw.address)
      ).wait();

      appInstance = createApp({
        port: 0,
        rpcUrl,
        chainId: 31337,
        networkName: "localhost",
        contractAddress,
        deployBlock,
        relayerPrivateKey: deployerPk,
        verifierPrivateKey: verifierRaw.privateKey,
        oraclePrivateKey: deployerPk,
        encryptionKey: crypto.randomBytes(32).toString("hex"),
        jwtSecret: crypto.randomBytes(32).toString("hex"),
        dbPath: ":memory:",
        demoFunding: true,
        demoFundAmount: "0.05",
        pollIntervalMs: 400,
      });
      await appInstance.indexer.syncOnce();
      appInstance.indexer.start();

      server = await new Promise<http.Server>((resolve) => {
        const srv = appInstance!.app.listen(0, "127.0.0.1", () => resolve(srv));
      });
      const addrInfo = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addrInfo.port}`;
    }

    async function api<T>(
      method: "GET" | "POST",
      urlPath: string,
      body?: unknown,
      token?: string
    ): Promise<{ status: number; body: T }> {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(baseUrl + urlPath, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const parsed = (await res.json().catch(() => ({}))) as T;
      return { status: res.status, body: parsed };
    }

    async function loginAs(wallet: AnyWallet): Promise<string> {
      const { body: n } = await api<{ message: string }>(
        "POST",
        "/api/auth/nonce",
        { address: wallet.address }
      );
      const sig = await wallet.signMessage(n.message);
      const { body: l } = await api<{ token: string }>(
        "POST",
        "/api/auth/login",
        { address: wallet.address, signature: sig }
      );
      if (!l.token) throw new Error("Login failed: " + JSON.stringify(l));
      return l.token;
    }

    // ── Phase 0: Health check ───────────────────────────────────────────────
    console.log("Phase 0 — Health check");
    const { status: hs, body: hb } = await api<{
      status: string;
      chainId: number;
      contractAddress: string;
    }>("GET", "/api/health");
    if (hs !== 200 || hb.status !== "ok") {
      ko("Health", `Got ${hs}`);
      process.exitCode = 1;
      return;
    }
    ok("Health", `chain=${hb.chainId} contract=${hb.contractAddress}`);

    const chainId = hb.chainId;
    const contractAddress = hb.contractAddress;

    // ── Phase 1: Connect 3 throwaway wallets ────────────────────────────────
    console.log("\nPhase 1 — Ephemeral throwaway wallets (in memory only)");
    const provider = new JsonRpcProvider(rpcUrl, chainId, {
      staticNetwork: true,
      batchMaxCount: 1,
      cacheTimeout: -1,
    });
    const deployer = new Wallet(deployerPk, provider);
    const grantor = grantorRaw.connect(provider);
    const delegate = delegateRaw.connect(provider);
    ok(
      "3 throwaway wallets generated",
      `grantor=${grantor.address.slice(0, 10)}… delegate=${delegate.address.slice(0, 10)}… verifier=${verifierRaw.address.slice(0, 10)}…`
    );

    // ── Phase 2: Register demo personas & fund ──────────────────────────────
    console.log("\nPhase 2 — Register demo personas and fund via /api/demo/fund");
    const adminToken = await loginAs(deployer);
    ok("Admin JWT issued");

    for (const { w, label } of [
      { w: grantor, label: "Ayesha (Grantor)" },
      { w: delegate, label: "Bilal (Delegate Courier)" },
    ]) {
      const { status: idStatus } = await api(
        "POST",
        "/api/identities",
        {
          address: w.address,
          displayName: label,
          verifiedBy: "NADRA-Mock",
          level: "VERIFIED",
          isDemoPersona: true,
        },
        adminToken
      );
      if (idStatus === 201) ok(`Identity badge registered for ${label}`);
      else ko(`Identity badge ${label}`, `status=${idStatus}`);

      const { status: fs } = await api("POST", "/api/demo/fund", {
        address: w.address,
      });
      if (fs === 200) ok(`Demo funded ${label}`, w.address.slice(0, 10));
      else ko(`Fund ${label}`, `status=${fs}`);
    }

    // ── Phase 3: Create COLLECT_PARCEL delegation via gasless relayer ───────
    console.log("\nPhase 3 — Gasless relay create (COLLECT_PARCEL + Merkle allowlist)");
    const allowlistRefs = ["TRACK-PK-1001", "TRACK-PK-1002"];
    const tree = buildAllowlistTree(allowlistRefs);
    const details = {
      description: "Collect electronics parcel from Gulberg Locker",
      references: allowlistRefs,
      notes: "Fragile box — show CNIC badge at counter",
    };
    const detailsHash = keccak256(toUtf8Bytes(canonicalJson(details)));

    const { body: nb } = await api<{ nonce: string }>(
      "GET",
      `/api/nonce/${grantor.address}`
    );
    const now = Math.floor(Date.now() / 1000);
    const COLLECT_PARCEL = scopeId("COLLECT_PARCEL");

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
    const domain = {
      name: "DelegationRegistry",
      version: "1",
      chainId,
      verifyingContract: contractAddress,
    };

    const params = {
      delegate: delegate.address,
      scopeId: COLLECT_PARCEL,
      parentId: 0,
      validFrom: 0,
      validUntil: now + 3600,
      maxUses: 0,
      limitPerUse: 0,
      totalLimit: 0,
      detailsHash,
      canSubDelegate: false,
      allowlistRoot: tree.root,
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
    const createSig = await grantor.signTypedData(domain, CREATE_TYPES, {
      params,
      grantor: grantor.address,
      nonce: nb.nonce,
      deadline,
    });

    const { status: cs, body: cb } = await api<{
      delegationId: number;
      txHash: string;
    }>("POST", "/api/relay/create", {
      params,
      grantor: grantor.address,
      deadline,
      signature: createSig,
      details,
      allowlistRefs,
    });
    if (cs !== 201) {
      ko("Create delegation", JSON.stringify(cb));
      process.exitCode = 1;
      return;
    }
    const delegationId = cb.delegationId;
    ok(
      "Delegation created",
      `id=${delegationId} tx=${cb.txHash.slice(0, 12)}…`
    );

    // ── Phase 4: Authenticated read of encrypted details ────────────────────
    console.log("\nPhase 4 — Grantor & Delegate authenticated read");
    const grantorToken = await loginAs(grantor);
    const delegateToken = await loginAs(delegate);
    const { status: gs, body: gb } = await api<{
      id: number;
      statusLabel: string;
      details: { description: string };
    }>("GET", `/api/delegations/${delegationId}`, undefined, delegateToken);
    if (gs === 200 && gb.details?.description === details.description) {
      ok(
        "Encrypted details decrypted for Delegate",
        `status=${gb.statusLabel}`
      );
    } else {
      ko("Fetch delegation details", JSON.stringify(gb));
    }

    // ── Phase 5: Challenge -> Respond -> Verify -> Use ──────────────────────
    console.log("\nPhase 5 — Challenge / Respond / Verify / Use");
    const refHash = keccak256(toUtf8Bytes("TRACK-PK-1001"));
    const { status: chs, body: chb } = await api<{
      challengeId: string;
      typedData: {
        domain: Record<string, unknown>;
        types: Record<string, { name: string; type: string }[]>;
        message: Record<string, unknown>;
      };
    }>("POST", "/api/challenge", {
      delegationId,
      scopeId: COLLECT_PARCEL,
      amount: 0,
      refHash,
      verifierLabel: "TCS Gulberg Desk #2",
      location: "Lahore, PK",
    });
    if (chs !== 201) {
      ko("Create challenge", JSON.stringify(chb));
      process.exitCode = 1;
      return;
    }
    ok("Challenge issued", chb.challengeId.slice(0, 12));

    const filteredTypes = Object.fromEntries(
      Object.entries(chb.typedData.types).filter(([k]) => k !== "EIP712Domain")
    );
    const challengeSig = await delegate.signTypedData(
      chb.typedData.domain as Parameters<Wallet["signTypedData"]>[0],
      filteredTypes as Parameters<Wallet["signTypedData"]>[1],
      chb.typedData.message
    );
    const { status: rs } = await api(
      "POST",
      `/api/challenge/${chb.challengeId}/respond`,
      { signature: challengeSig }
    );
    if (rs === 200) ok("Delegate signed & responded to EIP-712 challenge");
    else ko("Challenge respond", `status=${rs}`);

    const { status: vs, body: vb } = await api<{
      valid: boolean;
      reasonCode: number;
      minimalDisclosure: Record<string, unknown>;
    }>("POST", "/api/verify", { challengeId: chb.challengeId });
    if (vs === 200 && vb.valid) {
      ok("On-chain verify passed", "valid=true reasonCode=0 (OK)");
    } else {
      ko("Verify", JSON.stringify(vb));
      process.exitCode = 1;
      return;
    }

    const { status: us, body: ub } = await api<{ txHash: string }>(
      "POST",
      "/api/use",
      { challengeId: chb.challengeId, usageRef: "TRACK-PK-1001" }
    );
    if (us === 200) ok("Parcel pickup recorded on-chain", ub.txHash.slice(0, 12));
    else ko("Use", JSON.stringify(ub));

    // ── Phase 6: Status becomes CONSUMED & second pickup fails ──────────────
    console.log("\nPhase 6 — One-time delegation CONSUMED enforcement");
    const { body: afterUse } = await api<{ statusLabel: string }>(
      "GET",
      `/api/delegations/${delegationId}`,
      undefined,
      grantorToken
    );
    if (afterUse.statusLabel === "CONSUMED") {
      ok("Delegation status updated", "CONSUMED");
    } else {
      ko("Expected CONSUMED", afterUse.statusLabel);
    }

    const { body: ch2 } = await api<{
      challengeId: string;
      typedData: {
        domain: Record<string, unknown>;
        types: Record<string, { name: string; type: string }[]>;
        message: Record<string, unknown>;
      };
    }>("POST", "/api/challenge", {
      delegationId,
      scopeId: COLLECT_PARCEL,
      amount: 0,
      refHash,
      verifierLabel: "TCS Gulberg Desk #2",
    });
    const ft2 = Object.fromEntries(
      Object.entries(ch2.typedData.types).filter(([k]) => k !== "EIP712Domain")
    );
    const sig2 = await delegate.signTypedData(
      ch2.typedData.domain as Parameters<Wallet["signTypedData"]>[0],
      ft2 as Parameters<Wallet["signTypedData"]>[1],
      ch2.typedData.message
    );
    await api("POST", `/api/challenge/${ch2.challengeId}/respond`, {
      signature: sig2,
    });
    const { body: vb2 } = await api<{ valid: boolean; reasonCode: number }>(
      "POST",
      "/api/verify",
      { challengeId: ch2.challengeId }
    );
    if (!vb2.valid && vb2.reasonCode === 12) {
      ok("Replay / second pickup denied", "reasonCode=12 (CONSUMED)");
    } else {
      ko("Second pickup check", JSON.stringify(vb2));
    }

    // ── Phase 7: Scoped numeric limit + gasless revocation ──────────────────
    console.log("\nPhase 7 — Scoped limit (OVER_LIMIT) & gasless revocation (REVOKED)");
    const APPROVE_PAYMENT = scopeId("APPROVE_PAYMENT");
    const { body: nb2 } = await api<{ nonce: string }>(
      "GET",
      `/api/nonce/${grantor.address}`
    );
    const params2 = {
      ...params,
      scopeId: APPROVE_PAYMENT,
      limitPerUse: 100,
      totalLimit: 100,
      allowlistRoot: ZeroHash,
    };
    const sigCreate2 = await grantor.signTypedData(domain, CREATE_TYPES, {
      params: params2,
      grantor: grantor.address,
      nonce: nb2.nonce,
      deadline: now + 300,
    });
    const { status: cs2, body: cb2 } = await api<{ delegationId: number }>(
      "POST",
      "/api/relay/create",
      {
        params: params2,
        grantor: grantor.address,
        deadline: now + 300,
        signature: sigCreate2,
        details,
      }
    );
    if (cs2 === 201) {
      ok("Created APPROVE_PAYMENT delegation", `id=${cb2.delegationId}`);

      const { body: ch3 } = await api<{
        challengeId: string;
        typedData: {
          domain: Record<string, unknown>;
          types: Record<string, { name: string; type: string }[]>;
          message: Record<string, unknown>;
        };
      }>("POST", "/api/challenge", {
        delegationId: cb2.delegationId,
        scopeId: APPROVE_PAYMENT,
        amount: 200,
        refHash: ZeroHash,
        verifierLabel: "Vendor Counter",
      });
      const ft3 = Object.fromEntries(
        Object.entries(ch3.typedData.types).filter(([k]) => k !== "EIP712Domain")
      );
      const sig3 = await delegate.signTypedData(
        ch3.typedData.domain as Parameters<Wallet["signTypedData"]>[0],
        ft3 as Parameters<Wallet["signTypedData"]>[1],
        ch3.typedData.message
      );
      await api("POST", `/api/challenge/${ch3.challengeId}/respond`, {
        signature: sig3,
      });
      const { body: vb3 } = await api<{ valid: boolean; reasonCode: number }>(
        "POST",
        "/api/verify",
        { challengeId: ch3.challengeId }
      );
      if (!vb3.valid && vb3.reasonCode === 9) {
        ok("Over-limit request denied", "reasonCode=9 (OVER_LIMIT)");
      } else {
        ko("Over-limit check", JSON.stringify(vb3));
      }

      // Revoke via relayer
      const { body: nb3 } = await api<{ nonce: string }>(
        "GET",
        `/api/nonce/${grantor.address}`
      );
      const rSig = await grantor.signTypedData(domain, REVOKE_TYPES, {
        id: cb2.delegationId,
        nonce: nb3.nonce,
        deadline: now + 300,
      });
      const { status: rrs, body: rrb } = await api<{ txHash: string }>(
        "POST",
        "/api/relay/revoke",
        {
          delegationId: cb2.delegationId,
          deadline: now + 300,
          signature: rSig,
        }
      );
      if (rrs === 200) ok("Gasless revoke confirmed", rrb.txHash.slice(0, 12));
      else ko("Revoke", JSON.stringify(rrb));

      const { body: ch4 } = await api<{
        challengeId: string;
        typedData: {
          domain: Record<string, unknown>;
          types: Record<string, { name: string; type: string }[]>;
          message: Record<string, unknown>;
        };
      }>("POST", "/api/challenge", {
        delegationId: cb2.delegationId,
        scopeId: APPROVE_PAYMENT,
        amount: 50,
        refHash: ZeroHash,
        verifierLabel: "Vendor Counter",
      });
      const ft4 = Object.fromEntries(
        Object.entries(ch4.typedData.types).filter(([k]) => k !== "EIP712Domain")
      );
      const sig4 = await delegate.signTypedData(
        ch4.typedData.domain as Parameters<Wallet["signTypedData"]>[0],
        ft4 as Parameters<Wallet["signTypedData"]>[1],
        ch4.typedData.message
      );
      await api("POST", `/api/challenge/${ch4.challengeId}/respond`, {
        signature: sig4,
      });
      const { body: vb4 } = await api<{ valid: boolean; reasonCode: number }>(
        "POST",
        "/api/verify",
        { challengeId: ch4.challengeId }
      );
      if (!vb4.valid && vb4.reasonCode === 2) {
        ok("Post-revoke verify denied", "reasonCode=2 (REVOKED)");
      } else {
        ko("Post-revoke verify", JSON.stringify(vb4));
      }
    } else {
      ko("Create APPROVE_PAYMENT", JSON.stringify(cb2));
    }

    // ── Phase 8: Audit Export Bundle ────────────────────────────────────────
    console.log("\nPhase 8 — Audit Export Bundle");
    const { status: exs, body: exb } = await api<{ bundleHash: string }>(
      "GET",
      `/api/export/${delegationId}?format=json`,
      undefined,
      grantorToken
    );
    if (exs === 200 && exb.bundleHash) {
      ok("Audit bundle exported", `bundleHash=${exb.bundleHash.slice(0, 16)}…`);
    } else {
      ko("Export bundle", JSON.stringify(exb));
    }

    console.log("\n══════════════════════════════════════════════════════");
    console.log(`   Results: ${pass} passed, ${fail} failed`);
    console.log("══════════════════════════════════════════════════════\n");
    if (fail > 0) process.exitCode = 1;
  } finally {
    appInstance?.indexer.stop();
    if (server) {
      await new Promise<void>((r) => server!.close(() => r()));
    }
    appInstance?.db.close();
    if (hhProc) {
      hhProc.kill("SIGTERM");
      await new Promise<void>((r) => {
        hhProc!.once("exit", () => r());
        setTimeout(r, 2000);
      });
    }
  }
}

main().catch((err) => {
  console.error("E2E script crashed:", err);
  process.exit(1);
});
