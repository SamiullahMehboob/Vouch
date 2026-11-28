"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createLogger = createLogger;
exports.loadConfig = loadConfig;
const crypto = __importStar(require("crypto"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const dotenv = __importStar(require("dotenv"));
const pino_1 = __importDefault(require("pino"));
const shared_1 = require("@dl/shared");
dotenv.config({ path: path.resolve(__dirname, "../../.env") });
function parseEncryptionKey(raw) {
    const trimmed = raw.trim();
    if (!trimmed)
        return null;
    const clean = trimmed.startsWith("0x") ? trimmed.slice(2) : trimmed;
    if (/^[0-9a-fA-F]{64}$/.test(clean)) {
        return Buffer.from(clean, "hex");
    }
    const b64 = Buffer.from(trimmed, "base64");
    if (b64.length === 32) {
        return b64;
    }
    throw new Error("ENCRYPTION_KEY must be a 64-character hex string (32 bytes) or 32-byte base64 string");
}
function createLogger() {
    return (0, pino_1.default)({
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
function loadConfig(overrides = {}) {
    const networkName = overrides.networkName ??
        (process.env.NETWORK_NAME?.trim() || "fuji");
    const deploymentsMap = shared_1.deployments;
    const dep = deploymentsMap[networkName];
    const contractAddress = overrides.contractAddress ?? (dep?.address || "");
    const defaultRpc = networkName === "fuji"
        ? "https://api.avax-test.network/ext/bc/C/rpc"
        : "http://127.0.0.1:8545";
    const rpcUrl = overrides.rpcUrl ?? (process.env.RPC_URL?.trim() || defaultRpc);
    const chainId = overrides.chainId ??
        (process.env.CHAIN_ID?.trim()
            ? Number(process.env.CHAIN_ID.trim())
            : dep?.chainId ?? (networkName === "fuji" ? 43113 : 31337));
    const deployBlock = overrides.deployBlock ?? (dep?.deployBlock ?? 0);
    const port = overrides.port ??
        (process.env.PORT?.trim() ? Number(process.env.PORT.trim()) : 3001);
    const relayerPrivateKey = overrides.relayerPrivateKey ??
        (process.env.RELAYER_PRIVATE_KEY?.trim() || "");
    const verifierPrivateKey = overrides.verifierPrivateKey ??
        (process.env.VERIFIER_PRIVATE_KEY?.trim() || "");
    const oraclePrivateKey = overrides.oraclePrivateKey ??
        (process.env.ORACLE_PRIVATE_KEY?.trim() || "");
    const rawEncKey = overrides.encryptionKey ?? (process.env.ENCRYPTION_KEY?.trim() || "");
    const encryptionKey = parseEncryptionKey(rawEncKey);
    const rawJwt = overrides.jwtSecret ?? (process.env.JWT_SECRET?.trim() || "");
    const jwtSecretEphemeral = rawJwt.length === 0;
    const jwtSecret = jwtSecretEphemeral
        ? crypto.randomBytes(32).toString("hex")
        : rawJwt;
    const frontendOrigin = overrides.frontendOrigin ??
        (process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:3000");
    const rawAdmins = process.env.ADMIN_ADDRESSES?.trim() || "";
    const adminAddresses = overrides.adminAddresses ??
        rawAdmins
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
    const defaultDbPath = path.resolve(__dirname, `../../data/delegation-ledger-${networkName}.sqlite`);
    const dbPath = overrides.dbPath ?? (process.env.DB_PATH?.trim() || defaultDbPath);
    if (dbPath !== ":memory:") {
        fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const pollIntervalMs = overrides.pollIntervalMs ??
        (process.env.POLL_INTERVAL_MS?.trim()
            ? Number(process.env.POLL_INTERVAL_MS.trim())
            : 3000);
    const dailyRelayCap = overrides.dailyRelayCap ??
        (process.env.DAILY_RELAY_CAP?.trim()
            ? Number(process.env.DAILY_RELAY_CAP.trim())
            : 50);
    const anomalyTzOffsetMinutes = overrides.anomalyTzOffsetMinutes ??
        (process.env.ANOMALY_TZ_OFFSET_MINUTES?.trim()
            ? Number(process.env.ANOMALY_TZ_OFFSET_MINUTES.trim())
            : 0);
    const explorerBaseUrl = overrides.explorerBaseUrl ??
        (process.env.EXPLORER_BASE_URL?.trim() ||
            (networkName === "fuji"
                ? "https://testnet.snowtrace.io"
                : "http://127.0.0.1:8545"));
    const capabilities = {
        relay: relayerPrivateKey.length > 0 && contractAddress.length > 0,
        verifier: verifierPrivateKey.length > 0 && contractAddress.length > 0,
        oracle: oraclePrivateKey.length > 0 && contractAddress.length > 0,
        encryption: encryptionKey !== null,
        contractConfigured: contractAddress.length > 0,
    };
    const readOnlyMode = !capabilities.relay && !capabilities.verifier && !capabilities.oracle;
    return {
        port,
        rpcUrl,
        chainId,
        networkName,
        contractAddress,
        deployBlock,
        abi: shared_1.abi,
        constants: shared_1.constants,
        relayerPrivateKey,
        verifierPrivateKey,
        oraclePrivateKey,
        encryptionKey,
        jwtSecret,
        jwtSecretEphemeral,
        frontendOrigin,
        adminAddresses,
        dbPath,
        pollIntervalMs,
        dailyRelayCap,
        anomalyTzOffsetMinutes,
        explorerBaseUrl,
        readOnlyMode,
        capabilities,
    };
}
