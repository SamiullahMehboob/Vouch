"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "../../lib/wallet";
import { apiFetch } from "../../lib/api";
import { Button, Card, Badge, Skeleton } from "../../components/ui";
import { useRouter } from "next/navigation";

interface Delegation {
  id: number;
  delegator: string;
  delegate: string;
  status: string;
}

export default function Dashboard() {
  const { address, jwt } = useWallet();
  const [delegations, setDelegations] = useState<Delegation[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    if (!jwt) return;
    apiFetch<{ delegations: Delegation[] }>("/api/delegations", { token: jwt })
      .then(res => {
        if (res && Array.isArray(res.delegations)) {
          setDelegations(res.delegations);
        } else if (Array.isArray(res)) {
          setDelegations(res as unknown as Delegation[]);
        }
      })
      .catch((err) => {
          console.error(err);
          setDelegations([]);
      })
      .finally(() => setLoading(false));
  }, [jwt]);

  if (!jwt) {
    return (
      <Card className="p-8 text-center space-y-4">
        <h2 className="text-xl font-serif font-bold">Connect your wallet</h2>
        <p className="text-muted text-sm max-w-md mx-auto">
          Connect MetaMask and sign in to view your delegations, create new ones, and manage activity.
        </p>
        <div className="flex justify-center">
          <Link href="/connect">
            <Button>Connect &amp; Sign In</Button>
          </Link>
        </div>
      </Card>
    );
  }

  // safely fall back to empty array if filter is called on not an array
  const safeDelegations = Array.isArray(delegations) ? delegations : [];

  const granted = safeDelegations.filter(d => d.delegator.toLowerCase() === address?.toLowerCase());
  const received = safeDelegations.filter(d => d.delegate.toLowerCase() === address?.toLowerCase());
  const pending = safeDelegations.filter(d => d.status === "pending");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <h1 className="text-3xl font-serif font-bold">Dashboard</h1>
        <Link href="/dashboard/create">
          <Button>+ New Delegation</Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        <Card className="flex flex-col items-center justify-center p-8 cursor-pointer hover:border-orange-500 transition-colors" onClick={() => router.push('/dashboard/given')}>
          <h3 className="text-muted font-bold text-sm uppercase tracking-wider mb-2">Granted</h3>
          {loading ? <Skeleton className="h-10 w-16" /> : <div className="text-4xl font-bold text-orange-600">{granted.length}</div>}
        </Card>
        <Card className="flex flex-col items-center justify-center p-8 cursor-pointer hover:border-green-500 transition-colors" onClick={() => router.push('/dashboard/received')}>
          <h3 className="text-muted font-bold text-sm uppercase tracking-wider mb-2">Received</h3>
          {loading ? <Skeleton className="h-10 w-16" /> : <div className="text-4xl font-bold text-green-600">{received.length}</div>}
        </Card>
        <Card className="flex flex-col items-center justify-center p-8">
          <h3 className="text-muted font-bold text-sm uppercase tracking-wider mb-2">Pending</h3>
          {loading ? <Skeleton className="h-10 w-16" /> : <div className="text-4xl font-bold text-amber-600">{pending.length}</div>}
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-8">
        <Card>
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold">Recent Activity</h2>
            <Link href="/dashboard/activity" className="text-sm text-orange-600 hover:underline">View All</Link>
          </div>
          {loading ? (
            <div className="space-y-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
          ) : safeDelegations.length === 0 ? (
            <p className="text-muted text-center py-8">No recent activity.</p>
          ) : (
            <ul className="space-y-4">
              {safeDelegations.slice(0, 5).map(d => (
                <li key={d.id} className="flex justify-between items-center p-4 bg-elevated rounded-lg">
                  <div>
                    <span className="font-mono text-sm block">#{d.id}</span>
                    <span className="text-sm text-muted">
                      {d.delegator.toLowerCase() === address?.toLowerCase() ? `To: ${d.delegate.slice(0,6)}...` : `From: ${d.delegator.slice(0,6)}...`}
                    </span>
                  </div>
                  <Badge variant={d.status === "active" ? "success" : d.status === "revoked" ? "danger" : "warning"}>{d.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        
        <Card className="bg-orange-50/50 dark:bg-orange-900/10 border-orange-200 dark:border-orange-700">
          <h2 className="text-xl font-bold mb-4">Quick Actions</h2>
          <div className="space-y-3">
            <Link href="/dashboard/create">
              <Button variant="secondary" className="w-full justify-start">📝 Draft a new delegation</Button>
            </Link>
            <Link href="/dashboard/verify">
              <Button variant="secondary" className="w-full justify-start">🔍 Verify a delegation</Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
