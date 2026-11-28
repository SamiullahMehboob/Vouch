"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { ZeroAddress, ZeroHash } from "ethers";
import {
  AlertTriangle,
  CheckCircle2,
  GitFork,
  ShieldCheck,
} from "lucide-react";
import { apiFetch, DelegationItem } from "../../lib/api";
import { shortAddr } from "../../lib/config";
import {
  buildChallengeTypedDataFromApi,
  buildCreateDelegationTypedData,
  hashDetails,
  normalizeDelegationParams,
} from "../../lib/eip712";
import { useI18n } from "../../lib/i18n-context";
import { validateSubDelegationSubset } from "../../lib/validation";
import { useWallet } from "../../lib/wallet";
import { EmptyState } from "../../components/EmptyState";
import { QrScannerBox } from "../../components/QrScannerBox";
import { StatusBadge } from "../../components/StatusBadge";

interface ChallengeDetails {
  challengeId: string;
  delegationId: number;
  verifier: string;
  scopeId: string;
  amount: string;
  refHash: string;
  verifierLabel: string;
  expiresAt: number;
  status: string;
  typedData?: {
    domain: { name: string; version: string; chainId: number; verifyingContract: string };
    types: Record<string, { name: string; type: string }[]>;
    primaryType: string;
    message: Record<string, unknown>;
  };
}

