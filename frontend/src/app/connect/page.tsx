"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet } from "../../lib/wallet";
import { Button, Card, Badge } from "../../components/ui";

export default function ConnectPage() {
  const { address, wrongNetwork, jwt, connectMetaMask, switchOrAddTargetNetwork, signInWithWallet } = useWallet();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (address && jwt && !wrongNetwork) {
      router.push("/dashboard");
    }
  }, [address, jwt, wrongNetwork, router]);

  const handleConnect = async () => {
    setLoading(true);
    setError(null);
    try {
      await connectMetaMask();
    } catch (err: any) {
      setError(err.message || "Failed to connect");
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchNetwork = async () => {
    setLoading(true);
    setError(null);
    try {
      await switchOrAddTargetNetwork();
    } catch (err: any) {
      setError(err.message || "Failed to switch network");
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await signInWithWallet();
      if (token) router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Failed to sign in");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto pt-12 space-y-6">
      <Card className="p-8 text-center space-y-6">
        <h1 className="text-2xl font-serif font-bold">Connect Wallet</h1>
        
        {!address && (
          <>
            <p className="text-muted">Connect your MetaMask wallet to create and manage delegations securely.</p>
            <Button className="w-full py-3" onClick={handleConnect} isLoading={loading}>
              <img src="https://upload.wikimedia.org/wikipedia/commons/3/36/MetaMask_Fox.svg" alt="MetaMask" className="w-6 h-6 mr-2" />
              Connect MetaMask
            </Button>
          </>
        )}

        {address && wrongNetwork && (
          <div className="space-y-4">
            <Badge variant="danger" className="text-sm">Wrong Network</Badge>
            <p className="text-muted">Please switch to Avalanche Fuji Testnet (Chain ID 43113) to continue.</p>
            <Button className="w-full" variant="secondary" onClick={handleSwitchNetwork} isLoading={loading}>
              Switch to Fuji Testnet
            </Button>
          </div>
        )}

        {address && !wrongNetwork && !jwt && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-green-600">
              <span className="w-3 h-3 bg-green-500 rounded-full animate-pulse" />
              Connected: {address.slice(0, 6)}...{address.slice(-4)}
            </div>
            <p className="text-sm text-muted text-left bg-elevated p-4 rounded-lg">
              <strong>What does signing mean?</strong><br/>
              Signing is a free, secure way to prove you own this wallet. It does not cost gas and does not give us access to your funds.
            </p>
            <Button className="w-full py-3" onClick={handleSignIn} isLoading={loading}>
              Sign In to Continue
            </Button>
          </div>
        )}

        {error && <p className="text-red-500 text-sm mt-4">{error}</p>}
      </Card>

      {/* Low Balance Banner (mock threshold or unconditional for testnet context) */}
      <Card className="bg-amber-50/50 border-amber-200 dark:bg-amber-900/10 dark:border-amber-800">
        <div className="flex items-start gap-4 p-4">
          <div className="text-amber-500 text-xl">ℹ️</div>
          <div>
            <h4 className="font-bold text-amber-800 dark:text-amber-400">Need Testnet AVAX?</h4>
            <p className="text-sm text-amber-700 dark:text-amber-500 mb-2">You need a small amount of AVAX to revoke delegations on-chain.</p>
            <a href="https://core.app/tools/testnet-faucet/?subnet=c&token=c" target="_blank" rel="noopener noreferrer" className="text-sm text-orange-600 hover:underline font-bold">
              Get free AVAX from official faucet &rarr;
            </a>
          </div>
        </div>
      </Card>
    </div>
  );
}
