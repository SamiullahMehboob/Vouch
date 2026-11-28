"use client";

import React from "react";
import Link from "next/link";
import {
  Bot,
  Building2,
  HeartPulse,
  Home,
  Landmark,
  Package,
} from "lucide-react";

const ADAPTERS = [
  {
    href: "/adapters/courier",
    industry: "Logistics",
    title: "Courier Counter",
    desc: "Verify tracking reference (refHash), one-time parcel handover, then watch second attempt fail with CONSUMED.",
    icon: Package,
  },
  {
    href: "/adapters/bank",
    industry: "Banking Mock",
    title: "Bank Payment Approval",
    desc: "Compare numeric approval amount against APPROVE_PAYMENT limits + optional co-signer dual-control. No money moves.",
    icon: Landmark,
  },
  {
    href: "/adapters/hospital",
    industry: "Healthcare",
    title: "Hospital Records Desk",
    desc: "VIEW_REPORTS & BOOK_APPOINTMENT pass; APPROVE_TREATMENT fails WRONG_SCOPE; includes loud Break-Glass Emergency Access.",
    icon: HeartPulse,
  },
  {
    href: "/adapters/smart-home",
    industry: "Smart Home",
    title: "Guest Digital Key",
    desc: "Time-windowed GUEST_ACCESS delegation that unlocks a simulated door and enforces weekday/hour schedules.",
    icon: Home,
  },
  {
    href: "/adapters/gov",
    industry: "Government Desk",
    title: "Document Collection Counter",
    desc: "Overseas worker (Bilal) delegates his brother to submit/collect an official document; desk verifies and logs.",
    icon: Building2,
  },
  {
    href: "/adapters/ai-agent",
    industry: "AI Agent",
    title: "AI-Agent Purchase Sandbox",
    desc: "Bounded AI_AGENT_PURCHASE wallet tested against approved vs unapproved vendors, over-limit orders, and instant revocation.",
    icon: Bot,
  },
];

export default function AdaptersHubPage() {
  return (
    <div className="space-y-6 pb-12">
      <div>
        <span className="inline-block rounded-full border border-amber-300 bg-amber-50 px-3 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          Mock Systems — Powered by @dl/sdk
        </span>
        <h1 className="mt-2 font-serif text-3xl font-bold text-ink">
          Industry Verifier Adapters
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Each screen simulates an external industry system (courier POS, bank portal, clinic EHR, smart lock, government desk, AI vendor) calling Delegation Ledger via the TypeScript SDK—all backed by the exact same core contract.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ADAPTERS.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="flex flex-col justify-between rounded-3xl border border-borderc bg-surface p-6 transition hover:border-teal-600"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                  {a.industry}
                </span>
                <a.icon className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              </div>
              <h2 className="mt-3 font-serif text-xl font-bold text-ink">
                {a.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                {a.desc}
              </p>
            </div>
            <div className="mt-4 text-xs font-bold text-teal-700 dark:text-teal-400">
              Open Mock Adapter →
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
