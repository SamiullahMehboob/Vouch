import { isAddress } from "ethers";

export interface WizardFormState {
  delegate: string;
  scopeName: string;
  requiresLimit: boolean;
  oneTimeUse: boolean;
  description: string;
  limitPerUse: string;
  totalLimit: string;
  maxUses: string;
  periodSeconds: string;
  periodLimit: string;
  validFrom: string;
  validUntil: string;
  coSigner: string;
  triggerOracle: string;
  allowedDaysMask: number;
  startMinute: number;
  endMinute: number;
  allowlistRefsText: string;
  grantorAddress?: string;
}

export interface ValidationErrors {
  [field: string]: string;
}

export function validateDelegationWizard(
  form: WizardFormState
): ValidationErrors {
  const errors: ValidationErrors = {};

  if (!form.delegate.trim() || !isAddress(form.delegate.trim())) {
    errors.delegate = "Enter a valid EVM delegate address (0x...).";
  } else if (
    form.grantorAddress &&
    form.delegate.trim().toLowerCase() === form.grantorAddress.toLowerCase()
  ) {
    errors.delegate = "Delegate address cannot be the same as the grantor.";
  }

  if (!form.description.trim()) {
    errors.description = "Provide a brief description for the off-chain vault.";
  }

  const limitPerUse = Number(form.limitPerUse || "0");
  const totalLimit = Number(form.totalLimit || "0");
  if (!Number.isInteger(limitPerUse) || limitPerUse < 0) {
    errors.limitPerUse = "Limit per use must be a non-negative integer.";
  }
  if (form.requiresLimit && limitPerUse <= 0) {
    errors.limitPerUse = "This scope requires a per-use limit greater than 0.";
  }
  if (!Number.isInteger(totalLimit) || totalLimit < 0) {
    errors.totalLimit = "Total limit must be a non-negative integer.";
  }
  if (totalLimit > 0 && limitPerUse > totalLimit) {
    errors.totalLimit = "Total limit cannot be smaller than the per-use limit.";
  }

  const periodSec = Number(form.periodSeconds || "0");
  const periodLim = Number(form.periodLimit || "0");
  if ((periodSec > 0 && periodLim <= 0) || (periodSec === 0 && periodLim > 0)) {
    errors.periodLimit =
      "Both period duration and period limit must be set together.";
  }

  const validFrom = Number(form.validFrom || "0");
  const validUntil = Number(form.validUntil || "0");
  if (!Number.isFinite(validUntil) || validUntil <= 0) {
    errors.validUntil = "Select a valid expiration time.";
  } else if (validFrom > 0 && validUntil <= validFrom) {
    errors.validUntil = "Expiration must be after start time.";
  }

  if (form.coSigner.trim() && !isAddress(form.coSigner.trim())) {
    errors.coSigner = "Invalid co-signer address.";
  }
  if (form.triggerOracle.trim() && !isAddress(form.triggerOracle.trim())) {
    errors.triggerOracle = "Invalid trigger oracle address.";
  }

  if (form.allowedDaysMask > 0 && form.startMinute >= form.endMinute) {
    errors.timeWindow = "End time must be after start time.";
  }

  return errors;
}

export interface SubDelegateParentBounds {
  validFrom: number;
  validUntil: number;
  limitPerUse: string;
  totalLimit: string;
  usedTotal: string;
  maxUses: number;
  usesCount: number;
}

export function validateSubDelegationSubset(
  parent: SubDelegateParentBounds,
  child: {
    delegate: string;
    validUntil: number;
    limitPerUse: string;
    totalLimit: string;
    maxUses: number;
  }
): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!isAddress(child.delegate.trim())) {
    errors.delegate = "Invalid sub-delegate address.";
  }
  if (child.validUntil > parent.validUntil || child.validUntil <= 0) {
    errors.validUntil = `Child expiry cannot exceed parent expiry (${new Date(parent.validUntil * 1000).toLocaleString()}).`;
  }
  const pPerUse = BigInt(parent.limitPerUse || "0");
  const cPerUse = BigInt(child.limitPerUse || "0");
  if (pPerUse > 0n && (cPerUse <= 0n || cPerUse > pPerUse)) {
    errors.limitPerUse = `Must be between 1 and parent's ${pPerUse.toString()} per-use limit.`;
  }
  const pRemainingTotal =
    BigInt(parent.totalLimit || "0") - BigInt(parent.usedTotal || "0");
  const cTotal = BigInt(child.totalLimit || "0");
  if (BigInt(parent.totalLimit || "0") > 0n && (cTotal <= 0n || cTotal > pRemainingTotal)) {
    errors.totalLimit = `Must be between 1 and parent's remaining total (${pRemainingTotal.toString()}).`;
  }
  const pRemainingUses = parent.maxUses - parent.usesCount;
  if (parent.maxUses > 0 && (child.maxUses <= 0 || child.maxUses > pRemainingUses)) {
    errors.maxUses = `Must be between 1 and remaining uses (${pRemainingUses}).`;
  }
  return errors;
}
