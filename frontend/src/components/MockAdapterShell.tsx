"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Info } from "lucide-react";

export function MockAdapterShell({
  title,
  industry,
  subtitle,
  children,
}: {
  title: string;
  industry: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/adapters"
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Mock Adapters
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-elevated px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-muted">
              {industry}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <Info className="h-3 w-3" />
              Mock System (SDK Integration Demo)
            </span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-bold text-ink">{title}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
        </div>
      </div>

      {children}
    </div>
  );
}
