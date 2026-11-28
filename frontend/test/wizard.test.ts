// @vitest-environment node
import { describe, it, expect } from "vitest";
import { Wallet } from "ethers";
import {
  validateDelegationWizard,
  validateSubDelegationSubset,
  WizardFormState,
} from "../src/lib/validation";

function baseForm(): WizardFormState {
  return {
    delegate: Wallet.createRandom().address,
    scopeName: "COLLECT_PARCEL",
    requiresLimit: false,
    oneTimeUse: true,
    description: "Collect parcel #123",
    limitPerUse: "0",
    totalLimit: "0",
    maxUses: "1",
    periodSeconds: "0",
    periodLimit: "0",
    validFrom: "0",
    validUntil: String(Math.floor(Date.now() / 1000) + 3600),
    coSigner: "",
    triggerOracle: "",
    allowedDaysMask: 0,
    startMinute: 0,
    endMinute: 0,
    allowlistRefsText: "TRACK-1",
  };
}

describe("Delegation wizard validation", () => {
  it("passes valid parcel delegation", () => {
    const errs = validateDelegationWizard(baseForm());
    expect(Object.keys(errs)).toHaveLength(0);
  });

  it("requires limitPerUse > 0 when scope.requiresLimit is true", () => {
    const errs = validateDelegationWizard({
      ...baseForm(),
      scopeName: "APPROVE_PAYMENT",
      requiresLimit: true,
      limitPerUse: "0",
    });
    expect(errs.limitPerUse).toBeTruthy();
  });

  it("rejects delegate equal to grantor", () => {
    const f = baseForm();
    const errs = validateDelegationWizard({
      ...f,
      grantorAddress: f.delegate,
    });
    expect(errs.delegate).toBeTruthy();
  });

  it("enforces sub-delegation subset bounds", () => {
    const now = Math.floor(Date.now() / 1000);
    const errs = validateSubDelegationSubset(
      {
        validFrom: now,
        validUntil: now + 3600,
        limitPerUse: "100",
        totalLimit: "500",
        usedTotal: "450",
        maxUses: 5,
        usesCount: 3,
      },
      {
        delegate: Wallet.createRandom().address,
        validUntil: now + 7200,
        limitPerUse: "150",
        totalLimit: "100",
        maxUses: 4,
      }
    );
    expect(errs.validUntil).toBeTruthy();
    expect(errs.limitPerUse).toBeTruthy();
    expect(errs.totalLimit).toBeTruthy();
    expect(errs.maxUses).toBeTruthy();
  });
});