export default function DelegatePage() {
  const { lang } = useI18n();
  const {
    address,
    backendConfig,
    signTypedData,
    enableDemoMode,
  } = useWallet();

  const [delegations, setDelegations] = useState<DelegationItem[]>([]);
  const [loading, setLoading] = useState(false);

  // "Prove it's me" Challenge response state
  const [loadedChallenge, setLoadedChallenge] = useState<ChallengeDetails | null>(
    null
  );
  const [challengeMsg, setChallengeMsg] = useState<string | null>(null);
  const [challengeErr, setChallengeErr] = useState<string | null>(null);
  const [signingChallenge, setSigningChallenge] = useState(false);

  // Sub-delegation modal
  const [subParent, setSubParent] = useState<DelegationItem | null>(null);
  const [subDelegate, setSubDelegate] = useState("");
  const [subLimitPerUse, setSubLimitPerUse] = useState("0");
  const [subTotalLimit, setSubTotalLimit] = useState("0");
  const [subMaxUses, setSubMaxUses] = useState("1");
  const [subHours, setSubHours] = useState("12");
  const [subErr, setSubErr] = useState<string | null>(null);
  const [subDone, setSubDone] = useState<string | null>(null);

  const loadReceived = useCallback(async () => {
    if (!address) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ delegations: DelegationItem[] }>(
        `/api/delegations?delegate=${address}`
      );
      setDelegations(res.delegations);
    } catch {
      // keep state
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void loadReceived();
  }, [loadReceived]);

  const handleLoadChallenge = async (raw: string) => {
    setChallengeErr(null);
    setChallengeMsg(null);
    try {
      let parsedId = raw.trim();
      let preTypedData: ChallengeDetails["typedData"] | undefined;
      if (parsedId.startsWith("{")) {
        const obj = JSON.parse(parsedId) as {
          challengeId?: string;
          typedData?: ChallengeDetails["typedData"];
        };
        if (obj.challengeId) parsedId = obj.challengeId;
        if (obj.typedData) preTypedData = obj.typedData;
      }
      const ch = await apiFetch<ChallengeDetails>(`/api/challenge/${parsedId}`);
      setLoadedChallenge({ ...ch, typedData: preTypedData });
    } catch (err) {
      setChallengeErr(
        err instanceof Error ? err.message : "Could not load challenge"
      );
    }
  };

  const handleSignChallenge = async () => {
    if (!loadedChallenge || !backendConfig) return;
    setSigningChallenge(true);
    setChallengeErr(null);
    setChallengeMsg(null);
    try {
      const chCfg = (
        backendConfig as unknown as {
          challengeEip712?: {
            domain: { name: string; version: string };
            primaryType: string;
            types: Record<string, { name: string; type: string }[]>;
          };
        }
      ).challengeEip712;

      const rawTyped =
        loadedChallenge.typedData ??
        ({
          domain: {
            name: chCfg?.domain.name ?? "DelegationLedgerChallenge",
            version: chCfg?.domain.version ?? "1",
            chainId: backendConfig.chainId,
            verifyingContract: backendConfig.address,
          },
          types: chCfg?.types ?? {
            Challenge: [
              { name: "delegationId", type: "uint256" },
              { name: "nonce", type: "bytes32" },
              { name: "verifier", type: "address" },
              { name: "scopeId", type: "bytes32" },
              { name: "amount", type: "uint256" },
              { name: "refHash", type: "bytes32" },
              { name: "expiresAt", type: "uint64" },
            ],
          },
          primaryType: chCfg?.primaryType ?? "Challenge",
          message: {
            delegationId: String(loadedChallenge.delegationId),
            nonce: (loadedChallenge as unknown as { nonce?: string }).nonce ?? ZeroHash,
            verifier: loadedChallenge.verifier,
            scopeId: loadedChallenge.scopeId,
            amount: loadedChallenge.amount,
            refHash: loadedChallenge.refHash,
            expiresAt: String(loadedChallenge.expiresAt),
          },
        } satisfies NonNullable<ChallengeDetails["typedData"]>);

      const typed = buildChallengeTypedDataFromApi(rawTyped);
      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );
      await apiFetch(`/api/challenge/${loadedChallenge.challengeId}/respond`, {
        method: "POST",
        body: { signature },
      });
      setChallengeMsg("Challenge signed! Verifier screen will update immediately.");
      setLoadedChallenge({ ...loadedChallenge, status: "RESPONDED" });
    } catch (err) {
      setChallengeErr(
        err instanceof Error ? err.message : "Failed to sign challenge"
      );
    } finally {
      setSigningChallenge(false);
    }
  };

  const handleSubDelegate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subParent || !address || !backendConfig) return;
    setSubErr(null);
    setSubDone(null);

    const nowSec = Math.floor(Date.now() / 1000);
    const childValidUntil = Math.min(
      subParent.validUntil,
      nowSec + Math.max(1, Number(subHours || "12")) * 3600
    );

    const errs = validateSubDelegationSubset(subParent, {
      delegate: subDelegate,
      validUntil: childValidUntil,
      limitPerUse: subLimitPerUse,
      totalLimit: subTotalLimit,
      maxUses: Number(subMaxUses || "1"),
    });
    const firstErr = Object.values(errs)[0];
    if (firstErr) {
      setSubErr(firstErr);
      return;
    }

    try {
      const details = {
        description: `Sub-delegation of #${subParent.id}`,
        references: [],
        notes: "",
      };
      const detailsHash = hashDetails(details);
      const { nonce } = await apiFetch<{ nonce: string }>(
        `/api/nonce/${address}`
      );
      const deadline = nowSec + 600;
      const params = normalizeDelegationParams({
        delegate: subDelegate.trim(),
        scopeId: subParent.scopeId,
        parentId: subParent.id,
        validFrom: 0,
        validUntil: childValidUntil,
        maxUses: Number(subMaxUses || "1"),
        limitPerUse: subLimitPerUse,
        totalLimit: subTotalLimit,
        detailsHash,
        canSubDelegate: false,
        allowlistRoot: subParent.rules.allowlistRoot,
        coSigner: ZeroAddress,
        triggerOracle: ZeroAddress,
        periodSeconds: 0,
        periodLimit: "0",
        allowedDaysMask: 0,
        startMinute: 0,
        endMinute: 0,
        utcOffsetMinutes: 0,
      });
      const typed = buildCreateDelegationTypedData({
        chainId: backendConfig.chainId,
        contractAddress: backendConfig.address,
        params,
        grantor: address,
        nonce,
        deadline,
      });
      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );
      const created = await apiFetch<{ delegationId: number }>(
        "/api/relay/create",
        {
          method: "POST",
          body: {
            params,
            grantor: address,
            deadline,
            signature,
            details,
          },
        }
      );
      setSubDone(`Sub-delegation #${created.delegationId} created!`);
      await loadReceived();
    } catch (err) {
      setSubErr(err instanceof Error ? err.message : "Sub-delegation failed");
    }
  };

  const nowSec = Math.floor(Date.now() / 1000);

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-ink">
            Delegate Wallet
          </h1>
          <p className="mt-1 text-sm text-muted">
            Present your delegation QR, respond to live verifier challenges ("Prove it&apos;s me"), or create narrower sub-delegations.
          </p>
        </div>

        {!address && (
          <button
            type="button"
            onClick={() => void enableDemoMode("ali")}
            className="min-h-[42px] rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Start as Ali (Demo Delegate)
          </button>
        )}
      </div>

      {/* Prove It's Me Section */}
      <section className="rounded-3xl border border-borderc bg-surface p-6">
        <div className="flex items-center gap-2 font-serif text-xl font-bold text-ink">
          <ShieldCheck className="h-5 w-5 text-teal-700" />
          Prove It&apos;s Me — Respond to Verifier Challenge
        </div>
        <p className="mt-1 text-sm text-muted">
          Scan the verifier&apos;s live challenge QR or paste the Challenge JSON / ID to review and sign exactly what is being requested.
        </p>

        <div className="mt-4">
          <QrScannerBox
            label="Verifier Challenge QR / Payload"
            placeholder='Paste challenge JSON or challengeId...'
            inputTestId="delegate-challenge-input"
            submitTestId="delegate-challenge-load"
            onResult={(val) => void handleLoadChallenge(val)}
          />
        </div>

        {challengeErr && (
          <p className="mt-3 text-sm font-medium text-rose-700 dark:text-rose-300">
            {challengeErr}
          </p>
        )}
        {challengeMsg && (
          <div
            data-testid="challenge-responded-msg"
            className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4" />
            {challengeMsg}
          </div>
        )}

        {loadedChallenge && (
          <div className="mt-4 rounded-2xl border border-teal-300 bg-teal-50/50 p-4 dark:border-teal-800 dark:bg-teal-950/20">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
              Review Exact Request Before Signing
            </div>
            <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">Verifier</dt>
                <dd className="font-semibold text-ink">{loadedChallenge.verifierLabel}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Delegation ID</dt>
                <dd className="font-mono font-semibold text-ink">#{loadedChallenge.delegationId}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Requested Amount</dt>
                <dd className="font-mono font-semibold text-ink">{loadedChallenge.amount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Reference Hash</dt>
                <dd className="font-mono text-xs text-ink">{shortAddr(loadedChallenge.refHash)}</dd>
              </div>
            </dl>
            <button
              type="button"
              disabled={signingChallenge || loadedChallenge.status === "RESPONDED"}
              data-testid="delegate-sign-challenge-btn"
              onClick={() => void handleSignChallenge()}
              className="mt-4 min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {signingChallenge
                ? "Signing EIP-712 Challenge..."
                : loadedChallenge.status === "RESPONDED"
                  ? "Already Signed"
                  : "Sign Challenge & Prove It's Me"}
            </button>
          </div>
        )}
      </section>

      {/* Received Delegations */}
      <section className="space-y-4">
        <h2 className="font-serif text-2xl font-bold text-ink">
          Delegations Assigned to Me ({delegations.length})
        </h2>

        {loading ? (
          <div className="rounded-2xl border border-borderc bg-surface p-8 text-center text-sm text-muted">
            Loading...
          </div>
        ) : delegations.length === 0 ? (
          <EmptyState
            title="No delegations received yet"
            description="When someone delegates authority to your wallet, your pass and QR code will appear here."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {delegations.map((d) => {
              const expiringSoon =
                d.status === 3 &&
                d.validUntil - nowSec > 0 &&
                d.validUntil - nowSec < 86400;
              const qrPayload = JSON.stringify({
                delegationId: d.id,
                delegate: d.delegate,
                contract: backendConfig?.address ?? "",
                chainId: backendConfig?.chainId ?? 31337,
              });

              return (
                <div
                  key={d.id}
                  data-testid={`delegate-card-${d.id}`}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-borderc bg-surface p-5"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-ink">
                          #{d.id}
                        </span>
                        <span className="rounded-lg bg-elevated px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                          {d.scopeName}
                        </span>
                        <StatusBadge status={d.status} />
                      </div>
                      <p className="text-sm text-ink">
                        {lang === "ur" ? d.summary.ur : d.summary.en}
                      </p>
                      {expiringSoon && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Expiring within 24 hours
                        </div>
                      )}
                    </div>

                    <div
                      className="shrink-0 rounded-xl border border-borderc bg-white p-2"
                      data-testid={`delegate-qr-${d.id}`}
                    >
                      <QRCodeSVG value={qrPayload} size={96} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borderc pt-3 text-xs">
                    <span className="font-mono text-muted">
                      From: {shortAddr(d.grantor)}
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/graph/${d.id}`}
                        className="rounded-lg border border-borderc bg-elevated px-2.5 py-1 font-semibold text-ink"
                      >
                        Graph
                      </Link>
                      {d.canSubDelegate && d.status === 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSubParent(d);
                            setSubLimitPerUse(d.limitPerUse);
                            setSubTotalLimit(
                              (BigInt(d.totalLimit) - BigInt(d.usedTotal)).toString()
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 font-semibold text-white"
                        >
                          <GitFork className="h-3.5 w-3.5" />
                          Sub-delegate
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Sub-delegate Modal */}
      {subParent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubDelegate}
            className="w-full max-w-md space-y-3 rounded-3xl border border-borderc bg-surface p-6 shadow-2xl"
          >
            <h3 className="font-serif text-xl font-bold text-ink">
              Sub-Delegate from #{subParent.id} (Subset Only)
            </h3>
            <p className="text-xs text-muted">
              Child rules cannot exceed parent&apos;s remaining limits or expiry.
            </p>
            <input
              type="text"
              required
              value={subDelegate}
              onChange={(e) => setSubDelegate(e.target.value)}
              placeholder="Sub-delegate address (0x...)"
              className="min-h-[42px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-xs text-ink"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={subLimitPerUse}
                onChange={(e) => setSubLimitPerUse(e.target.value)}
                placeholder="Limit per use"
                className="min-h-[42px] rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
              />
              <input
                type="number"
                value={subTotalLimit}
                onChange={(e) => setSubTotalLimit(e.target.value)}
                placeholder="Total limit"
                className="min-h-[42px] rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={subMaxUses}
                onChange={(e) => setSubMaxUses(e.target.value)}
                placeholder="Max uses"
                className="min-h-[42px] rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
              />
              <input
                type="number"
                value={subHours}
                onChange={(e) => setSubHours(e.target.value)}
                placeholder="Hours"
                className="min-h-[42px] rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
              />
            </div>
            {subErr && <p className="text-xs text-rose-600">{subErr}</p>}
            {subDone && <p className="text-xs text-emerald-700">{subDone}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubParent(null)}
                className="min-h-[40px] rounded-xl border border-borderc px-4 text-sm"
              >
                Close
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white"
              >
                Create Sub-Delegation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
