"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWallet } from "../../../lib/wallet";
import { apiFetch } from "../../../lib/api";
import { Button, Card, Input, Stepper } from "../../../components/ui";
import { PlainSummaryCard } from "../../../components/PlainSummaryCard";
import templatesData from "../../../../../shared/templates.json";

export default function NewDelegationWizard() {
  const { address, jwt } = useWallet();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [template, setTemplate] = useState<any | null>(null);
  const [delegate, setDelegate] = useState("");
  const [scopeName, setScopeName] = useState("");
  const [maxUses, setMaxUses] = useState(0);
  const [limitPerUse, setLimitPerUse] = useState("0");
  const [validDays, setValidDays] = useState(30);
  const [allowlist, setAllowlist] = useState("");

  const steps = ["Template", "Delegate", "Rules", "Review", "Sign"];

  const summaryInput = {
    scopeName: scopeName || "UNKNOWN_SCOPE",
    grantorLabel: address ? `${address.slice(0,6)}...` : "The client",
    delegateLabel: delegate ? `${delegate.slice(0,6)}...` : "Delegate",
    maxUses,
    limitPerUse,
    validUntil: Math.floor(Date.now() / 1000) + validDays * 86400,
    allowlistCount: allowlist.split(",").filter(a => a.trim()).length,
    allowlistRoot: allowlist.trim() ? "0x123..." : "0x0000000000000000000000000000000000000000000000000000000000000000",
  };

  useEffect(() => {
    const tplId = new URLSearchParams(window.location.search).get("template");
    if (tplId) {
      const found = templatesData.find((t: any) => t.id === tplId);
      if (found) {
        setTemplate(found);
        setScopeName(found.scopeName);
        setMaxUses(found.defaults.maxUses);
        setLimitPerUse(found.defaults.limitPerUse);
        setValidDays(Math.floor(found.defaults.validitySeconds / 86400));
        setAllowlist(found.defaults.allowlistExample?.join(", ") || "");
        setStep(1);
      }
    }
  }, []);

  const handleNext = () => setStep(s => Math.min(steps.length - 1, s + 1));
  const handleBack = () => setStep(s => Math.max(0, s - 1));

  const handleSelectTemplate = (tpl: any) => {
    setTemplate(tpl);
    setScopeName(tpl.scopeName);
    setMaxUses(tpl.defaults.maxUses);
    setLimitPerUse(tpl.defaults.limitPerUse);
    setValidDays(Math.floor(tpl.defaults.validitySeconds / 86400));
    setAllowlist(tpl.defaults.allowlistExample?.join(", ") || "");
    handleNext();
  };

  const handleSubmit = async () => {
    if (!jwt) return setError("Please sign in first.");
    setLoading(true);
    setError(null);
    try {
      const payload = {
        delegate,
        scopeName,
        maxUses,
        limitPerUse,
        validUntil: Math.floor(Date.now() / 1000) + validDays * 86400,
        allowlistRefs: allowlist.split(",").map(a => a.trim()).filter(Boolean),
        details: { description: template?.descriptionEn || "Custom delegation" },
      };
      const draftRes = await apiFetch<any>("/api/delegations", {
        method: "POST",
        token: jwt,
        body: payload
      });
      router.push(`/sign/${draftRes.id}`);
    } catch (err: any) {
      setError(err.message || "Failed to draft delegation");
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-24">
      <h1 className="text-3xl font-serif font-bold text-center">New Delegation</h1>

      {!jwt && (
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-4 p-4">
          <p className="text-sm text-amber-900 dark:text-amber-200">
            Connect your MetaMask wallet and sign in before submitting your delegation.
          </p>
          <Link href="/connect">
            <Button variant="secondary" className="text-xs">Connect &amp; Sign In</Button>
          </Link>
        </Card>
      )}
      
      <div className="flex justify-center mb-8">
        <Stepper steps={steps} current={step} />
      </div>

      <div className="grid md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-6">
          <Card>
            {step === 0 && (
              <div className="space-y-6">
                <h2 className="text-xl font-bold">1. Choose a Template</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Card className="cursor-pointer hover:border-orange-500 border-2" onClick={() => handleSelectTemplate({ scopeName: "CUSTOM", defaults: { maxUses: 0, limitPerUse: "0", validitySeconds: 2592000 }})}>
                    <h3 className="font-bold">Start from scratch</h3>
                    <p className="text-sm text-muted">Define custom rules</p>
                  </Card>
                  {templatesData.slice(0, 3).map((tpl: any) => (
                    <Card key={tpl.id} className="cursor-pointer hover:border-orange-500 border-2" onClick={() => handleSelectTemplate(tpl)}>
                      <h3 className="font-bold">{tpl.nameEn}</h3>
                      <p className="text-sm text-muted">{tpl.descriptionEn}</p>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-6">
                <h2 className="text-xl font-bold">2. Delegate & Action</h2>
                <div>
                  <label className="block text-sm font-bold mb-2">Delegate Address (0x...)</label>
                  <Input value={delegate} onChange={e => setDelegate(e.target.value)} placeholder="0x123..." />
                </div>
                <div>
                  <label className="block text-sm font-bold mb-2">Scope / Action</label>
                  <Input value={scopeName} onChange={e => setScopeName(e.target.value)} placeholder="e.g. COLLECT_PARCEL" />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={handleBack}>Back</Button>
                  <Button onClick={handleNext} disabled={!delegate || !scopeName}>Next</Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <h2 className="text-xl font-bold">3. Rules & Limits</h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold mb-2">Max Uses (0 = unlimited)</label>
                    <Input type="number" value={maxUses} onChange={e => setMaxUses(Number(e.target.value))} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2">Limit Per Use</label>
                    <Input type="text" value={limitPerUse} onChange={e => setLimitPerUse(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-sm font-bold mb-2">Valid For (Days)</label>
                    <Input type="number" value={validDays} onChange={e => setValidDays(Number(e.target.value))} />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold mb-2">Allowlist (Comma separated)</label>
                  <Input type="text" value={allowlist} onChange={e => setAllowlist(e.target.value)} placeholder="e.g. TRACK-1001, TRACK-1002" />
                  <p className="text-xs text-muted mt-1">If provided, the delegation can only be used for these specific references.</p>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={handleBack}>Back</Button>
                  <Button onClick={handleNext}>Next</Button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <h2 className="text-xl font-bold">4. Review</h2>
                <PlainSummaryCard input={summaryInput} lang="en" />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={handleBack}>Back</Button>
                  <Button variant="secondary" onClick={() => { const saved = JSON.parse(localStorage.getItem("my_templates") || "[]"); saved.push({ nameEn: "Saved Template", scopeName, defaults: { maxUses, limitPerUse, validitySeconds: validDays * 86400 }, descriptionEn: "Saved on this device" }); localStorage.setItem("my_templates", JSON.stringify(saved)); alert("Saved on this device!"); }}>Save as my template</Button><Button onClick={handleNext}>Next (Sign)</Button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6 text-center">
                <h2 className="text-xl font-bold">5. Sign & Submit</h2>
                <p className="text-muted">You are about to draft this delegation and sign it with your wallet. This action does not cost gas.</p>
                {error && <p className="text-red-500 text-sm">{error}</p>}
                <div className="flex justify-center gap-2 mt-4">
                  <Button variant="ghost" onClick={handleBack}>Back</Button>
                  <Button onClick={handleSubmit} isLoading={loading}>Draft & Sign &rarr;</Button>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Live Preview Card */}
        <div className="md:col-span-1">
          <div className="sticky top-24">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted mb-4">Live Preview</h3>
            <Card className="bg-gradient-to-br from-surface to-elevated">
              <div className="mb-4">
                <span className="text-xs text-muted">To</span>
                <p className="font-mono text-sm break-all">{delegate || "0x..."}</p>
              </div>
              <div className="mb-4">
                <span className="text-xs text-muted">Action</span>
                <p className="font-bold">{scopeName || "..."}</p>
              </div>
              <div className="space-y-2 text-sm border-t border-borderc pt-4">
                <div className="flex justify-between gap-2">
                  <span className="text-muted whitespace-nowrap">Max Uses:</span>
                  <span className="font-medium whitespace-nowrap">{maxUses === 0 ? "Unlimited" : maxUses}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted whitespace-nowrap">Valid Days:</span>
                  <span className="font-medium whitespace-nowrap">{validDays}</span>
                </div>
                {allowlist && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted whitespace-nowrap">Items:</span>
                    <span className="font-medium whitespace-nowrap">{allowlist.split(",").length} allowed</span>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
