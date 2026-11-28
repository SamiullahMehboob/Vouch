"use client";

import React, { useState } from "react";
import { Volume2, Square } from "lucide-react";
import { summarizeDelegation, SummaryInput } from "@dl/shared";
import { Lang, UI_TEXT } from "../lib/i18n";

export function PlainSummaryCard({
  input,
  lang = "en",
  title,
}: {
  input: SummaryInput;
  lang?: Lang;
  title?: string;
}) {
  const [speaking, setSpeaking] = useState(false);
  const summary = summarizeDelegation(input, lang);
  const t = UI_TEXT[lang];

  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(summary);
    utter.lang = lang === "ur" ? "ur-PK" : "en-US";
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utter);
  };

  return (
    <div
      className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-800/80 dark:bg-teal-950/30"
      role="region"
      aria-label={title || "Plain-language summary"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
          {title ??
            (lang === "ur"
              ? "دستخط سے پہلے سادہ خلاصہ"
              : "Plain-Language Summary (Before Signing)")}
        </span>
        <button
          type="button"
          onClick={handleSpeak}
          aria-label={speaking ? t.stopReading : t.readToMe}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1 text-xs font-semibold text-teal-900 shadow-sm transition hover:bg-teal-100 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200 dark:hover:bg-teal-900/50"
        >
          {speaking ? (
            <>
              <Square className="h-3.5 w-3.5" />
              {t.stopReading}
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" />
              {t.readToMe}
            </>
          )}
        </button>
      </div>
      <p
        className="mt-2.5 text-base font-medium leading-relaxed text-ink"
        data-testid="plain-summary-text"
      >
        {summary}
      </p>
    </div>
  );
}
