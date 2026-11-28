"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ZeroAddress, ZeroHash, isAddress } from "ethers";
import { buildAllowlistTree } from "@dl/shared";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  GitFork,
  History,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { apiFetch, DelegationItem, TemplateItem } from "../../lib/api";
import { API_BASE_URL, explorerTxUrl, shortAddr } from "../../lib/config";
import {
  buildCreateDelegationTypedData,
  buildRevokeDelegationTypedData,
  hashDetails,
  normalizeDelegationParams,
} from "../../lib/eip712";
import { useI18n } from "../../lib/i18n-context";
import { validateDelegationWizard, WizardFormState } from "../../lib/validation";
import { useWallet } from "../../lib/wallet";
import { EmptyState } from "../../components/EmptyState";
import { PlainSummaryCard } from "../../components/PlainSummaryCard";
import { StatusBadge } from "../../components/StatusBadge";

type TabId = "create" | "list" | "guardian" | "approvals";

function GrantorConsoleInner() {
  const searchParams = useSearchParams();
  const initialTemplate = searchParams.get("template") ?? "";

  const { lang, t } = useI18n();
  const {
    address,
    jwt,
    personas,
    backendConfig,
    signTypedData,
    sendContractTx,
    enableDemoMode,
  } = useWallet();

  const [tab, setTab] = useState<TabId>("create");
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplate);
  const [myDelegations, setMyDelegations] = useState<DelegationItem[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<DelegationItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [loadingList, setLoadingList] = useState(false);

  // Wizard state
  const [scopeName, setScopeName] = useState("COLLECT_PARCEL");
  const [delegate, setDelegate] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [limitPerUse, setLimitPerUse] = useState("0");
  const [totalLimit, setTotalLimit] = useState("0");
  const [maxUses, setMaxUses] = useState("1");
  const [periodSeconds, setPeriodSeconds] = useState("0");
  const [periodLimit, setPeriodLimit] = useState("0");
  const [validHours, setValidHours] = useState("24");
  const [allowlistRefsText, setAllowlistRefsText] = useState("");
  const [coSigner, setCoSigner] = useState("");
  const [triggerOracle, setTriggerOracle] = useState("");
  const [canSubDelegate, setCanSubDelegate] = useState(false);
  const [allowedDaysMask, setAllowedDaysMask] = useState(0);
  const [startMinute, setStartMinute] = useState(540);
  const [endMinute, setEndMinute] = useState(1020);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<{
    delegationId: number;
    txHash: string;
  } | null>(null);

  // Revoke confirmation modal
  const [revokeTarget, setRevokeTarget] = useState<DelegationItem | null>(null);
  const [revoking, setRevoking] = useState(false);

  // Dispute modal
  const [disputeTarget, setDisputeTarget] = useState<DelegationItem | null>(null);
  const [disputeRef, setDisputeRef] = useState("");

  // Guardian state
  const [guardianInput, setGuardianInput] = useState("");
  const [guardianMsg, setGuardianMsg] = useState<string | null>(null);

  const activeScope = useMemo(
    () => backendConfig?.scopes.find((s) => s.name === scopeName),
    [backendConfig, scopeName]
  );

  useEffect(() => {
    apiFetch<{ templates: TemplateItem[] }>("/api/templates")
      .then((res) => {
        setTemplates(res.templates);
        if (initialTemplate) {
          const found = res.templates.find((x) => x.id === initialTemplate);
          if (found) applyTemplate(found);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemplate]);

  const applyTemplate = (tpl: TemplateItem) => {
    setSelectedTemplateId(tpl.id);
    setScopeName(tpl.scopeName);
    setLimitPerUse(tpl.defaults.limitPerUse);
    setTotalLimit(tpl.defaults.totalLimit);
    setMaxUses(String(tpl.defaults.maxUses));
    setPeriodSeconds(String(tpl.defaults.periodSeconds));
    setPeriodLimit(tpl.defaults.periodLimit);
    setValidHours(String(Math.max(1, Math.round(tpl.defaults.validitySeconds / 3600))));
    setAllowedDaysMask(tpl.defaults.allowedDaysMask);
    if (tpl.defaults.allowedDaysMask > 0) {
      setStartMinute(tpl.defaults.startMinute);
      setEndMinute(tpl.defaults.endMinute);
    }
    setCanSubDelegate(tpl.defaults.canSubDelegate);
    setAllowlistRefsText(tpl.defaults.allowlistExample.join("\n"));
    setDescription(lang === "ur" ? tpl.descriptionUr : tpl.descriptionEn);
  };

  const loadDelegations = useCallback(async () => {
    if (!address) return;
    setLoadingList(true);
    try {
      const q = new URLSearchParams({ grantor: address });
      if (statusFilter) q.set("status", statusFilter);
      const res = await apiFetch<{ delegations: DelegationItem[] }>(
        `/api/delegations?${q.toString()}`
      );
      setMyDelegations(res.delegations);

      const allRes = await apiFetch<{ delegations: DelegationItem[] }>(
        `/api/delegations?status=PENDING_APPROVAL`
      );
      setPendingApprovals(
        allRes.delegations.filter(
          (d) => d.rules.coSigner.toLowerCase() === address.toLowerCase()
        )
      );
    } catch {
      // keep existing
    } finally {
      setLoadingList(false);
    }
  }, [address, statusFilter]);

  useEffect(() => {
    void loadDelegations();
  }, [loadDelegations]);

  const nowSec = Math.floor(Date.now() / 1000);
  const validUntilNum = nowSec + Math.max(1, Number(validHours || "24")) * 3600;
  const allowlistRefs = useMemo(
    () =>
      allowlistRefsText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [allowlistRefsText]
  );

  const allowlistRootPreview = useMemo(() => {
    if (allowlistRefs.length === 0) return ZeroHash;
    try {
      return buildAllowlistTree(allowlistRefs).root;
    } catch {
      return ZeroHash;
    }
  }, [allowlistRefs]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreateSuccess(null);

    if (!address) {
      setFormError("Connect MetaMask or enable Demo Mode first.");
      return;
    }
    if (!backendConfig?.address) {
      setFormError("Backend config not loaded.");
      return;
    }

    const wizardState: WizardFormState = {
      delegate,
      scopeName,
      requiresLimit: Boolean(activeScope?.requiresLimit),
      oneTimeUse: Boolean(activeScope?.oneTimeUse),
      description,
      limitPerUse,
      totalLimit,
      maxUses,
      periodSeconds,
      periodLimit,
      validFrom: "0",
      validUntil: String(validUntilNum),
      coSigner,
      triggerOracle,
      allowedDaysMask,
      startMinute,
      endMinute,
      allowlistRefsText,
      grantorAddress: address,
    };
    const errors = validateDelegationWizard(wizardState);
    const firstErr = Object.values(errors)[0];
    if (firstErr) {
      setFormError(firstErr);
      return;
    }

    setSubmitting(true);
    try {
      const detailsObj = {
        description: description.trim(),
        references: allowlistRefs,
        notes: notes.trim(),
      };
      const detailsHash = hashDetails(detailsObj);
      const scopeId =
        activeScope?.id ??
        backendConfig.scopes.find((s) => s.name === scopeName)?.id;
      if (!scopeId) throw new Error(`Unknown scope: ${scopeName}`);

      const { nonce } = await apiFetch<{ nonce: string }>(
        `/api/nonce/${address}`
      );
      const deadline = Math.floor(Date.now() / 1000) + 600;
      const params = normalizeDelegationParams({
        delegate: delegate.trim(),
        scopeId,
        parentId: 0,
        validFrom: 0,
        validUntil: validUntilNum,
        maxUses: activeScope?.oneTimeUse ? 1 : Number(maxUses || "0"),
        limitPerUse: limitPerUse || "0",
        totalLimit: totalLimit || "0",
        detailsHash,
        canSubDelegate,
        allowlistRoot: allowlistRootPreview,
        coSigner: coSigner.trim() || ZeroAddress,
        triggerOracle: triggerOracle.trim() || ZeroAddress,
        periodSeconds: periodSeconds || "0",
        periodLimit: periodLimit || "0",
        allowedDaysMask,
        startMinute: allowedDaysMask > 0 ? startMinute : 0,
        endMinute: allowedDaysMask > 0 ? endMinute : 0,
        utcOffsetMinutes: 0,
      });

      const typed = buildCreateDelegationTypedData({
        chainId: backendConfig.chainId,
        contractAddress: backendConfig.address,
        params,
        grantor: address,
        nonce,
        deadline,
      });

      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );

      const res = await apiFetch<{ delegationId: number; txHash: string }>(
        "/api/relay/create",
        {
          method: "POST",
          body: {
            params,
            grantor: address,
            deadline,
            signature,
            details: detailsObj,
            allowlistRefs,
          },
        }
      );

      setCreateSuccess(res);
      await loadDelegations();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Creation failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget || !address || !backendConfig?.address) return;
    setRevoking(true);
    setFormError(null);
    try {
      const { nonce } = await apiFetch<{ nonce: string }>(
        `/api/nonce/${address}`
      );
      const deadline = Math.floor(Date.now() / 1000) + 600;
      const typed = buildRevokeDelegationTypedData({
        chainId: backendConfig.chainId,
        contractAddress: backendConfig.address,
        id: revokeTarget.id,
        nonce,
        deadline,
      });
      const signature = await signTypedData(
        typed.domain,
        typed.types,
        typed.message
      );
      await apiFetch<{ delegationId: number; txHash: string }>(
        "/api/relay/revoke",
        {
          method: "POST",
          body: {
            delegationId: revokeTarget.id,
            deadline,
            signature,
          },
        }
      );
      setRevokeTarget(null);
      await loadDelegations();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Revocation failed");
    } finally {
      setRevoking(false);
    }
  };

  const handleApproveCoSigner = async (delegationId: number) => {
    setFormError(null);
    try {
      await sendContractTx("approve", [BigInt(delegationId)]);
      await loadDelegations();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Co-signer approval failed");
    }
  };

  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget || !disputeRef.trim()) return;
    setFormError(null);
    try {
      const helper = await apiFetch<{
        args: { id: string; usageRef: string };
      }>("/api/disputes", {
        method: "POST",
        body: { delegationId: disputeTarget.id, usageRef: disputeRef.trim() },
        token: jwt,
      });
      await sendContractTx("flagDispute", [
        BigInt(helper.args.id),
        helper.args.usageRef,
      ]);
      setDisputeTarget(null);
      setDisputeRef("");
      await loadDelegations();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Dispute failed");
    }
  };

  const handleSetGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuardianMsg(null);
    if (!isAddress(guardianInput.trim())) {
      setGuardianMsg("Enter a valid EVM address (or 0x000...000 to clear).");
      return;
    }
    try {
      const txHash = await sendContractTx("setGuardian", [guardianInput.trim()]);
      setGuardianMsg(`Guardian updated on-chain (${txHash.slice(0, 12)}…)`);
    } catch (err) {
      setGuardianMsg(err instanceof Error ? err.message : "Failed to update guardian");
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-ink">
            Grantor Console
          </h1>
          <p className="mt-1 text-sm text-muted">
            Create scoped delegations, revoke instantly, manage guardians, and review co-signer approvals.
          </p>
        </div>

        {!address && (
          <button
            type="button"
            onClick={() => void enableDemoMode("sara")}
            className="min-h-[42px] rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Start as Sara (Demo Grantor)
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-borderc pb-3" role="tablist">
        {[
          { id: "create" as TabId, label: "New Delegation", testId: "tab-create" },
          { id: "list" as TabId, label: `My Delegations (${myDelegations.length})`, testId: "tab-list" },
          { id: "guardian" as TabId, label: "Guardian Settings", testId: "tab-guardian" },
          { id: "approvals" as TabId, label: `Co-Signer Approvals (${pendingApprovals.length})`, testId: "tab-approvals" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            data-testid={item.testId}
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === item.id
                ? "bg-teal-700 text-white"
                : "border border-borderc bg-surface text-ink hover:border-teal-600"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
        >
          {formError}
        </div>
      )}

      {/* TAB 1: WIZARD */}
      {tab === "create" && (
        <form onSubmit={handleCreate} className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-5 rounded-3xl border border-borderc bg-surface p-6 lg:col-span-2">
            {/* Template picker */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-muted">
                Industry Template (Optional)
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`tpl-${tpl.id}`}
                    onClick={() => applyTemplate(tpl)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      selectedTemplateId === tpl.id
                        ? "border-teal-700 bg-teal-700/10 text-teal-800 dark:text-teal-300"
                        : "border-borderc bg-elevated text-ink hover:border-teal-600"
                    }`}
                  >
                    {lang === "ur" ? tpl.nameUr : tpl.nameEn}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-muted">
                  Scope
                </label>
                <select
                  value={scopeName}
                  onChange={(e) => setScopeName(e.target.value)}
                  data-testid="wizard-scope"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
                >
                  {(backendConfig?.scopes ?? []).map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  {!backendConfig && (
                    <option value="COLLECT_PARCEL">COLLECT_PARCEL</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted">
                  Validity Duration (Hours)
                </label>
                <input
                  type="number"
                  min="1"
                  max="8760"
                  value={validHours}
                  onChange={(e) => setValidHours(e.target.value)}
                  data-testid="wizard-hours"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-muted">
                  Delegate Wallet Address
                </label>
                {personas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {personas
                      .filter((p) => p.address !== address)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          data-testid={`quick-delegate-${p.id}`}
                          onClick={() => setDelegate(p.address)}
                          className="rounded-lg border border-borderc bg-elevated px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-teal-600"
                        >
                          Use {p.name}
                        </button>
                      ))}
                  </div>
                )}
              </div>
              <input
                type="text"
                value={delegate}
                onChange={(e) => setDelegate(e.target.value)}
                placeholder="0x..."
                data-testid="wizard-delegate"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted">
                Private Description (Encrypted Off-Chain)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Collect DHL parcel #123 from Gulberg depot"
                data-testid="wizard-description"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted">
                Allowlist References (Optional — one per line, Merkle-hashed on-chain)
              </label>
              <textarea
                rows={2}
                value={allowlistRefsText}
                onChange={(e) => setAllowlistRefsText(e.target.value)}
                placeholder="TRACK-PK-1001"
                data-testid="wizard-allowlist"
                className="mt-1 w-full rounded-xl border border-borderc bg-canvas p-3 font-mono text-xs text-ink"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
            >
              {showAdvanced ? "Hide Advanced Rules ▲" : "Show Advanced Rules (Limits, Co-Signer, Sub-Delegation, Window) ▼"}
            </button>

            {showAdvanced && (
              <div className="space-y-4 rounded-2xl border border-borderc bg-elevated/60 p-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-muted">
                      Limit Per Use
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={limitPerUse}
                      onChange={(e) => setLimitPerUse(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-borderc bg-surface px-3 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted">
                      Total Limit
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={totalLimit}
                      onChange={(e) => setTotalLimit(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-borderc bg-surface px-3 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted">
                      Max Uses (0 = unlimited)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={activeScope?.oneTimeUse ? "1" : maxUses}
                      disabled={Boolean(activeScope?.oneTimeUse)}
                      onChange={(e) => setMaxUses(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-borderc bg-surface px-3 text-sm text-ink disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-muted">
                      Co-Signer Address (Optional)
                    </label>
                    <input
                      type="text"
                      value={coSigner}
                      onChange={(e) => setCoSigner(e.target.value)}
                      placeholder="0x..."
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-borderc bg-surface px-3 font-mono text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted">
                      Trigger Oracle Address (Optional)
                    </label>
                    <input
                      type="text"
                      value={triggerOracle}
                      onChange={(e) => setTriggerOracle(e.target.value)}
                      placeholder="0x..."
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-borderc bg-surface px-3 font-mono text-xs text-ink"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={canSubDelegate}
                    onChange={(e) => setCanSubDelegate(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                  Allow delegate to sub-delegate a narrower subset
                </label>

                <div>
                  <label className="block text-xs font-semibold text-muted">
                    Private Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes stored encrypted off-chain"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-borderc bg-surface px-3 text-sm text-ink"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              data-testid="wizard-submit"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-50"
            >
              <PlusCircle className="h-4 w-4" />
              {submitting
                ? "Signing & Submitting via Gasless Relayer..."
                : "Sign EIP-712 Permit & Create Delegation"}
            </button>

            {createSuccess && (
              <div
                data-testid="create-success-banner"
                className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                  Delegation #{createSuccess.delegationId} Created!
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs">
                  <span>Tx: {shortAddr(createSuccess.txHash)}</span>
                  <a
                    href={explorerTxUrl(createSuccess.txHash, backendConfig?.chainId)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                  <Link
                    href={`/graph/${createSuccess.delegationId}`}
                    className="underline"
                  >
                    View Graph
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Live Plain-Language Summary Sidebar */}
          <div className="space-y-4">
            <PlainSummaryCard
              lang={lang}
              input={{
                scopeName,
                grantorLabel: address ? shortAddr(address) : "You",
                delegateLabel: delegate ? shortAddr(delegate) : "Delegate",
                validUntil: validUntilNum,
                maxUses: activeScope?.oneTimeUse ? 1 : Number(maxUses || "0"),
                limitPerUse,
                totalLimit,
                periodSeconds: Number(periodSeconds || "0"),
                periodLimit,
                allowedDaysMask,
                startMinute,
                endMinute,
                allowlistRoot: allowlistRootPreview,
                allowlistCount: allowlistRefs.length,
                coSigner: coSigner || ZeroAddress,
                triggerOracle: triggerOracle || ZeroAddress,
                canSubDelegate,
              }}
            />

            <div className="rounded-2xl border border-borderc bg-surface p-4 text-xs text-muted">
              <div className="font-bold text-ink">Zero-Custody Guarantee</div>
              <p className="mt-1 leading-relaxed">
                Your wallet signs an EIP-712 permit. The gasless relayer submits it on-chain, while your private description and allowlist references are encrypted with AES-256-GCM.
              </p>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: MY DELEGATIONS */}
      {tab === "list" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="min-h-[40px] rounded-xl border border-borderc bg-surface px-3 text-sm text-ink"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="PENDING_TRIGGER">Pending Trigger</option>
              <option value="REVOKED">Revoked</option>
              <option value="CONSUMED">Consumed</option>
              <option value="EXPIRED">Expired</option>
            </select>
            <button
              type="button"
              onClick={() => void loadDelegations()}
              className="min-h-[40px] rounded-xl border border-borderc bg-surface px-3 text-xs font-semibold text-ink hover:border-teal-600"
            >
              Refresh
            </button>
          </div>

          {loadingList ? (
            <div className="rounded-2xl border border-borderc bg-surface p-8 text-center text-sm text-muted">
              Loading delegations...
            </div>
          ) : myDelegations.length === 0 ? (
            <EmptyState
              title={t.noItems}
              description="Create a delegation in the New Delegation tab to see it here."
            />
          ) : (
            <div className="grid gap-4">
              {myDelegations.map((d) => (
                <div
                  key={d.id}
                  data-testid={`grantor-delegation-${d.id}`}
                  className={`rounded-2xl border bg-surface p-5 transition ${
                    d.revoked
                      ? "border-rose-300/70 opacity-85 dark:border-rose-900"
                      : "border-borderc"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-ink">
                          #{d.id}
                        </span>
                        <span className="rounded-lg bg-elevated px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                          {d.scopeName}
                        </span>
                        <StatusBadge status={d.status} />
                      </div>
                      <p className="mt-2 text-sm text-ink">
                        {lang === "ur" ? d.summary.ur : d.summary.en}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-4 font-mono text-xs text-muted">
                        <span>Delegate: {shortAddr(d.delegate)}</span>
                        <span>Uses: {d.usesCount}/{d.maxUses || "∞"}</span>
                        <span>Used: {d.usedTotal}/{d.totalLimit === "0" ? "∞" : d.totalLimit}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/graph/${d.id}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-borderc bg-elevated px-3 text-xs font-semibold text-ink hover:border-teal-600"
                      >
                        <GitFork className="h-3.5 w-3.5" />
                        {t.viewGraph}
                      </Link>
                      <Link
                        href={`/history/${d.id}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-borderc bg-elevated px-3 text-xs font-semibold text-ink hover:border-teal-600"
                      >
                        <History className="h-3.5 w-3.5" />
                        {t.viewHistory}
                      </Link>
                      <a
                        href={`${API_BASE_URL}/api/export/${d.id}?format=json`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-borderc bg-elevated px-3 text-xs font-semibold text-ink hover:border-teal-600"
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </a>
                      <a
                        href={`${API_BASE_URL}/api/export/${d.id}?format=pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-borderc bg-elevated px-3 text-xs font-semibold text-ink hover:border-teal-600"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </a>
                      <button
                        type="button"
                        onClick={() => setDisputeTarget(d)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Dispute
                      </button>
                      {!d.revoked && (
                        <button
                          type="button"
                          data-testid={`revoke-btn-${d.id}`}
                          onClick={() => setRevokeTarget(d)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-rose-700 px-3 text-xs font-bold text-white transition hover:bg-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t.revokeNow}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GUARDIAN */}
      {tab === "guardian" && (
        <form
          onSubmit={handleSetGuardian}
          className="max-w-xl space-y-4 rounded-3xl border border-borderc bg-surface p-6"
        >
          <div className="flex items-center gap-2 font-serif text-xl font-bold text-ink">
            <ShieldCheck className="h-5 w-5 text-teal-700" />
            Emergency Guardian Settings
          </div>
          <p className="text-sm text-muted">
            Your guardian can revoke any of your delegations in an emergency (direct wallet transaction).
          </p>
          <input
            type="text"
            value={guardianInput}
            onChange={(e) => setGuardianInput(e.target.value)}
            placeholder="Guardian address (0x...)"
            className="min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 font-mono text-sm text-ink"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Set Guardian On-Chain
          </button>
          {guardianMsg && (
            <p className="text-sm font-medium text-teal-800 dark:text-teal-300">
              {guardianMsg}
            </p>
          )}
        </form>
      )}

      {/* TAB 4: PENDING APPROVALS */}
      {tab === "approvals" && (
        <div className="space-y-4">
          {pendingApprovals.length === 0 ? (
            <EmptyState
              title="No pending co-signer approvals"
              description="Delegations naming your wallet as co-signer will appear here."
            />
          ) : (
            pendingApprovals.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-surface p-5 dark:border-amber-800"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold">#{d.id}</span>
                    <StatusBadge status={d.status} />
                  </div>
                  <p className="mt-1 text-sm text-ink">{d.summary.en}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleApproveCoSigner(d.id)}
                  className="min-h-[42px] rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  Approve from Wallet
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* REVOKE CONFIRMATION MODAL */}
      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md animate-cascade-drop rounded-3xl border border-rose-300 bg-surface p-6 shadow-2xl dark:border-rose-800">
            <h2 className="font-serif text-xl font-bold text-rose-800 dark:text-rose-300">
              Revoke Delegation #{revokeTarget.id}?
            </h2>
            <p className="mt-2 text-sm text-muted">
              This immediately invalidates #{revokeTarget.id} and all of its sub-delegations on-chain via gasless signature.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="min-h-[42px] rounded-xl border border-borderc px-4 text-sm font-semibold text-ink"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={revoking}
                data-testid="confirm-revoke-btn"
                onClick={() => void handleRevoke()}
                className="min-h-[42px] rounded-xl bg-rose-700 px-5 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {revoking ? "Revoking..." : t.confirmRevoke}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DISPUTE MODAL */}
      {disputeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleDisputeSubmit}
            className="w-full max-w-md rounded-3xl border border-borderc bg-surface p-6 shadow-2xl"
          >
            <h2 className="font-serif text-xl font-bold text-ink">
              Flag Dispute on #{disputeTarget.id}
            </h2>
            <p className="mt-1 text-xs text-muted">
              Enter the usage reference string or 32-byte hash to flag on-chain via your wallet.
            </p>
            <input
              type="text"
              required
              value={disputeRef}
              onChange={(e) => setDisputeRef(e.target.value)}
              placeholder="TRACK-PK-1001"
              className="mt-3 min-h-[44px] w-full rounded-xl border border-borderc bg-canvas px-3 text-sm text-ink"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeTarget(null)}
                className="min-h-[40px] rounded-xl border border-borderc px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-amber-700 px-4 text-sm font-semibold text-white hover:bg-amber-800"
              >
                Submit flagDispute
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function GrantorPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading grantor console...</div>}>
      <GrantorConsoleInner />
    </Suspense>
  );
}
