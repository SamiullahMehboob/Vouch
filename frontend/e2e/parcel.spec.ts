import { test, expect } from "@playwright/test";
import * as child_process from "child_process";
import * as crypto from "crypto";
import * as fs from "fs";
import * as http from "http";
import * as path from "path";
import {
  Contract,
  ContractFactory,
  InterfaceAbi,
  JsonRpcProvider,
  keccak256,
  toUtf8Bytes,
  Wallet,
} from "ethers";
import { SEED_SCOPES } from "@dl/shared";

const ROOT = path.resolve(__dirname, "../..");
const CONTRACTS_DIR = path.join(ROOT, "contracts");
const FRONTEND_DIR = path.join(ROOT, "frontend");

// Standard Hardhat local node account #0 (deterministic local-only test key)
const LOCAL_DEV_PK =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

async function waitForUrl(url: string, retries = 60): Promise<void> {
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
  throw new Error("Hardhat RPC failed to start");
}

let hhProc: child_process.ChildProcess | null = null;
let backendServer: http.Server | null = null;
let frontendProc: child_process.ChildProcess | null = null;
let frontendUrl = "http://127.0.0.1:3010";
let backendCleanup: (() => void) | null = null;

test.beforeAll(async () => {
  const rpcPort = 8548;
  const rpcUrl = `http://127.0.0.1:${rpcPort}`;

  hhProc = child_process.spawn("npx", ["hardhat", "node", "--port", String(rpcPort)], {
    cwd: CONTRACTS_DIR,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: "/tmp/hh-cfg-pw",
      XDG_DATA_HOME: "/tmp/hh-data-pw",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForRpc(rpcUrl);

  const provider = new JsonRpcProvider(rpcUrl, 31337, {
    staticNetwork: true,
    batchMaxCount: 1,
    cacheTimeout: -1,
  });
  const deployer = new Wallet(LOCAL_DEV_PK, provider);
  const artifact = JSON.parse(
    fs.readFileSync(
      path.join(
        CONTRACTS_DIR,
        "artifacts/contracts/DelegationRegistry.sol/DelegationRegistry.json"
      ),
      "utf8"
    )
  ) as { abi: InterfaceAbi; bytecode: string };

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  const contractAddress = await contract.getAddress();
  const deployReceipt = await contract.deploymentTransaction()?.wait();
  const deployBlock = deployReceipt?.blockNumber ?? 1;

  for (const s of SEED_SCOPES) {
    await (
      await (contract as Contract).registerScope(
        s.name,
        s.requiresLimit,
        s.oneTimeUse,
        s.allowSubDelegation
      )
    ).wait();
  }
  const verifierRole = keccak256(toUtf8Bytes("VERIFIER_ROLE"));
  await (
    await (contract as Contract).grantRole(verifierRole, deployer.address)
  ).wait();

  // Start backend in-process on port 3011
  const { createApp } = await import("../../backend/src/index");
  const backend = createApp({
    port: 3011,
    rpcUrl,
    chainId: 31337,
    networkName: "localhost",
    contractAddress,
    deployBlock,
    relayerPrivateKey: LOCAL_DEV_PK,
    verifierPrivateKey: LOCAL_DEV_PK,
    oraclePrivateKey: LOCAL_DEV_PK,
    encryptionKey: crypto.randomBytes(32).toString("hex"),
    jwtSecret: crypto.randomBytes(32).toString("hex"),
    frontendOrigin: frontendUrl,
    dbPath: ":memory:",
    pollIntervalMs: 300,
  });
  await backend.indexer.syncOnce();
  backend.indexer.start();
  backendServer = await new Promise<http.Server>((resolve) => {
    const srv = backend.app.listen(3011, "127.0.0.1", () => resolve(srv));
  });
  backendCleanup = () => {
    backend.indexer.stop();
    backend.db.close();
  };

  // Start Next.js production server (built before running e2e) or dev server
  frontendProc = child_process.spawn(
    "npx",
    ["next", "dev", "-p", "3010", "-H", "127.0.0.1"],
    {
      cwd: FRONTEND_DIR,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: "http://127.0.0.1:3011",
        NEXT_PUBLIC_NETWORK: "localhost",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  await waitForUrl(frontendUrl, 60);
}, 120_000);

test.afterAll(async () => {
  if (frontendProc) frontendProc.kill("SIGTERM");
  backendCleanup?.();
  if (backendServer) {
    await new Promise<void>((r) => backendServer!.close(() => r()));
  }
  if (hhProc) hhProc.kill("SIGTERM");
});

test("Full parcel scenario in Demo Mode: Sara creates -> Ali QR -> Clerk verifies -> Sara revokes -> verify fails", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. Open landing & enable Demo Mode (Sara)
  await page.goto(frontendUrl);
  await expect(page.getByText("Delegate exact authority.")).toBeVisible();
  await page.getByTestId("enable-demo-btn").click();
  await expect(page.getByTestId("demo-mode-banner")).toBeVisible();

  // 2. Sara creates a parcel delegation on /grantor
  await page.goto(`${frontendUrl}/grantor`);
  await page.getByTestId("tpl-parcel-pickup").click();
  await page.getByTestId("quick-delegate-ali").click();
  await page.getByTestId("wizard-description").fill("E2E Parcel #123 for Ali");
  await page.getByTestId("wizard-submit").click();

  await expect(page.getByTestId("create-success-banner")).toBeVisible({
    timeout: 20_000,
  });
  const successText = await page.getByTestId("create-success-banner").innerText();
  const idMatch = successText.match(/#(\d+)/);
  expect(idMatch).toBeTruthy();
  const delegationId = idMatch![1];

  // 3. Switch to Ali & see delegation QR on /delegate
  await page.getByTestId("persona-select").selectOption("ali");
  await page.goto(`${frontendUrl}/delegate`);
  await expect(page.getByTestId(`delegate-card-${delegationId}`)).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId(`delegate-qr-${delegationId}`)).toBeVisible();

  // 4. Clerk issues challenge on /verifier and Ali signs in a second tab -> ALLOWED
  await page.goto(`${frontendUrl}/verifier`);
  await page.getByTestId("verifier-qr-input").fill(delegationId);
  await page.getByTestId("verifier-qr-load").click();
  await page.getByTestId("verifier-ref").fill("TRACK-PK-1001");
  await page.getByTestId("verifier-issue-challenge").click();
  await expect(page.getByTestId("verifier-challenge-id")).toBeVisible();
  const challengeId = (
    await page.getByTestId("verifier-challenge-id").innerText()
  ).trim();

  const aliTab1 = await page.context().newPage();
  await aliTab1.goto(`${frontendUrl}/delegate`);
  await aliTab1.getByTestId("persona-select").selectOption("ali");
  await aliTab1.getByTestId("delegate-challenge-input").fill(challengeId);
  await aliTab1.getByTestId("delegate-challenge-load").click();
  await aliTab1.getByTestId("delegate-sign-challenge-btn").click();
  await expect(aliTab1.getByTestId("challenge-responded-msg")).toBeVisible();
  await aliTab1.close();

  await expect(page.getByTestId("verifier-result-banner")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("verifier-result-banner")).toContainText(
    "ALLOWED"
  );
  await expect(page.getByTestId("verifier-result-banner")).not.toContainText(
    "NOT ALLOWED"
  );

  // Test Urdu RTL toggle
  await page.getByTestId("lang-toggle").click();
  const dirAttr = await page.locator("html").getAttribute("dir");
  expect(dirAttr).toBe("rtl");
  await page.getByTestId("lang-toggle").click();

  // 7. Sara revokes the delegation on /grantor
  await page.goto(`${frontendUrl}/grantor`);
  await page.getByTestId("persona-select").selectOption("sara");
  await expect(page.getByTestId("tab-list")).toContainText("(1)", {
    timeout: 20_000,
  });
  await page.getByTestId("tab-list").click();
  await page.getByTestId(`revoke-btn-${delegationId}`).click();
  await page.getByTestId("confirm-revoke-btn").click();
  await expect(page.getByTestId(`revoke-btn-${delegationId}`)).toHaveCount(0, {
    timeout: 20_000,
  });

  // 8. Clerk issues challenge after revoke, Ali signs, Clerk verifies -> NOT ALLOWED (REVOKED)
  await page.goto(`${frontendUrl}/verifier`);
  await page.getByTestId("verifier-qr-input").fill(delegationId);
  await page.getByTestId("verifier-qr-load").click();
  await page.getByTestId("verifier-ref").fill("TRACK-PK-1001");
  await page.getByTestId("verifier-issue-challenge").click();
  const ch2Id = (
    await page.getByTestId("verifier-challenge-id").innerText()
  ).trim();

  // Ali signs in a second tab so Clerk's kiosk tab receives SSE & auto-verifies!
  const aliPage = await page.context().newPage();
  await aliPage.goto(`${frontendUrl}/delegate`);
  await aliPage.getByTestId("persona-select").selectOption("ali");
  await aliPage.getByTestId("delegate-challenge-input").fill(ch2Id);
  await aliPage.getByTestId("delegate-challenge-load").click();
  await aliPage.getByTestId("delegate-sign-challenge-btn").click();
  await expect(aliPage.getByTestId("challenge-responded-msg")).toBeVisible();
  await aliPage.close();

  await expect(page.getByTestId("verifier-result-banner")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("verifier-result-banner")).toContainText(
    "NOT ALLOWED"
  );
  await expect(page.getByTestId("verifier-result-banner")).toContainText(
    "REVOKED"
  );

  expect(consoleErrors).toEqual([]);
});
