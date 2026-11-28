/**
 * Global test setup: spins up a local Hardhat node, deploys DelegationRegistry,
 * grants roles, and exports helpers for the tests.
 *
 * Uses XDG env-var overrides to avoid EROFS errors in sandboxed CI.
 */
import * as child_process from "child_process";
import * as path from "path";
import * as fs from "fs";
import { afterAll, beforeAll } from "vitest";
import {
  Contract,
  ContractFactory,
  InterfaceAbi,
  JsonRpcProvider,
  keccak256,
  NonceManager,
  toUtf8Bytes,
  Wallet,
} from "ethers";
import { computeScopeId, SEED_SCOPES } from "@dl/shared";
import abi from "../../shared/abi/DelegationRegistry.json";

const ROOT = path.resolve(__dirname, "../..");
const CONTRACTS_DIR = path.join(ROOT, "contracts");

export let contractAddress = "";
export let chainId = 31337;
export let deployBlock = 1;
export const TEST_RPC_URL = "http://127.0.0.1:8546";

/** Standard Hardhat deterministic local accounts (never used on testnets/mainnet) */
export const HARDHAT_ACCOUNTS = [
  {
    address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
    privateKey:
      "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  },
  {
    address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    privateKey:
      "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  },
  {
    address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    privateKey:
      "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  },
];

export const DEPLOYER = HARDHAT_ACCOUNTS[0];
export const RELAYER = HARDHAT_ACCOUNTS[0];
export const VERIFIER_ACCT = HARDHAT_ACCOUNTS[1];
export const WITNESS_ACCT = HARDHAT_ACCOUNTS[2];

let hhProc: child_process.ChildProcess | null = null;
let provider: JsonRpcProvider;

async function waitForRpc(url: string, retries = 40): Promise<void> {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_chainId",
          params: [],
        }),
      });
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Hardhat node failed to start in time");
}

beforeAll(async () => {
  hhProc = child_process.spawn("npx", ["hardhat", "node", "--port", "8546"], {
    cwd: CONTRACTS_DIR,
    env: {
      ...process.env,
      XDG_CONFIG_HOME: "/tmp/hh-cfg-test",
      XDG_DATA_HOME: "/tmp/hh-data-test",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  hhProc.stderr?.on("data", (d: Buffer) => {
    const s = d.toString().trim();
    if (s.includes("ERROR") || s.includes("Error")) process.stderr.write(d);
  });

  await waitForRpc(TEST_RPC_URL);

  provider = new JsonRpcProvider(TEST_RPC_URL, 31337, {
    staticNetwork: true,
    batchMaxCount: 1,
    cacheTimeout: -1,
  });

  const deployer = new NonceManager(new Wallet(DEPLOYER.privateKey, provider));
  const verifierWallet = new Wallet(VERIFIER_ACCT.privateKey, provider);
  const witnessWallet = new Wallet(WITNESS_ACCT.privateKey, provider);

  const artifactPath = path.join(
    CONTRACTS_DIR,
    "artifacts/contracts/DelegationRegistry.sol/DelegationRegistry.json"
  );
  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8")) as {
    abi: InterfaceAbi;
    bytecode: string;
  };

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const contract = await factory.deploy();
  await contract.waitForDeployment();

  contractAddress = await contract.getAddress();
  const deployReceipt = await contract.deploymentTransaction()?.wait();
  deployBlock = deployReceipt?.blockNumber ?? 1;
  chainId = Number((await provider.getNetwork()).chainId);

  for (const s of SEED_SCOPES) {
    const tx = await (contract as Contract).registerScope(
      s.name,
      s.requiresLimit,
      s.oneTimeUse,
      s.allowSubDelegation
    );
    await tx.wait();
  }

  const verifierRole = keccak256(toUtf8Bytes("VERIFIER_ROLE"));
  const witnessRole = keccak256(toUtf8Bytes("WITNESS_ROLE"));
  await (
    await (contract as Contract).grantRole(verifierRole, verifierWallet.address)
  ).wait();
  await (
    await (contract as Contract).grantRole(witnessRole, witnessWallet.address)
  ).wait();
}, 60_000);

afterAll(async () => {
  if (hhProc) {
    hhProc.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      hhProc!.once("exit", () => resolve());
      setTimeout(resolve, 3000);
    });
  }
}, 15_000);

export function getProvider(): JsonRpcProvider {
  return provider;
}

export function getContract(): Contract {
  return new Contract(
    contractAddress,
    abi as InterfaceAbi,
    new Wallet(DEPLOYER.privateKey, provider)
  );
}

export function scopeId(name: string, owner = DEPLOYER.address): string {
  return computeScopeId(owner, name);
}
