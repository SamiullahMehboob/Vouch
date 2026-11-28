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
exports.createFeaturesRouter = createFeaturesRouter;
const crypto = __importStar(require("crypto"));
const express_1 = require("express");
const ethers_1 = require("ethers");
const zod_1 = require("zod");
const crypto_1 = require("../utils/crypto");
const errors_1 = require("../utils/errors");
const identitySchema = zod_1.z.object({
    address: zod_1.z.string().refine(ethers_1.isAddress, "Invalid EVM address"),
    displayName: zod_1.z.string().min(1).max(120),
    verifiedBy: zod_1.z.string().min(1).max(120),
    level: zod_1.z.string().min(1).max(40),
});
const verifiedOrgSchema = zod_1.z.object({
    address: zod_1.z.string().refine(ethers_1.isAddress, "Invalid EVM address"),
    verified: zod_1.z.boolean(),
});
const oracleTriggerSchema = zod_1.z.object({
    delegationId: zod_1.z.union([
        zod_1.z.number().int().positive(),
        zod_1.z.string().regex(/^\d+$/),
    ]),
    eventName: zod_1.z.string().min(1).max(120),
});
const offlineVerifySchema = zod_1.z.object({
    attestation: zod_1.z.object({
        delegationId: zod_1.z.union([zod_1.z.number().int().positive(), zod_1.z.string().regex(/^\d+$/)]),
        scopeId: zod_1.z.string().regex(/^0x[0-9a-fA-F]{64}$/),
        amount: zod_1.z.union([zod_1.z.number().int().nonnegative(), zod_1.z.string().regex(/^\d+$/)]),
        refHash: zod_1.z.string().regex(/^0x[0-9a-fA-F]{64}$/),
        issuedAt: zod_1.z.union([zod_1.z.number().int().nonnegative(), zod_1.z.string().regex(/^\d+$/)]),
        expiresAt: zod_1.z.union([zod_1.z.number().int().nonnegative(), zod_1.z.string().regex(/^\d+$/)]),
    }),
    signature: zod_1.z.string().regex(/^0x[0-9a-fA-F]+$/),
    snapshot: zod_1.z.object({
        chainId: zod_1.z.number().int().positive(),
        contractAddress: zod_1.z.string().refine(ethers_1.isAddress),
        generatedAt: zod_1.z.number().int().nonnegative(),
        revokedIds: zod_1.z.array(zod_1.z.number().int().positive()),
        snapshotHash: zod_1.z.string().regex(/^0x[0-9a-fA-F]{64}$/),
        signature: zod_1.z.string().nullable(),
        signerAddress: zod_1.z.string().nullable(),
    }),
});
function createFeaturesRouter(config, db, chain, indexer, notifications, exporter, auth) {
    const router = (0, express_1.Router)();
    // -------------------------------------------------------------------------
    // Identities (Mock issuer layer)
    // -------------------------------------------------------------------------
    router.post("/identities", auth.requireAdmin, (req, res, next) => {
        try {
            const parsed = identitySchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const address = (0, ethers_1.getAddress)(parsed.data.address);
            const now = Math.floor(Date.now() / 1000);
            db.prepare(`INSERT INTO identities (address, display_name, verified_by, level, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(address) DO UPDATE SET
           display_name = excluded.display_name,
           verified_by = excluded.verified_by,
           level = excluded.level,
           updated_at = excluded.updated_at`).run(address, parsed.data.displayName, parsed.data.verifiedBy, parsed.data.level, now);
            res.status(201).json({
                address,
                displayName: parsed.data.displayName,
                verifiedBy: parsed.data.verifiedBy,
                level: parsed.data.level,
                verified: true,
                updatedAt: now,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/identities", (_req, res) => {
        const rows = db
            .prepare("SELECT * FROM identities ORDER BY updated_at DESC")
            .all();
        res.json({
            identities: rows.map((r) => ({
                address: r.address,
                displayName: r.display_name,
                verifiedBy: r.verified_by,
                level: r.level,
                verified: true,
                updatedAt: r.updated_at,
            })),
        });
    });
    router.get("/identities/:address", (req, res, next) => {
        try {
            if (!(0, ethers_1.isAddress)(req.params.address)) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", "Invalid EVM address");
            }
            const address = (0, ethers_1.getAddress)(req.params.address);
            const row = db
                .prepare("SELECT * FROM identities WHERE LOWER(address) = LOWER(?)")
                .get(address);
            if (!row) {
                return res.json({
                    address,
                    displayName: null,
                    verifiedBy: null,
                    level: "NONE",
                    verified: false,
                });
            }
            res.json({
                address: row.address,
                displayName: row.display_name,
                verifiedBy: row.verified_by,
                level: row.level,
                verified: true,
                updatedAt: row.updated_at,
            });
        }
        catch (err) {
            next(err);
        }
    });
    // -------------------------------------------------------------------------
    // Scopes & Verified Organizations
    // -------------------------------------------------------------------------
    router.get("/scopes", (_req, res) => {
        const rows = db
            .prepare(`SELECT s.*, COALESCE(v.verified, 0) AS verified_org
         FROM scopes_cache s
         LEFT JOIN verified_orgs v ON LOWER(v.address) = LOWER(s.owner)
         ORDER BY s.active DESC, s.name ASC`)
            .all();
        res.json({
            scopes: rows.map((s) => ({
                id: s.scope_id,
                owner: s.owner,
                verifiedOrg: Boolean(s.verified_org),
                name: s.name,
                requiresLimit: Boolean(s.requires_limit),
                oneTimeUse: Boolean(s.one_time_use),
                allowSubDelegation: Boolean(s.allow_sub_delegation),
                active: Boolean(s.active),
            })),
        });
    });
    router.get("/verified-orgs", (_req, res) => {
        const rows = db
            .prepare("SELECT * FROM verified_orgs WHERE verified = 1 ORDER BY updated_at DESC")
            .all();
        res.json({
            orgs: rows.map((r) => ({
                address: r.address,
                verified: Boolean(r.verified),
                updatedAt: r.updated_at,
            })),
        });
    });
    router.post("/admin/verified-org", auth.requireAdmin, async (req, res, next) => {
        try {
            const parsed = verifiedOrgSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const address = (0, ethers_1.getAddress)(parsed.data.address);
            const now = Math.floor(Date.now() / 1000);
            let txHash = null;
            if (chain.relayerContract) {
                try {
                    const tx = await chain.relayerContract.setVerifiedOrg(address, parsed.data.verified);
                    const receipt = await tx.wait(1);
                    txHash = receipt.hash;
                }
                catch {
                    // If relayer is not DEFAULT_ADMIN_ROLE on-chain, caller submits via wallet; cache still updates
                }
            }
            db.prepare(`INSERT INTO verified_orgs (address, verified, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(address) DO UPDATE SET verified = excluded.verified, updated_at = excluded.updated_at`).run(address, parsed.data.verified ? 1 : 0, now);
            res.json({ address, verified: parsed.data.verified, txHash, updatedAt: now });
        }
        catch (err) {
            next(err);
        }
    });
    // -------------------------------------------------------------------------
    // Trigger Oracle Simulator (Admin JWT)
    // -------------------------------------------------------------------------
    router.post("/oracle/trigger", auth.requireAdmin, async (req, res, next) => {
        try {
            if (!chain.oracleContract || !chain.oracleSigner) {
                throw new errors_1.AppError(503, "READ_ONLY_MODE", "Oracle simulator is disabled in read-only mode (ORACLE_PRIVATE_KEY not configured)");
            }
            const parsed = oracleTriggerSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const delegationId = Number(parsed.data.delegationId);
            try {
                await chain.oracleContract.fireTrigger.staticCall(delegationId);
            }
            catch (simErr) {
                const friendly = (0, errors_1.parseContractError)(simErr, chain.iface);
                throw new errors_1.AppError(400, friendly.code, friendly.message);
            }
            const tx = await chain.oracleContract.fireTrigger(delegationId);
            const receipt = await tx.wait(1);
            const now = Math.floor(Date.now() / 1000);
            db.prepare(`INSERT INTO oracle_triggers (delegation_id, event_name, tx_hash, triggered_by, created_at)
         VALUES (?, ?, ?, ?, ?)`).run(delegationId, parsed.data.eventName, receipt.hash, chain.oracleSigner.address, now);
            await indexer.syncOnce();
            res.json({
                delegationId,
                eventName: parsed.data.eventName,
                txHash: receipt.hash,
            });
        }
        catch (err) {
            next(err);
        }
    });
    // -------------------------------------------------------------------------
    // Anomalies & Notifications + Authenticated SSE
    // -------------------------------------------------------------------------
    router.get("/anomalies", (req, res, next) => {
        try {
            const clauses = [];
            const params = [];
            if (req.query.delegationId !== undefined) {
                const id = Number(req.query.delegationId);
                if (!Number.isInteger(id) || id <= 0) {
                    throw new errors_1.AppError(400, "VALIDATION_ERROR", "Invalid delegationId");
                }
                clauses.push("delegation_id = ?");
                params.push(id);
            }
            if (typeof req.query.severity === "string" && req.query.severity.trim()) {
                clauses.push("UPPER(severity) = UPPER(?)");
                params.push(req.query.severity.trim());
            }
            const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
            const rows = db
                .prepare(`SELECT * FROM anomalies ${where} ORDER BY id DESC LIMIT 100`)
                .all(...params);
            res.json({
                anomalies: rows.map((r) => ({
                    id: r.id,
                    delegationId: r.delegation_id,
                    ruleCode: r.rule_code,
                    severity: r.severity,
                    messageEn: r.message_en,
                    messageUr: r.message_ur,
                    metadata: JSON.parse(r.metadata_json),
                    createdAt: r.created_at,
                })),
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/notifications", auth.requireAuth, (req, res) => {
        const rows = db
            .prepare(`SELECT * FROM notifications
         WHERE LOWER(recipient) = LOWER(?)
         ORDER BY id DESC LIMIT 100`)
            .all(req.user.address);
        res.json({
            notifications: rows.map((r) => ({
                id: r.id,
                recipient: r.recipient,
                delegationId: r.delegation_id,
                eventType: r.event_type,
                titleEn: r.title_en,
                messageEn: r.message_en,
                messageUr: r.message_ur,
                anomalyId: r.anomaly_id,
                metadata: r.metadata_json ? JSON.parse(r.metadata_json) : null,
                read: Boolean(r.read),
                createdAt: r.created_at,
            })),
        });
    });
    router.get("/events", auth.requireAuth, (req, res) => {
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Connection", "keep-alive");
        res.flushHeaders();
        const userAddress = req.user.address.toLowerCase();
        const isAdmin = req.user.isAdmin;
        res.write(`event: connected\ndata: ${JSON.stringify({ address: req.user.address })}\n\n`);
        const onNotification = (record) => {
            if (isAdmin || record.recipient.toLowerCase() === userAddress) {
                res.write(`event: notification\ndata: ${JSON.stringify(record)}\n\n`);
            }
        };
        notifications.on("notification", onNotification);
        const heartbeat = setInterval(() => {
            res.write(": keepalive\n\n");
        }, 15000);
        req.on("close", () => {
            clearInterval(heartbeat);
            notifications.off("notification", onNotification);
        });
    });
    // -------------------------------------------------------------------------
    // Export (JSON / PDF)
    // -------------------------------------------------------------------------
    router.get("/export/:id", async (req, res, next) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", "Invalid delegation ID");
            }
            const format = typeof req.query.format === "string"
                ? req.query.format.toLowerCase()
                : "json";
            if (format !== "json" && format !== "pdf") {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", "format must be 'json' or 'pdf'");
            }
            const exportData = await exporter.buildBundle(id);
            if (format === "pdf") {
                const pdf = await exporter.renderPdf(exportData);
                res.setHeader("Content-Type", "application/pdf");
                res.setHeader("Content-Disposition", `attachment; filename="delegation-${id}-audit.pdf"`);
                res.send(pdf);
                return;
            }
            res.json(exportData);
        }
        catch (err) {
            next(err);
        }
    });
    // -------------------------------------------------------------------------
    // Stretch: Offline Revocation Snapshot & Attestation Verifier
    // -------------------------------------------------------------------------
    router.get("/revocation-snapshot", async (_req, res, next) => {
        try {
            const revokedRows = db
                .prepare("SELECT id FROM delegations_cache WHERE revoked = 1 ORDER BY id ASC")
                .all();
            const revokedIds = revokedRows.map((r) => r.id);
            const generatedAt = Math.floor(Date.now() / 1000);
            const payload = {
                chainId: config.chainId,
                contractAddress: config.contractAddress,
                generatedAt,
                revokedIds,
            };
            const snapshotHash = "0x" +
                crypto
                    .createHash("sha256")
                    .update((0, crypto_1.canonicalJson)(payload), "utf8")
                    .digest("hex");
            const signer = chain.verifierSigner ?? chain.relayerSigner;
            let signature = null;
            let signerAddress = null;
            if (signer) {
                signature = await signer.signMessage((0, ethers_1.getBytes)(snapshotHash));
                signerAddress = signer.address;
            }
            res.json({
                ...payload,
                snapshotHash,
                signature,
                signerAddress,
            });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/offline/verify-proof", async (req, res, next) => {
        try {
            const parsed = offlineVerifySchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const { attestation, signature, snapshot } = parsed.data;
            const issuedAt = Number(attestation.issuedAt);
            const expiresAt = Number(attestation.expiresAt);
            const now = Math.floor(Date.now() / 1000);
            if (expiresAt <= issuedAt || expiresAt - issuedAt > 600) {
                throw new errors_1.AppError(400, "OFFLINE_ATTESTATION_TTL_INVALID", "Offline attestation validity cannot exceed 10 minutes (600s)");
            }
            if (now > expiresAt) {
                throw new errors_1.AppError(400, "OFFLINE_ATTESTATION_EXPIRED", "Offline attestation has expired");
            }
            // Check snapshot integrity
            const expectedHash = "0x" +
                crypto
                    .createHash("sha256")
                    .update((0, crypto_1.canonicalJson)({
                    chainId: snapshot.chainId,
                    contractAddress: snapshot.contractAddress,
                    generatedAt: snapshot.generatedAt,
                    revokedIds: snapshot.revokedIds,
                }), "utf8")
                    .digest("hex");
            if (expectedHash.toLowerCase() !== snapshot.snapshotHash.toLowerCase()) {
                throw new errors_1.AppError(400, "INVALID_SNAPSHOT", "Snapshot hash mismatch");
            }
            if (snapshot.signature && snapshot.signerAddress) {
                const recoveredSnapSigner = (0, ethers_1.getAddress)((0, ethers_1.verifyMessage)((0, ethers_1.getBytes)(snapshot.snapshotHash), snapshot.signature));
                if (recoveredSnapSigner.toLowerCase() !==
                    snapshot.signerAddress.toLowerCase()) {
                    throw new errors_1.AppError(400, "INVALID_SNAPSHOT_SIGNATURE", "Snapshot signature verification failed");
                }
            }
            const delegationId = Number(attestation.delegationId);
            if (snapshot.revokedIds.includes(delegationId)) {
                return res.json({
                    valid: false,
                    reason: "REVOKED_IN_SNAPSHOT",
                    warning: "Delegation is listed as revoked in the cached revocation snapshot",
                });
            }
            const offCfg = config.constants.offlineEip712;
            const domain = {
                name: offCfg.domain.name,
                version: offCfg.domain.version,
                chainId: config.chainId,
                verifyingContract: config.contractAddress,
            };
            const { verifyTypedData } = await Promise.resolve().then(() => __importStar(require("ethers")));
            const recovered = (0, ethers_1.getAddress)(verifyTypedData(domain, offCfg.types, {
                delegationId: delegationId.toString(),
                scopeId: attestation.scopeId,
                amount: BigInt(attestation.amount).toString(),
                refHash: attestation.refHash,
                issuedAt: issuedAt.toString(),
                expiresAt: expiresAt.toString(),
            }, signature));
            const d = await chain.readContract.getDelegation(delegationId);
            const valid = recovered.toLowerCase() === String(d.delegate).toLowerCase();
            res.json({
                valid,
                reason: valid ? "OK_OFFLINE" : "WRONG_SIGNER",
                delegate: recovered,
                snapshotGeneratedAt: snapshot.generatedAt,
                revocationWindowRisk: "Offline mode checks against cached snapshot; revocations after snapshotGeneratedAt are not detected until refresh.",
            });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
