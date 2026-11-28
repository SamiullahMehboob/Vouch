"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRelayRouter = createRelayRouter;
const express_1 = require("express");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const ethers_1 = require("ethers");
const zod_1 = require("zod");
const shared_1 = require("@dl/shared");
const crypto_1 = require("../utils/crypto");
const errors_1 = require("../utils/errors");
const uintStrOrNum = zod_1.z.union([
    zod_1.z.number().int().nonnegative(),
    zod_1.z.string().regex(/^\d+$/, "Must be a non-negative integer string"),
]);
const bytes32Schema = zod_1.z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, "Must be a 32-byte hex string");
const addressSchema = zod_1.z.string().refine(ethers_1.isAddress, "Invalid EVM address");
const delegationParamsSchema = zod_1.z.object({
    delegate: addressSchema,
    scopeId: bytes32Schema,
    parentId: uintStrOrNum,
    validFrom: uintStrOrNum,
    validUntil: uintStrOrNum,
    maxUses: uintStrOrNum,
    limitPerUse: uintStrOrNum,
    totalLimit: uintStrOrNum,
    detailsHash: bytes32Schema,
    canSubDelegate: zod_1.z.boolean(),
    allowlistRoot: bytes32Schema,
    coSigner: addressSchema,
    triggerOracle: addressSchema,
    periodSeconds: uintStrOrNum,
    periodLimit: uintStrOrNum,
    allowedDaysMask: zod_1.z.number().int().min(0).max(255),
    startMinute: zod_1.z.number().int().min(0).max(1440),
    endMinute: zod_1.z.number().int().min(0).max(1440),
    utcOffsetMinutes: zod_1.z.number().int().min(-720).max(840),
});
const relayCreateSchema = zod_1.z.object({
    params: delegationParamsSchema,
    grantor: addressSchema,
    deadline: uintStrOrNum,
    signature: zod_1.z.string().regex(/^0x[0-9a-fA-F]+$/, "Invalid hex signature"),
    details: zod_1.z
        .object({
        description: zod_1.z.string().min(1).max(2000),
        references: zod_1.z.array(zod_1.z.string()).optional(),
        notes: zod_1.z.string().max(4000).optional(),
    })
        .passthrough(),
    allowlistRefs: zod_1.z.array(zod_1.z.string().min(1)).optional(),
});
const relayRevokeSchema = zod_1.z.object({
    delegationId: uintStrOrNum,
    deadline: uintStrOrNum,
    signature: zod_1.z.string().regex(/^0x[0-9a-fA-F]+$/, "Invalid hex signature"),
});
const fundBodySchema = zod_1.z.object({
    address: addressSchema,
});
function checkAndIncrementDailyRelayCap(db, address, cap) {
    const dayUtc = new Date().toISOString().slice(0, 10);
    const norm = (0, ethers_1.getAddress)(address);
    const existing = db
        .prepare("SELECT count FROM relay_usage WHERE address = ? AND day_utc = ?")
        .get(norm, dayUtc);
    const count = existing?.count ?? 0;
    if (count >= cap) {
        throw new errors_1.AppError(429, "DAILY_RELAY_CAP_EXCEEDED", `Daily relay cap (${cap}) exceeded for address ${norm}`);
    }
    db.prepare(`INSERT INTO relay_usage (address, day_utc, count) VALUES (?, ?, 1)
     ON CONFLICT(address, day_utc) DO UPDATE SET count = count + 1`).run(norm, dayUtc);
}
function createRelayRouter(config, db, chain, indexer) {
    const router = (0, express_1.Router)();
    const relayAddressLimiter = (0, express_rate_limit_1.default)({
        windowMs: 60 * 1000,
        limit: Number(process.env.RELAY_RATE_LIMIT_PER_MIN || 30),
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: (req) => {
            const g = req.body?.grantor;
            if (typeof g === "string" && (0, ethers_1.isAddress)(g))
                return (0, ethers_1.getAddress)(g);
            return req.ip || "unknown";
        },
        handler: (_req, res) => {
            res.status(429).json({
                error: {
                    code: "RATE_LIMIT_EXCEEDED",
                    message: "Too many relay requests for this address",
                },
            });
        },
    });
    router.get("/nonce/:address", async (req, res, next) => {
        try {
            if (!(0, ethers_1.isAddress)(req.params.address)) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", "Invalid EVM address");
            }
            const address = (0, ethers_1.getAddress)(req.params.address);
            const nonce = (await chain.readContract.nonces(address));
            res.json({ address, nonce: nonce.toString() });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/relay/create", relayAddressLimiter, async (req, res, next) => {
        try {
            if (!chain.relayerContract) {
                throw new errors_1.AppError(503, "READ_ONLY_MODE", "Relayer is disabled in read-only mode (RELAYER_PRIVATE_KEY not configured)");
            }
            if (!config.encryptionKey) {
                throw new errors_1.AppError(503, "ENCRYPTION_KEY_MISSING", "ENCRYPTION_KEY is required to encrypt delegation details");
            }
            const parsed = relayCreateSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const { params, grantor, deadline, signature, details, allowlistRefs } = parsed.data;
            const computedDetailsHash = (0, crypto_1.hashDetails)(details);
            if (computedDetailsHash.toLowerCase() !== params.detailsHash.toLowerCase()) {
                throw new errors_1.AppError(400, "DETAILS_HASH_MISMATCH", "Canonical details hash does not match params.detailsHash");
            }
            if (allowlistRefs !== undefined) {
                if (allowlistRefs.length === 0) {
                    if (params.allowlistRoot.toLowerCase() !== ethers_1.ZeroHash.toLowerCase()) {
                        throw new errors_1.AppError(400, "MERKLE_ROOT_MISMATCH", "Empty allowlistRefs requires zero allowlistRoot");
                    }
                }
                else {
                    const tree = (0, shared_1.buildAllowlistTree)(allowlistRefs);
                    if (tree.root.toLowerCase() !== params.allowlistRoot.toLowerCase()) {
                        throw new errors_1.AppError(400, "MERKLE_ROOT_MISMATCH", "Computed Merkle root does not match params.allowlistRoot");
                    }
                }
            }
            else if (params.allowlistRoot.toLowerCase() !== ethers_1.ZeroHash.toLowerCase()) {
                throw new errors_1.AppError(400, "ALLOWLIST_REFS_REQUIRED", "allowlistRefs must be provided when params.allowlistRoot is non-zero");
            }
            checkAndIncrementDailyRelayCap(db, grantor, config.dailyRelayCap);
            const tupleParams = {
                delegate: (0, ethers_1.getAddress)(params.delegate),
                scopeId: params.scopeId,
                parentId: BigInt(params.parentId),
                validFrom: BigInt(params.validFrom),
                validUntil: BigInt(params.validUntil),
                maxUses: Number(params.maxUses),
                limitPerUse: BigInt(params.limitPerUse),
                totalLimit: BigInt(params.totalLimit),
                detailsHash: params.detailsHash,
                canSubDelegate: params.canSubDelegate,
                allowlistRoot: params.allowlistRoot,
                coSigner: (0, ethers_1.getAddress)(params.coSigner),
                triggerOracle: (0, ethers_1.getAddress)(params.triggerOracle),
                periodSeconds: BigInt(params.periodSeconds),
                periodLimit: BigInt(params.periodLimit),
                allowedDaysMask: params.allowedDaysMask,
                startMinute: params.startMinute,
                endMinute: params.endMinute,
                utcOffsetMinutes: params.utcOffsetMinutes,
            };
            try {
                await chain.relayerContract.createDelegationWithSig.staticCall(tupleParams, (0, ethers_1.getAddress)(grantor), BigInt(deadline), signature);
            }
            catch (simErr) {
                const friendly = (0, errors_1.parseContractError)(simErr, chain.iface);
                throw new errors_1.AppError(400, friendly.code, friendly.message);
            }
            const tx = await chain.relayerContract.createDelegationWithSig(tupleParams, (0, ethers_1.getAddress)(grantor), BigInt(deadline), signature);
            const receipt = await tx.wait(1);
            let delegationId = null;
            for (const log of receipt.logs) {
                try {
                    const ev = chain.iface.parseLog({
                        topics: log.topics,
                        data: log.data,
                    });
                    if (ev && ev.name === "Created") {
                        delegationId = Number(ev.args.id);
                        break;
                    }
                }
                catch {
                    // Skip unrelated logs
                }
            }
            if (delegationId === null) {
                throw new errors_1.AppError(500, "CREATED_EVENT_MISSING", "Delegation transaction confirmed without Created event");
            }
            const encrypted = (0, crypto_1.encryptJson)({ details, allowlistRefs: allowlistRefs ?? [] }, config.encryptionKey);
            const now = Math.floor(Date.now() / 1000);
            db.prepare(`INSERT INTO delegation_secrets
            (delegation_id, ciphertext, iv, auth_tag, details_hash, allowlist_root, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(delegation_id) DO UPDATE SET
             ciphertext = excluded.ciphertext,
             iv = excluded.iv,
             auth_tag = excluded.auth_tag,
             details_hash = excluded.details_hash,
             allowlist_root = excluded.allowlist_root`).run(delegationId, encrypted.ciphertext, encrypted.iv, encrypted.authTag, params.detailsHash, params.allowlistRoot, now);
            await indexer.syncOnce();
            res.status(201).json({
                delegationId,
                txHash: receipt.hash,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/relay/revoke", relayAddressLimiter, async (req, res, next) => {
        try {
            if (!chain.relayerContract) {
                throw new errors_1.AppError(503, "READ_ONLY_MODE", "Relayer is disabled in read-only mode (RELAYER_PRIVATE_KEY not configured)");
            }
            const parsed = relayRevokeSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const delegationId = Number(parsed.data.delegationId);
            const d = await chain.readContract.getDelegation(delegationId);
            if (d.grantor === "0x0000000000000000000000000000000000000000") {
                throw new errors_1.AppError(404, "DELEGATION_NOT_FOUND", `Delegation #${delegationId} not found`);
            }
            checkAndIncrementDailyRelayCap(db, d.grantor, config.dailyRelayCap);
            try {
                await chain.relayerContract.revokeWithSig.staticCall(BigInt(delegationId), BigInt(parsed.data.deadline), parsed.data.signature);
            }
            catch (simErr) {
                const friendly = (0, errors_1.parseContractError)(simErr, chain.iface);
                throw new errors_1.AppError(400, friendly.code, friendly.message);
            }
            const tx = await chain.relayerContract.revokeWithSig(BigInt(delegationId), BigInt(parsed.data.deadline), parsed.data.signature);
            const receipt = await tx.wait(1);
            await indexer.syncOnce();
            res.json({
                delegationId,
                txHash: receipt.hash,
            });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
