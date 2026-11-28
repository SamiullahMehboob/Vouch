import { Router } from "express";
import { getAddress, isAddress, ZeroAddress } from "ethers";
import { refHash as computeRefHash } from "@dl/shared";
import { z } from "zod";
import { summarizeDelegation } from "@dl/shared";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { isAuthorizedForDelegationDetails } from "../middleware/auth";
import { ChainService } from "../services/chain";
import { IndexerService } from "../services/indexer";
import { decryptJson } from "../utils/crypto";
import { AppError, statusNameFromCode } from "../utils/errors";

const disputeBodySchema = z.object({
  delegationId: z.union([
    z.number().int().positive(),
    z.string().regex(/^\d+$/),
  ]),
  usageRef: z.string().min(1).max(200),
});

interface DelegationCacheRow {
  id: number;
  grantor: string;
  delegate: string;
  scope_id: string;
  parent_id: number;
  created_at: number;
  valid_from: number;
  valid_until: number;
  max_uses: number;
  uses_count: number;
  limit_per_use: string;
  total_limit: string;
  used_total: string;
  details_hash: string;
  can_sub_delegate: number;
  revoked: number;
  co_signer_approved: number;
  trigger_fired: number;
  allowlist_root: string;
  co_signer: string;
  trigger_oracle: string;
  period_seconds: number;
  period_limit: string;
  period_start: number;
  used_in_period: string;
  allowed_days_mask: number;
  start_minute: number;
  end_minute: number;
  utc_offset_minutes: number;
  status: number;
  witness_count: number;
  updated_at: number;
}

