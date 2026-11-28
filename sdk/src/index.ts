import { AbiCoder, keccak256, toUtf8Bytes, ZeroHash } from "ethers";

export enum ReasonCode {
  OK = 0,
  NOT_FOUND = 1,
  REVOKED = 2,
  EXPIRED = 3,
  NOT_YET_VALID = 4,
  PENDING_APPROVAL = 5,
  TRIGGER_NOT_FIRED = 6,
  WRONG_DELEGATE = 7,
  WRONG_SCOPE = 8,
  OVER_LIMIT = 9,
  OVER_TOTAL_LIMIT = 10,
  OVER_PERIOD_LIMIT = 11,
  CONSUMED = 12,
  OUTSIDE_TIME_WINDOW = 13,
  NOT_IN_ALLOWLIST = 14,
  PARENT_INVALID = 15,
  PAUSED = 16,
}

export class DelegationLedgerSdkError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "DelegationLedgerSdkError";
  }
}

export interface CreateChallengeInput {
  delegationId: number | string;
  scopeId: string;
  amount?: number | string;
  reference?: string;
  refHash?: string;
  verifierLabel: string;
  location?: string;
}

export interface ChallengeCreated {
  challengeId: string;
  nonce: string;
  expiresAt: number;
  typedData: Record<string, unknown>;
}

export interface ChallengeStatus {
  challengeId: string;
  delegationId: number;
  nonce: string;
  verifier: string;
  scopeId: string;
  amount: string;
  refHash: string;
  verifierLabel: string;
  expiresAt: number;
  status: "PENDING" | "RESPONDED" | "EXPIRED" | "CONSUMED";
  respondedAt: number | null;
  consumedAt: number | null;
}

export interface VerifyResult {
  valid: boolean;
  reasonCode: ReasonCode;
  reasonText: string;
  minimalDisclosure: {
    scopeLabel: string;
    limitPerUse: string;
    validFrom: number;
    validUntil: number;
    timeWindowDescription: string;
    grantor: { address: string; displayName: string | null; verified: boolean } | null;
    delegate: { address: string; displayName: string | null; verified: boolean } | null;
  };
}

export interface RecordUseResult {
  success: boolean;
  txHash: string;
  usageRef: string;
  locationHint: { value: string; label: string } | null;
}

export function normalizeReference(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function refHash(reference: string): string {
  const normalized = normalizeReference(reference);
  if (!normalized) return ZeroHash;
  if (/^0x[0-9a-fA-F]{64}$/.test(reference.trim())) return reference.trim();
  return keccak256(toUtf8Bytes(normalized));
}

export function hashRef(reference: string): string {
  return refHash(reference);
}

export function computeScopeId(owner: string, scopeName: string): string {
  return keccak256(
    AbiCoder.defaultAbiCoder().encode(["address", "string"], [owner, scopeName])
  );
}

export function scopeIdFromName(scopeName: string, owner?: string): string {
  if (owner) return computeScopeId(owner, scopeName);
  return keccak256(toUtf8Bytes(scopeName));
}

export class DelegationLedgerClient {
  private readonly baseUrl: string;
  private readonly maxRetries: number;

  constructor(opts: { baseUrl: string; maxRetries?: number }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.maxRetries = opts.maxRetries ?? 2;
  }

  private async request<T>(
    path: string,
    init?: RequestInit,
    attempt = 0
  ): Promise<T> {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers ?? {}),
        },
      });
      const json = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!res.ok) {
        const err = json.error as
          | { code?: string; message?: string; details?: Record<string, unknown> }
          | undefined;
        throw new DelegationLedgerSdkError(
          res.status,
          err?.code ?? `HTTP_${res.status}`,
          err?.message ?? `Request failed with status ${res.status}`,
          err?.details
        );
      }
      return json as T;
    } catch (err) {
      if (
        !(err instanceof DelegationLedgerSdkError) &&
        attempt < this.maxRetries
      ) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        return this.request<T>(path, init, attempt + 1);
      }
      throw err;
    }
  }

  public async createChallenge(
    input: CreateChallengeInput
  ): Promise<ChallengeCreated> {
    const refHash =
      input.refHash ??
      (input.reference ? hashRef(input.reference) : ZeroHash);
    return this.request<ChallengeCreated>("/api/challenge", {
      method: "POST",
      body: JSON.stringify({
        delegationId: input.delegationId,
        scopeId: input.scopeId,
        amount: input.amount ?? "0",
        refHash,
        verifierLabel: input.verifierLabel,
        location: input.location,
      }),
    });
  }

  public async getChallenge(challengeId: string): Promise<ChallengeStatus> {
    return this.request<ChallengeStatus>(`/api/challenge/${challengeId}`);
  }

  public async waitForProof(
    challengeId: string,
    opts: {
      timeoutMs?: number;
      pollIntervalMs?: number;
      onStatus?: (status: ChallengeStatus) => void;
    } = {}
  ): Promise<ChallengeStatus> {
    const timeoutMs = opts.timeoutMs ?? 120_000;
    const pollIntervalMs = opts.pollIntervalMs ?? 1000;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const ch = await this.getChallenge(challengeId);
      opts.onStatus?.(ch);
      if (ch.status === "RESPONDED") return ch;
      if (ch.status === "EXPIRED") {
        throw new DelegationLedgerSdkError(
          408,
          "CHALLENGE_EXPIRED",
          "Challenge expired before delegate signed"
        );
      }
      if (ch.status === "CONSUMED") {
        throw new DelegationLedgerSdkError(
          400,
          "CHALLENGE_CONSUMED",
          "Challenge was already consumed"
        );
      }
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }

    throw new DelegationLedgerSdkError(
      408,
      "CHALLENGE_TIMEOUT",
      `Timed out waiting for delegate signature after ${timeoutMs}ms`
    );
  }

  public async verify(
    challengeId: string,
    expected?: { amount?: number | string; refHash?: string; scopeId?: string }
  ): Promise<VerifyResult> {
    return this.request<VerifyResult>("/api/verify", {
      method: "POST",
      body: JSON.stringify({
        challengeId,
        amount: expected?.amount,
        refHash: expected?.refHash,
        scopeId: expected?.scopeId,
      }),
    });
  }

  public async recordUse(
    challengeId: string,
    usageRef: string,
    location?: string
  ): Promise<RecordUseResult> {
    return this.request<RecordUseResult>("/api/use", {
      method: "POST",
      body: JSON.stringify({ challengeId, usageRef, location }),
    });
  }
}
