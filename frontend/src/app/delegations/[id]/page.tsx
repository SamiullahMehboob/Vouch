"use client";
import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { motion, AnimatePresence } from "framer-motion";
import { useWallet } from "../../../lib/wallet";
import { apiFetch } from "../../../lib/api";
import { Button, Card, Badge, Skeleton } from "../../../components/ui";

export default function DelegationDetails() {
  const { id } = useParams();
  const { address, jwt, sendContractTx } = useWallet();
  const [delegation, setDelegation] = useState<any>(null);
  const [chain, setChain] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState(false);
  const [isRevoked, setIsRevoked] = useState(false);

  useEffect(() => {
    if (!jwt || !id) return;
    Promise.all([
      apiFetch<any>(`/api/delegations/${id}`, { token: jwt }),
      apiFetch<any>(`/api/delegations/${id}/chain`, { token: jwt }).catch(() => [])
    ])
      .then(([del, ch]) => {
        setDelegation(del);
        setChain(ch?.chain || (Array.isArray(ch) ? ch : []));
        setIsRevoked(del.status === "revoked");
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [jwt, id]);

  const handleRevoke = async () => {
    if (!delegation?.onChainId) return alert("Not on-chain yet");
    setRevoking(true);
    try {
      await sendContractTx("revokeDelegation", [delegation.onChainId]);
      setIsRevoked(true);
      setDelegation({ ...delegation, status: "revoked" });
    } catch (err: any) {
      alert(err.message || "Failed to revoke");
    } finally {
      setRevoking(false);
    }
  };

  if (!jwt) return <div className="p-8 text-center">Please connect and sign in first.</div>;
  if (loading) return <div className="p-8"><Skeleton className="h-64 w-full" /></div>;
  if (!delegation) return <div className="p-8 text-center text-red-500">Not found</div>;

  const isGranter = delegation.delegator.toLowerCase() === address?.toLowerCase();
  const verifyUrl = `${window.location.origin}/dashboard/verify?id=${delegation.id}`;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-serif font-bold">Delegation #{delegation.id}</h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => window.print()}>Export PDF</Button>
          {isGranter && !isRevoked && (
            <Button variant="danger" onClick={handleRevoke} isLoading={revoking}>Revoke Now</Button>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-8">
          <AnimatePresence>
            <motion.div
              animate={isRevoked ? { scale: 0.95, opacity: 0.5, rotate: -2, filter: "grayscale(100%)" } : {}}
              transition={{ type: "spring", stiffness: 100, damping: 15 }}
            >
              <Card className={`relative overflow-hidden ${isRevoked ? 'border-red-500' : ''}`}>
                {isRevoked && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    <motion.div initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-red-500 text-6xl font-bold border-4 border-red-500 px-8 py-4 rotate-12 bg-surface/80 rounded">
                      REVOKED
                    </motion.div>
                  </div>
                )}
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h2 className="text-2xl font-bold">{delegation.scopeName}</h2>
                    <p className="text-muted">Created: {new Date(delegation.createdAt).toLocaleDateString()}</p>
                  </div>
                  <Badge variant={isRevoked ? "danger" : delegation.status === "active" ? "success" : "warning"}>{isRevoked ? "REVOKED" : delegation.status}</Badge>
                </div>
                
                <div className="space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-4 bg-elevated p-4 rounded-lg">
                    <div><span className="text-muted block">From</span><span className="font-mono">{delegation.delegator}</span></div>
                    <div><span className="text-muted block">To</span><span className="font-mono">{delegation.delegate}</span></div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div><span className="text-muted block">Max Uses</span>{delegation.maxUses === 0 ? "Unlimited" : delegation.maxUses}</div>
                    <div><span className="text-muted block">Limit Per Use</span>{delegation.limitPerUse}</div>
                    <div><span className="text-muted block">Valid Until</span>{new Date(delegation.validUntil * 1000).toLocaleDateString()}</div>
                  </div>
                </div>
              </Card>
            </motion.div>
          </AnimatePresence>

          <Card>
            <h3 className="text-xl font-bold mb-4">Chain of Trust</h3>
            <div className="space-y-2">
              {chain.map((link: any, i: number) => (
                <motion.div
                  key={link.id}
                  initial={false}
                  animate={isRevoked && i > 0 ? { height: 0, opacity: 0, marginTop: 0 } : { height: 'auto', opacity: 1 }}
                  transition={{ duration: 0.5, delay: i * 0.1 }}
                  className="flex items-center gap-4 bg-elevated p-3 rounded"
                >
                  <div className="text-muted font-bold w-6">{i + 1}</div>
                  <div className="flex-1">
                    <span className="font-mono text-sm">{link.delegate}</span>
                    {link.status === "revoked" && <Badge variant="danger" className="ml-2">Revoked</Badge>}
                  </div>
                </motion.div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-8">
          <Card className="text-center">
            <h3 className="font-bold mb-4">Verification QR</h3>
            <div className={`inline-block p-4 bg-white rounded-xl ${isRevoked ? 'opacity-20' : ''}`}>
              <QRCodeSVG value={verifyUrl} size={200} />
            </div>
            <p className="text-sm text-muted mt-4">Verifiers can scan this code to instantly check the delegation status.</p>
            <Button variant="secondary" className="w-full mt-4" onClick={() => navigator.clipboard.writeText(verifyUrl)}>Copy Link</Button>
          </Card>

          <Card>
            <h3 className="font-bold mb-4">Usage Timeline</h3>
            <div className="text-sm text-muted italic">No usage recorded yet.</div>
          </Card>
        </div>
      </div>
    </div>
  );
}
