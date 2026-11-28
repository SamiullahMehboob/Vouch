#!/usr/bin/env tsx
/**
 * demo-local.ts
 * =============
 * One-command local demo orchestrator:
 *   1. Starts local Hardhat node
 *   2. Deploys DelegationRegistry + seed scopes & rebuilds @dl/shared
 *   3. Starts Backend API (with in-memory ephemeral keys for local demo only)
 *   4. Runs scripts/seed-demo.ts
 *   5. Starts Next.js Frontend
 *   6. Prints URLs & scenario guide
 */

import * as child_process from "child_process";
import * as crypto from "crypto";
import * as path from "path";

const ROOT = path.resolve(__dirname, "..");

// Standard Hardhat local node account #0 (public deterministic local-only dev key)
const LOCAL_DEV_PK =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

async function waitForHttp(url: string, retries = 60): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitForRpc(url: string, retries = 40): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      });
      if (r.ok) return;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for RPC ${url}`);
}

function runSync(cmd: string, cwd = ROOT, env?: NodeJS.ProcessEnv): void {
  child_process.execSync(cmd, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
}

async function main(): Promise<void> {
  const children: child_process.ChildProcess[] = [];

  const shutdown = () => {
    console.log("\nShutting down Delegation Ledger local demo...");
    for (const c of children) {
      c.kill("SIGTERM");
    }
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  console.log("1/5 Starting local Hardhat node...");
  const hh = child_process.spawn("npx", ["hardhat", "node", "--port", "8545"], {
    cwd: path.join(ROOT, "contracts"),
    env: {
      ...process.env,
      XDG_CONFIG_HOME: "/tmp/hh-cfg-demo",
      XDG_DATA_HOME: "/tmp/hh-data-demo",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(hh);
  await waitForRpc("http://127.0.0.1:8545");

  console.log("2/5 Deploying DelegationRegistry & rebuilding @dl/shared...");
  runSync("npm run deploy:local", ROOT, {
    XDG_CONFIG_HOME: "/tmp/hh-cfg-demo",
    XDG_DATA_HOME: "/tmp/hh-data-demo",
  });
  runSync("npm run build:shared");

  console.log("3/5 Starting Backend API on http://127.0.0.1:3001 ...");
  const backend = child_process.spawn("npm", ["run", "dev:backend"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: "3001",
      RPC_URL: "http://127.0.0.1:8545",
      CHAIN_ID: "31337",
      NETWORK_NAME: "localhost",
      RELAYER_PRIVATE_KEY: LOCAL_DEV_PK,
      VERIFIER_PRIVATE_KEY: LOCAL_DEV_PK,
      ORACLE_PRIVATE_KEY: LOCAL_DEV_PK,
      ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
      JWT_SECRET: crypto.randomBytes(32).toString("hex"),
      FRONTEND_ORIGIN: "http://localhost:3000",
      DEMO_FUNDING: "true",
      DEMO_FUND_AMOUNT: "0.05",
    },
    stdio: "inherit",
  });
  children.push(backend);
  await waitForHttp("http://127.0.0.1:3001/api/health");

  console.log("4/5 Seeding demo scenarios...");
  runSync("npm run seed:demo");

  console.log("5/5 Starting Next.js Frontend on http://localhost:3000 ...");
  const frontend = child_process.spawn("npm", ["run", "dev:frontend"], {
    cwd: ROOT,
    env: {
      ...process.env,
      NEXT_PUBLIC_API_URL: "http://127.0.0.1:3001",
      NEXT_PUBLIC_NETWORK: "localhost",
    },
    stdio: "inherit",
  });
  children.push(frontend);
  await waitForHttp("http://localhost:3000");

  console.log("\n══════════════════════════════════════════════════════════════");
  console.log("   Delegation Ledger Local Demo is READY!");
  console.log("══════════════════════════════════════════════════════════════");
  console.log("   Frontend UI:     http://localhost:3000");
  console.log("   Grantor Wizard:  http://localhost:3000/grantor");
  console.log("   Delegate Pass:   http://localhost:3000/delegate");
  console.log("   Verifier Kiosk:  http://localhost:3000/verifier");
  console.log("   Mock Adapters:   http://localhost:3000/adapters");
  console.log("   Admin Dashboard: http://localhost:3000/admin");
  console.log("   Backend API:     http://127.0.0.1:3001/api/health");
  console.log("   Press Ctrl+C to stop all services.");
  console.log("══════════════════════════════════════════════════════════════\n");

  await new Promise(() => {});
}

main().catch((err) => {
  console.error("demo:local failed:", err);
  process.exit(1);
});
