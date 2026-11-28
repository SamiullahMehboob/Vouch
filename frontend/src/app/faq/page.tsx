import React from "react";
import { Card } from "../../components/ui";

export default function FAQ() {
  return (
    <div className="max-w-4xl mx-auto py-12 space-y-8">
      <h1 className="text-4xl font-serif font-bold text-center">Frequently Asked Questions</h1>
      <Card className="space-y-6">
        <div>
          <h3 className="font-bold text-lg">Do I need crypto to use this?</h3>
          <p className="text-muted">Drafting and signing delegations is free. You only need a small amount of Testnet AVAX if you need to instantly revoke a delegation on-chain.</p>
        </div>
        <div>
          <h3 className="font-bold text-lg">Is my data stored on the blockchain?</h3>
          <p className="text-muted">No. The blockchain only stores cryptographic hashes and revocation statuses. Private details are stored off-chain.</p>
        </div>
        <div>
          <h3 className="font-bold text-lg">Honest Limitations</h3>
          <p className="text-muted">Currently deployed on Avalanche Fuji Testnet. The app relies on our centralized relayer for off-chain data serving. Verifiers must be online to check the backend.</p>
        </div>
      </Card>
    </div>
  );
}
