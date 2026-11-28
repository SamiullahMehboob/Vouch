"use client";

import React from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-borderc bg-surface/60 px-6 py-12 text-center">
      <svg
        width="64"
        height="64"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="mb-4 text-orange-600/70 dark:text-orange-400/70"
      >
        <rect
          x="10"
          y="12"
          width="44"
          height="40"
          rx="8"
          stroke="currentColor"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <path
          d="M22 26h20M22 34h14M22 42h9"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="46" cy="42" r="6" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="2" />
      </svg>
      <h3 className="font-serif text-lg font-semibold text-ink">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-md text-sm text-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
