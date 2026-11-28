"use client";

import React, { useEffect, useState } from "react";
import { keccak256, toUtf8Bytes, ZeroHash } from "ethers";
import { QRCodeSVG } from "qrcode.react";
import { CheckCircle2, Clock, ShieldX } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { API_BASE_URL, shortAddr } from "../../lib/config";
import { REASON_EXPLANATIONS } from "../../lib/i18n";
import { useI18n } from "../../lib/i18n-context";
import { useWallet } from "../../lib/wallet";
import { QrScannerBox } from "../../components/QrScannerBox";

interface CreatedChallenge {
  challengeId: string;
  nonce: string;
  expiresAt: number;
  typedData: Record<string, unknown>;
}

interface VerifyResponse {
  valid: boolean;
  reasonCode: number;
  reasonText: string;
  minimalDisclosure: {
    scopeLabel: string;
    limitPerUse: string;
    validFrom: number;
    validUntil: number;
    timeWindowDescription: string;
    grantor: { displayName: string | null; verified: boolean; address: string } | null;
    delegate: { displayName: string | null; verified: boolean; address: string } | null;
  };
}

interface SessionHistoryItem {
  delegationId: number;
  scopeName: string;
  valid: boolean;
  reasonCode: number;
  loggedTxHash?: string;
  timestamp: number;
}

