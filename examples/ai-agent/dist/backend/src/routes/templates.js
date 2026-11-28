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
exports.seedBuiltInTemplates = seedBuiltInTemplates;
exports.syncBuiltInTemplateScopes = syncBuiltInTemplateScopes;
exports.createTemplatesRouter = createTemplatesRouter;
const crypto = __importStar(require("crypto"));
const express_1 = require("express");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const ethers_1 = require("ethers");
const zod_1 = require("zod");
const shared_1 = require("@dl/shared");
const errors_1 = require("../utils/errors");
const templateConfigSchema = zod_1.z
    .object({
    limitPerUse: zod_1.z.string().regex(/^\d+$/, "limitPerUse must be a non-negative integer string"),
    totalLimit: zod_1.z.string().regex(/^\d+$/, "totalLimit must be a non-negative integer string"),
    maxUses: zod_1.z.number().int().min(0).max(100000),
    periodSeconds: zod_1.z.number().int().min(0),
    periodLimit: zod_1.z.string().regex(/^\d+$/, "periodLimit must be a non-negative integer string"),
    validitySeconds: zod_1.z.number().int().min(60).max(365 * 86400),
    allowedDaysMask: zod_1.z.number().int().min(0).max(127),
    startMinute: zod_1.z.number().int().min(0).max(1439),
    endMinute: zod_1.z.number().int().min(0).max(1440),
    utcOffsetMinutes: zod_1.z.number().int().min(-720).max(840),
    canSubDelegate: zod_1.z.boolean(),
    requiresCoSigner: zod_1.z.boolean().optional().default(false),
    requiresTriggerOracle: zod_1.z.boolean().optional().default(false),
    allowlistExample: zod_1.z.array(zod_1.z.string().max(120)).max(20).optional().default([]),
    referenceLabel: zod_1.z.string().max(120).optional(),
    fieldLabels: zod_1.z.record(zod_1.z.string(), zod_1.z.string().max(120)).optional(),
    helpText: zod_1.z.record(zod_1.z.string(), zod_1.z.string().max(400)).optional(),
})
    .superRefine((cfg, ctx) => {
    const pSec = cfg.periodSeconds;
    const pLim = BigInt(cfg.periodLimit);
    if ((pSec > 0 && pLim <= 0n) || (pSec === 0 && pLim > 0n)) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: "periodSeconds and periodLimit must both be 0 or both > 0",
        });
    }
    if (cfg.allowedDaysMask === 0 && (cfg.startMinute !== 0 || cfg.endMinute !== 0)) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: "startMinute and endMinute must be 0 when allowedDaysMask is 0",
        });
    }
    if (cfg.allowedDaysMask > 0 && cfg.startMinute >= cfg.endMinute) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: "startMinute must be strictly less than endMinute",
        });
    }
    const tot = BigInt(cfg.totalLimit);
    const per = BigInt(cfg.limitPerUse);
    if (tot > 0n && per > tot) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: "totalLimit cannot be smaller than limitPerUse",
        });
    }
});
const createTemplateSchema = zod_1.z.object({
    titleEn: zod_1.z.string().min(3).max(120),
    titleUr: zod_1.z.string().max(120).optional(),
    descriptionEn: zod_1.z.string().min(5).max(1000),
    descriptionUr: zod_1.z.string().max(1000).optional(),
    category: zod_1.z.string().min(2).max(60),
    scopeId: zod_1.z.string().regex(/^0x[0-9a-fA-F]{64}$/, "Invalid scopeId"),
    config: templateConfigSchema,
});
const moderateSchema = zod_1.z.object({
    action: zod_1.z.enum(["approve", "reject"]),
    reason: zod_1.z.string().max(400).optional(),
});
function seedBuiltInTemplates(db, config) {
    const now = Math.floor(Date.now() / 1000);
    const stmt = db.prepare(`INSERT OR IGNORE INTO templates (
      id, owner_address, title_en, title_ur, description_en, description_ur,
      category, scope_id, config_json, visibility, rejection_reason, usage_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', NULL, 0, ?, ?)`);
    const scopeMap = config.constants.scopes;
    for (const t of shared_1.TEMPLATES) {
        const scopeRow = db
            .prepare("SELECT scope_id FROM scopes_cache WHERE name = ? LIMIT 1")
            .get(t.scopeName);
        const scopeId = scopeRow?.scope_id ??
            scopeMap[t.scopeName]?.id ??
            (0, shared_1.computeScopeId)("0x0000000000000000000000000000000000000000", t.scopeName);
        stmt.run(t.id, "SYSTEM", t.nameEn, t.nameUr, t.descriptionEn, t.descriptionUr, t.industry, scopeId, JSON.stringify(t.defaults), now, now);
    }
}
function syncBuiltInTemplateScopes(db) {
    for (const t of shared_1.TEMPLATES) {
        const scopeRow = db
            .prepare("SELECT scope_id FROM scopes_cache WHERE name = ? LIMIT 1")
            .get(t.scopeName);
        if (scopeRow?.scope_id) {
            db.prepare("UPDATE templates SET scope_id = ? WHERE id = ? AND owner_address = 'SYSTEM' AND scope_id != ?").run(scopeRow.scope_id, t.id, scopeRow.scope_id);
        }
    }
}
function createTemplatesRouter(config, db, auth) {
    const router = (0, express_1.Router)();
    seedBuiltInTemplates(db, config);
    const createLimiter = (0, express_rate_limit_1.default)({
        windowMs: 60_000,
        limit: 20,
        standardHeaders: true,
        legacyHeaders: false,
    });
    function formatTemplate(row) {
        const cfg = JSON.parse(row.config_json);
        const scopeRow = db
            .prepare("SELECT name, owner FROM scopes_cache WHERE scope_id = ?")
            .get(row.scope_id);
        const scopeName = scopeRow?.name ?? row.scope_id;
        const orgRow = scopeRow?.owner
            ? db
                .prepare("SELECT verified FROM verified_orgs WHERE LOWER(address) = LOWER(?)")
                .get(scopeRow.owner)
            : undefined;
        const ownerBadge = row.owner_address !== "SYSTEM"
            ? db
                .prepare("SELECT verified FROM verified_orgs WHERE LOWER(address) = LOWER(?)")
                .get(row.owner_address)
            : undefined;
        return {
            id: row.id,
            ownerAddress: row.owner_address,
            verifiedOrg: Boolean(orgRow?.verified || ownerBadge?.verified || row.owner_address === "SYSTEM"),
            titleEn: row.title_en,
            titleUr: row.title_ur,
            descriptionEn: row.description_en,
            descriptionUr: row.description_ur,
            category: row.category,
            scopeId: row.scope_id,
            scopeName,
            config: cfg,
            visibility: row.visibility,
            rejectionReason: row.rejection_reason,
            usageCount: row.usage_count,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            sampleSummaryEn: (0, shared_1.summarizeDelegation)({
                scopeName,
                limitPerUse: cfg.limitPerUse,
                totalLimit: cfg.totalLimit,
                maxUses: cfg.maxUses,
                periodSeconds: cfg.periodSeconds,
                periodLimit: cfg.periodLimit,
                allowedDaysMask: cfg.allowedDaysMask,
                startMinute: cfg.startMinute,
                endMinute: cfg.endMinute,
                utcOffsetMinutes: cfg.utcOffsetMinutes,
                canSubDelegate: cfg.canSubDelegate,
            }, "en"),
            sampleSummaryUr: (0, shared_1.summarizeDelegation)({
                scopeName,
                limitPerUse: cfg.limitPerUse,
                totalLimit: cfg.totalLimit,
                maxUses: cfg.maxUses,
                periodSeconds: cfg.periodSeconds,
                periodLimit: cfg.periodLimit,
                allowedDaysMask: cfg.allowedDaysMask,
                startMinute: cfg.startMinute,
                endMinute: cfg.endMinute,
                utcOffsetMinutes: cfg.utcOffsetMinutes,
                canSubDelegate: cfg.canSubDelegate,
            }, "ur"),
        };
    }
    router.get("/templates", auth.optionalAuth, (req, res, next) => {
        try {
            syncBuiltInTemplateScopes(db);
            const view = typeof req.query.view === "string" ? req.query.view : "public";
            const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
            const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
            const clauses = [];
            const params = [];
            if (view === "mine") {
                if (!req.user?.address) {
                    throw new errors_1.AppError(401, "UNAUTHORIZED", "Sign in to view your templates");
                }
                clauses.push("LOWER(owner_address) = LOWER(?)");
                params.push(req.user.address);
            }
            else if (view === "submitted") {
                if (!req.user?.isAdmin) {
                    throw new errors_1.AppError(403, "FORBIDDEN", "Admin access required for moderation queue");
                }
                clauses.push("visibility = 'submitted'");
            }
            else {
                clauses.push("visibility = 'public'");
            }
            if (category) {
                clauses.push("LOWER(category) = LOWER(?)");
                params.push(category);
            }
            const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
            const rows = db
                .prepare(`SELECT * FROM templates ${where} ORDER BY usage_count DESC, created_at DESC`)
                .all(...params);
            const filtered = search
                ? rows.filter((r) => r.title_en.toLowerCase().includes(search) ||
                    r.description_en.toLowerCase().includes(search) ||
                    r.category.toLowerCase().includes(search))
                : rows;
            res.json({ templates: filtered.map(formatTemplate) });
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/templates/:id", auth.optionalAuth, (req, res, next) => {
        try {
            syncBuiltInTemplateScopes(db);
            const row = db
                .prepare("SELECT * FROM templates WHERE id = ?")
                .get(String(req.params.id));
            if (!row) {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Template not found");
            }
            if (row.visibility !== "public") {
                const caller = req.user?.address?.toLowerCase();
                const isOwner = caller && caller === row.owner_address.toLowerCase();
                if (!isOwner && !req.user?.isAdmin) {
                    throw new errors_1.AppError(403, "FORBIDDEN", "This template is private");
                }
            }
            res.json({ template: formatTemplate(row) });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/templates", auth.requireAuth, createLimiter, (req, res, next) => {
        try {
            const parsed = createTemplateSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const now = Math.floor(Date.now() / 1000);
            const id = `tpl-${crypto.randomUUID().slice(0, 8)}`;
            const owner = (0, ethers_1.getAddress)(req.user.address);
            db.prepare(`INSERT INTO templates (
          id, owner_address, title_en, title_ur, description_en, description_ur,
          category, scope_id, config_json, visibility, rejection_reason, usage_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'private', NULL, 0, ?, ?)`).run(id, owner, parsed.data.titleEn.trim(), parsed.data.titleUr?.trim() || null, parsed.data.descriptionEn.trim(), parsed.data.descriptionUr?.trim() || null, parsed.data.category.trim(), parsed.data.scopeId, JSON.stringify(parsed.data.config), now, now);
            const created = db.prepare("SELECT * FROM templates WHERE id = ?").get(id);
            res.status(201).json({ template: formatTemplate(created) });
        }
        catch (err) {
            next(err);
        }
    });
    router.put("/templates/:id", auth.requireAuth, (req, res, next) => {
        try {
            const existing = db
                .prepare("SELECT * FROM templates WHERE id = ?")
                .get(String(req.params.id));
            if (!existing) {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Template not found");
            }
            if (existing.owner_address.toLowerCase() !== req.user.address.toLowerCase()) {
                throw new errors_1.AppError(403, "FORBIDDEN", "Only the template owner can edit it");
            }
            const parsed = createTemplateSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const now = Math.floor(Date.now() / 1000);
            db.prepare(`UPDATE templates SET
          title_en = ?, title_ur = ?, description_en = ?, description_ur = ?,
          category = ?, scope_id = ?, config_json = ?,
          visibility = CASE WHEN visibility = 'rejected' THEN 'private' ELSE visibility END,
          updated_at = ?
         WHERE id = ?`).run(parsed.data.titleEn.trim(), parsed.data.titleUr?.trim() || null, parsed.data.descriptionEn.trim(), parsed.data.descriptionUr?.trim() || null, parsed.data.category.trim(), parsed.data.scopeId, JSON.stringify(parsed.data.config), now, existing.id);
            const updated = db.prepare("SELECT * FROM templates WHERE id = ?").get(existing.id);
            res.json({ template: formatTemplate(updated) });
        }
        catch (err) {
            next(err);
        }
    });
    router.delete("/templates/:id", auth.requireAuth, (req, res, next) => {
        try {
            const existing = db
                .prepare("SELECT * FROM templates WHERE id = ?")
                .get(String(req.params.id));
            if (!existing) {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Template not found");
            }
            if (existing.owner_address.toLowerCase() !== req.user.address.toLowerCase()) {
                throw new errors_1.AppError(403, "FORBIDDEN", "Only the template owner can delete it");
            }
            db.prepare("DELETE FROM templates WHERE id = ?").run(existing.id);
            res.json({ deleted: true, id: existing.id });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/templates/:id/fork", auth.requireAuth, createLimiter, (req, res, next) => {
        try {
            const source = db
                .prepare("SELECT * FROM templates WHERE id = ?")
                .get(String(req.params.id));
            if (!source || source.visibility !== "public") {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Public template not found");
            }
            const now = Math.floor(Date.now() / 1000);
            const id = `tpl-${crypto.randomUUID().slice(0, 8)}`;
            const owner = (0, ethers_1.getAddress)(req.user.address);
            db.prepare(`INSERT INTO templates (
          id, owner_address, title_en, title_ur, description_en, description_ur,
          category, scope_id, config_json, visibility, rejection_reason, usage_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'private', NULL, 0, ?, ?)`).run(id, owner, `${source.title_en} (Copy)`, source.title_ur, source.description_en, source.description_ur, source.category, source.scope_id, source.config_json, now, now);
            const forked = db.prepare("SELECT * FROM templates WHERE id = ?").get(id);
            res.status(201).json({ template: formatTemplate(forked) });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/templates/:id/submit", auth.requireAuth, (req, res, next) => {
        try {
            const existing = db
                .prepare("SELECT * FROM templates WHERE id = ?")
                .get(String(req.params.id));
            if (!existing) {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Template not found");
            }
            if (existing.owner_address.toLowerCase() !== req.user.address.toLowerCase()) {
                throw new errors_1.AppError(403, "FORBIDDEN", "Only the owner can submit this template");
            }
            const now = Math.floor(Date.now() / 1000);
            db.prepare("UPDATE templates SET visibility = 'submitted', rejection_reason = NULL, updated_at = ? WHERE id = ?").run(now, existing.id);
            const updated = db.prepare("SELECT * FROM templates WHERE id = ?").get(existing.id);
            res.json({ template: formatTemplate(updated) });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/templates/:id/moderate", auth.requireAdmin, (req, res, next) => {
        try {
            const parsed = moderateSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const existing = db
                .prepare("SELECT * FROM templates WHERE id = ?")
                .get(String(req.params.id));
            if (!existing) {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Template not found");
            }
            const nextVis = parsed.data.action === "approve" ? "public" : "rejected";
            const reason = parsed.data.action === "reject" ? parsed.data.reason || "Rejected by moderator" : null;
            const now = Math.floor(Date.now() / 1000);
            db.prepare("UPDATE templates SET visibility = ?, rejection_reason = ?, updated_at = ? WHERE id = ?").run(nextVis, reason, now, existing.id);
            const updated = db.prepare("SELECT * FROM templates WHERE id = ?").get(existing.id);
            res.json({ template: formatTemplate(updated) });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/templates/:id/use", (req, res, next) => {
        try {
            const id = String(req.params.id);
            const existing = db.prepare("SELECT id FROM templates WHERE id = ?").get(id);
            if (!existing) {
                throw new errors_1.AppError(404, "TEMPLATE_NOT_FOUND", "Template not found");
            }
            db.prepare("UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?").run(id);
            res.json({ id, incremented: true });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
