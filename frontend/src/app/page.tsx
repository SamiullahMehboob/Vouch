"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  QrCode,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { apiFetch, TemplateItem } from "../lib/api";
import { useI18n } from "../lib/i18n-context";
import { useWallet } from "../lib/wallet";

export default function LandingPage() {
  const { lang, t } = useI18n();
  const { mode, enableDemoMode } = useWallet();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);

  useEffect(() => {
    apiFetch<{ templates: TemplateItem[] }>("/api/templates")
      .then((res) => setTemplates(res.templates))
      .catch(() => {
        // fallback handled gracefully
      });
  }, []);

  return (
    <div className="space-y-12 pb-12">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-borderc bg-surface p-6 shadow-sm sm:p-10">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-300 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-200">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Avalanche Fuji / Local Hardhat · Zero Custody</span>
          </div>

          <h1 className="mt-4 font-serif text-3xl font-bold tracking-tight text-ink sm:text-5xl">
            {t.heroTitle}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted sm:text-lg">
            {t.heroSubtitle}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/grantor"
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
            >
              {t.startGrantor}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/verifier"
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-borderc bg-elevated px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-teal-600"
            >
              <QrCode className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              {t.openKiosk}
            </Link>
            {mode !== "demo" && (
              <button
                type="button"
                onClick={() => void enableDemoMode("sara")}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-950 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
              >
                Try Demo Personas (No AVAX Needed)
              </button>
            )}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section aria-labelledby="how-heading">
        <h2
          id="how-heading"
          className="font-serif text-2xl font-bold tracking-tight text-ink"
        >
          {t.howItWorksTitle}
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {[
            { title: t.step1Title, desc: t.step1Desc, icon: CheckCircle2 },
            { title: t.step2Title, desc: t.step2Desc, icon: Lock },
            { title: t.step3Title, desc: t.step3Desc, icon: ShieldAlert },
          ].map((step) => (
            <div
              key={step.title}
              className="rounded-2xl border border-borderc bg-surface p-5"
            >
              <step.icon className="h-6 w-6 text-teal-700 dark:text-teal-400" />
              <h3 className="mt-3 font-serif text-lg font-semibold text-ink">
                {step.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Where Blockchain Is Used Mini-Diagram */}
      <section
        aria-labelledby="split-heading"
        className="rounded-3xl border border-borderc bg-surface p-6"
      >
        <h2
          id="split-heading"
          className="font-serif text-xl font-bold text-ink"
        >
          {t.chainSplitTitle}
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-800 dark:bg-teal-950/25">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
              {t.onChainLabel}
            </div>
            <ul className="mt-2.5 space-y-1.5 text-sm text-ink">
              <li>• Delegation graph (grantor, delegate, parentId, scopeId)</li>
              <li>• Numeric limits, rolling period caps &amp; weekday/hour windows</li>
              <li>• Instant revocation &amp; lazy ancestor cascade</li>
              <li>• Immutable Used / Denied / Disputed / Witness audit log</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-borderc bg-elevated/70 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-muted">
              {t.offChainLabel}
            </div>
            <ul className="mt-2.5 space-y-1.5 text-sm text-ink">
              <li>• Personal names, notes, tracking/document numbers (AES-256-GCM)</li>
              <li>• Decrypted only for grantor, delegate, co-signer, or guardian</li>
              <li>• Live 2-minute EIP-712 challenge-response against QR replay</li>
              <li>• Zero tokens or payments move through the contract</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Industry Templates */}
      <section aria-labelledby="templates-heading">
        <div className="flex items-center justify-between">
          <h2
            id="templates-heading"
            className="font-serif text-2xl font-bold tracking-tight text-ink"
          >
            {t.templatesTitle}
          </h2>
          <Link
            href="/grantor"
            className="text-sm font-semibold text-teal-700 hover:underline dark:text-teal-400"
          >
            Open Wizard →
          </Link>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between rounded-2xl border border-borderc bg-surface p-5 transition hover:border-teal-600/60"
            >
              <div>
                <span className="inline-block rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  {tpl.industry}
                </span>
                <h3 className="mt-2.5 font-serif text-base font-bold text-ink">
                  {lang === "ur" ? tpl.nameUr : tpl.nameEn}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  {lang === "ur" ? tpl.descriptionUr : tpl.descriptionEn}
                </p>
              </div>
              <Link
                href={`/grantor?template=${tpl.id}`}
                className="mt-4 inline-flex min-h-[38px] items-center justify-center rounded-xl border border-borderc bg-elevated px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-teal-600 hover:text-teal-800 dark:hover:text-teal-300"
              >
                {t.useTemplate} →
              </Link>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
