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
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChallengeRouter = createChallengeRouter;
const crypto = __importStar(require("crypto"));
const events_1 = require("events");
const express_1 = require("express");
const ethers_1 = require("ethers");
const zod_1 = require("zod");
const shared_1 = require("@dl/shared");
const crypto_1 = require("../utils/crypto");
const errors_1 = require("../utils/errors");
const bytes32Schema = zod_1.z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, "Must be a 32-byte hex string");
const createChallengeSchema = zod_1.z.object({
    delegationId: zod_1.z.union([
        zod_1.z.number().int().positive(),
        zod_1.z.string().regex(/^\d+$/),
    ]),
    scopeId: bytes32Schema,
    amount: zod_1.z.union([
        zod_1.z.number().int().nonnegative(),
        zod_1.z.string().regex(/^\d+$/),
    ]),
    refHash: bytes32Schema.optional(),
    verifierLabel: zod_1.z.string().min(1).max(120),
    location: zod_1.z.string().max(200).optional(),
});
const respondChallengeSchema = zod_1.z.object({
    signature: zod_1.z.string().regex(/^0x[0-9a-fA-F]+$/, "Invalid signature"),
});
const verifyChallengeSchema = zod_1.z.object({
    challengeId: zod_1.z.string().min(8),
    amount: zod_1.z
        .union([zod_1.z.number().int().nonnegative(), zod_1.z.string().regex(/^\d+$/)])
        .optional(),
    refHash: bytes32Schema.optional(),
    scopeId: bytes32Schema.optional(),
});
const useChallengeSchema = zod_1.z.object({
    challengeId: zod_1.z.string().min(8),
    usageRef: zod_1.z.string().min(1).max(200),
    location: zod_1.z.string().max(200).optional(),
});
function createChallengeRouter(config, db, chain, indexer) {
    const router = (0, express_1.Router)();
    const challengeBus = new events_1.EventEmitter();
    function buildChallengeTypedData(row) {
        const chCfg = config.constants.challengeEip712;
        return {
            domain: {
                name: chCfg.domain.name,
                version: chCfg.domain.version,
                chainId: config.chainId,
                verifyingContract: config.contractAddress,
            },
            types: chCfg.types,
            primaryType: chCfg.primaryType,
            message: {
                delegationId: row.delegationId.toString(),
                nonce: row.nonce,
                verifier: row.verifier,
                scopeId: row.scopeId,
                amount: row.amount,
                refHash: row.refHash,
                expiresAt: row.expiresAt.toString(),
            },
        };
    }
    function resolveMerkleProof(delegationId, allowlistRoot, refHash) {
        if (allowlistRoot.toLowerCase() === ethers_1.ZeroHash.toLowerCase()) {
            return [];
        }
        if (!config.encryptionKey)
            return [];
        const secretRow = db
            .prepare("SELECT * FROM delegation_secrets WHERE delegation_id = ?")
            .get(delegationId);
        if (!secretRow)
            return [];
        try {
            const decrypted = (0, crypto_1.decryptJson)({
                ciphertext: secretRow.ciphertext,
                iv: secretRow.iv,
                authTag: secretRow.auth_tag,
            }, config.encryptionKey);
            const refs = decrypted.allowlistRefs ?? [];
            if (refs.length === 0)
                return [];
            const tree = (0, shared_1.buildAllowlistTree)(refs);
            const matchingRef = refs.find((r) => tree.hashFor(r).toLowerCase() === refHash.toLowerCase());
            if (!matchingRef)
                return [];
            return tree.proofFor(matchingRef);
        }
        catch {
            return [];
        }
    }
    function getBadge(address) {
        const row = db
            .prepare("SELECT * FROM identities WHERE LOWER(address) = LOWER(?)")
            .get(address);
        if (!row) {
            return {
                address,
                displayName: null,
                verified: false,
                verifiedBy: null,
                level: "NONE",
            };
        }
        return {
            address: row.address,
            displayName: row.display_name,
            verified: true,
            verifiedBy: row.verified_by,
            level: row.level,
        };
    }
    function effectiveChallengeStatus(row) {
        const now = Math.floor(Date.now() / 1000);
        if (row.status === "CONSUMED")
            return "CONSUMED";
        if (now > row.expires_at)
            return "EXPIRED";
        return row.status;
    }
    router.post("/challenge", async (req, res, next) => {
        try {
            const parsed = createChallengeSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const delegationId = Number(parsed.data.delegationId);
            const d = await chain.readContract.getDelegation(delegationId);
            if (d.grantor === ethers_1.ZeroAddress) {
                throw new errors_1.AppError(404, "DELEGATION_NOT_FOUND", `Delegation #${delegationId} not found`);
            }
            const challengeId = crypto.randomUUID();
            const nonce = "0x" + crypto.randomBytes(32).toString("hex");
            const now = Math.floor(Date.now() / 1000);
            const expiresAt = now + 120;
            const verifier = chain.verifierSigner?.address ?? ethers_1.ZeroAddress;
            const refHash = parsed.data.refHash ?? ethers_1.ZeroHash;
            const amount = BigInt(parsed.data.amount).toString();
            db.prepare(`INSERT INTO challenges (
          challenge_id, delegation_id, nonce, verifier, scope_id, amount, ref_hash,
          verifier_label, location_hint, expires_at, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`).run(challengeId, delegationId, nonce, verifier, parsed.data.scopeId, amount, refHash, parsed.data.verifierLabel, parsed.data.location ?? null, expiresAt, now);
            const typedData = buildChallengeTypedData({
                delegationId,
                nonce,
                verifier,
                scopeId: parsed.data.scopeId,
                amount,
                refHash,
                expiresAt,
            });
            res.status(201).json({
                challengeId,
                nonce,
                expiresAt,
                typedData,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/challenge/:id/respond", async (req, res, next) => {
        try {
            const parsed = respondChallengeSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const row = db
                .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
                .get(req.params.id);
            if (!row) {
                throw new errors_1.AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found");
            }
            const now = Math.floor(Date.now() / 1000);
            if (now > row.expires_at) {
                throw new errors_1.AppError(400, "CHALLENGE_EXPIRED", "Challenge has expired");
            }
            if (row.status !== "PENDING") {
                throw new errors_1.AppError(400, "CHALLENGE_ALREADY_HANDLED", `Challenge is already ${row.status}`);
            }
            const typedData = buildChallengeTypedData({
                delegationId: row.delegation_id,
                nonce: row.nonce,
                verifier: row.verifier,
                scopeId: row.scope_id,
                amount: row.amount,
                refHash: row.ref_hash,
                expiresAt: row.expires_at,
            });
            let recovered;
            try {
                recovered = (0, ethers_1.getAddress)((0, ethers_1.verifyTypedData)(typedData.domain, typedData.types, typedData.message, parsed.data.signature));
            }
            catch {
                throw new errors_1.AppError(400, "INVALID_SIGNATURE", "Invalid EIP-712 challenge signature");
            }
            const d = await chain.readContract.getDelegation(row.delegation_id);
            if (recovered.toLowerCase() !== String(d.delegate).toLowerCase()) {
                throw new errors_1.AppError(403, "WRONG_SIGNER", "Challenge must be signed by the delegation delegate");
            }
            db.prepare(`UPDATE challenges
         SET status = 'RESPONDED', signature = ?, responded_at = ?
         WHERE challenge_id = ? AND status = 'PENDING'`).run(parsed.data.signature, now, row.challenge_id);
            const updatePayload = {
                challengeId: row.challenge_id,
                status: "RESPONDED",
                delegate: recovered,
                respondedAt: now,
            };
            challengeBus.emit(row.challenge_id, updatePayload);
            res.json(updatePayload);
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/challenge/:id", (req, res, next) => {
        try {
            const row = db
                .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
                .get(req.params.id);
            if (!row) {
                throw new errors_1.AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found");
            }
            res.json({
                challengeId: row.challenge_id,
                delegationId: row.delegation_id,
                nonce: row.nonce,
                verifier: row.verifier,
                scopeId: row.scope_id,
                amount: row.amount,
                refHash: row.ref_hash,
                verifierLabel: row.verifier_label,
                expiresAt: row.expires_at,
                status: effectiveChallengeStatus(row),
                respondedAt: row.responded_at,
                consumedAt: row.consumed_at,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/challenge/:id/stream", (req, res, next) => {
        const row = db
            .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
            .get(req.params.id);
        if (!row) {
            return next(new errors_1.AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found"));
        }
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.flushHeaders();
        const sendEvent = (payload) => {
            res.write(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);
        };
        sendEvent({
            challengeId: row.challenge_id,
            status: effectiveChallengeStatus(row),
            respondedAt: row.responded_at,
            consumedAt: row.consumed_at,
        });
        const listener = (payload) => {
            sendEvent(payload);
        };
        challengeBus.on(row.challenge_id, listener);
        const heartbeat = setInterval(() => {
            res.write(": keepalive\n\n");
        }, 15000);
        req.on("close", () => {
            clearInterval(heartbeat);
            challengeBus.off(row.challenge_id, listener);
        });
    });
    async function validateChallengeForExecution(challengeId, swapCheck) {
        const row = db
            .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
            .get(challengeId);
        if (!row) {
            throw new errors_1.AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found");
        }
        if (swapCheck) {
            if (swapCheck.amount !== undefined &&
                BigInt(swapCheck.amount).toString() !== row.amount) {
                throw new errors_1.AppError(400, "REQUEST_SWAP_DETECTED", "Requested amount does not match signed challenge amount");
            }
            if (swapCheck.refHash !== undefined &&
                swapCheck.refHash.toLowerCase() !== row.ref_hash.toLowerCase()) {
                throw new errors_1.AppError(400, "REQUEST_SWAP_DETECTED", "Requested refHash does not match signed challenge refHash");
            }
            if (swapCheck.scopeId !== undefined &&
                swapCheck.scopeId.toLowerCase() !== row.scope_id.toLowerCase()) {
                throw new errors_1.AppError(400, "REQUEST_SWAP_DETECTED", "Requested scopeId does not match signed challenge scopeId");
            }
        }
        if (row.status === "CONSUMED") {
            throw new errors_1.AppError(400, "CHALLENGE_CONSUMED", "Challenge has already been consumed");
        }
        const now = Math.floor(Date.now() / 1000);
        if (now > row.expires_at) {
            throw new errors_1.AppError(400, "CHALLENGE_EXPIRED", "Challenge has expired");
        }
        if (row.status !== "RESPONDED" || !row.signature) {
            throw new errors_1.AppError(400, "CHALLENGE_NOT_RESPONDED", "Delegate has not signed this challenge yet");
        }
        const typedData = buildChallengeTypedData({
            delegationId: row.delegation_id,
            nonce: row.nonce,
            verifier: row.verifier,
            scopeId: row.scope_id,
            amount: row.amount,
            refHash: row.ref_hash,
            expiresAt: row.expires_at,
        });
        const d = await chain.readContract.getDelegation(row.delegation_id);
        const recovered = (0, ethers_1.getAddress)((0, ethers_1.verifyTypedData)(typedData.domain, typedData.types, typedData.message, row.signature));
        if (recovered.toLowerCase() !== String(d.delegate).toLowerCase()) {
            throw new errors_1.AppError(403, "WRONG_SIGNER", "Challenge signature does not match current delegate");
        }
        const r = await chain.readContract.getRules(row.delegation_id);
        const proof = resolveMerkleProof(row.delegation_id, r.allowlistRoot, row.ref_hash);
        return { row, d, r, proof };
    }
    router.post("/verify", async (req, res, next) => {
        try {
            const parsed = verifyChallengeSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const { row, d, r, proof } = await validateChallengeForExecution(parsed.data.challengeId, {
                amount: parsed.data.amount !== undefined
                    ? String(parsed.data.amount)
                    : undefined,
                refHash: parsed.data.refHash,
                scopeId: parsed.data.scopeId,
            });
            const [valid, reasonBig] = (await chain.readContract.verify(row.delegation_id, d.delegate, row.scope_id, BigInt(row.amount), row.ref_hash, proof));
            const reasonCode = Number(reasonBig);
            const reasonText = (0, errors_1.reasonNameFromCode)(reasonCode);
            const scope = await chain.readContract.getScope(d.scopeId);
            const minimalDisclosure = {
                scopeLabel: String(scope.name || d.scopeId),
                limitPerUse: d.limitPerUse.toString(),
                validFrom: Number(d.validFrom),
                validUntil: Number(d.validUntil),
                timeWindowDescription: (0, shared_1.describeTimeWindow)(Number(r.allowedDaysMask), Number(r.startMinute), Number(r.endMinute), Number(r.utcOffsetMinutes), "en"),
                grantor: getBadge(d.grantor),
                delegate: getBadge(d.delegate),
            };
            res.json({
                valid,
                reasonCode,
                reasonText,
                minimalDisclosure,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/use", async (req, res, next) => {
        try {
            if (!chain.verifierContract) {
                throw new errors_1.AppError(503, "READ_ONLY_MODE", "Verifier is disabled in read-only mode (VERIFIER_PRIVATE_KEY not configured)");
            }
            const parsed = useChallengeSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const { row, d, proof } = await validateChallengeForExecution(parsed.data.challengeId);
            const now = Math.floor(Date.now() / 1000);
            const lockRes = db
                .prepare(`UPDATE challenges SET status = 'CONSUMED', consumed_at = ?
           WHERE challenge_id = ? AND status = 'RESPONDED'`)
                .run(now, row.challenge_id);
            if (lockRes.changes === 0) {
                throw new errors_1.AppError(400, "CHALLENGE_CONSUMED", "Challenge has already been consumed");
            }
            const rawRef = parsed.data.usageRef;
            const usageRefBytes32 = /^0x[0-9a-fA-F]{64}$/.test(rawRef)
                ? rawRef
                : (0, shared_1.refHash)(rawRef);
            const [valid, reasonBig] = (await chain.readContract.verify(row.delegation_id, d.delegate, row.scope_id, BigInt(row.amount), row.ref_hash, proof));
            const reasonCode = Number(reasonBig);
            const reasonText = (0, errors_1.reasonNameFromCode)(reasonCode);
            if (!valid) {
                const deniedTx = await chain.verifierContract.logDenied(row.delegation_id, d.delegate, reasonCode, usageRefBytes32);
                const deniedReceipt = await deniedTx.wait(1);
                await indexer.syncOnce();
                challengeBus.emit(row.challenge_id, {
                    challengeId: row.challenge_id,
                    status: "CONSUMED",
                    consumedAt: now,
                    valid: false,
                    reasonCode,
                    reasonText,
                });
                throw new errors_1.AppError(400, reasonText, `Delegation verification failed: ${reasonText}`, {
                    valid: false,
                    reasonCode,
                    reasonText,
                    txHash: deniedReceipt.hash,
                });
            }
            let receipt;
            try {
                const tx = await chain.verifierContract.recordUse(row.delegation_id, d.delegate, BigInt(row.amount), row.ref_hash, proof, usageRefBytes32);
                receipt = await tx.wait(1);
            }
            catch (txErr) {
                const friendly = (0, errors_1.parseContractError)(txErr, chain.iface);
                throw new errors_1.AppError(400, friendly.code, friendly.message);
            }
            const locationHint = parsed.data.location ?? row.location_hint ?? null;
            const locationLabel = locationHint ? "unverified location hint" : null;
            db.prepare(`INSERT INTO usage_logs
          (challenge_id, delegation_id, tx_hash, usage_ref, amount, location_hint, location_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(row.challenge_id, row.delegation_id, receipt.hash, usageRefBytes32, row.amount, locationHint, locationLabel, now);
            await indexer.syncOnce();
            challengeBus.emit(row.challenge_id, {
                challengeId: row.challenge_id,
                status: "CONSUMED",
                consumedAt: now,
                valid: true,
                txHash: receipt.hash,
            });
            res.json({
                success: true,
                txHash: receipt.hash,
                usageRef: usageRefBytes32,
                locationHint: locationHint
                    ? { value: locationHint, label: "unverified location hint" }
                    : null,
            });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
