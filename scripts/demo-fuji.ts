#!/usr/bin/env tsx
/**
 * demo-fuji.ts
 * ============
 * Starts backend + frontend configured for Avalanche Fuji (chain 43113) WITHOUT
 * starting a local Hardhat node. Refuses to run if required backend/.env values
 * are empty, and NEVER prints any secret key.
 */

import * as child_process from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

const ROOT = path.resolve(__dirname, "..");
const BACKEND_ENV = path.join(ROOT, "backend", ".env");

function main(): void {
  if (!fs.existsSync(BACKEND_ENV)) {
    console.error(
      "ERROR: backend/.env does not exist. Copy backend/.env.example to backend/.env, run `npm run gen:secrets`, and fill in your Fuji test wallet keys."
    );
    process.exit(1);
  }

  const parsed = dotenv.parse(fs.readFileSync(BACKEND_ENV, "utf8"));
  const required = [
    "RPC_URL",
    "RELAYER_PRIVATE_KEY",
    "VERIFIER_PRIVATE_KEY",
    "ENCRYPTION_KEY",
    "JWT_SECRET",
  ];
  const missing = required.filter((k) => !parsed[k] || !parsed[k].trim());
  if (missing.length > 0) {
    console.error(
      `ERROR: Missing required values in backend/.env: ${missing.join(", ")}. See docs/FUJI_RUNBOOK.md before running demo:fuji.`
    );
    process.exit(1);
  }

  const deployments = JSON.parse(
    fs.readFileSync(path.join(ROOT, "shared", "deployments.json"), "utf8")
  ) as Record<string, unknown>;
  if (!deployments["fuji"]) {
    console.error(
      "ERROR: shared/deployments.json has no 'fuji' entry. Run `npm run deploy:fuji` first."
    );
    process.exit(1);
  }

  console.log("Starting Delegation Ledger against Avalanche Fuji (43113)...");
  const backend = child_process.spawn("npm", ["run", "dev:backend"], {
    cwd: ROOT,
    env: { ...process.env, NETWORK_NAME: "fuji", CHAIN_ID: "43113" },
    stdio: "inherit",
  });
  const frontend = child_process.spawn("npm", ["run", "dev:frontend"], {
    cwd: ROOT,
    env: { ...process.env, NEXT_PUBLIC_NETWORK: "fuji" },
    stdio: "inherit",
  });

  const shutdown = () => {
    backend.kill("SIGTERM");
    frontend.kill("SIGTERM");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
