"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, History } from "lucide-react";
import { ActivityEvent, apiFetch } from "../../../lib/api";
import { explorerTxUrl, shortAddr } from "../../../lib/config";
import { useWallet } from "../../../lib/wallet";
import { EmptyState } from "../../../components/EmptyState";

export default function HistoryPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { backendConfig } = useWallet();
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ activity: ActivityEvent[] }>(`/api/activity?delegationId=${id}`)
      .then((res) => setEvents(res.activity))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load history"));
  }, [id]);

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-3xl font-bold text-ink">
            <History className="h-6 w-6 text-teal-700" />
            Event Timeline — Delegation #{id}
          </h1>
          <p className="mt-1 text-sm text-muted">
            Immutable on-chain audit log indexed directly from DelegationRegistry events.
          </p>
        </div>
        <Link
          href={`/graph/${id}`}
          className="min-h-[40px] rounded-xl border border-borderc bg-surface px-4 py-2 text-xs font-semibold text-ink"
        >
          View Chain Graph
        </Link>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}

      {events.length === 0 ? (
        <EmptyState
          title="No indexed events yet"
          description="Events appear within 3 seconds of confirmation."
        />
      ) : (
        <ol className="space-y-3 border-s-2 border-teal-700/30 ps-5">
          {events.map((ev) => (
            <li
              key={`${ev.txHash}-${ev.logIndex}`}
              className="rounded-2xl border border-borderc bg-surface p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-lg bg-teal-700/10 px-2.5 py-0.5 font-mono text-xs font-bold text-teal-800 dark:text-teal-300">
                  {ev.eventName}
                </span>
                <span className="font-mono text-xs text-muted">
                  Block #{ev.blockNumber} ·{" "}
                  {new Date(ev.timestamp * 1000).toLocaleString()}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-xs text-muted">
                {ev.actor && <span>Actor: {shortAddr(ev.actor)}</span>}
                <a
                  href={explorerTxUrl(ev.txHash, backendConfig?.chainId)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-teal-700 underline dark:text-teal-400"
                >
                  Tx {shortAddr(ev.txHash)} <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
