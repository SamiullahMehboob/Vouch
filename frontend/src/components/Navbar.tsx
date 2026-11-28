"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { usePathname } from "next/navigation";
import {
  Bell,
    Menu,
  Moon,
  ShieldCheck,
  Sun,
  Wallet as WalletIcon,
  X,
  AlertTriangle,
} from "lucide-react";
import { shortAddr } from "../lib/config";
import { useTheme } from "../lib/theme";
import { useWallet } from "../lib/wallet";

export function Navbar() {
  const pathname = usePathname();
    const { theme, toggleTheme } = useTheme();
  const {
    mode,
    address,
    wrongNetwork,
    jwt,
    toasts,
    dismissToast,
        
    connectMetaMask,
    switchOrAddTargetNetwork,
    signInWithWallet,
    backendError,
  } = useWallet();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

    const navItems = [
    { href: "/", label: "Home" },
    { href: "/use-cases", label: "Use Cases" },
    { href: "/dashboard", label: "Dashboard" },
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
      

      {backendError && (
        <div className="border-b border-rose-300 bg-rose-50 px-4 py-1.5 text-center text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
          Backend API unreachable ({backendError}) — start backend on port 3001.
        </div>
      )}

      {wrongNetwork && (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-amber-300 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100">
          <AlertTriangle className="h-4 w-4" />
          <span>Wrong Network</span>
          <button
            type="button"
            onClick={() => void switchOrAddTargetNetwork()}
            className="rounded-lg bg-amber-800 px-3 py-1 text-white hover:bg-amber-900"
          >
            Switch Network
          </button>
        </div>
      )}

      <header className="sticky top-0 z-40 border-b border-borderc bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2 text-ink focus:outline-none"
            >
              <Image src="/brand/vouch-mark.svg" alt="Vouch" width={36} height={36} className="rounded-xl" />
              <span className="font-serif text-lg font-bold tracking-tight">Vouch</span>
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
                    className={`relative rounded-xl px-3 py-2 text-sm font-medium transition ${
                      active ? "text-orange-700 dark:text-orange-300" : "text-muted hover:text-ink"
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="nav-pill"
                        className="absolute inset-0 z-[-1] rounded-xl bg-orange-600/10 dark:bg-orange-400/15"
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-borderc bg-elevated text-ink transition hover:border-orange-600"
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
                onClick={() => {
                  setMobileOpen(false);
                  setNotifOpen((v) => !v);
                }}
                aria-label="Notifications"
                className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-borderc bg-elevated text-ink transition hover:border-orange-600"
              >
                <Bell className="h-4 w-4" />
                {toasts.length > 0 && (
                  <span className="absolute -end-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-orange-600 text-[10px] font-bold text-white">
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
                            {toast.messageEn}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            
            <div className="flex items-center gap-1.5">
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
                  className="hidden min-h-[38px] items-center gap-1.5 rounded-xl border border-borderc bg-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-orange-600 sm:inline-flex"
                >
                  <WalletIcon className="h-3.5 w-3.5" />
                  Connect MetaMask
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setMobileOpen((v) => !v);
              }}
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

        <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-borderc bg-surface md:hidden"
          >
            <div className="flex flex-col gap-1 px-4 py-3">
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
              {!(mode === "metamask" && address) && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void handleMetaMask();
                  }}
                  className="mt-2 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-700"
                >
                  <WalletIcon className="h-4 w-4" />
                  Connect MetaMask
                </button>
              )}
            </div>
          </motion.nav>
        )}
        </AnimatePresence>
      </header>

      {/* Live Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 end-4 z-50 flex max-w-sm flex-col gap-2">
          {toasts.slice(0, 2).map((toast) => (
            <div
              key={toast.id}
              className="flex items-start justify-between gap-3 rounded-2xl border border-orange-300 bg-surface p-3.5 shadow-lg dark:border-orange-700"
            >
              <div className="text-xs">
                <div className="font-bold text-orange-700 dark:text-orange-300">
                  {toast.title}
                </div>
                <div className="mt-0.5 text-ink">
                  {toast.messageEn}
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
