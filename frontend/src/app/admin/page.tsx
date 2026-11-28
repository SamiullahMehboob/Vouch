"use client";

import React, { useCallback, useEffect, useState } from "react";
import { isAddress, keccak256, toUtf8Bytes } from "ethers";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, BadgeCheck, PauseCircle, PlayCircle, Shield } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useI18n } from "../../lib/i18n-context";
import { useWallet } from "../../lib/wallet";
import { EmptyState } from "../../components/EmptyState";

interface StatsResponse {
  totalDelegations: number;
  activeDelegations: number;
  revokedDelegations: number;
  consumedDelegations: number;
  totalUses: number;
  totalDenials: number;
  totalDisputes: number;
  totalWitnesses: number;
  openAnomalies: number;
  byScope: { scopeName: string | null; count: number }[];
  byStatus: { status: number; statusLabel: string; count: number }[];
  byDay: { day: string; count: number }[];
}

interface AnomalyItem {
  id: number;
  delegationId: number | null;
  ruleCode: string;
  severity: string;
  messageEn: string;
  messageUr: string;
  createdAt: number;
}

const PIE_COLORS = ["#0f766e", "#d97706", "#be123c", "#475569", "#0284c7"];

export default function AdminPage() {
  const { lang } = useI18n();
  const { jwt, sendContractTx } = useWallet();

  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Scope registration
  const [scopeName, setScopeName] = useState("");
  const [requiresLimit, setRequiresLimit] = useState(false);
  const [oneTimeUse, setOneTimeUse] = useState(false);
  const [allowSubDelegation, setAllowSubDelegation] = useState(false);

  // Verifier role
  const [roleAddr, setRoleAddr] = useState("");

  // Identity attestation
  const [idAddr, setIdAddr] = useState("");
  const [idName, setIdName] = useState("");
  const [idVerifier, setIdVerifier] = useState("CivicRegistry");
  const [idLevel, setIdLevel] = useState("VERIFIED");

  const loadDashboard = useCallback(async () => {
    try {
      const [s, a] = await Promise.all([
        apiFetch<StatsResponse>("/api/stats"),
        apiFetch<{ anomalies: AnomalyItem[] }>("/api/anomalies"),
      ]);
      setStats(s);
      setAnomalies(a.anomalies);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const runAdminTx = async (fn: string, args: unknown[], label: string) => {
    setMsg(null);
    setErr(null);
    try {
      const txHash = await sendContractTx(fn, args);
      setMsg(`${label} succeeded (${txHash.slice(0, 12)}…)`);
      await loadDashboard();
    } catch (e) {
      setErr(e instanceof Error ? e.message : `${label} failed`);
    }
  };

  const handleRegisterScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeName.trim()) return;
    await runAdminTx(
      "registerScope",
      [scopeName.trim().toUpperCase(), requiresLimit, oneTimeUse, allowSubDelegation],
      "Register scope"
    );
  };

  const handleRoleToggle = async (grant: boolean) => {
    if (!isAddress(roleAddr.trim())) {
      setErr("Invalid EVM address for verifier role.");
      return;
    }
    const verifierRole = keccak256(toUtf8Bytes("VERIFIER_ROLE"));
    await runAdminTx(
      grant ? "grantRole" : "revokeRole",
      [verifierRole, roleAddr.trim()],
      grant ? "Grant VERIFIER_ROLE" : "Revoke VERIFIER_ROLE"
    );
  };

  const handleAttestIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch("/api/identities", {
        method: "POST",
        token: jwt,
        body: {
          address: idAddr.trim(),
          displayName: idName.trim(),
          verifiedBy: idVerifier.trim(),
          level: idLevel,
          isDemoPersona: true,
        },
      });
      setMsg(`Attested identity badge for ${idName.trim()}`);
      setIdAddr("");
      setIdName("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to attest identity (Admin JWT required)");
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-ink">
            Admin &amp; Compliance Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted">
            Monitor delegation activity, anomaly alerts, scopes, verifier roles, and identity badges.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void runAdminTx("pause", [], "Pause registry")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-bold text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <PauseCircle className="h-4 w-4" />
            Pause
          </button>
          <button
            type="button"
            onClick={() => void runAdminTx("unpause", [], "Unpause registry")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <PlayCircle className="h-4 w-4" />
            Unpause
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          {err}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Total Delegations", value: stats?.totalDelegations ?? 0 },
          { label: "Active", value: stats?.activeDelegations ?? 0 },
          { label: "Total Uses", value: stats?.totalUses ?? 0 },
          { label: "Revocations", value: stats?.revokedDelegations ?? 0 },
          { label: "Denied Attempts", value: stats?.totalDenials ?? 0 },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-borderc bg-surface p-4"
          >
            <div className="text-xs font-semibold text-muted">{kpi.label}</div>
            <div className="mt-1 font-serif text-3xl font-bold text-ink">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-borderc bg-surface p-6">
          <h2 className="font-serif text-lg font-bold text-ink">
            Delegations by Day
          </h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats?.byDay ?? []}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="day" fontSize={11} />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip />
                <Bar dataKey="count" fill="#0f766e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-3xl border border-borderc bg-surface p-6">
          <h2 className="font-serif text-lg font-bold text-ink">
            Per-Industry / Scope Breakdown
          </h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats?.byScope ?? []}
                  dataKey="count"
                  nameKey="scopeName"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label
                >
                  {(stats?.byScope ?? []).map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={PIE_COLORS[idx % PIE_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Anomaly Alerts */}
      <section className="rounded-3xl border border-borderc bg-surface p-6">
        <div className="flex items-center gap-2 font-serif text-xl font-bold text-ink">
          <AlertTriangle className="h-5 w-5 text-amber-600" />
          Anomaly Alerts ({anomalies.length})
        </div>
        {anomalies.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No anomalies detected"
              description="Off-hours usage, rapid bursts, repeated denials, and break-glass triggers appear here."
            />
          </div>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {anomalies.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/60 p-3.5 text-sm dark:border-amber-800 dark:bg-amber-950/30"
              >
                <div>
                  <span className="font-mono text-xs font-bold text-amber-900 dark:text-amber-200">
                    [{a.severity}] {a.ruleCode}
                  </span>
                  <p className="mt-0.5 text-ink">
                    {lang === "ur" ? a.messageUr : a.messageEn}
                  </p>
                </div>
                {a.delegationId && (
                  <span className="font-mono text-xs text-muted">
                    Delegation #{a.delegationId}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Admin Controls */}
      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleRegisterScope}
          className="space-y-3 rounded-3xl border border-borderc bg-surface p-5"
        >
          <div className="font-serif text-lg font-bold text-ink">
            Register Scope
          </div>
          <input
            type="text"
            value={scopeName}
            onChange={(e) => setScopeName(e.target.value)}
            placeholder="SCOPE_NAME"
            className="min-h-[42px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-xs text-ink"
          />
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={requiresLimit}
              onChange={(e) => setRequiresLimit(e.target.checked)}
            />
            Requires Numeric Limit
          </label>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={oneTimeUse}
              onChange={(e) => setOneTimeUse(e.target.checked)}
            />
            One-Time Use
          </label>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={allowSubDelegation}
              onChange={(e) => setAllowSubDelegation(e.target.checked)}
            />
            Allow Sub-Delegation
          </label>
          <button
            type="submit"
            className="min-h-[40px] w-full rounded-xl bg-teal-700 text-xs font-bold text-white hover:bg-teal-800"
          >
            Register Scope On-Chain
          </button>
        </form>

        <div className="space-y-3 rounded-3xl border border-borderc bg-surface p-5">
          <div className="flex items-center gap-2 font-serif text-lg font-bold text-ink">
            <Shield className="h-4 w-4 text-teal-700" />
            Verifier Role Management
          </div>
          <input
            type="text"
            value={roleAddr}
            onChange={(e) => setRoleAddr(e.target.value)}
            placeholder="Verifier address (0x...)"
            className="min-h-[42px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-xs text-ink"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleRoleToggle(true)}
              className="min-h-[40px] flex-1 rounded-xl bg-teal-700 text-xs font-bold text-white"
            >
              Grant Role
            </button>
            <button
              type="button"
              onClick={() => void handleRoleToggle(false)}
              className="min-h-[40px] flex-1 rounded-xl border border-rose-300 bg-rose-50 text-xs font-bold text-rose-900"
            >
              Revoke Role
            </button>
          </div>
        </div>

        <form
          onSubmit={handleAttestIdentity}
          className="space-y-3 rounded-3xl border border-borderc bg-surface p-5"
        >
          <div className="flex items-center gap-2 font-serif text-lg font-bold text-ink">
            <BadgeCheck className="h-4 w-4 text-teal-700" />
            Attest Identity Badge
          </div>
          <input
            type="text"
            required
            value={idAddr}
            onChange={(e) => setIdAddr(e.target.value)}
            placeholder="Wallet address (0x...)"
            className="min-h-[40px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-xs text-ink"
          />
          <input
            type="text"
            required
            value={idName}
            onChange={(e) => setIdName(e.target.value)}
            placeholder="Display Name (e.g. Ali Courier)"
            className="min-h-[40px] w-full rounded-xl border border-borderc bg-canvas px-3 text-xs text-ink"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={idVerifier}
              onChange={(e) => setIdVerifier(e.target.value)}
              placeholder="Issuer"
              className="min-h-[40px] rounded-xl border border-borderc bg-canvas px-3 text-xs text-ink"
            />
            <select
              value={idLevel}
              onChange={(e) => setIdLevel(e.target.value)}
              className="min-h-[40px] rounded-xl border border-borderc bg-canvas px-2 text-xs text-ink"
            >
              <option value="VERIFIED">VERIFIED</option>
              <option value="KYC_BASIC">KYC_BASIC</option>
              <option value="NOTARY">NOTARY</option>
            </select>
          </div>
          <button
            type="submit"
            className="min-h-[40px] w-full rounded-xl bg-teal-700 text-xs font-bold text-white"
          >
            Save Badge
          </button>
        </form>
      </div>
    </div>
  );
}
