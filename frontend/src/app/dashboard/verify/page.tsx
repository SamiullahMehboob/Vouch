"use client";

import React, { useState, useEffect } from "react";
import { QrCode, ShieldCheck, UserCheck, AlertCircle, RefreshCw, XCircle } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useWallet } from "../../../lib/wallet";
import { refHash } from "@dl/shared";
import Link from "next/link";

const REASON_TEXTS: Record<number, string> = {
  0: "OK",
  1: "Delegation not found",
  2: "Delegation has been revoked",
  3: "Delegation has expired",
  4: "Delegation is not yet valid",
  5: "Pending co-signer approval",
  6: "Pending oracle trigger",
  7: "Wrong delegate presented",
  8: "Scope mismatch",
  9: "Requested amount is over the per-use limit",
  10: "Requested amount exceeds total limit",
  11: "Requested amount exceeds rolling period limit",
  12: "Delegation has been fully consumed",
  13: "Outside allowed time window",
  14: "Reference not in allowlist",
  15: "Parent delegation is invalid or lacks budget",
  16: "Contract is paused",
};

export default function VerifyPage() {
  const { jwt, signInWithWallet, connectMetaMask, address, mode } = useWallet();
  const [delegationId, setDelegationId] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [scopeId, setScopeId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [challengeStatus, setChallengeStatus] = useState<string>("waiting");
  const [timeLeft, setTimeLeft] = useState<number>(120);

  useEffect(() => {
    if (challengeId && challengeStatus === "waiting") {
      const timer = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            setChallengeStatus("EXPIRED");
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [challengeId, challengeStatus]);

  const handleFetchDelegation = async () => {
    if (!delegationId) return;
    try {
      const res = await apiFetch<any>(`/api/delegations?id=${delegationId}`);
      if (res && res.delegations && res.delegations.length > 0) {
         setScopeId(res.delegations[0].scopeId);
      }
    } catch (e) {
      // ignore
    }
  };

  const handleStartVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address) return;
    setError(null);
    setLoading(true);
    setChallengeStatus("waiting");
    setTimeLeft(120);
    try {
      const hash = reference ? refHash(reference) : "0x0000000000000000000000000000000000000000000000000000000000000000";
      const res = await apiFetch<{ challengeId: string }>(`/api/challenge`, {
        method: "POST",
        body: {
          delegationId: Number(delegationId),
          amount: amount || 0,
          scopeId,
          refHash: hash,
          verifierLabel: "Verifier Portal",
        },
      });
      setChallengeId(res.challengeId);
      
      const poll = setInterval(async () => {
        try {
          const statusRes = await apiFetch<{ status: string }>(`/api/challenge/${res.challengeId}`);
          
          if (statusRes.status === "RESPONDED") {
            clearInterval(poll);
            setChallengeStatus("signed");
            
            const verifyRes = await apiFetch<{ valid: boolean; reasonCode: number; reasonText?: string }>(`/api/verify`, {
              method: "POST",
              body: { challengeId: res.challengeId }
            });
            
            if (verifyRes.valid) {
               await apiFetch(`/api/use`, {
                 method: "POST",
                 body: { challengeId: res.challengeId, usageRef: reference || "" }
               });
               setChallengeStatus("VERIFIED");
            } else {
               setError(`Verification failed: ${REASON_TEXTS[verifyRes.reasonCode] || verifyRes.reasonText || "Unknown error"}`);
               setChallengeStatus("denied");
            }
          } else if (statusRes.status === "EXPIRED") {
             clearInterval(poll);
             setChallengeStatus("EXPIRED");
             setError("Challenge expired");
          }
        } catch (err) {
          clearInterval(poll);
          setError(err instanceof Error ? err.message : "Polling error");
          setChallengeStatus("denied");
        }
      }, 2000);
      
      return () => clearInterval(poll);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
      setChallengeId(null);
    } finally {
      setLoading(false);
    }
  };

  if (!jwt) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-borderc bg-surface p-8 text-center shadow-sm">
        <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-orange-600 dark:text-orange-400" />
        <h1 className="font-serif text-2xl font-bold text-ink">Staff Login</h1>
        <p className="mt-2 text-sm text-muted">
          Connect and sign in with your staff wallet to verify delegations.
        </p>
        <div className="mt-8 space-y-3">
          {mode === "none" || !address ? (
            <button
              onClick={() => void connectMetaMask()}
              className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-orange-700"
            >
              Connect Wallet
            </button>
          ) : (
            <button
              onClick={() => void signInWithWallet()}
              className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-orange-700"
            >
              Sign In to Verify
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="rounded-3xl border border-borderc bg-surface p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center gap-3 border-b border-borderc pb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 dark:bg-orange-950/50">
            <UserCheck className="h-6 w-6 text-orange-600 dark:text-orange-400" />
          </div>
          <div>
            <h1 className="font-serif text-xl font-bold text-ink">Verify Delegation</h1>
            <p className="text-xs text-muted">Logged in as {address?.slice(0,6)}...{address?.slice(-4)}</p>
          </div>
        </div>

        {!challengeId ? (
          <form onSubmit={handleStartVerify} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Delegation ID</label>
              <input
                type="number"
                required
                value={delegationId}
                onBlur={handleFetchDelegation}
                onChange={(e) => setDelegationId(e.target.value)}
                className="w-full rounded-xl border border-borderc bg-elevated px-4 py-2.5 text-sm text-ink focus:border-orange-500 focus:outline-none"
                placeholder="e.g. 42"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Scope ID (Hash)</label>
              <input
                type="text"
                required
                value={scopeId}
                onChange={(e) => setScopeId(e.target.value)}
                className="w-full rounded-xl border border-borderc bg-elevated px-4 py-2.5 text-sm text-ink focus:border-orange-500 focus:outline-none"
                placeholder="0x..."
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Amount / Usage (Optional)</label>
              <input
                type="text"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-borderc bg-elevated px-4 py-2.5 text-sm text-ink focus:border-orange-500 focus:outline-none"
                placeholder="e.g. 500"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Reference (Optional)</label>
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full rounded-xl border border-borderc bg-elevated px-4 py-2.5 text-sm text-ink focus:border-orange-500 focus:outline-none"
                placeholder="e.g. TRACK-1001"
              />
            </div>
            
            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-6 w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-70"
            >
              {loading ? "Generating Challenge..." : "Start Verification"}
            </button>
          </form>
        ) : (
          <div className="space-y-6 text-center">
            {challengeStatus === "VERIFIED" ? (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6 dark:border-emerald-800 dark:bg-emerald-950/40">
                <ShieldCheck className="mx-auto mb-3 h-12 w-12 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-serif text-lg font-bold text-emerald-900 dark:text-emerald-100">Verification Successful</h3>
                <p className="mt-2 text-sm text-emerald-800 dark:text-emerald-200">
                  The delegation authority has been cryptographically proven. Usage logged securely.
                </p>
                <button
                  onClick={() => {
                    setChallengeId(null);
                    setDelegationId("");
                    setAmount("");
                    setReference("");
                    setScopeId("");
                    setError(null);
                  }}
                  className="mt-6 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Verify Another
                </button>
              </div>
            ) : challengeStatus === "denied" || challengeStatus === "EXPIRED" ? (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 dark:border-rose-800 dark:bg-rose-950/40">
                <XCircle className="mx-auto mb-3 h-12 w-12 text-rose-600 dark:text-rose-400" />
                <h3 className="font-serif text-lg font-bold text-rose-900 dark:text-rose-100">Verification Failed</h3>
                <p className="mt-2 text-sm text-rose-800 dark:text-rose-200">
                  {error || "An error occurred during verification."}
                </p>
                <button
                  onClick={() => {
                    setChallengeId(null);
                    setError(null);
                  }}
                  className="mt-6 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
                >
                  Try Again
                </button>
              </div>
            ) : (
              <div>
                <QrCode className="mx-auto h-48 w-48 text-ink opacity-20" />
                <p className="mt-4 text-sm font-medium text-ink">
                  Ask the delegate to scan the QR code or go to:
                </p>
                <Link
                  href={`/sign/${challengeId}`}
                  target="_blank"
                  className="mt-2 block break-all rounded-xl border border-borderc bg-elevated p-3 font-mono text-xs text-orange-600 dark:text-orange-400"
                >
                  {typeof window !== "undefined" ? window.location.origin : ""}/sign/{challengeId}
                </Link>
                
                <div className="mt-6 flex flex-col items-center justify-center gap-2 text-sm text-muted">
                  <div className="flex items-center gap-2">
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    {challengeStatus === "signed" ? "Processing..." : "Waiting for delegate to sign..."}
                  </div>
                  <div className="text-xs font-mono">Expires in {timeLeft}s</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}