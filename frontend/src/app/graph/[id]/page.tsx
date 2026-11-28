"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowDown, GitFork, Play, RotateCcw } from "lucide-react";
import { apiFetch, DelegationItem } from "../../../lib/api";
import { shortAddr } from "../../../lib/config";
import { StatusBadge } from "../../../components/StatusBadge";

export default function GraphPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [chain, setChain] = useState<DelegationItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [simulateRevoke, setSimulateRevoke] = useState(false);

  useEffect(() => {
    apiFetch<{ chain: DelegationItem[] }>(`/api/delegations/${id}/chain`)
      .then((res) => {
        // Backend returns leaf-to-root; reverse to render root-to-leaf
        setChain([...res.chain].reverse());
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load chain"));
  }, [id]);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-3xl font-bold text-ink">
            <GitFork className="h-6 w-6 text-teal-700" />
            Delegation Chain Graph #{id}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Lazy cascade revocation: revoking the root parent immediately invalidates every child and grandchild in O(1).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSimulateRevoke((v) => !v)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
          >
            {simulateRevoke ? (
              <>
                <RotateCcw className="h-4 w-4" />
                Reset Simulation
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Animate Parent Revoke Cascade
              </>
            )}
          </button>
          <Link
            href={`/history/${id}`}
            className="min-h-[42px] rounded-xl border border-borderc bg-surface px-4 py-2.5 text-xs font-semibold text-ink"
          >
            Event History
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      <div className="mx-auto flex max-w-2xl flex-col items-center gap-3 py-4">
        {chain.map((node, index) => {
          const isRevokedVisual = simulateRevoke || node.revoked;
          const isChildInvalidated = simulateRevoke && index > 0;
          return (
            <React.Fragment key={node.id}>
              {index > 0 && (
                <div className="flex flex-col items-center text-muted">
                  <ArrowDown
                    className={`h-6 w-6 transition ${
                      simulateRevoke ? "text-rose-600" : "text-teal-700"
                    }`}
                  />
                  <span className="text-[11px] font-semibold">
                    {isChildInvalidated
                      ? "PARENT_INVALID (Cascade)"
                      : "Sub-delegated to"}
                  </span>
                </div>
              )}

              <div
                style={{ animationDelay: `${index * 160}ms` }}
                className={`w-full rounded-3xl border-2 p-5 transition-all duration-500 ${
                  isRevokedVisual
                    ? "animate-pulse-revoke border-rose-500 bg-rose-50/70 dark:bg-rose-950/30"
                    : "border-teal-500/50 bg-surface"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-ink">
                      #{node.id}
                    </span>
                    <span className="rounded-lg bg-elevated px-2.5 py-0.5 font-mono text-xs font-semibold">
                      {node.scopeName}
                    </span>
                  </div>
                  <StatusBadge status={isRevokedVisual ? 6 : node.status} />
                </div>
                <div className="mt-2 flex flex-wrap gap-4 font-mono text-xs text-muted">
                  <span>Grantor: {shortAddr(node.grantor)}</span>
                  <span>Delegate: {shortAddr(node.delegate)}</span>
                  <span>Depth: {index + 1}</span>
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
