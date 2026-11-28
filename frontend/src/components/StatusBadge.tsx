"use client";

import React from "react";
import { STATUS_LABELS } from "../lib/i18n";
import { useI18n } from "../lib/i18n-context";

const TONE_CLASSES: Record<string, string> = {
  emerald:
    "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700",
  amber:
    "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700",
  crimson:
    "bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700",
  sky: "bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700",
  slate:
    "bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
};

export function StatusBadge({ status }: { status: number }) {
  const { lang } = useI18n();
  const meta = STATUS_LABELS[status] ?? STATUS_LABELS[0];
  const label = lang === "ur" ? meta.ur : meta.en;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${TONE_CLASSES[meta.tone]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          meta.tone === "emerald"
            ? "bg-emerald-600"
            : meta.tone === "amber"
              ? "bg-amber-600"
              : meta.tone === "crimson"
                ? "bg-rose-600"
                : meta.tone === "sky"
                  ? "bg-sky-600"
                  : "bg-slate-500"
        }`}
      />
      {label}
    </span>
  );
}
