import React from "react";
import { Card } from "../../components/ui";

export default function HowItWorks() {
  return (
    <div className="max-w-4xl mx-auto py-12 space-y-8">
      <h1 className="text-4xl font-serif font-bold text-center">How It Works</h1>
      <Card className="p-8 space-y-6">
        <h2 className="text-2xl font-bold">1. Draft a Delegation</h2>
        <p className="text-muted">Select a template or define custom rules: who, what action, how many uses, and the validity window.</p>
        
        <h2 className="text-2xl font-bold">2. Cryptographic Signature</h2>
        <p className="text-muted">Sign the structured payload (EIP-712) using your wallet. This proves your intent without costing gas.</p>
        
        <h2 className="text-2xl font-bold">3. Verifier Checks</h2>
        <p className="text-muted">When the delegate attempts an action, the verifier scans the QR code, hitting our backend to read the rules and the blockchain to ensure it hasn't been revoked.</p>
        
        <h2 className="text-2xl font-bold">4. Instant Revocation</h2>
        <p className="text-muted">If things go wrong, you can revoke the delegation instantly on-chain. This immediately nullifies the authority and collapses any sub-delegations.</p>
      </Card>
    </div>
  );
}
