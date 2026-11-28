import { keccak256, toUtf8Bytes, ZeroAddress, ZeroHash } from "ethers";
import { constants as sharedConstants } from "@dl/shared";

export interface DelegationParamsInput {
  delegate: string;
  scopeId: string;
  parentId: number | string;
  validFrom: number | string;
  validUntil: number | string;
  maxUses: number | string;
  limitPerUse: number | string;
  totalLimit: number | string;
  detailsHash: string;
  canSubDelegate: boolean;
  allowlistRoot: string;
  coSigner: string;
  triggerOracle: string;
  periodSeconds: number | string;
  periodLimit: number | string;
  allowedDaysMask: number;
  startMinute: number;
  endMinute: number;
  utcOffsetMinutes: number;
}

export function sortValue(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sortValue);
  if (val !== null && typeof val === "object") {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      sorted[k] = sortValue((val as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return val;
}

export function canonicalJson(obj: unknown): string {
  return JSON.stringify(sortValue(obj));
}

export function hashDetails(details: unknown): string {
  return keccak256(toUtf8Bytes(canonicalJson(details)));
}

export function normalizeDelegationParams(
  p: Partial<DelegationParamsInput> & { delegate: string; scopeId: string; detailsHash: string; validUntil: number | string }
): DelegationParamsInput {
  return {
    delegate: p.delegate,
    scopeId: p.scopeId,
    parentId: String(p.parentId ?? 0),
    validFrom: String(p.validFrom ?? 0),
    validUntil: String(p.validUntil),
    maxUses: Number(p.maxUses ?? 0),
    limitPerUse: String(p.limitPerUse ?? 0),
    totalLimit: String(p.totalLimit ?? 0),
    detailsHash: p.detailsHash,
    canSubDelegate: Boolean(p.canSubDelegate),
    allowlistRoot: p.allowlistRoot || ZeroHash,
    coSigner: p.coSigner || ZeroAddress,
    triggerOracle: p.triggerOracle || ZeroAddress,
    periodSeconds: String(p.periodSeconds ?? 0),
    periodLimit: String(p.periodLimit ?? 0),
    allowedDaysMask: Number(p.allowedDaysMask ?? 0),
    startMinute: Number(p.startMinute ?? 0),
    endMinute: Number(p.endMinute ?? 0),
    utcOffsetMinutes: Number(p.utcOffsetMinutes ?? 0),
  };
}

export function getRegistryDomain(chainId: number, contractAddress: string) {
  return {
    name: sharedConstants.eip712.domain.name,
    version: sharedConstants.eip712.domain.version,
    chainId,
    verifyingContract: contractAddress,
  };
}

export function buildCreateDelegationTypedData(input: {
  chainId: number;
  contractAddress: string;
  params: DelegationParamsInput;
  grantor: string;
  nonce: string | number | bigint;
  deadline: string | number | bigint;
}) {
  const { CreateDelegation, DelegationParams } = sharedConstants.eip712.types;
  return {
    domain: getRegistryDomain(input.chainId, input.contractAddress),
    types: {
      CreateDelegation: [...CreateDelegation],
      DelegationParams: [...DelegationParams],
    },
    primaryType: sharedConstants.eip712.primaryTypes.create,
    message: {
      params: input.params,
      grantor: input.grantor,
      nonce: String(input.nonce),
      deadline: String(input.deadline),
    },
  };
}

export function buildRevokeDelegationTypedData(input: {
  chainId: number;
  contractAddress: string;
  id: string | number | bigint;
  nonce: string | number | bigint;
  deadline: string | number | bigint;
}) {
  const { RevokeDelegation } = sharedConstants.eip712.types;
  return {
    domain: getRegistryDomain(input.chainId, input.contractAddress),
    types: {
      RevokeDelegation: [...RevokeDelegation],
    },
    primaryType: sharedConstants.eip712.primaryTypes.revoke,
    message: {
      id: String(input.id),
      nonce: String(input.nonce),
      deadline: String(input.deadline),
    },
  };
}

export function buildChallengeTypedDataFromApi(typedData: {
  domain: { name: string; version: string; chainId: number; verifyingContract: string };
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}) {
  const filteredTypes = Object.fromEntries(
    Object.entries(typedData.types).filter(([k]) => k !== "EIP712Domain")
  );
  return {
    domain: typedData.domain,
    types: filteredTypes,
    primaryType: typedData.primaryType,
    message: typedData.message,
  };
}
