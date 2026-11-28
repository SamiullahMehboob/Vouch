import * as crypto from "crypto";
import { getBytes } from "ethers";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import { summarizeDelegation } from "@dl/shared";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { canonicalJson } from "../utils/crypto";
import { AppError, statusNameFromCode } from "../utils/errors";
import { ChainService } from "./chain";

export interface AuditExportBundle {
  bundle: {
    chainId: number;
    contractAddress: string;
    delegation: Record<string, unknown>;
    chain: { id: number; status: number; statusLabel: string }[];
    rulesPlaintext: {
      en: string;
      ur: string;
    };
    witnesses: {
      witness: string;
      noteHash: string;
      txHash: string;
      explorerUrl: string;
      blockNumber: number;
      timestamp: number;
    }[];
    events: {
      eventName: string;
      txHash: string;
      explorerUrl: string;
      blockNumber: number;
      logIndex: number;
      timestamp: number;
      args: Record<string, unknown>;
    }[];
  };
  bundleHash: string;
  signature: string | null;
  signerAddress: string | null;
}

export class ExportService {
  constructor(
    private readonly db: SqliteDb,
    private readonly config: AppConfig,
    private readonly chain: ChainService
  ) {}

  private explorerTxUrl(txHash: string): string {
    const base = this.config.explorerBaseUrl.replace(/\/+$/, "");
    return `${base}/tx/${txHash}`;
  }

  public async buildBundle(delegationId: number): Promise<AuditExportBundle> {
    const row = this.db
      .prepare("SELECT * FROM delegations_cache WHERE id = ?")
      .get(delegationId) as Record<string, unknown> | undefined;

    if (!row) {
      throw new AppError(
        404,
        "DELEGATION_NOT_FOUND",
        `Delegation #${delegationId} not found`
      );
    }

    const scopeRow = this.db
      .prepare("SELECT name FROM scopes_cache WHERE scope_id = ?")
      .get(String(row.scope_id)) as { name: string } | undefined;
    const scopeName = scopeRow?.name ?? String(row.scope_id);

    const status = Number(
      await this.chain.readContract.getStatus(delegationId)
    );

    const chainIds = (
      (await this.chain.readContract.getChain(delegationId)) as bigint[]
    ).map(Number);

    const chainEntries: { id: number; status: number; statusLabel: string }[] =
      [];
    for (const cid of chainIds) {
      const cStatus = Number(await this.chain.readContract.getStatus(cid));
      chainEntries.push({
        id: cid,
        status: cStatus,
        statusLabel: statusNameFromCode(cStatus),
      });
    }

    const eventRows = this.db
      .prepare(
        `SELECT * FROM events WHERE delegation_id = ?
         ORDER BY block_number ASC, log_index ASC`
      )
      .all(delegationId) as {
      event_name: string;
      tx_hash: string;
      block_number: number;
      log_index: number;
      timestamp: number;
      args_json: string;
    }[];

    const events = eventRows.map((ev) => ({
      eventName: ev.event_name,
      txHash: ev.tx_hash,
      explorerUrl: this.explorerTxUrl(ev.tx_hash),
      blockNumber: ev.block_number,
      logIndex: ev.log_index,
      timestamp: ev.timestamp,
      args: JSON.parse(ev.args_json) as Record<string, unknown>,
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
        statusLabel: statusNameFromCode(status),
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
        en: summarizeDelegation(summaryInput, "en"),
        ur: summarizeDelegation(summaryInput, "ur"),
      },
      witnesses,
      events,
    };

    const canonical = canonicalJson(bundle);
    const bundleHash =
      "0x" + crypto.createHash("sha256").update(canonical, "utf8").digest("hex");

    const signer = this.chain.verifierSigner ?? this.chain.relayerSigner;
    let signature: string | null = null;
    let signerAddress: string | null = null;
    if (signer) {
      signature = await signer.signMessage(getBytes(bundleHash));
      signerAddress = signer.address;
    }

    return {
      bundle,
      bundleHash,
      signature,
      signerAddress,
    };
  }

  public async renderPdf(exportData: AuditExportBundle): Promise<Buffer> {
    const { bundle, bundleHash, signature, signerAddress } = exportData;
    const primaryUrl =
      bundle.events[0]?.explorerUrl ??
      `${this.config.explorerBaseUrl.replace(/\/+$/, "")}/address/${bundle.contractAddress}`;

    const qrBuffer = await QRCode.toBuffer(primaryUrl, {
      width: 140,
      margin: 1,
    });

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      const chunks: Buffer[] = [];
      doc.on("data", (c: Buffer) => chunks.push(c));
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
        .text(
          bundle.chain
            .map((c) => `#${c.id} (${c.statusLabel})`)
            .join(" -> ") || "None"
        );
      doc.moveDown(0.5);

      doc.fontSize(12).text("Witness Attestations", { underline: true });
      if (bundle.witnesses.length === 0) {
        doc.fontSize(10).text("No witness attestations recorded.");
      } else {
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
          .text(
            `[Block ${ev.blockNumber}] ${ev.eventName} — Tx: ${ev.txHash}`
          );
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
