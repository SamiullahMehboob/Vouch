"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "../../../lib/wallet";
import { apiFetch } from "../../../lib/api";
import { Button, Card, Badge, Skeleton } from "../../../components/ui";

export default function DelegationsList() {
  const { address, jwt } = useWallet();
  const [delegations, setDelegations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "granted" | "received">("all");

  useEffect(() => {
    if (!jwt) return;
    apiFetch<{ delegations: any[] }>("/api/delegations", { token: jwt })
      .then(res => {
        if (res && Array.isArray(res.delegations)) {
          setDelegations(res.delegations);
        } else if (Array.isArray(res)) {
          setDelegations(res);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [jwt]);

  if (!jwt) {
    return (
      <Card className="p-8 text-center space-y-4">
        <p className="text-muted">Please connect and sign in first.</p>
        <div className="flex justify-center">
          <Link href="/connect"><Button>Connect &amp; Sign In</Button></Link>
        </div>
      </Card>
    );
  }

  const filtered = delegations.filter(d => {
    if (filter === "all") return true;
    if (filter === "granted") return d.delegator.toLowerCase() === address?.toLowerCase();
    if (filter === "received") return d.delegate.toLowerCase() === address?.toLowerCase();
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-serif font-bold">Delegations</h1>
        <div className="flex gap-2">
          <Button variant={filter === "all" ? "primary" : "secondary"} onClick={() => setFilter("all")}>All</Button>
          <Button variant={filter === "granted" ? "primary" : "secondary"} onClick={() => setFilter("granted")}>Granted</Button>
          <Button variant={filter === "received" ? "primary" : "secondary"} onClick={() => setFilter("received")}>Received</Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
      ) : filtered.length === 0 ? (
        <Card className="text-center p-12">
          <p className="text-muted mb-4">No delegations found.</p>
          <Link href="/dashboard/create"><Button>Create New</Button></Link>
        </Card>
      ) : (
        <div className="grid gap-4">
          {filtered.map(d => (
            <Link key={d.id} href={`/delegations/${d.id}`}>
              <Card className="hover:border-orange-500 transition-colors flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-lg">{d.scopeName}</h3>
                  <p className="text-sm text-muted">
                    {d.delegator.toLowerCase() === address?.toLowerCase() ? "To: " + d.delegate : "From: " + d.delegator}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <Badge variant={d.status === "active" ? "success" : d.status === "revoked" ? "danger" : "warning"}>{d.status}</Badge>
                  <span className="text-muted">&rarr;</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
