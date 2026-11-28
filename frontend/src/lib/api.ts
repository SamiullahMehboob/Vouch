import { API_BASE_URL } from "./config";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = (json as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }).error;
    throw new ApiError(
      res.status,
      errObj?.code ?? `HTTP_${res.status}`,
      errObj?.message ?? `Request failed (${res.status})`,
      errObj?.details
    );
  }
  return json as T;
}

export interface ScopeConfigItem {
  id: string;
  name: string;
  requiresLimit: boolean;
  oneTimeUse: boolean;
  allowSubDelegation: boolean;
  active: boolean;
}

export interface BackendConfig {
  chainId: number;
  network: string;
  address: string;
  deployBlock: number;
  readOnlyMode: boolean;
  capabilities: Record<string, boolean>;
  scopes: ScopeConfigItem[];
  reasonCodes: Record<string, number>;
  statuses: Record<string, number>;
}

export interface BadgeInfo {
  address: string;
  displayName: string | null;
  verified: boolean;
  verifiedBy: string | null;
  level: string;
}

export interface DelegationItem {
  id: number;
  grantor: string;
  delegate: string;
  scopeId: string;
  scopeName: string;
  parentId: number;
  createdAt: number;
  validFrom: number;
  validUntil: number;
  maxUses: number;
  usesCount: number;
  limitPerUse: string;
  totalLimit: string;
  usedTotal: string;
  detailsHash: string;
  canSubDelegate: boolean;
  revoked: boolean;
  coSignerApproved: boolean;
  triggerFired: boolean;
  rules: {
    allowlistRoot: string;
    coSigner: string;
    triggerOracle: string;
    periodSeconds: number;
    periodLimit: string;
    periodStart: number;
    usedInPeriod: string;
    allowedDaysMask: number;
    startMinute: number;
    endMinute: number;
    utcOffsetMinutes: number;
  };
  status: number;
  statusLabel: string;
  witnessCount: number;
  badges: {
    grantor: BadgeInfo | null;
    delegate: BadgeInfo | null;
  };
  summary: {
    en: string;
    ur: string;
  };
  details?: { description?: string; references?: string[]; notes?: string } | null;
  allowlistRefs?: string[];
}

export interface TemplateItem {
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
  sampleSummaryEn: string;
  sampleSummaryUr: string;
}

export interface ActivityEvent {
  id: number;
  blockNumber: number;
  logIndex: number;
  txHash: string;
  timestamp: number;
  eventName: string;
  delegationId: number | null;
  actor: string | null;
  subject: string | null;
  args: Record<string, unknown>;
}