export function createDelegationsRouter(
  config: AppConfig,
  db: SqliteDb,
  chain: ChainService,
  _indexer: IndexerService,
  auth: {
    requireAuth: ReturnType<
      typeof import("../middleware/auth").createAuthMiddleware
    >["requireAuth"];
    optionalAuth: ReturnType<
      typeof import("../middleware/auth").createAuthMiddleware
    >["optionalAuth"];
  }
): Router {
  const router = Router();

  function getScopeName(scopeId: string): string {
    const row = db
      .prepare("SELECT name FROM scopes_cache WHERE scope_id = ?")
      .get(scopeId) as { name: string } | undefined;
    if (row) return row.name;
    const match = Object.entries(config.constants.scopes).find(
      ([, v]) => (v as { id: string }).id.toLowerCase() === scopeId.toLowerCase()
    );
    return match ? match[0] : scopeId;
  }

  function getBadge(address: string) {
    if (!address || address === ZeroAddress) return null;
    const row = db
      .prepare("SELECT * FROM identities WHERE LOWER(address) = LOWER(?)")
      .get(address) as
      | { address: string; display_name: string; verified_by: string; level: string }
      | undefined;
    return row
      ? {
          address: row.address,
          displayName: row.display_name,
          verified: true,
          verifiedBy: row.verified_by,
          level: row.level,
        }
      : {
          address,
          displayName: null,
          verified: false,
          verifiedBy: null,
          level: "NONE",
        };
  }

  function formatPublicDelegation(row: DelegationCacheRow) {
    const scopeName = getScopeName(row.scope_id);
    const grantorBadge = getBadge(row.grantor);
    const delegateBadge = getBadge(row.delegate);

    const summaryInput = {
      scopeName,
      grantorLabel: grantorBadge?.displayName ?? row.grantor,
      delegateLabel: delegateBadge?.displayName ?? row.delegate,
      validFrom: row.valid_from,
      validUntil: row.valid_until,
      maxUses: row.max_uses,
      limitPerUse: row.limit_per_use,
      totalLimit: row.total_limit,
      periodSeconds: row.period_seconds,
      periodLimit: row.period_limit,
      allowedDaysMask: row.allowed_days_mask,
      startMinute: row.start_minute,
      endMinute: row.end_minute,
      utcOffsetMinutes: row.utc_offset_minutes,
      allowlistRoot: row.allowlist_root,
      coSigner: row.co_signer,
      triggerOracle: row.trigger_oracle,
      canSubDelegate: Boolean(row.can_sub_delegate),
    };

    return {
      id: row.id,
      grantor: row.grantor,
      delegate: row.delegate,
      scopeId: row.scope_id,
      scopeName,
      parentId: row.parent_id,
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
      rules: {
        allowlistRoot: row.allowlist_root,
        coSigner: row.co_signer,
        triggerOracle: row.trigger_oracle,
        periodSeconds: row.period_seconds,
        periodLimit: row.period_limit,
        periodStart: row.period_start,
        usedInPeriod: row.used_in_period,
        allowedDaysMask: row.allowed_days_mask,
        startMinute: row.start_minute,
        endMinute: row.end_minute,
        utcOffsetMinutes: row.utc_offset_minutes,
      },
      status: row.status,
      statusLabel: statusNameFromCode(row.status),
      witnessCount: row.witness_count,
      badges: {
        grantor: grantorBadge,
        delegate: delegateBadge,
      },
      summary: {
        en: summarizeDelegation(summaryInput, "en"),
        ur: summarizeDelegation(summaryInput, "ur"),
      },
    };
  }

  router.get("/delegations", async (req, res, next) => {
    try {
      const clauses: string[] = [];
      const params: unknown[] = [];

      if (typeof req.query.grantor === "string" && req.query.grantor.trim()) {
        if (!isAddress(req.query.grantor)) {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid grantor address");
        }
        clauses.push("LOWER(grantor) = LOWER(?)");
        params.push(getAddress(req.query.grantor));
      }

      if (typeof req.query.delegate === "string" && req.query.delegate.trim()) {
        if (!isAddress(req.query.delegate)) {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid delegate address");
        }
        clauses.push("LOWER(delegate) = LOWER(?)");
        params.push(getAddress(req.query.delegate));
      }

      if (typeof req.query.status === "string" && req.query.status.trim()) {
        const rawStatus = req.query.status.trim().toUpperCase();
        const statusMap = config.constants.statuses as Record<string, number>;
        const numStatus = /^\d+$/.test(rawStatus)
          ? Number(rawStatus)
          : statusMap[rawStatus];
        if (numStatus === undefined) {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid status filter");
        }
        clauses.push("status = ?");
        params.push(numStatus);
      }

      if (typeof req.query.guardian === "string" && req.query.guardian.trim()) {
        if (!isAddress(req.query.guardian)) {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid guardian address");
        }
        const guardianAddr = getAddress(req.query.guardian);
        let wards: string[] = [];
        try {
          wards = await chain.getWards(guardianAddr);
        } catch {
          const cachedWards = db
            .prepare("SELECT grantor FROM guardians WHERE LOWER(guardian) = LOWER(?)")
            .all(guardianAddr) as { grantor: string }[];
          wards = cachedWards.map((w) => w.grantor);
        }
        if (wards.length === 0) {
          return res.json({ delegations: [] });
        }
        const placeholders = wards.map(() => "LOWER(?)").join(", ");
        clauses.push(`LOWER(grantor) IN (${placeholders})`);
        params.push(...wards);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const rows = db
        .prepare(`SELECT * FROM delegations_cache ${where} ORDER BY id DESC`)
        .all(...params) as DelegationCacheRow[];

      res.json({
        delegations: rows.map(formatPublicDelegation),
      });
    } catch (err) {
      next(err);
    }
  });

  async function handlePrivateDelegationRead(
    idParam: string,
    requesterAddress: string
  ) {
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid delegation ID");
    }

    const row = db
      .prepare("SELECT * FROM delegations_cache WHERE id = ?")
      .get(id) as DelegationCacheRow | undefined;

    if (!row) {
      throw new AppError(
        404,
        "DELEGATION_NOT_FOUND",
        `Delegation #${id} not found`
      );
    }

    const authorized = await isAuthorizedForDelegationDetails(
      db,
      chain,
      row,
      requesterAddress
    );
    if (!authorized) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Private delegation details are restricted to grantor, delegate, co-signer, or guardian"
      );
    }

    let decrypted: { details: unknown; allowlistRefs: string[] } | null = null;
    const secretRow = db
      .prepare("SELECT * FROM delegation_secrets WHERE delegation_id = ?")
      .get(id) as
      | { ciphertext: string; iv: string; auth_tag: string }
      | undefined;

    if (secretRow && config.encryptionKey) {
      decrypted = decryptJson<{ details: unknown; allowlistRefs: string[] }>(
        {
          ciphertext: secretRow.ciphertext,
          iv: secretRow.iv,
          authTag: secretRow.auth_tag,
        },
        config.encryptionKey
      );
    }

    return {
      ...formatPublicDelegation(row),
      details: decrypted?.details ?? null,
      allowlistRefs: decrypted?.allowlistRefs ?? [],
    };
  }

  router.get("/delegations/:id", auth.optionalAuth, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid delegation ID");
      }

      const row = db
        .prepare("SELECT * FROM delegations_cache WHERE id = ?")
        .get(id) as DelegationCacheRow | undefined;

      if (!row) {
        throw new AppError(
          404,
          "DELEGATION_NOT_FOUND",
          `Delegation #${id} not found`
        );
      }

      if (req.user?.address) {
        const authorized = await isAuthorizedForDelegationDetails(
          db,
          chain,
          row,
          req.user.address
        );
        if (authorized) {
          const data = await handlePrivateDelegationRead(
            String(req.params.id),
            req.user.address
          );
          return res.json(data);
        }
      }

      res.json({
        ...formatPublicDelegation(row),
        details: null,
        allowlistRefs: [],
      });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/delegations/:id/details",
    auth.requireAuth,
    async (req, res, next) => {
      try {
        const data = await handlePrivateDelegationRead(
          String(req.params.id),
          req.user!.address
        );
        res.json({
          delegationId: data.id,
          details: data.details,
          allowlistRefs: data.allowlistRefs,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/delegations/:id/chain", async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid delegation ID");
      }

      const chainIds = (
        (await chain.readContract.getChain(id)) as bigint[]
      ).map(Number);

      if (chainIds.length === 0) {
        throw new AppError(
          404,
          "DELEGATION_NOT_FOUND",
          `Delegation #${id} not found`
        );
      }

      const nodes = chainIds.map((cid) => {
        const row = db
          .prepare("SELECT * FROM delegations_cache WHERE id = ?")
          .get(cid) as DelegationCacheRow | undefined;
        return row ? formatPublicDelegation(row) : { id: cid };
      });

      res.json({ delegationId: id, chain: nodes });
    } catch (err) {
      next(err);
    }
  });

  router.get("/delegations/:id/witnesses", async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid delegation ID");
      }

      const row = db
        .prepare("SELECT witness_count FROM delegations_cache WHERE id = ?")
        .get(id) as { witness_count: number } | undefined;
      if (!row) {
        throw new AppError(
          404,
          "DELEGATION_NOT_FOUND",
          `Delegation #${id} not found`
        );
      }

      const events = db
        .prepare(
          `SELECT * FROM events WHERE delegation_id = ? AND event_name = 'WitnessAttested'
           ORDER BY block_number ASC, log_index ASC`
        )
        .all(id) as {
        tx_hash: string;
        block_number: number;
        timestamp: number;
        args_json: string;
      }[];

      const attestations = events.map((ev) => {
        const args = JSON.parse(ev.args_json) as {
          witness: string;
          noteHash: string;
        };
        return {
          witness: args.witness,
          badge: getBadge(args.witness),
          noteHash: args.noteHash,
          txHash: ev.tx_hash,
          blockNumber: ev.block_number,
          timestamp: ev.timestamp,
        };
      });

      res.json({
        delegationId: id,
        witnessCount: row.witness_count,
        attestations,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/activity", (req, res, next) => {
    try {
      const clauses: string[] = [];
      const params: unknown[] = [];

      if (req.query.delegationId !== undefined) {
        const id = Number(req.query.delegationId);
        if (!Number.isInteger(id) || id <= 0) {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid delegationId");
        }
        clauses.push("delegation_id = ?");
        params.push(id);
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const rows = db
        .prepare(
          `SELECT * FROM events ${where} ORDER BY block_number DESC, log_index DESC LIMIT 200`
        )
        .all(...params) as {
        id: number;
        block_number: number;
        log_index: number;
        tx_hash: string;
        timestamp: number;
        event_name: string;
        delegation_id: number | null;
        actor: string | null;
        subject: string | null;
        args_json: string;
      }[];

      res.json({
        activity: rows.map((r) => ({
          id: r.id,
          blockNumber: r.block_number,
          logIndex: r.log_index,
          txHash: r.tx_hash,
          timestamp: r.timestamp,
          eventName: r.event_name,
          delegationId: r.delegation_id,
          actor: r.actor,
          subject: r.subject,
          args: JSON.parse(r.args_json),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/stats", (_req, res) => {
    const totalDelegations = (
      db.prepare("SELECT COUNT(*) AS c FROM delegations_cache").get() as {
        c: number;
      }
    ).c;
    const activeDelegations = (
      db
        .prepare("SELECT COUNT(*) AS c FROM delegations_cache WHERE status = 3")
        .get() as { c: number }
    ).c;
    const revokedDelegations = (
      db
        .prepare("SELECT COUNT(*) AS c FROM delegations_cache WHERE status = 6")
        .get() as { c: number }
    ).c;
    const consumedDelegations = (
      db
        .prepare("SELECT COUNT(*) AS c FROM delegations_cache WHERE status = 7")
        .get() as { c: number }
    ).c;

    const countsByEvent = db
      .prepare(
        "SELECT event_name, COUNT(*) AS c FROM events GROUP BY event_name"
      )
      .all() as { event_name: string; c: number }[];
    const evMap = Object.fromEntries(
      countsByEvent.map((r) => [r.event_name, r.c])
    );

    const openAnomalies = (
      db.prepare("SELECT COUNT(*) AS c FROM anomalies").get() as { c: number }
    ).c;

    const byScopeRows = db
      .prepare(
        `SELECT s.name AS scopeName, COUNT(d.id) AS count
         FROM delegations_cache d
         LEFT JOIN scopes_cache s ON s.scope_id = d.scope_id
         GROUP BY d.scope_id`
      )
      .all() as { scopeName: string | null; count: number }[];

    const byStatusRows = db
      .prepare(
        `SELECT status, COUNT(*) AS count
         FROM delegations_cache
         GROUP BY status`
      )
      .all() as { status: number; count: number }[];

    const byDayRows = db
      .prepare(
        `SELECT strftime('%Y-%m-%d', datetime(created_at, 'unixepoch')) AS day, COUNT(*) AS count
         FROM delegations_cache
         GROUP BY day
         ORDER BY day DESC
         LIMIT 30`
      )
      .all() as { day: string; count: number }[];

    res.json({
      totalDelegations,
      activeDelegations,
      revokedDelegations,
      consumedDelegations,
      totalUses: evMap.Used ?? 0,
      totalDenials: evMap.Denied ?? 0,
      totalDisputes: evMap.Disputed ?? 0,
      totalWitnesses: evMap.WitnessAttested ?? 0,
      openAnomalies,
      byScope: byScopeRows,
      byStatus: byStatusRows.map((r) => ({
        status: r.status,
        statusLabel: statusNameFromCode(r.status),
        count: r.count,
      })),
      byDay: byDayRows,
    });
  });

  router.post("/disputes", async (req, res, next) => {
    try {
      const parsed = disputeBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0].message
        );
      }

      const delegationId = Number(parsed.data.delegationId);
      const d = await chain.readContract.getDelegation(delegationId);
      if (d.grantor === ZeroAddress) {
        throw new AppError(
          404,
          "DELEGATION_NOT_FOUND",
          `Delegation #${delegationId} not found`
        );
      }

      const rawRef = parsed.data.usageRef;
      const usageRefBytes32 = /^0x[0-9a-fA-F]{64}$/.test(rawRef)
        ? rawRef
        : computeRefHash(rawRef);

      const calldata = chain.iface.encodeFunctionData("flagDispute", [
        BigInt(delegationId),
        usageRefBytes32,
      ]);

      res.json({
        to: config.contractAddress,
        chainId: config.chainId,
        method: "flagDispute",
        grantor: d.grantor,
        args: {
          id: delegationId.toString(),
          usageRef: usageRefBytes32,
        },
        calldata,
        note: "Submit this transaction directly from the grantor wallet.",
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
