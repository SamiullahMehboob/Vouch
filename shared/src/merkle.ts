import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { keccak256, toUtf8Bytes } from "ethers";

export interface AllowlistTree {
  root: string;
  refs: string[];
  hashes: string[];
  tree: StandardMerkleTree<[string]>;
  proofFor: (ref: string) => string[];
  hashFor: (ref: string) => string;
}

/**
 * Hashes a raw UTF-8 reference string to a bytes32 value matching contract expectations.
 */
export function hashReference(ref: string): string {
  return keccak256(toUtf8Bytes(ref));
}

/**
 * Builds an OpenZeppelin StandardMerkleTree over bytes32 reference hashes (`["bytes32"]`).
 * Leaf encoding matches Solidity: `keccak256(bytes.concat(keccak256(abi.encode(refHash))))`.
 */
export function buildAllowlistTree(refs: string[]): AllowlistTree {
  if (refs.length === 0) {
    throw new Error("Allowlist must contain at least one reference");
  }

  const hashes = refs.map((r) => hashReference(r));
  const leaves: [string][] = hashes.map((h) => [h]);
  const tree = StandardMerkleTree.of(leaves, ["bytes32"]);

  return {
    root: tree.root,
    refs: [...refs],
    hashes,
    tree,
    hashFor: (ref: string) => hashReference(ref),
    proofFor: (ref: string) => {
      const targetHash = hashReference(ref);
      for (const [i, v] of tree.entries()) {
        if (v[0].toLowerCase() === targetHash.toLowerCase()) {
          return tree.getProof(i);
        }
      }
      throw new Error(`Reference "${ref}" is not in the allowlist tree`);
    },
  };
}
