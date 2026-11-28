"use client";

import React from "react";
import { Volume2, Square, Pause, Play, AlertCircle } from "lucide-react";
import { summarizeDelegation, SummaryInput } from "@dl/shared";
import { Lang, UI_TEXT } from "../lib/i18n";
import { useSpeech } from "../lib/speech";

export function PlainSummaryCard({
  input,
  lang = "en",
  title,
}: {
  input: SummaryInput;
  lang?: Lang;
  title?: string;
}) {
  const summary = summarizeDelegation(input, lang);
  const t = UI_TEXT[lang];
  
  const { state, errorMsg, speak, pause, resume, stop } = useSpeech();

  const handleSpeak = () => {
    if (state === "playing") {
      pause();
    } else if (state === "paused") {
      resume();
    } else {
      speak(summary, lang);
    }
  };

  return (
    <div
      className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-700/80 dark:bg-orange-950/30"
      role="region"
      aria-label={title || "Plain-language summary"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
          {title ??
            (lang === "ur"
              ? "دستخط سے پہلے سادہ خلاصہ"
              : "Plain-Language Summary (Before Signing)")}
        </span>
        <div className="flex items-center gap-2">
          {state === "error" && errorMsg && (
            <span className="text-xs text-rose-600 flex items-center gap-1">
              <AlertCircle className="h-3 w-3" />
              {errorMsg}
            </span>
          )}
          {state !== "idle" && state !== "error" && (
            <button
              type="button"
              onClick={stop}
              aria-label={t.stopReading}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-900 shadow-sm transition hover:bg-rose-100 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-200 dark:hover:bg-rose-900/50"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          )}
          <button
            type="button"
            onClick={handleSpeak}
            aria-label={state === "playing" ? "Pause" : t.readToMe}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-orange-300 bg-white px-3 py-1 text-xs font-semibold text-orange-900 shadow-sm transition hover:bg-orange-100 dark:border-orange-600 dark:bg-slate-900 dark:text-orange-200 dark:hover:bg-orange-900/50"
          >
            {state === "playing" ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause
              </>
            ) : state === "paused" ? (
              <>
                <Play className="h-3.5 w-3.5" />
                Resume
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" />
                {t.readToMe}
              </>
            )}
          </button>
        </div>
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
