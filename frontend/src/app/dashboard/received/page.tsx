"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "../../../lib/wallet";
import { apiFetch } from "../../../lib/api";
import { Card, Badge, Button, Skeleton } from "../../../components/ui";

interface Delegation {
  id: number;
  delegator: string;
  delegate: string;
  status: string;
  scopeName?: string;
}

export default function ReceivedDelegations() {
  const { address, jwt } = useWallet();
  const [delegations, setDelegations] = useState<Delegation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!jwt) return;
    apiFetch<{ delegations: Delegation[] }>("/api/delegations", { token: jwt })
      .then(res => {
        if (res && Array.isArray(res.delegations)) {
          setDelegations(res.delegations.filter(d => d.delegate.toLowerCase() === address?.toLowerCase()));
        } else if (Array.isArray(res)) {
          setDelegations((res as unknown as Delegation[]).filter(d => d.delegate.toLowerCase() === address?.toLowerCase()));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [jwt, address]);

  if (!jwt) {
    return (
      <Card className="p-8 text-center space-y-4">
        <p className="text-muted">Please connect and sign in to view received delegations.</p>
        <div className="flex justify-center">
          <Link href="/connect"><Button>Connect &amp; Sign In</Button></Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-serif font-bold">Received Delegations (Delegate)</h1>
      <p className="text-muted">Delegations granted to you by others.</p>
      
      {loading ? (
        <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
      ) : delegations.length === 0 ? (
        <Card className="p-8 text-center text-muted">You have not received any delegations.</Card>
      ) : (
        <div className="grid gap-4">
          {delegations.map(d => (
            <Link key={d.id} href={`/delegations/${d.id}`}>
              <Card className="hover:border-green-500 transition-colors flex justify-between items-center p-6">
                <div>
                  <div className="font-bold">ID: {d.id} <span className="text-muted font-normal ml-2">{d.scopeName}</span></div>
                  <div className="text-sm text-muted mt-1 font-mono">From: {d.delegator}</div>
                </div>
                <Badge variant={d.status === "active" ? "success" : d.status === "revoked" ? "danger" : "warning"}>{d.status}</Badge>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