export default function VerifierKioskPage() {
  const { lang, t } = useI18n();
  const { backendConfig } = useWallet();

  const [delegationId, setDelegationId] = useState("");
  const [scopeName, setScopeName] = useState("COLLECT_PARCEL");
  const [amount, setAmount] = useState("0");
  const [reference, setReference] = useState("");
  const [verifierLabel, setVerifierLabel] = useState("Front Desk Kiosk #1");

  const [challenge, setChallenge] = useState<CreatedChallenge | null>(null);
  const [challengeStatus, setChallengeStatus] = useState<string>("");
  const [countdown, setCountdown] = useState<number>(0);
  const [verifyResult, setVerifyResult] = useState<VerifyResponse | null>(null);
  const [useTxHash, setUseTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<SessionHistoryItem[]>([]);

  const handleQrInput = (raw: string) => {
    setError(null);
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        const obj = JSON.parse(trimmed) as { delegationId?: number | string };
        if (obj.delegationId) {
          setDelegationId(String(obj.delegationId));
          return;
        }
      } catch {
        // fallback
      }
    }
    setDelegationId(trimmed.replace(/^#/, ""));
  };

  // Countdown timer
  useEffect(() => {
    if (!challenge) return;
    const tick = () => {
      const left = Math.max(0, challenge.expiresAt - Math.floor(Date.now() / 1000));
      setCountdown(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [challenge]);

  const runVerify = async (challengeId: string) => {
    setError(null);
    try {
      const res = await apiFetch<VerifyResponse>("/api/verify", {
        method: "POST",
        body: { challengeId },
      });
      setVerifyResult(res);
      setHistory((prev) => [
        {
          delegationId: Number(delegationId),
          scopeName: res.minimalDisclosure.scopeLabel,
          valid: res.valid,
          reasonCode: res.reasonCode,
          timestamp: Math.floor(Date.now() / 1000),
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    }
  };

  // SSE stream listening for delegate response
  useEffect(() => {
    if (!challenge) return;
    const es = new EventSource(
      `${API_BASE_URL}/api/challenge/${challenge.challengeId}/stream`
    );
    es.addEventListener("status", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { status: string };
        setChallengeStatus(data.status);
        if (data.status === "RESPONDED") {
          void runVerify(challenge.challengeId);
        }
      } catch {
        // ignore
      }
    });
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.challengeId]);

  const handleIssueChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifyResult(null);
    setUseTxHash(null);

    const idNum = Number(delegationId);
    if (!Number.isInteger(idNum) || idNum <= 0) {
      setError("Enter a valid numeric delegation ID.");
      return;
    }

    const scopeObj = backendConfig?.scopes.find((s) => s.name === scopeName);
    if (!scopeObj) {
      setError("Scopes not loaded from backend yet.");
      return;
    }

    setBusy(true);
    try {
      const refHash = reference.trim()
        ? keccak256(toUtf8Bytes(reference.trim()))
        : ZeroHash;

      const ch = await apiFetch<CreatedChallenge>("/api/challenge", {
        method: "POST",
        body: {
          delegationId: idNum,
          scopeId: scopeObj.id,
          amount: amount || "0",
          refHash,
          verifierLabel,
        },
      });
      setChallenge(ch);
      setChallengeStatus("PENDING");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to issue challenge");
    } finally {
      setBusy(false);
    }
  };

  const handleLogUse = async () => {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ success: boolean; txHash: string }>(
        "/api/use",
        {
          method: "POST",
          body: {
            challengeId: challenge.challengeId,
            usageRef: reference.trim() || `KIOSK-${Date.now()}`,
          },
        }
      );
      setUseTxHash(res.txHash);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record use");
    } finally {
      setBusy(false);
    }
  };

  const reasonMeta = verifyResult
    ? REASON_EXPLANATIONS[verifyResult.reasonCode]
    : null;

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="font-serif text-3xl font-bold text-ink">
          Verifier Kiosk
        </h1>
        <p className="mt-1 text-sm text-muted">
          Staff portal — zero crypto knowledge needed. Scan the delegate&apos;s QR, issue a live challenge, and verify in real time.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Input & Challenge Issuer */}
        <div className="space-y-4">
          <QrScannerBox
            label="Step 1: Scan Delegate QR or Enter Delegation ID"
            placeholder="Paste QR JSON or type ID (e.g. 1)"
            inputTestId="verifier-qr-input"
            submitTestId="verifier-qr-load"
            onResult={handleQrInput}
          />

          <form
            onSubmit={handleIssueChallenge}
            className="space-y-4 rounded-3xl border border-borderc bg-surface p-6"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-muted">
                  Delegation ID
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={delegationId}
                  onChange={(e) => setDelegationId(e.target.value)}
                  data-testid="verifier-delegation-id"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted">
                  Action / Scope
                </label>
                <select
                  value={scopeName}
                  onChange={(e) => setScopeName(e.target.value)}
                  data-testid="verifier-scope"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
                >
                  {(backendConfig?.scopes ?? []).map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-muted">
                  Amount (0 if N/A)
                </label>
                <input
                  type="number"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  data-testid="verifier-amount"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted">
                  Reference ID (Optional)
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="TRACK-PK-1001"
                  data-testid="verifier-ref"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted">
                Desk / Verifier Label
              </label>
              <input
                type="text"
                value={verifierLabel}
                onChange={(e) => setVerifierLabel(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              data-testid="verifier-issue-challenge"
              className="min-h-[48px] w-full rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-teal-800 disabled:opacity-50"
            >
              Issue Live 2-Minute Challenge
            </button>
          </form>

          {error && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}
        </div>

        {/* Right: Challenge QR & Giant Result Screen */}
        <div className="space-y-4">
          {challenge && !verifyResult && (
            <div className="flex flex-col items-center rounded-3xl border border-borderc bg-surface p-6 text-center">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                <Clock className="h-4 w-4" />
                Waiting for Delegate Signature · {countdown}s
              </div>
              <div className="mt-4 rounded-2xl border border-borderc bg-white p-3">
                <QRCodeSVG
                  value={JSON.stringify({
                    challengeId: challenge.challengeId,
                    typedData: challenge.typedData,
                  })}
                  size={180}
                />
              </div>
              <div className="mt-3 w-full rounded-xl bg-elevated p-2.5 font-mono text-xs text-ink">
                <div className="text-[11px] text-muted">Challenge ID</div>
                <div data-testid="verifier-challenge-id" className="select-all break-all">
                  {challenge.challengeId}
                </div>
              </div>
              <div className="mt-2 text-xs text-muted">
                Status: <span className="font-semibold">{challengeStatus}</span>
              </div>
              <button
                type="button"
                data-testid="verifier-manual-check"
                onClick={() => void runVerify(challenge.challengeId)}
                className="mt-3 min-h-[38px] rounded-xl border border-borderc bg-elevated px-4 text-xs font-semibold text-ink hover:border-teal-600"
              >
                Check Verification Now
              </button>
            </div>
          )}

          {verifyResult && (
            <div
              data-testid="verifier-result-banner"
              className={`rounded-3xl border-2 p-8 text-center shadow-lg ${
                verifyResult.valid
                  ? "border-emerald-500 bg-emerald-600 text-white"
                  : "border-rose-500 bg-rose-700 text-white"
              }`}
            >
              <div className="flex justify-center">
                {verifyResult.valid ? (
                  <CheckCircle2 className="h-16 w-16" />
                ) : (
                  <ShieldX className="h-16 w-16" />
                )}
              </div>
              <div className="mt-3 font-serif text-4xl font-extrabold tracking-wide">
                {verifyResult.valid ? t.allowed : t.notAllowed}
              </div>
              <div className="mt-2 font-mono text-sm opacity-90">
                Reason {verifyResult.reasonCode}: {verifyResult.reasonText}
              </div>
              {reasonMeta && (
                <p className="mt-1 text-base font-medium opacity-95">
                  {lang === "ur" ? reasonMeta.ur : reasonMeta.en}
                </p>
              )}

              {/* Minimal disclosure only */}
              <div className="mt-5 rounded-2xl bg-black/20 p-4 text-start text-xs">
                <div className="font-bold uppercase tracking-wider opacity-80">
                  Minimal Disclosure (No Private Details)
                </div>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  <div>Scope: {verifyResult.minimalDisclosure.scopeLabel}</div>
                  <div>Per-Use Limit: {verifyResult.minimalDisclosure.limitPerUse}</div>
                  <div>
                    Grantor:{" "}
                    {verifyResult.minimalDisclosure.grantor?.displayName ||
                      shortAddr(verifyResult.minimalDisclosure.grantor?.address)}
                  </div>
                  <div>
                    Delegate:{" "}
                    {verifyResult.minimalDisclosure.delegate?.displayName ||
                      shortAddr(verifyResult.minimalDisclosure.delegate?.address)}
                  </div>
                </div>
              </div>

              {verifyResult.valid && !useTxHash && (
                <button
                  type="button"
                  disabled={busy}
                  data-testid="verifier-log-use-btn"
                  onClick={() => void handleLogUse()}
                  className="mt-6 min-h-[48px] w-full rounded-xl bg-white px-6 py-3 text-base font-bold text-emerald-900 shadow transition hover:bg-emerald-50 disabled:opacity-60"
                >
                  {busy ? "Recording on-chain..." : t.logThisUse}
                </button>
              )}

              {useTxHash && (
                <div
                  data-testid="verifier-use-recorded"
                  className="mt-4 rounded-xl bg-white/20 px-4 py-2 font-mono text-xs"
                >
                  Use recorded on-chain: {shortAddr(useTxHash)}
                </div>
              )}
            </div>
          )}

          {/* Session History */}
          {history.length > 0 && (
            <div className="rounded-2xl border border-borderc bg-surface p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-muted">
                Session Verification History
              </div>
              <ul className="mt-2 space-y-1.5 text-xs">
                {history.map((item, idx) => (
                  <li
                    key={`${item.timestamp}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-elevated px-3 py-1.5"
                  >
                    <span className="font-mono">
                      #{item.delegationId} ({item.scopeName})
                    </span>
                    <span
                      className={`font-bold ${
                        item.valid ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {item.valid ? "ALLOWED" : `DENIED (${item.reasonCode})`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
