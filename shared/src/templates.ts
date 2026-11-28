import { AbiCoder, keccak256, toUtf8Bytes } from "ethers";
import templatesData from "../templates.json";

export function computeScopeId(owner: string, name: string): string {
  return keccak256(
    AbiCoder.defaultAbiCoder().encode(["address", "string"], [owner, name])
  );
}

export interface SeedScopeDefinition {
  name: string;
  id: string;
  requiresLimit: boolean;
  oneTimeUse: boolean;
  allowSubDelegation: boolean;
  industry: string;
  description: string;
}

export interface DelegationTemplate {
  id: string;
  industry: string;
  scopeName: string;
  nameEn: string;
  nameUr: string;
  descriptionEn: string;
  descriptionUr: string;
  defaults: {
    limitPerUse: string;
    totalLimit: string;
    maxUses: number;
    periodSeconds: number;
    periodLimit: string;
    validitySeconds: number;
    allowedDaysMask: number;
    startMinute: number;
    endMinute: number;
    utcOffsetMinutes: number;
    canSubDelegate: boolean;
    requiresCoSigner: boolean;
    requiresTriggerOracle: boolean;
    recommendGuardian: boolean;
    allowlistExample: string[];
  };
  requiredFields: string[];
}

export const TEMPLATES: (DelegationTemplate & { scopeId: string })[] = (
  templatesData as DelegationTemplate[]
).map((t) => ({
  ...t,
  scopeId: keccak256(toUtf8Bytes(t.scopeName)),
}));

export const SEED_SCOPES: SeedScopeDefinition[] = [
  {
    name: "COLLECT_PARCEL",
    id: keccak256(toUtf8Bytes("COLLECT_PARCEL")),
    requiresLimit: false,
    oneTimeUse: true,
    allowSubDelegation: false,
    industry: "Logistics",
    description: "One-time parcel pickup at depot or smart locker",
  },
  {
    name: "COLLECT_DOCUMENT",
    id: keccak256(toUtf8Bytes("COLLECT_DOCUMENT")),
    requiresLimit: false,
    oneTimeUse: true,
    allowSubDelegation: false,
    industry: "Government Desk",
    description: "One-time official document or passport collection",
  },
  {
    name: "APPROVE_PAYMENT",
    id: keccak256(toUtf8Bytes("APPROVE_PAYMENT")),
    requiresLimit: true,
    oneTimeUse: false,
    allowSubDelegation: true,
    industry: "Banking Mock",
    description: "Scoped numeric approval limit (non-custodial mock, no funds moved)",
  },
  {
    name: "VIEW_REPORTS",
    id: keccak256(toUtf8Bytes("VIEW_REPORTS")),
    requiresLimit: false,
    oneTimeUse: false,
    allowSubDelegation: false,
    industry: "Healthcare / Banking Mock",
    description: "Read-only access to medical or financial reports",
  },
  {
    name: "BOOK_APPOINTMENT",
    id: keccak256(toUtf8Bytes("BOOK_APPOINTMENT")),
    requiresLimit: false,
    oneTimeUse: false,
    allowSubDelegation: false,
    industry: "Healthcare",
    description: "Schedule or reschedule clinical appointments",
  },
  {
    name: "APPROVE_TREATMENT",
    id: keccak256(toUtf8Bytes("APPROVE_TREATMENT")),
    requiresLimit: false,
    oneTimeUse: false,
    allowSubDelegation: false,
    industry: "Healthcare",
    description: "Medical treatment approval scope (high-privilege, separate from viewing reports)",
  },
  {
    name: "GUEST_ACCESS",
    id: keccak256(toUtf8Bytes("GUEST_ACCESS")),
    requiresLimit: false,
    oneTimeUse: false,
    allowSubDelegation: false,
    industry: "Smart-Home",
    description: "Time-windowed smart lock or facility entry access",
  },
  {
    name: "AI_AGENT_PURCHASE",
    id: keccak256(toUtf8Bytes("AI_AGENT_PURCHASE")),
    requiresLimit: true,
    oneTimeUse: false,
    allowSubDelegation: false,
    industry: "AI Agents",
    description: "Bounded autonomous AI-agent purchase authorization",
  },
  {
    name: "RENTAL_KEY_HANDOVER",
    id: keccak256(toUtf8Bytes("RENTAL_KEY_HANDOVER")),
    requiresLimit: false,
    oneTimeUse: false,
    allowSubDelegation: false,
    industry: "Smart-Home / Logistics",
    description: "Delegated handover of physical or digital rental keys",
  },
];

export const DAYS_MASK = {
  SUNDAY: 1 << 0,
  MONDAY: 1 << 1,
  TUESDAY: 1 << 2,
  WEDNESDAY: 1 << 3,
  THURSDAY: 1 << 4,
  FRIDAY: 1 << 5,
  SATURDAY: 1 << 6,
  WEEKDAYS: (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5),
  WEEKENDS: (1 << 0) | (1 << 6),
  ALL_DAYS: 0b01111111,
} as const;
