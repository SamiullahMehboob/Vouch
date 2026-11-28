import React from "react";
import { Card } from "../../components/ui";

export default function UseCases() {
  return (
    <div className="max-w-4xl mx-auto py-12 space-y-12">
      <h1 className="text-4xl font-serif font-bold text-center">Use Cases</h1>
      <div className="grid md:grid-cols-2 gap-8">
        <Card>
          <h2 className="text-2xl font-bold mb-4">🏢 Corporate Approval</h2>
          <p className="text-muted">Delegate signing authority to a colleague while you are on leave. Set strict limits on the maximum payment amount per transaction and restrict the validity period to exactly your leave dates.</p>
        </Card>
        <Card>
          <h2 className="text-2xl font-bold mb-4">📦 Logistics & Delivery</h2>
          <p className="text-muted">Give a one-time authorization for a driver or neighbor to collect a specific parcel. The authorization automatically expires after one use and the allowlist ensures only the specified tracking number is allowed.</p>
        </Card>
        <Card>
          <h2 className="text-2xl font-bold mb-4">🏥 Healthcare Access</h2>
          <p className="text-muted">Allow a family member to pick up a prescription. Can be configured to only activate upon a specific medical oracle trigger or with a co-signer guardian.</p>
        </Card>
        <Card>
          <h2 className="text-2xl font-bold mb-4">🤖 AI Agent Purchasing</h2>
          <p className="text-muted">Grant an AI agent limited autonomy to purchase API credits or cloud resources, bounded by a strict monthly limit and a restricted allowlist of vendor identifiers.</p>
        </Card>
      </div>
    </div>
  );
}
