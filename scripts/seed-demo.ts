#!/usr/bin/env tsx
/**
 * seed-demo.ts
 * ============
 * Seeds sample delegations for all 5+ industry scenarios (Logistics, Banking Mock,
 * Healthcare, Smart-Home, Government Desk, AI Agent) against the configured backend.
 *
 * Usage:
 *   API_URL=http://127.0.0.1:3001 npm run seed:demo
 */

import {
  keccak256,
  toUtf8Bytes,
  Wallet,
  ZeroAddress,
  ZeroHash,
} from "ethers";
import { buildAllowlistTree, constants as sharedConstants } from "@dl/shared";

const API_URL =
  process.env["API_URL"]?.trim().replace(/\/+$/, "") ||
  "http://127.0.0.1:3001";

function canonicalJson(obj: unknown): string {
  if (Array.isArray(obj)) return JSON.stringify(obj);
  if (obj !== null && typeof obj === "object") {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(obj as Record<string, unknown>).sort()) {
      sorted[k] = (obj as Record<string, unknown>)[k];
    }
    return JSON.stringify(sorted);
  }
  return JSON.stringify(obj);
}

async function main(): Promise<void> {
  const cfgRes = await fetch(`${API_URL}/api/config`);
  if (!cfgRes.ok) {
    throw new Error(`Backend /api/config returned ${cfgRes.status}`);
  }
  const cfg = (await cfgRes.json()) as {
    chainId: number;
    address: string;
    readOnlyMode: boolean;
    scopes: { id: string; name: string }[];
  };

  if (cfg.readOnlyMode) {
    throw new Error(
      "Backend is in READ-ONLY MODE. Configure RELAYER_PRIVATE_KEY before seeding."
    );
  }

  // Deterministic in-memory demo wallets (local/demo seed only; never saved)
  const sara = Wallet.createRandom();
  const ali = Wallet.createRandom();
  const bilal = Wallet.createRandom();
  const brother = Wallet.createRandom();
  const agent = Wallet.createRandom();

  const now = Math.floor(Date.now() / 1000);
  const domain = {
    name: sharedConstants.eip712.domain.name,
    version: sharedConstants.eip712.domain.version,
    chainId: cfg.chainId,
    verifyingContract: cfg.address,
  };
  const types = {
    CreateDelegation: [...sharedConstants.eip712.types.CreateDelegation],
    DelegationParams: [...sharedConstants.eip712.types.DelegationParams],
  };

  async function relaySeed(opts: {
    label: string;
    grantor: ReturnType<typeof Wallet.createRandom>;
    delegate: ReturnType<typeof Wallet.createRandom>;
    scopeName: string;
    limitPerUse?: number;
    totalLimit?: number;
    maxUses?: number;
    allowlistRefs?: string[];
    description: string;
  }) {
    const scope = cfg.scopes.find((s) => s.name === opts.scopeName);
    if (!scope) throw new Error(`Missing scope ${opts.scopeName}`);

    const refs = opts.allowlistRefs ?? [];
    const allowlistRoot =
      refs.length > 0 ? buildAllowlistTree(refs).root : ZeroHash;
    const details = {
      description: opts.description,
      references: refs,
      notes: "Seeded by scripts/seed-demo.ts",
    };
    const detailsHash = keccak256(toUtf8Bytes(canonicalJson(details)));

    const nonceRes = await fetch(
      `${API_URL}/api/nonce/${opts.grantor.address}`
    );
    const { nonce } = (await nonceRes.json()) as { nonce: string };

    const params = {
      delegate: opts.delegate.address,
      scopeId: scope.id,
      parentId: 0,
      validFrom: 0,
      validUntil: now + 7 * 86400,
      maxUses: opts.maxUses ?? 0,
      limitPerUse: opts.limitPerUse ?? 0,
      totalLimit: opts.totalLimit ?? 0,
      detailsHash,
      canSubDelegate: false,
      allowlistRoot,
      coSigner: ZeroAddress,
      triggerOracle: ZeroAddress,
      periodSeconds: 0,
      periodLimit: 0,
      allowedDaysMask: 0,
      startMinute: 0,
      endMinute: 0,
      utcOffsetMinutes: 0,
    };
    const deadline = now + 600;
    const signature = await opts.grantor.signTypedData(domain, types, {
      params,
      grantor: opts.grantor.address,
      nonce,
      deadline,
    });

    const res = await fetch(`${API_URL}/api/relay/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        params,
        grantor: opts.grantor.address,
        deadline,
        signature,
        details,
        allowlistRefs: refs,
      }),
    });
    if (!res.ok) {
      throw new Error(`Seed failed for ${opts.label}: ${await res.text()}`);
    }
    const created = (await res.json()) as { delegationId: number; txHash: string };
    console.log(
      `  ✅ Seeded #${created.delegationId} [${opts.scopeName}] — ${opts.label}`
    );
  }

  console.log(`\nSeeding Delegation Ledger demo scenarios at ${API_URL}...\n`);
  await relaySeed({
    label: "Courier Parcel Pickup (Sara -> Ali)",
    grantor: sara,
    delegate: ali,
    scopeName: "COLLECT_PARCEL",
    maxUses: 1,
    allowlistRefs: ["TRACK-PK-1001"],
    description: "Collect DHL parcel TRACK-PK-1001 at Gulberg depot",
  });
  await relaySeed({
    label: "Corporate Payment Approval (Sara -> Ali)",
    grantor: sara,
    delegate: ali,
    scopeName: "APPROVE_PAYMENT",
    limitPerUse: 5000,
    totalLimit: 25000,
    description: "Non-financial invoice approval up to 5000/use",
  });
  await relaySeed({
    label: "Hospital Caregiver Reports (Sara -> Ali)",
    grantor: sara,
    delegate: ali,
    scopeName: "VIEW_REPORTS",
    description: "Caregiver medical report access",
  });
  await relaySeed({
    label: "Smart-Home Guest Key (Sara -> Ali)",
    grantor: sara,
    delegate: ali,
    scopeName: "GUEST_ACCESS",
    description: "Guest weekend digital door access",
  });
  await relaySeed({
    label: "Gov Desk Passport Collection (Bilal -> Brother)",
    grantor: bilal,
    delegate: brother,
    scopeName: "COLLECT_DOCUMENT",
    maxUses: 1,
    allowlistRefs: ["DOC-PASSPORT-789"],
    description: "Overseas worker passport collection authorization",
  });
  await relaySeed({
    label: "AI-Agent Purchase Budget (Sara -> AI Agent)",
    grantor: sara,
    delegate: agent,
    scopeName: "AI_AGENT_PURCHASE",
    limitPerUse: 100,
    totalLimit: 250,
    allowlistRefs: ["VENDOR:CLOUD-HOST", "VENDOR:OFFICE-SUPPLY"],
    description: "Bounded monthly AI purchasing budget",
  });
  console.log("\nDone seeding all 6 demo scenarios.\n");
}

main().catch((err) => {
  console.error("seed-demo failed:", err);
  process.exit(1);
});
