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
exports.ExportService = void 0;
const crypto = __importStar(require("crypto"));
const ethers_1 = require("ethers");
const pdfkit_1 = __importDefault(require("pdfkit"));
const qrcode_1 = __importDefault(require("qrcode"));
const shared_1 = require("@dl/shared");
const crypto_1 = require("../utils/crypto");
const errors_1 = require("../utils/errors");
class ExportService {
    db;
    config;
    chain;
    constructor(db, config, chain) {
        this.db = db;
        this.config = config;
        this.chain = chain;
    }
    explorerTxUrl(txHash) {
        const base = this.config.explorerBaseUrl.replace(/\/+$/, "");
        return `${base}/tx/${txHash}`;
    }
    async buildBundle(delegationId) {
        const row = this.db
            .prepare("SELECT * FROM delegations_cache WHERE id = ?")
            .get(delegationId);
        if (!row) {
            throw new errors_1.AppError(404, "DELEGATION_NOT_FOUND", `Delegation #${delegationId} not found`);
        }
        const scopeRow = this.db
            .prepare("SELECT name FROM scopes_cache WHERE scope_id = ?")
            .get(String(row.scope_id));
        const scopeName = scopeRow?.name ?? String(row.scope_id);
        const status = Number(await this.chain.readContract.getStatus(delegationId));
        const chainIds = (await this.chain.readContract.getChain(delegationId)).map(Number);
        const chainEntries = [];
        for (const cid of chainIds) {
            const cStatus = Number(await this.chain.readContract.getStatus(cid));
            chainEntries.push({
                id: cid,
                status: cStatus,
                statusLabel: (0, errors_1.statusNameFromCode)(cStatus),
            });
        }
        const eventRows = this.db
            .prepare(`SELECT * FROM events WHERE delegation_id = ?
         ORDER BY block_number ASC, log_index ASC`)
            .all(delegationId);
        const events = eventRows.map((ev) => ({
            eventName: ev.event_name,
            txHash: ev.tx_hash,
            explorerUrl: this.explorerTxUrl(ev.tx_hash),
            blockNumber: ev.block_number,
            logIndex: ev.log_index,
            timestamp: ev.timestamp,
            args: JSON.parse(ev.args_json),
        }));
        const witnesses = events
            .filter((e) => e.eventName === "WitnessAttested")
            .map((e) => ({
            witness: String(e.args.witness ?? ""),
            noteHash: String(e.args.noteHash ?? ""),
            txHash: e.txHash,
            explorerUrl: e.explorerUrl,
            blockNumber: e.blockNumber,
            timestamp: e.timestamp,
        }));
        const summaryInput = {
            scopeName,
            grantorLabel: String(row.grantor),
            delegateLabel: String(row.delegate),
            validFrom: Number(row.valid_from),
            validUntil: Number(row.valid_until),
            maxUses: Number(row.max_uses),
            limitPerUse: String(row.limit_per_use),
            totalLimit: String(row.total_limit),
            periodSeconds: Number(row.period_seconds),
            periodLimit: String(row.period_limit),
            allowedDaysMask: Number(row.allowed_days_mask),
            startMinute: Number(row.start_minute),
            endMinute: Number(row.end_minute),
            utcOffsetMinutes: Number(row.utc_offset_minutes),
            allowlistRoot: String(row.allowlist_root),
            coSigner: String(row.co_signer),
            triggerOracle: String(row.trigger_oracle),
            canSubDelegate: Boolean(row.can_sub_delegate),
        };
        const bundle = {
            chainId: this.config.chainId,
            contractAddress: this.config.contractAddress,
            delegation: {
                id: delegationId,
                grantor: row.grantor,
                delegate: row.delegate,
                scopeId: row.scope_id,
                scopeName,
                parentId: row.parent_id,
                status,
                statusLabel: (0, errors_1.statusNameFromCode)(status),
                createdAt: row.created_at,
                validFrom: row.valid_from,
                validUntil: row.valid_until,
                maxUses: row.max_uses,
                usesCount: row.uses_count,
                limitPerUse: row.limit_per_use,
                totalLimit: row.total_limit,
                usedTotal: row.used_total,
                detailsHash: row.details_hash,
                canSubDelegate: Boolean(row.can_sub_delegate),
                revoked: Boolean(row.revoked),
                coSignerApproved: Boolean(row.co_signer_approved),
                triggerFired: Boolean(row.trigger_fired),
                allowlistRoot: row.allowlist_root,
                coSigner: row.co_signer,
                triggerOracle: row.trigger_oracle,
                periodSeconds: row.period_seconds,
                periodLimit: row.period_limit,
                allowedDaysMask: row.allowed_days_mask,
                startMinute: row.start_minute,
                endMinute: row.end_minute,
                utcOffsetMinutes: row.utc_offset_minutes,
                witnessCount: row.witness_count,
            },
            chain: chainEntries,
            rulesPlaintext: {
                en: (0, shared_1.summarizeDelegation)(summaryInput, "en"),
                ur: (0, shared_1.summarizeDelegation)(summaryInput, "ur"),
            },
            witnesses,
            events,
        };
        const canonical = (0, crypto_1.canonicalJson)(bundle);
        const bundleHash = "0x" + crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
        const signer = this.chain.verifierSigner ?? this.chain.relayerSigner;
        let signature = null;
        let signerAddress = null;
        if (signer) {
            signature = await signer.signMessage((0, ethers_1.getBytes)(bundleHash));
            signerAddress = signer.address;
        }
        return {
            bundle,
            bundleHash,
            signature,
            signerAddress,
        };
    }
    async renderPdf(exportData) {
        const { bundle, bundleHash, signature, signerAddress } = exportData;
        const primaryUrl = bundle.events[0]?.explorerUrl ??
            `${this.config.explorerBaseUrl.replace(/\/+$/, "")}/address/${bundle.contractAddress}`;
        const qrBuffer = await qrcode_1.default.toBuffer(primaryUrl, {
            width: 140,
            margin: 1,
        });
        return new Promise((resolve, reject) => {
            const doc = new pdfkit_1.default({ margin: 40, size: "A4" });
            const chunks = [];
            doc.on("data", (c) => chunks.push(c));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.on("error", reject);
            doc.fontSize(18).text("Delegation Ledger — Audit Export");
            doc.moveDown(0.5);
            doc
                .fontSize(10)
                .text(`Chain ID: ${bundle.chainId} | Contract: ${bundle.contractAddress}`);
            doc.text(`Delegation ID: #${String(bundle.delegation.id)}`);
            doc.text(`Scope: ${String(bundle.delegation.scopeName)}`);
            doc.text(`Status: ${String(bundle.delegation.statusLabel)}`);
            doc.text(`Grantor: ${String(bundle.delegation.grantor)}`);
            doc.text(`Delegate: ${String(bundle.delegation.delegate)}`);
            doc.moveDown(0.5);
            doc.image(qrBuffer, doc.page.width - 170, 40, { width: 120 });
            doc.fontSize(12).text("Plain-Language Rules", { underline: true });
            doc.fontSize(10).text(bundle.rulesPlaintext.en);
            doc.moveDown(0.5);
            doc.fontSize(12).text("Delegation Chain", { underline: true });
            doc
                .fontSize(10)
                .text(bundle.chain
                .map((c) => `#${c.id} (${c.statusLabel})`)
                .join(" -> ") || "None");
            doc.moveDown(0.5);
            doc.fontSize(12).text("Witness Attestations", { underline: true });
            if (bundle.witnesses.length === 0) {
                doc.fontSize(10).text("No witness attestations recorded.");
            }
            else {
                for (const w of bundle.witnesses) {
                    doc
                        .fontSize(9)
                        .text(`Witness: ${w.witness} | Note: ${w.noteHash} | Tx: ${w.txHash}`);
                }
            }
            doc.moveDown(0.5);
            doc.fontSize(12).text("On-Chain Events", { underline: true });
            for (const ev of bundle.events) {
                doc
                    .fontSize(9)
                    .text(`[Block ${ev.blockNumber}] ${ev.eventName} — Tx: ${ev.txHash}`);
                doc.fontSize(8).text(`  Explorer: ${ev.explorerUrl}`);
            }
            doc.moveDown(0.5);
            doc.fontSize(12).text("Cryptographic Integrity", { underline: true });
            doc.fontSize(9).text(`SHA-256 Bundle Hash: ${bundleHash}`);
            doc.text(`Signer: ${signerAddress ?? "READ_ONLY_MODE (unsigned)"}`);
            doc.text(`Signature: ${signature ?? "N/A"}`);
            doc.end();
        });
    }
}
exports.ExportService = ExportService;
