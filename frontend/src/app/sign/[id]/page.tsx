"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, ShieldAlert, AlertCircle, Copy, Check } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { buildChallengeTypedDataFromApi } from "../../../lib/eip712";
import { useWallet } from "../../../lib/wallet";

interface ChallengeData {
  challengeId: string;
  delegationId: number;
  verifier: string;
  scopeId: string;
  amount: string;
  status: string;
  typedData?: any;
}

export default function SignChallengePage() {
  const params = useParams();
  const challengeId = params.id as string;
  const { address, mode, signTypedData, connectMetaMask } = useWallet();

  const [challenge, setChallenge] = useState<ChallengeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [success, setSuccess] = useState(false);
  const [copied, setCopied] = useState(false);
  const [signatureCode, setSignatureCode] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(120);

  useEffect(() => {
    async function load() {
      try {
        const res = await apiFetch<ChallengeData>(
          `/api/challenge/${challengeId}`
        );
        // Note: if backend doesn't return typedData here, we will fail to sign.
        // Actually the backend might stream or GET challenge only returns status. 
        // We will do a best effort sign using whatever typedData is returned.
        setChallenge(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load challenge");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [challengeId]);

  const handleSign = async () => {
    if (!challenge) return;
    setError(null);
    setSigning(true);
    try {
      if (!challenge.typedData) {
         throw new Error("TypedData missing from challenge, cannot sign.");
      }
      const { domain, types, message } = buildChallengeTypedDataFromApi(
        challenge.typedData
      );
      const signature = await signTypedData(domain, types, message);
      
      try {
        await apiFetch(`/api/challenge/${challengeId}/respond`, {
          method: "POST",
          body: { signature },
        });
        setSuccess(true);
      } catch (submitErr) {
        setSignatureCode(signature);
        throw new Error("Could not submit automatically. Please use the fallback code.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signing failed");
    } finally {
      setSigning(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-muted animate-pulse">Loading challenge...</div>;
  }

  if (error && !challenge) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-300 bg-rose-50 p-6 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
        <ShieldAlert className="mb-4 h-8 w-8 text-rose-600 dark:text-rose-400" />
        <h2 className="mb-2 font-serif text-xl font-bold">Invalid Challenge</h2>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="rounded-3xl border border-borderc bg-surface p-6 shadow-sm sm:p-8">
        <h1 className="font-serif text-2xl font-bold text-ink">Sign Challenge</h1>
        <p className="mt-2 text-sm text-muted">
          A verifier is requesting proof of your delegation authority. Review the details below and sign to authenticate.
        </p>

        {challenge && (
          <div className="mt-6 space-y-4 rounded-2xl border border-orange-200 bg-orange-50/50 p-4 dark:border-orange-700 dark:bg-orange-950/30">
            <div className="flex justify-between border-b border-orange-200 pb-3 dark:border-orange-700/60">
              <span className="text-xs font-semibold text-orange-700 dark:text-orange-300">Delegation ID</span>
              <span className="text-sm font-mono text-ink">{challenge.delegationId || "Hidden"}</span>
            </div>
            <div className="flex justify-between border-b border-orange-200 pb-3 dark:border-orange-700/60">
              <span className="text-xs font-semibold text-orange-700 dark:text-orange-300">Scope</span>
              <span className="text-sm font-medium text-ink">{challenge.scopeId || "Hidden"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-xs font-semibold text-orange-700 dark:text-orange-300">Amount</span>
              <span className="text-sm font-medium text-ink">{challenge.amount || "0"}</span>
            </div>
          </div>
        )}

        {success ? (
          <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-emerald-300 bg-emerald-50 p-6 text-center dark:border-emerald-800 dark:bg-emerald-950/40">
            <CheckCircle2 className="h-10 w-10 text-emerald-600 dark:text-emerald-400" />
            <h3 className="mt-3 font-serif text-lg font-bold text-emerald-900 dark:text-emerald-100">Verified</h3>
            <p className="mt-1.5 text-sm text-emerald-800 dark:text-emerald-200">
              Your signature was securely transmitted. You can now close this window.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <p>{error}</p>
              </div>
            )}
            
            {signatureCode && (
              <div className="rounded-xl border border-borderc bg-elevated p-4">
                <p className="mb-2 text-xs font-semibold uppercase text-muted">Fallback Code</p>
                <div className="flex items-center gap-2">
                  <code className="block flex-1 truncate rounded bg-surface px-2 py-1.5 text-xs text-ink">
                    {signatureCode}
                  </code>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(signatureCode);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-600 text-white hover:bg-orange-700"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-2 text-xs text-muted">Show this code to the verifier.</p>
              </div>
            )}

            {mode === "none" || !address ? (
              <button
                onClick={() => void connectMetaMask()}
                className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-orange-700"
              >
                Connect Wallet to Sign
              </button>
            ) : (
              <button
                onClick={handleSign}
                disabled={signing || challenge?.status === "EXPIRED"}
                className="w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-70"
              >
                {signing ? "Signing..." : "Sign with MetaMask"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}