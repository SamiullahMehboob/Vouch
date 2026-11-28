import { Router } from "express";
import rateLimit from "express-rate-limit";
import { getAddress, isAddress, parseEther, ZeroHash } from "ethers";
import { z } from "zod";
import { buildAllowlistTree } from "@dl/shared";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { ChainService } from "../services/chain";
import { IndexerService } from "../services/indexer";
import { encryptJson, hashDetails } from "../utils/crypto";
import { AppError, parseContractError } from "../utils/errors";

const uintStrOrNum = z.union([
  z.number().int().nonnegative(),
  z.string().regex(/^\d+$/, "Must be a non-negative integer string"),
]);

const bytes32Schema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "Must be a 32-byte hex string");

const addressSchema = z.string().refine(isAddress, "Invalid EVM address");

const delegationParamsSchema = z.object({
  delegate: addressSchema,
  scopeId: bytes32Schema,
  parentId: uintStrOrNum,
  validFrom: uintStrOrNum,
  validUntil: uintStrOrNum,
  maxUses: uintStrOrNum,
  limitPerUse: uintStrOrNum,
  totalLimit: uintStrOrNum,
  detailsHash: bytes32Schema,
  canSubDelegate: z.boolean(),
  allowlistRoot: bytes32Schema,
  coSigner: addressSchema,
  triggerOracle: addressSchema,
  periodSeconds: uintStrOrNum,
  periodLimit: uintStrOrNum,
  allowedDaysMask: z.number().int().min(0).max(255),
  startMinute: z.number().int().min(0).max(1440),
  endMinute: z.number().int().min(0).max(1440),
  utcOffsetMinutes: z.number().int().min(-720).max(840),
});

const relayCreateSchema = z.object({
  params: delegationParamsSchema,
  grantor: addressSchema,
  deadline: uintStrOrNum,
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/, "Invalid hex signature"),
  details: z
    .object({
      description: z.string().min(1).max(2000),
      references: z.array(z.string()).optional(),
      notes: z.string().max(4000).optional(),
    })
    .passthrough(),
  allowlistRefs: z.array(z.string().min(1)).optional(),
});

const relayRevokeSchema = z.object({
  delegationId: uintStrOrNum,
  deadline: uintStrOrNum,
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/, "Invalid hex signature"),
});

const fundBodySchema = z.object({
  address: addressSchema,
});

function checkAndIncrementDailyRelayCap(
  db: SqliteDb,
  address: string,
  cap: number
): void {
  const dayUtc = new Date().toISOString().slice(0, 10);
  const norm = getAddress(address);
  const existing = db
    .prepare("SELECT count FROM relay_usage WHERE address = ? AND day_utc = ?")
    .get(norm, dayUtc) as { count: number } | undefined;
  const count = existing?.count ?? 0;
  if (count >= cap) {
    throw new AppError(
      429,
      "DAILY_RELAY_CAP_EXCEEDED",
      `Daily relay cap (${cap}) exceeded for address ${norm}`
    );
  }
  db.prepare(
    `INSERT INTO relay_usage (address, day_utc, count) VALUES (?, ?, 1)
     ON CONFLICT(address, day_utc) DO UPDATE SET count = count + 1`
  ).run(norm, dayUtc);
}

