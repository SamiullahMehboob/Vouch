"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Globe,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  Wallet as WalletIcon,
  X,
  AlertTriangle,
} from "lucide-react";
import { shortAddr } from "../lib/config";
import { useI18n } from "../lib/i18n-context";
import { useTheme } from "../lib/theme";
import { PersonaId, useWallet } from "../lib/wallet";

export function Navbar() {
  const pathname = usePathname();
  const { lang, toggleLang, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const {
    mode,
    address,
    wrongNetwork,
    jwt,
    personas,
    activePersonaId,
    toasts,
    dismissToast,
    enableDemoMode,
    switchPersona,
    disableDemoMode,
    connectMetaMask,
    switchOrAddTargetNetwork,
    signInWithWallet,
    backendError,
  } = useWallet();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const navItems = [
    { href: "/", label: t.navHome },
    { href: "/grantor", label: t.navGrantor },
    { href: "/delegate", label: t.navDelegate },
    { href: "/verifier", label: t.navVerifier },
    { href: "/adapters", label: "Adapters" },
    { href: "/admin", label: t.navAdmin },
  ];

  const handleMetaMask = async () => {
    setWalletError(null);
    try {
      await connectMetaMask();
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : "Failed to connect");
    }
  };

  return (
    <>
      {mode === "demo" && (
        <div
          className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-center text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
          data-testid="demo-mode-banner"
        >
          <span>{t.demoBanner}</span>
          {address && (
            <span className="ms-2 font-mono opacity-80">({shortAddr(address)})</span>
          )}
        </div>
      )}

      {backendError && (
        <div className="border-b border-rose-300 bg-rose-50 px-4 py-1.5 text-center text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
          Backend API unreachable ({backendError}) — start backend on port 3001.
        </div>
      )}

      {wrongNetwork && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-amber-300 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100">
          <AlertTriangle className="h-4 w-4" />
          <span>{t.wrongNetwork}</span>
          <button
            type="button"
            onClick={() => void switchOrAddTargetNetwork()}
            className="rounded-lg bg-amber-800 px-3 py-1 text-white hover:bg-amber-900"
          >
            {t.switchNetwork}
          </button>
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-borderc bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-ink focus:outline-none"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <div className="font-serif text-base font-bold tracking-tight">
                  {t.brand}
                </div>
                <div className="hidden text-[11px] text-muted sm:block">
                  {t.tagline}
                </div>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
              {navItems.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-xl px-3 py-2 text-sm font-medium transition ${
                      active
                        ? "bg-teal-700/10 text-teal-800 dark:bg-teal-400/15 dark:text-teal-300"
                        : "text-muted hover:bg-elevated hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Language toggle */}
            <button
              type="button"
              onClick={toggleLang}
              data-testid="lang-toggle"
              aria-label="Toggle language"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-borderc bg-elevated px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-teal-600"
            >
              <Globe className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              {lang === "en" ? "اردو" : "EN"}
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-borderc bg-elevated text-ink transition hover:border-teal-600"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-borderc bg-elevated text-ink transition hover:border-teal-600"
              >
                <Bell className="h-4 w-4" />
                {toasts.length > 0 && (
                  <span className="absolute -end-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                    {toasts.length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute end-0 mt-2 w-80 rounded-2xl border border-borderc bg-surface p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted">
                      Live Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-muted hover:text-ink"
                    >
                      Close
                    </button>
                  </div>
                  {toasts.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted">
                      No live alerts yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {toasts.map((toast) => (
                        <li
                          key={toast.id}
                          className="rounded-xl border border-borderc bg-elevated p-2.5 text-xs"
                        >
                          <div className="font-semibold text-ink">{toast.title}</div>
                          <div className="mt-0.5 text-muted">
                            {lang === "ur" ? toast.messageUr : toast.messageEn}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Demo Persona Switcher or Connect */}
            {mode === "demo" ? (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Select demo persona"
                  data-testid="persona-select"
                  value={activePersonaId}
                  onChange={(e) => void switchPersona(e.target.value as PersonaId)}
                  className="min-h-[38px] rounded-xl border border-teal-600/40 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-950 focus:outline-none dark:bg-teal-950/60 dark:text-teal-100"
                >
                  {personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.roleLabel})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={disableDemoMode}
                  title="Exit Demo Mode"
                  className="hidden min-h-[38px] rounded-xl border border-borderc px-2.5 text-xs text-muted hover:text-ink sm:inline-flex sm:items-center"
                >
                  Exit
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void enableDemoMode("sara")}
                  data-testid="enable-demo-btn"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  {t.demoMode}
                </button>
                {mode === "metamask" && address ? (
                  <button
                    type="button"
                    onClick={() => void signInWithWallet()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-borderc bg-elevated px-3 py-1.5 font-mono text-xs font-semibold text-ink"
                  >
                    {shortAddr(address)}
                    {jwt && (
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleMetaMask()}
                    className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-borderc bg-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-teal-600 sm:inline-flex"
                  >
                    <WalletIcon className="h-3.5 w-3.5" />
                    {t.connectMetaMask}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle menu"
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-borderc bg-elevated md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {walletError && (
          <div className="border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-center text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {walletError}
          </div>
        )}

        {mobileOpen && (
          <nav className="border-t border-borderc bg-surface px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-elevated"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* Live Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 end-4 z-50 flex max-w-sm flex-col gap-2">
          {toasts.slice(0, 2).map((toast) => (
            <div
              key={toast.id}
              className="flex items-start justify-between gap-3 rounded-2xl border border-teal-300 bg-surface p-3.5 shadow-lg dark:border-teal-800"
            >
              <div className="text-xs">
                <div className="font-bold text-teal-800 dark:text-teal-300">
                  {toast.title}
                </div>
                <div className="mt-0.5 text-ink">
                  {lang === "ur" ? toast.messageUr : toast.messageEn}
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
