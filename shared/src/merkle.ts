import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { keccak256, toUtf8Bytes, ZeroHash } from "ethers";

export interface AllowlistTree {
  root: string;
  refs: string[];
  normalizedRefs: string[];
  hashes: string[];
  tree: StandardMerkleTree<[string]>;
  proofFor: (ref: string) => string[];
  hashFor: (ref: string) => string;
}

/**
 * Canonical reference normalization: trim ends, collapse internal whitespace,
 * and lowercase so human entry differences ("TRACK-1" vs " track-1 ") match.
 */
export function normalizeReference(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Canonical reference hash = keccak256(utf8(normalizeReference(text))).
 * Returns ZeroHash when the normalized string is empty.
 */
export function refHash(text: string): string {
  const normalized = normalizeReference(text);
  if (!normalized) {
    return ZeroHash;
  }
  return keccak256(toUtf8Bytes(normalized));
}

/**
 * Backwards-compatible alias for `refHash`.
 */
export function hashReference(ref: string): string {
  return refHash(ref);
}

/**
 * Builds an OpenZeppelin StandardMerkleTree over bytes32 reference hashes (`["bytes32"]`).
 * Works for 1-leaf trees (proof = []) as well as multi-leaf trees.
 * Leaf encoding matches Solidity: `keccak256(bytes.concat(keccak256(abi.encode(refHash))))`.
 */
export function buildAllowlistTree(refs: string[]): AllowlistTree {
  const normalizedRefs = refs
    .map((r) => normalizeReference(r))
    .filter((r) => r.length > 0);

  if (normalizedRefs.length === 0) {
    throw new Error("Allowlist must contain at least one non-empty reference");
  }

  const uniqueNormalized = Array.from(new Set(normalizedRefs));
  const hashes = uniqueNormalized.map((r) => refHash(r));
  const leaves: [string][] = hashes.map((h) => [h]);
  const tree = StandardMerkleTree.of(leaves, ["bytes32"]);

  return {
    root: tree.root,
    refs: [...refs],
    normalizedRefs: uniqueNormalized,
    hashes,
    tree,
    hashFor: (ref: string) => refHash(ref),
    proofFor: (ref: string) => {
      const targetHash = refHash(ref);
      if (targetHash === ZeroHash) {
        throw new Error("Reference cannot be empty when an allowlist is active");
      }
      for (const [i, v] of tree.entries()) {
        if (v[0].toLowerCase() === targetHash.toLowerCase()) {
          return tree.getProof(i);
        }
      }
      throw new Error(`Reference "${ref}" is not in the allowlist tree`);
    },
  };
}
