"use client";

import React, { useMemo, useState } from "react";
import { Wallet, ZeroAddress } from "ethers";
import { buildAllowlistTree } from "@dl/shared";
import { DelegationLedgerClient, scopeIdFromName } from "@dl/sdk";
import { Bot, Play, ShieldOff } from "lucide-react";
import { API_BASE_URL } from "../../../lib/config";
import {
  buildChallengeTypedDataFromApi,
  buildCreateDelegationTypedData,
  buildRevokeDelegationTypedData,
  hashDetails,
  normalizeDelegationParams,
} from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";
import { MockAdapterShell } from "../../../components/MockAdapterShell";

interface TranscriptLine {
  step: string;
  outcome: "ok" | "denied" | "info";
  detail: string;
}

export default function AiAgentAdapterPage() {
  const { backendConfig } = useWallet();
  const sdk = useMemo(
    () => new DelegationLedgerClient({ baseUrl: API_BASE_URL }),
    []
  );

  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [running, setRunning] = useState(false);

  const pushLine = (line: TranscriptLine) =>
    setLines((prev) => [...prev, line]);

  const runSimulation = async () => {
    if (!backendConfig?.address) {
      pushLine({
        step: "Setup",
        outcome: "denied",
        detail: "Backend config not loaded — start local chain + backend first.",
      });
      return;
    }

    setRunning(true);
    setLines([]);

    try {
      // Throwaway in-memory wallets (never saved)
      const user = Wallet.createRandom();
      const agent = Wallet.createRandom();
      const vendors = ["VENDOR:CLOUD-HOST", "VENDOR:OFFICE-SUPPLY"];
      const tree = buildAllowlistTree(vendors);
      const details = {
        description: "AI Agent Monthly Purchase Budget",
        references: vendors,
        notes: "Browser sandbox demo",
      };
      const detailsHash = hashDetails(details);
      const scopeId = scopeIdFromName("AI_AGENT_PURCHASE");

      pushLine({
        step: "1. Throwaway Keys",
        outcome: "info",
        detail: `User=${user.address.slice(0, 10)}… | AI Agent=${agent.address.slice(0, 10)}… (in-memory only)`,
      });

      const nonceRes = await fetch(`${API_BASE_URL}/api/nonce/${user.address}`);
      const { nonce } = (await nonceRes.json()) as { nonce: string };
      const now = Math.floor(Date.now() / 1000);
      const params = normalizeDelegationParams({
        delegate: agent.address,
        scopeId,
        validUntil: now + 3600,
        limitPerUse: "100",
        totalLimit: "250",
        detailsHash,
        allowlistRoot: tree.root,
        coSigner: ZeroAddress,
        triggerOracle: ZeroAddress,
      });
      const typedCreate = buildCreateDelegationTypedData({
        chainId: backendConfig.chainId,
        contractAddress: backendConfig.address,
        params,
        grantor: user.address,
        nonce,
        deadline: now + 300,
      });
      const sigCreate = await user.signTypedData(
        typedCreate.domain,
        typedCreate.types,
        typedCreate.message
      );
      const createRes = await fetch(`${API_BASE_URL}/api/relay/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          params,
          grantor: user.address,
          deadline: now + 300,
          signature: sigCreate,
          details,
          allowlistRefs: vendors,
        }),
      });
      const { delegationId } = (await createRes.json()) as { delegationId: number };
      pushLine({
        step: "2. Delegation Granted",
        outcome: "ok",
        detail: `Created #${delegationId} (limitPerUse=100, totalLimit=250, allowlist=${vendors.join(", ")})`,
      });

      const attemptOrder = async (
        label: string,
        vendor: string,
        amount: string
      ) => {
        const ch = await sdk.createChallenge({
          delegationId,
          scopeId,
          amount,
          reference: vendor,
          verifierLabel: `Mock Vendor (${vendor})`,
        });
        const typedCh = buildChallengeTypedDataFromApi(
          ch.typedData as Parameters<typeof buildChallengeTypedDataFromApi>[0]
        );
        const sigCh = await agent.signTypedData(
          typedCh.domain,
          typedCh.types,
          typedCh.message
        );
        await fetch(`${API_BASE_URL}/api/challenge/${ch.challengeId}/respond`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ signature: sigCh }),
        });
        const ver = await sdk.verify(ch.challengeId);
        if (ver.valid) {
          const rec = await sdk.recordUse(ch.challengeId, vendor);
          pushLine({
            step: label,
            outcome: "ok",
            detail: `ALLOWED — ${vendor} amount=${amount} (tx=${rec.txHash.slice(0, 10)}…)`,
          });
        } else {
          try {
            await sdk.recordUse(ch.challengeId, `${vendor}-DENIED`);
          } catch {
            // logged Denied on-chain
          }
          pushLine({
            step: label,
            outcome: "denied",
            detail: `REJECTED — ${vendor} amount=${amount} -> ${ver.reasonText} (${ver.reasonCode})`,
          });
        }
      };

      await attemptOrder("3. Approved Order", "VENDOR:CLOUD-HOST", "75");
      await attemptOrder("4. Over-Limit Order", "VENDOR:OFFICE-SUPPLY", "150");
      await attemptOrder("5. Unapproved Vendor", "VENDOR:UNKNOWN-SHOP", "25");

      // Revoke
      const rNonceRes = await fetch(`${API_BASE_URL}/api/nonce/${user.address}`);
      const { nonce: rNonce } = (await rNonceRes.json()) as { nonce: string };
      const typedRev = buildRevokeDelegationTypedData({
        chainId: backendConfig.chainId,
        contractAddress: backendConfig.address,
        id: delegationId,
        nonce: rNonce,
        deadline: now + 300,
      });
      const sigRev = await user.signTypedData(
        typedRev.domain,
        typedRev.types,
        typedRev.message
      );
      await fetch(`${API_BASE_URL}/api/relay/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delegationId,
          deadline: now + 300,
          signature: sigRev,
        }),
      });
      pushLine({
        step: "6. Instant Revocation",
        outcome: "info",
        detail: `User revoked delegation #${delegationId} on-chain.`,
      });

      await attemptOrder("7. Post-Revoke Order", "VENDOR:CLOUD-HOST", "20");
    } catch (e) {
      pushLine({
        step: "Error",
        outcome: "denied",
        detail: e instanceof Error ? e.message : "Simulation failed",
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <MockAdapterShell
      industry="AI Agent (Mock Vendor)"
      title="AI-Agent Bounded Purchase Demo"
      subtitle="Generates an in-memory AI agent wallet, runs approved/over-limit/unapproved-vendor orders via @dl/sdk, then stops the agent immediately upon revocation."
    >
      <div className="space-y-4 rounded-3xl border border-borderc bg-surface p-6">
        <button
          type="button"
          disabled={running}
          onClick={() => void runSimulation()}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Play className="h-4 w-4" />
          {running ? "Running Agent Scenario..." : "Run AI-Agent Purchase Scenario"}
        </button>

        {lines.length > 0 && (
          <ul className="space-y-2 pt-2">
            {lines.map((l, idx) => (
              <li
                key={idx}
                className={`flex items-start gap-2.5 rounded-2xl border p-3 text-xs ${
                  l.outcome === "ok"
                    ? "border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                    : l.outcome === "denied"
                      ? "border-rose-300 bg-rose-50/70 text-rose-950 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200"
                      : "border-borderc bg-elevated text-ink"
                }`}
              >
                {l.outcome === "denied" ? (
                  <ShieldOff className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <Bot className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <div className="font-bold">{l.step}</div>
                  <div className="mt-0.5 font-mono">{l.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </MockAdapterShell>
  );
}
