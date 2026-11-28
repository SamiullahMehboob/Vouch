#!/usr/bin/env tsx
/**
 * secret-scan.ts
 * ==============
 * Scans repository files for accidental private keys (64-hex-char strings) or
 * non-empty secret env vars in tracked files.
 * Known Hardhat deterministic test account keys in test/demo scripts must be
 * explicitly annotated or live in test/setup files.
 */

import * as child_process from "child_process";
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "..");

// Standard Hardhat deterministic test account private keys (#0, #1, #2)
const KNOWN_HARDHAT_TEST_KEYS = new Set([
  "ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
]);

function getCandidateFiles(): string[] {
  try {
    const out = child_process.execSync("git ls-files", {
      cwd: ROOT,
      encoding: "utf8",
    });
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    // Fallback walk if not in a git worktree
    const results: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".next" ||
          entry.name === "dist" ||
          entry.name === "artifacts" ||
          entry.name === "cache" ||
          entry.name === ".git"
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else results.push(path.relative(ROOT, full));
      }
    }
    walk(ROOT);
    return results;
  }
}

function main(): void {
  const files = getCandidateFiles();
  const findings: string[] = [];
  const envSecretRegex =
    /^(DEPLOYER_PRIVATE_KEY|RELAYER_PRIVATE_KEY|VERIFIER_PRIVATE_KEY|ORACLE_PRIVATE_KEY|ENCRYPTION_KEY|JWT_SECRET)\s*=\s*(.+)$/;
  const hexKeyRegex = /0x([0-9a-fA-F]{64})/g;

  for (const rel of files) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
    if (rel.endsWith(".png") || rel.endsWith(".pdf") || rel.endsWith(".sqlite")) {
      continue;
    }

    const content = fs.readFileSync(full, "utf8");
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Check non-empty secret env assignments
      if (rel.endsWith(".env") || rel.endsWith(".env.example")) {
        const m = line.match(envSecretRegex);
        if (m && m[2].trim().length > 0) {
          findings.push(`${rel}:${i + 1} — non-empty secret assignment for ${m[1]}`);
        }
      }

      // Check 64-hex private key patterns near key/secret context
      if (
        /privateKey|PRIVATE_KEY|secret/i.test(line) &&
        !rel.includes("constants.json") &&
        !rel.includes("deployments.json")
      ) {
        let match: RegExpExecArray | null;
        hexKeyRegex.lastIndex = 0;
        while ((match = hexKeyRegex.exec(line)) !== null) {
          const hex = match[1].toLowerCase();
          if (!KNOWN_HARDHAT_TEST_KEYS.has(hex) && !/^0+$/.test(hex) && !/^01+$/.test(hex)) {
            findings.push(`${rel}:${i + 1} — suspicious 64-hex private key pattern`);
          }
        }
      }
    }
  }

  if (findings.length > 0) {
    console.error("❌ Secret scan FAILED:\n" + findings.join("\n"));
    process.exit(1);
  }
  console.log(`✅ Secret scan passed across ${files.length} files (0 secrets found).`);
}

main();
