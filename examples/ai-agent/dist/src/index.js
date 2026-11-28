#!/usr/bin/env tsx
"use strict";
/**
 * AI-Agent Delegation Demo
 * ========================
 * A scripted AI agent gets an ephemeral throwaway key in memory (never saved).
 * The user grants AI_AGENT_PURCHASE with a per-use limit, total limit, and
 * vendor allowlist. The agent places orders against a mock vendor API backed
 * by @dl/sdk:
 *   1. Approved order within budget & vendor allowlist -> ALLOWED + recorded
 *   2. Over-limit order -> DENIED (OVER_LIMIT)
 *   3. Unapproved vendor order -> DENIED (NOT_IN_ALLOWLIST)
 *   4. User revokes delegation -> Agent stopped immediately (REVOKED)
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const child_process = __importStar(require("child_process"));
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const ethers_1 = require("ethers");
const shared_1 = require("@dl/shared");
const sdk_1 = require("@dl/sdk");
// Standard Hardhat local node account #0 (deterministic local-only dev account)
const LOCAL_DEV_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
async function waitForRpc(url, retries = 40) {
    for (let i = 0; i < retries; i++) {
        try {
            const r = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
            });
            if (r.ok)
                return;
        }
        catch {
            /* wait */
        }
        await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error("Local RPC failed to start");
}
function canonicalJson(obj) {
    if (Array.isArray(obj))
        return JSON.stringify(obj);
    if (obj !== null && typeof obj === "object") {
        const sorted = {};
        for (const k of Object.keys(obj).sort()) {
            sorted[k] = obj[k];
        }
        return JSON.stringify(sorted);
    }
    return JSON.stringify(obj);
}
async function runOrder(opts) {
    console.log(`\n🤖 [AI AGENT] Attempting order: ${opts.label}`);
    console.log(`   Vendor: ${opts.vendor} | Amount: ${opts.amount}`);
    // Mock vendor issues challenge via @dl/sdk
    const ch = await opts.sdk.createChallenge({
        delegationId: opts.delegationId,
        scopeId: opts.scopeId,
        amount: opts.amount,
        reference: opts.vendor,
        verifierLabel: `Mock Vendor (${opts.vendor})`,
    });
    // AI agent signs EIP-712 Challenge in memory
    const typedData = ch.typedData;
    const filteredTypes = Object.fromEntries(Object.entries(typedData.types).filter(([k]) => k !== "EIP712Domain"));
    const sig = await opts.agentWallet.signTypedData(typedData.domain, filteredTypes, typedData.message);
    await fetch(`${opts.baseUrl}/api/challenge/${ch.challengeId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature: sig }),
    });
    await opts.sdk.waitForProof(ch.challengeId, { pollIntervalMs: 100 });
    const verification = await opts.sdk.verify(ch.challengeId);
    if (verification.valid) {
        const rec = await opts.sdk.recordUse(ch.challengeId, `${opts.vendor}-${Date.now()}`);
        console.log(`   ✅ ORDER APPROVED — recorded on-chain (tx=${rec.txHash.slice(0, 12)}…)`);
    }
    else {
        try {
            await opts.sdk.recordUse(ch.challengeId, `${opts.vendor}-DENIED`);
        }
        catch {
            // /api/use logs Denied on-chain and returns 400
        }
        console.log(`   ❌ ORDER REJECTED — reasonCode=${verification.reasonCode} (${verification.reasonText})`);
    }
}
async function main() {
    console.log("\n══════════════════════════════════════════════════════════");
    console.log("   Delegation Ledger — AI-Agent Purchase Demo");
    console.log("══════════════════════════════════════════════════════════");
    let hhProc = null;
    let server = null;
    let stopBackend = null;
    try {
        const rootDir = path.resolve(__dirname, "../..");
        const contractsDir = path.join(rootDir, "contracts");
        const rpcUrl = "http://127.0.0.1:8549";
        hhProc = child_process.spawn("npx", ["hardhat", "node", "--port", "8549"], {
            cwd: contractsDir,
            env: {
                ...process.env,
                XDG_CONFIG_HOME: "/tmp/hh-cfg-agent",
                XDG_DATA_HOME: "/tmp/hh-data-agent",
            },
            stdio: ["ignore", "pipe", "pipe"],
        });
        await waitForRpc(rpcUrl);
        const provider = new ethers_1.JsonRpcProvider(rpcUrl, 31337, {
            staticNetwork: true,
            batchMaxCount: 1,
            cacheTimeout: -1,
        });
        const deployer = new ethers_1.Wallet(LOCAL_DEV_PK, provider);
        const artifact = JSON.parse(fs.readFileSync(path.join(contractsDir, "artifacts/contracts/DelegationRegistry.sol/DelegationRegistry.json"), "utf8"));
        const factory = new ethers_1.ContractFactory(artifact.abi, artifact.bytecode, deployer);
        const contract = await factory.deploy();
        await contract.waitForDeployment();
        const contractAddress = await contract.getAddress();
        const receipt = await contract.deploymentTransaction()?.wait();
        const deployBlock = receipt?.blockNumber ?? 1;
        for (const s of shared_1.SEED_SCOPES) {
            await (await contract.registerScope(s.name, s.requiresLimit, s.oneTimeUse, s.allowSubDelegation)).wait();
        }
        await (await contract.grantRole((0, ethers_1.keccak256)((0, ethers_1.toUtf8Bytes)("VERIFIER_ROLE")), deployer.address)).wait();
        const { createApp } = await Promise.resolve().then(() => __importStar(require("../../../backend/src/index")));
        const backend = createApp({
            port: 0,
            rpcUrl,
            chainId: 31337,
            networkName: "localhost",
            contractAddress,
            deployBlock,
            relayerPrivateKey: LOCAL_DEV_PK,
            verifierPrivateKey: LOCAL_DEV_PK,
            oraclePrivateKey: LOCAL_DEV_PK,
            encryptionKey: crypto.randomBytes(32).toString("hex"),
            jwtSecret: crypto.randomBytes(32).toString("hex"),
            dbPath: ":memory:",
            pollIntervalMs: 300,
        });
        await backend.indexer.syncOnce();
        backend.indexer.start();
        server = await new Promise((resolve) => {
            const srv = backend.app.listen(0, "127.0.0.1", () => resolve(srv));
        });
        stopBackend = () => {
            backend.indexer.stop();
            backend.db.close();
        };
        const port = server.address().port;
        const baseUrl = `http://127.0.0.1:${port}`;
        const sdk = new sdk_1.DelegationLedgerClient({ baseUrl });
        // User & ephemeral AI Agent wallet (in memory only, never saved)
        const userWallet = ethers_1.Wallet.createRandom();
        const agentWallet = ethers_1.Wallet.createRandom();
        console.log(`\n👤 User Wallet:     ${userWallet.address}`);
        console.log(`🤖 AI Agent Wallet: ${agentWallet.address} (throwaway, in-memory)`);
        // Create AI_AGENT_PURCHASE delegation: max 100/order, 250/month, approved vendors only
        const approvedVendors = ["VENDOR:CLOUD-HOST", "VENDOR:OFFICE-SUPPLY"];
        const tree = (0, shared_1.buildAllowlistTree)(approvedVendors);
        const details = {
            description: "Monthly AI agent purchasing budget (approved vendors only)",
            notes: "Max 100 per order, 250 total",
            references: approvedVendors,
        };
        const detailsHash = (0, ethers_1.keccak256)((0, ethers_1.toUtf8Bytes)(canonicalJson(details)));
        const scopeId = (0, sdk_1.scopeIdFromName)("AI_AGENT_PURCHASE");
        const nonceRes = await fetch(`${baseUrl}/api/nonce/${userWallet.address}`);
        const { nonce } = (await nonceRes.json());
        const now = Math.floor(Date.now() / 1000);
        const params = {
            delegate: agentWallet.address,
            scopeId,
            parentId: 0,
            validFrom: 0,
            validUntil: now + 30 * 86400,
            maxUses: 0,
            limitPerUse: 100,
            totalLimit: 250,
            detailsHash,
            canSubDelegate: false,
            allowlistRoot: tree.root,
            coSigner: ethers_1.ZeroAddress,
            triggerOracle: ethers_1.ZeroAddress,
            periodSeconds: 30 * 86400,
            periodLimit: 250,
            allowedDaysMask: 0,
            startMinute: 0,
            endMinute: 0,
            utcOffsetMinutes: 0,
        };
        const domain = {
            name: "DelegationRegistry",
            version: "1",
            chainId: 31337,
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
        const deadline = now + 300;
        const createSig = await userWallet.signTypedData(domain, CREATE_TYPES, {
            params,
            grantor: userWallet.address,
            nonce,
            deadline,
        });
        const createRes = await fetch(`${baseUrl}/api/relay/create`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                params,
                grantor: userWallet.address,
                deadline,
                signature: createSig,
                details,
                allowlistRefs: approvedVendors,
            }),
        });
        const { delegationId } = (await createRes.json());
        console.log(`\n📜 Granted Delegation #${delegationId} (limitPerUse=100, totalLimit=250, allowlist=${approvedVendors.join(", ")})`);
        // 1. Valid order
        await runOrder({
            label: "Order #1 — Approved cloud compute",
            sdk,
            delegationId,
            scopeId,
            vendor: "VENDOR:CLOUD-HOST",
            amount: 75,
            agentWallet,
            baseUrl,
        });
        // 2. Over-limit order
        await runOrder({
            label: "Order #2 — Over per-use limit",
            sdk,
            delegationId,
            scopeId,
            vendor: "VENDOR:OFFICE-SUPPLY",
            amount: 150,
            agentWallet,
            baseUrl,
        });
        // 3. Unapproved vendor order
        await runOrder({
            label: "Order #3 — Unapproved vendor",
            sdk,
            delegationId,
            scopeId,
            vendor: "VENDOR:UNKNOWN-SHOP",
            amount: 25,
            agentWallet,
            baseUrl,
        });
        // 4. User revokes immediately
        console.log("\n🛑 [USER] Revoking AI agent delegation #1 via gasless relayer...");
        const rNonceRes = await fetch(`${baseUrl}/api/nonce/${userWallet.address}`);
        const { nonce: rNonce } = (await rNonceRes.json());
        const REVOKE_TYPES = {
            RevokeDelegation: [
                { name: "id", type: "uint256" },
                { name: "nonce", type: "uint256" },
                { name: "deadline", type: "uint256" },
            ],
        };
        const rSig = await userWallet.signTypedData(domain, REVOKE_TYPES, {
            id: delegationId,
            nonce: rNonce,
            deadline: now + 300,
        });
        await fetch(`${baseUrl}/api/relay/revoke`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ delegationId, deadline: now + 300, signature: rSig }),
        });
        console.log("   ✅ Revocation confirmed on-chain.");
        // 5. Agent tries another order -> stopped immediately
        await runOrder({
            label: "Order #4 — Post-revocation attempt",
            sdk,
            delegationId,
            scopeId,
            vendor: "VENDOR:CLOUD-HOST",
            amount: 20,
            agentWallet,
            baseUrl,
        });
        console.log("\n══════════════════════════════════════════════════════════");
        console.log("   AI-Agent Demo Complete (Zero saved keys, fully audited)");
        console.log("══════════════════════════════════════════════════════════\n");
    }
    finally {
        stopBackend?.();
        if (server)
            await new Promise((r) => server.close(() => r()));
        if (hhProc)
            hhProc.kill("SIGTERM");
    }
}
main().catch((err) => {
    console.error("AI-Agent demo failed:", err);
    process.exit(1);
});
