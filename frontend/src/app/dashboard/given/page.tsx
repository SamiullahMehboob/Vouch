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

export default function GivenDelegations() {
  const { address, jwt } = useWallet();
  const [delegations, setDelegations] = useState<Delegation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!jwt) return;
    apiFetch<{ delegations: Delegation[] }>("/api/delegations", { token: jwt })
      .then(res => {
        if (res && Array.isArray(res.delegations)) {
          setDelegations(res.delegations.filter(d => d.delegator.toLowerCase() === address?.toLowerCase()));
        } else if (Array.isArray(res)) {
          setDelegations((res as unknown as Delegation[]).filter(d => d.delegator.toLowerCase() === address?.toLowerCase()));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [jwt, address]);

  if (!jwt) {
    return (
      <Card className="p-8 text-center space-y-4">
        <p className="text-muted">Please connect and sign in to view given delegations.</p>
        <div className="flex justify-center">
          <Link href="/connect"><Button>Connect &amp; Sign In</Button></Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-serif font-bold">Given Delegations (Client)</h1>
      <p className="text-muted">Delegations you have granted to others.</p>
      
      {loading ? (
        <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
      ) : delegations.length === 0 ? (
        <Card className="p-8 text-center text-muted">You have not granted any delegations.</Card>
      ) : (
        <div className="grid gap-4">
          {delegations.map(d => (
            <Link key={d.id} href={`/delegations/${d.id}`}>
              <Card className="hover:border-orange-500 transition-colors flex justify-between items-center p-6">
                <div>
                  <div className="font-bold">ID: {d.id} <span className="text-muted font-normal ml-2">{d.scopeName}</span></div>
                  <div className="text-sm text-muted mt-1 font-mono">To: {d.delegate}</div>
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
