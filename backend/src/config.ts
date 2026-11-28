import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
import pino, { Logger } from "pino";
import { abi as registryAbi, constants as sharedConstants, deployments as sharedDeployments } from "@dl/shared";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export interface AppConfigOverrides {
  port?: number;
  rpcUrl?: string;
  chainId?: number;
  networkName?: string;
  contractAddress?: string;
  deployBlock?: number;
  relayerPrivateKey?: string;
  verifierPrivateKey?: string;
  oraclePrivateKey?: string;
  encryptionKey?: string;
  jwtSecret?: string;
  frontendOrigin?: string;
  demoFunding?: boolean;
  demoFundAmount?: string;
  dbPath?: string;
  pollIntervalMs?: number;
  dailyRelayCap?: number;
  anomalyTzOffsetMinutes?: number;
  explorerBaseUrl?: string;
}

export interface AppConfig {
  port: number;
  rpcUrl: string;
  chainId: number;
  networkName: string;
  contractAddress: string;
  deployBlock: number;
  abi: typeof registryAbi;
  constants: typeof sharedConstants;
  relayerPrivateKey: string;
  verifierPrivateKey: string;
  oraclePrivateKey: string;
  encryptionKey: Buffer | null;
  jwtSecret: string;
  jwtSecretEphemeral: boolean;
  frontendOrigin: string;
  demoFunding: boolean;
  demoFundAmount: string;
  dbPath: string;
  pollIntervalMs: number;
  dailyRelayCap: number;
  anomalyTzOffsetMinutes: number;
  explorerBaseUrl: string;
  readOnlyMode: boolean;
  capabilities: {
    relay: boolean;
    verifier: boolean;
    oracle: boolean;
    encryption: boolean;
    demoFunding: boolean;
  };
}

function parseEncryptionKey(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const clean = trimmed.startsWith("0x") ? trimmed.slice(2) : trimmed;
  if (/^[0-9a-fA-F]{64}$/.test(clean)) {
    return Buffer.from(clean, "hex");
  }
  const b64 = Buffer.from(trimmed, "base64");
  if (b64.length === 32) {
    return b64;
  }
  throw new Error(
    "ENCRYPTION_KEY must be a 64-character hex string (32 bytes) or 32-byte base64 string"
  );
}

export function createLogger(): Logger {
  return pino({
    level: process.env.LOG_LEVEL || "info",
    redact: {
      paths: [
        "relayerPrivateKey",
        "verifierPrivateKey",
        "oraclePrivateKey",
        "encryptionKey",
        "jwtSecret",
        "req.headers.authorization",
      ],
      censor: "[REDACTED]",
    },
  });
}

export function loadConfig(overrides: AppConfigOverrides = {}): AppConfig {
  const networkName =
    overrides.networkName ??
    (process.env.NETWORK_NAME?.trim() || "localhost");

  const deploymentsMap = sharedDeployments as Record<
    string,
    { address: string; chainId: number; deployBlock: number }
  >;
  const dep = deploymentsMap[networkName];

  const contractAddress =
    overrides.contractAddress ?? (dep?.address || "");
  if (!contractAddress) {
    throw new Error(
      `No deployment found for network "${networkName}" in shared/deployments.json. Run local deploy first.`
    );
  }

  const defaultRpc =
    networkName === "fuji"
      ? "https://api.avax-test.network/ext/bc/C/rpc"
      : "http://127.0.0.1:8545";

  const rpcUrl = overrides.rpcUrl ?? (process.env.RPC_URL?.trim() || defaultRpc);
  const chainId =
    overrides.chainId ??
    (process.env.CHAIN_ID?.trim()
      ? Number(process.env.CHAIN_ID.trim())
      : dep?.chainId ?? (networkName === "fuji" ? 43113 : 31337));
  const deployBlock = overrides.deployBlock ?? (dep?.deployBlock ?? 0);

  const port =
    overrides.port ??
    (process.env.PORT?.trim() ? Number(process.env.PORT.trim()) : 3001);

  const relayerPrivateKey =
    overrides.relayerPrivateKey ??
    (process.env.RELAYER_PRIVATE_KEY?.trim() || "");
  const verifierPrivateKey =
    overrides.verifierPrivateKey ??
    (process.env.VERIFIER_PRIVATE_KEY?.trim() || "");
  const oraclePrivateKey =
    overrides.oraclePrivateKey ??
    (process.env.ORACLE_PRIVATE_KEY?.trim() || "");

  const rawEncKey =
    overrides.encryptionKey ?? (process.env.ENCRYPTION_KEY?.trim() || "");
  const encryptionKey = parseEncryptionKey(rawEncKey);

  const rawJwt =
    overrides.jwtSecret ?? (process.env.JWT_SECRET?.trim() || "");
  const jwtSecretEphemeral = rawJwt.length === 0;
  const jwtSecret = jwtSecretEphemeral
    ? crypto.randomBytes(32).toString("hex")
    : rawJwt;

  const frontendOrigin =
    overrides.frontendOrigin ??
    (process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173");

  const demoFunding =
    overrides.demoFunding ??
    (process.env.DEMO_FUNDING?.trim().toLowerCase() === "true");
  const demoFundAmount =
    overrides.demoFundAmount ??
    (process.env.DEMO_FUND_AMOUNT?.trim() || "0.01");

  const defaultDbPath = path.resolve(
    __dirname,
    `../../data/delegation-ledger-${networkName}.sqlite`
  );
  const dbPath =
    overrides.dbPath ?? (process.env.DB_PATH?.trim() || defaultDbPath);
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const pollIntervalMs =
    overrides.pollIntervalMs ??
    (process.env.POLL_INTERVAL_MS?.trim()
      ? Number(process.env.POLL_INTERVAL_MS.trim())
      : 3000);

  const dailyRelayCap =
    overrides.dailyRelayCap ??
    (process.env.DAILY_RELAY_CAP?.trim()
      ? Number(process.env.DAILY_RELAY_CAP.trim())
      : 50);

  const anomalyTzOffsetMinutes =
    overrides.anomalyTzOffsetMinutes ??
    (process.env.ANOMALY_TZ_OFFSET_MINUTES?.trim()
      ? Number(process.env.ANOMALY_TZ_OFFSET_MINUTES.trim())
      : 0);

  const explorerBaseUrl =
    overrides.explorerBaseUrl ??
    (process.env.EXPLORER_BASE_URL?.trim() ||
      (networkName === "fuji"
        ? "https://testnet.snowtrace.io"
        : "http://127.0.0.1:8545"));

  const capabilities = {
    relay: relayerPrivateKey.length > 0,
    verifier: verifierPrivateKey.length > 0,
    oracle: oraclePrivateKey.length > 0,
    encryption: encryptionKey !== null,
    demoFunding: demoFunding && relayerPrivateKey.length > 0,
  };

  const readOnlyMode =
    !capabilities.relay && !capabilities.verifier && !capabilities.oracle;

  return {
    port,
    rpcUrl,
    chainId,
    networkName,
    contractAddress,
    deployBlock,
    abi: registryAbi,
    constants: sharedConstants,
    relayerPrivateKey,
    verifierPrivateKey,
    oraclePrivateKey,
    encryptionKey,
    jwtSecret,
    jwtSecretEphemeral,
    frontendOrigin,
    demoFunding,
    demoFundAmount,
    dbPath,
    pollIntervalMs,
    dailyRelayCap,
    anomalyTzOffsetMinutes,
    explorerBaseUrl,
    readOnlyMode,
    capabilities,
  };
}