export function createRelayAndDemoRouter(
  config: AppConfig,
  db: SqliteDb,
  chain: ChainService,
  indexer: IndexerService
): Router {
  const router = Router();

  const relayAddressLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.RELAY_RATE_LIMIT_PER_MIN || 30),
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const g = req.body?.grantor;
      if (typeof g === "string" && isAddress(g)) return getAddress(g);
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

  const demoFundLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.DEMO_FUND_RATE_LIMIT_PER_MIN || 5),
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => {
      const addr = req.body?.address;
      if (typeof addr === "string" && isAddress(addr)) return getAddress(addr);
      return req.ip || "unknown";
    },
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Demo funding rate limit exceeded for this address",
        },
      });
    },
  });

  router.get("/nonce/:address", async (req, res, next) => {
    try {
      if (!isAddress(req.params.address)) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid EVM address");
      }
      const address = getAddress(req.params.address);
      const nonce = (await chain.readContract.nonces(address)) as bigint;
      res.json({ address, nonce: nonce.toString() });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/relay/create",
    relayAddressLimiter,
    async (req, res, next) => {
      try {
        if (!chain.relayerContract) {
          throw new AppError(
            503,
            "READ_ONLY_MODE",
            "Relayer is disabled in read-only mode (RELAYER_PRIVATE_KEY not configured)"
          );
        }
        if (!config.encryptionKey) {
          throw new AppError(
            503,
            "ENCRYPTION_KEY_MISSING",
            "ENCRYPTION_KEY is required to encrypt delegation details"
          );
        }

        const parsed = relayCreateSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            parsed.error.issues[0].message
          );
        }

        const { params, grantor, deadline, signature, details, allowlistRefs } =
          parsed.data;

        const computedDetailsHash = hashDetails(details);
        if (
          computedDetailsHash.toLowerCase() !== params.detailsHash.toLowerCase()
        ) {
          throw new AppError(
            400,
            "DETAILS_HASH_MISMATCH",
            "Canonical details hash does not match params.detailsHash"
          );
        }

        if (allowlistRefs !== undefined) {
          if (allowlistRefs.length === 0) {
            if (params.allowlistRoot.toLowerCase() !== ZeroHash.toLowerCase()) {
              throw new AppError(
                400,
                "MERKLE_ROOT_MISMATCH",
                "Empty allowlistRefs requires zero allowlistRoot"
              );
            }
          } else {
            const tree = buildAllowlistTree(allowlistRefs);
            if (
              tree.root.toLowerCase() !== params.allowlistRoot.toLowerCase()
            ) {
              throw new AppError(
                400,
                "MERKLE_ROOT_MISMATCH",
                "Computed Merkle root does not match params.allowlistRoot"
              );
            }
          }
        } else if (
          params.allowlistRoot.toLowerCase() !== ZeroHash.toLowerCase()
        ) {
          throw new AppError(
            400,
            "ALLOWLIST_REFS_REQUIRED",
            "allowlistRefs must be provided when params.allowlistRoot is non-zero"
          );
        }

        checkAndIncrementDailyRelayCap(db, grantor, config.dailyRelayCap);

        const tupleParams = {
          delegate: getAddress(params.delegate),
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
          coSigner: getAddress(params.coSigner),
          triggerOracle: getAddress(params.triggerOracle),
          periodSeconds: BigInt(params.periodSeconds),
          periodLimit: BigInt(params.periodLimit),
          allowedDaysMask: params.allowedDaysMask,
          startMinute: params.startMinute,
          endMinute: params.endMinute,
          utcOffsetMinutes: params.utcOffsetMinutes,
        };

        try {
          await chain.relayerContract.createDelegationWithSig.staticCall(
            tupleParams,
            getAddress(grantor),
            BigInt(deadline),
            signature
          );
        } catch (simErr) {
          const friendly = parseContractError(simErr, chain.iface);
          throw new AppError(400, friendly.code, friendly.message);
        }

        const tx = await chain.relayerContract.createDelegationWithSig(
          tupleParams,
          getAddress(grantor),
          BigInt(deadline),
          signature
        );
        const receipt = await tx.wait(1);

        let delegationId: number | null = null;
        for (const log of receipt.logs) {
          try {
            const ev = chain.iface.parseLog({
              topics: log.topics as string[],
              data: log.data,
            });
            if (ev && ev.name === "Created") {
              delegationId = Number(ev.args.id);
              break;
            }
          } catch {
            // Skip unrelated logs
          }
        }

        if (delegationId === null) {
          throw new AppError(
            500,
            "CREATED_EVENT_MISSING",
            "Delegation transaction confirmed without Created event"
          );
        }

        const encrypted = encryptJson(
          { details, allowlistRefs: allowlistRefs ?? [] },
          config.encryptionKey
        );
        const now = Math.floor(Date.now() / 1000);
        db.prepare(
          `INSERT INTO delegation_secrets
            (delegation_id, ciphertext, iv, auth_tag, details_hash, allowlist_root, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(delegation_id) DO UPDATE SET
             ciphertext = excluded.ciphertext,
             iv = excluded.iv,
             auth_tag = excluded.auth_tag,
             details_hash = excluded.details_hash,
             allowlist_root = excluded.allowlist_root`
        ).run(
          delegationId,
          encrypted.ciphertext,
          encrypted.iv,
          encrypted.authTag,
          params.detailsHash,
          params.allowlistRoot,
          now
        );

        await indexer.syncOnce();

        res.status(201).json({
          delegationId,
          txHash: receipt.hash,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/relay/revoke",
    relayAddressLimiter,
    async (req, res, next) => {
      try {
        if (!chain.relayerContract) {
          throw new AppError(
            503,
            "READ_ONLY_MODE",
            "Relayer is disabled in read-only mode (RELAYER_PRIVATE_KEY not configured)"
          );
        }

        const parsed = relayRevokeSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            parsed.error.issues[0].message
          );
        }

        const delegationId = Number(parsed.data.delegationId);
        const d = await chain.readContract.getDelegation(delegationId);
        if (d.grantor === "0x0000000000000000000000000000000000000000") {
          throw new AppError(
            404,
            "DELEGATION_NOT_FOUND",
            `Delegation #${delegationId} not found`
          );
        }

        checkAndIncrementDailyRelayCap(db, d.grantor, config.dailyRelayCap);

        try {
          await chain.relayerContract.revokeWithSig.staticCall(
            BigInt(delegationId),
            BigInt(parsed.data.deadline),
            parsed.data.signature
          );
        } catch (simErr) {
          const friendly = parseContractError(simErr, chain.iface);
          throw new AppError(400, friendly.code, friendly.message);
        }

        const tx = await chain.relayerContract.revokeWithSig(
          BigInt(delegationId),
          BigInt(parsed.data.deadline),
          parsed.data.signature
        );
        const receipt = await tx.wait(1);
        await indexer.syncOnce();

        res.json({
          delegationId,
          txHash: receipt.hash,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post("/demo/fund", demoFundLimiter, async (req, res, next) => {
    try {
      if (!config.demoFunding) {
        throw new AppError(
          403,
          "DEMO_FUNDING_DISABLED",
          "Demo funding is disabled (DEMO_FUNDING must be true)"
        );
      }
      if (!chain.relayerSigner) {
        throw new AppError(
          503,
          "READ_ONLY_MODE",
          "Relayer wallet is not configured for demo funding"
        );
      }

      const parsed = fundBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0].message
        );
      }

      const target = getAddress(parsed.data.address);
      const identity = db
        .prepare(
          "SELECT is_demo_persona FROM identities WHERE LOWER(address) = LOWER(?)"
        )
        .get(target) as { is_demo_persona: number } | undefined;

      if (!identity || identity.is_demo_persona !== 1) {
        throw new AppError(
          403,
          "NOT_DEMO_PERSONA",
          "Demo funding is restricted to addresses marked as demo personas"
        );
      }

      const value = parseEther(config.demoFundAmount);
      const tx = await chain.relayerSigner.sendTransaction({
        to: target,
        value,
      });
      const receipt = await tx.wait(1);

      res.json({
        address: target,
        amount: config.demoFundAmount,
        txHash: receipt?.hash ?? tx.hash,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
