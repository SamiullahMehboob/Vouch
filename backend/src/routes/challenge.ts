import * as crypto from "crypto";
import { EventEmitter } from "events";
import { Router, Response } from "express";
import {
  getAddress,
  keccak256,
  toUtf8Bytes,
  verifyTypedData,
  ZeroAddress,
  ZeroHash,
} from "ethers";
import { z } from "zod";
import { buildAllowlistTree, describeTimeWindow } from "@dl/shared";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { ChainService } from "../services/chain";
import { IndexerService } from "../services/indexer";
import { decryptJson } from "../utils/crypto";
import {
  AppError,
  parseContractError,
  reasonNameFromCode,
} from "../utils/errors";

const bytes32Schema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, "Must be a 32-byte hex string");

const createChallengeSchema = z.object({
  delegationId: z.union([
    z.number().int().positive(),
    z.string().regex(/^\d+$/),
  ]),
  scopeId: bytes32Schema,
  amount: z.union([
    z.number().int().nonnegative(),
    z.string().regex(/^\d+$/),
  ]),
  refHash: bytes32Schema.optional(),
  verifierLabel: z.string().min(1).max(120),
  location: z.string().max(200).optional(),
});

const respondChallengeSchema = z.object({
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/, "Invalid signature"),
});

const verifyChallengeSchema = z.object({
  challengeId: z.string().min(8),
  amount: z
    .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
    .optional(),
  refHash: bytes32Schema.optional(),
  scopeId: bytes32Schema.optional(),
});

const useChallengeSchema = z.object({
  challengeId: z.string().min(8),
  usageRef: z.string().min(1).max(200),
  location: z.string().max(200).optional(),
});

interface ChallengeRow {
  challenge_id: string;
  delegation_id: number;
  nonce: string;
  verifier: string;
  scope_id: string;
  amount: string;
  ref_hash: string;
  verifier_label: string;
  location_hint: string | null;
  expires_at: number;
  status: string;
  signature: string | null;
  responded_at: number | null;
  consumed_at: number | null;
  created_at: number;
}

export function createChallengeRouter(
  config: AppConfig,
  db: SqliteDb,
  chain: ChainService,
  indexer: IndexerService
): Router {
  const router = Router();
  const challengeBus = new EventEmitter();

  function buildChallengeTypedData(row: {
    delegationId: number;
    nonce: string;
    verifier: string;
    scopeId: string;
    amount: string;
    refHash: string;
    expiresAt: number;
  }) {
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

  function resolveMerkleProof(
    delegationId: number,
    allowlistRoot: string,
    refHash: string
  ): string[] {
    if (allowlistRoot.toLowerCase() === ZeroHash.toLowerCase()) {
      return [];
    }
    if (!config.encryptionKey) return [];
    const secretRow = db
      .prepare("SELECT * FROM delegation_secrets WHERE delegation_id = ?")
      .get(delegationId) as
      | { ciphertext: string; iv: string; auth_tag: string }
      | undefined;
    if (!secretRow) return [];

    try {
      const decrypted = decryptJson<{ allowlistRefs?: string[] }>(
        {
          ciphertext: secretRow.ciphertext,
          iv: secretRow.iv,
          authTag: secretRow.auth_tag,
        },
        config.encryptionKey
      );
      const refs = decrypted.allowlistRefs ?? [];
      if (refs.length === 0) return [];
      const tree = buildAllowlistTree(refs);
      const matchingRef = refs.find(
        (r) => tree.hashFor(r).toLowerCase() === refHash.toLowerCase()
      );
      if (!matchingRef) return [];
      return tree.proofFor(matchingRef);
    } catch {
      return [];
    }
  }

  function getBadge(address: string) {
    const row = db
      .prepare("SELECT * FROM identities WHERE LOWER(address) = LOWER(?)")
      .get(address) as
      | {
          address: string;
          display_name: string;
          verified_by: string;
          level: string;
        }
      | undefined;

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

  function effectiveChallengeStatus(row: ChallengeRow): string {
    const now = Math.floor(Date.now() / 1000);
    if (row.status === "CONSUMED") return "CONSUMED";
    if (now > row.expires_at) return "EXPIRED";
    return row.status;
  }

  router.post("/challenge", async (req, res, next) => {
    try {
      const parsed = createChallengeSchema.safeParse(req.body);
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

      const challengeId = crypto.randomUUID();
      const nonce = "0x" + crypto.randomBytes(32).toString("hex");
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = now + 120;
      const verifier = chain.verifierSigner?.address ?? ZeroAddress;
      const refHash = parsed.data.refHash ?? ZeroHash;
      const amount = BigInt(parsed.data.amount).toString();

      db.prepare(
        `INSERT INTO challenges (
          challenge_id, delegation_id, nonce, verifier, scope_id, amount, ref_hash,
          verifier_label, location_hint, expires_at, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
      ).run(
        challengeId,
        delegationId,
        nonce,
        verifier,
        parsed.data.scopeId,
        amount,
        refHash,
        parsed.data.verifierLabel,
        parsed.data.location ?? null,
        expiresAt,
        now
      );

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
    } catch (err) {
      next(err);
    }
  });

  router.post("/challenge/:id/respond", async (req, res, next) => {
    try {
      const parsed = respondChallengeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0].message
        );
      }

      const row = db
        .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
        .get(req.params.id) as ChallengeRow | undefined;

      if (!row) {
        throw new AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found");
      }

      const now = Math.floor(Date.now() / 1000);
      if (now > row.expires_at) {
        throw new AppError(400, "CHALLENGE_EXPIRED", "Challenge has expired");
      }
      if (row.status !== "PENDING") {
        throw new AppError(
          400,
          "CHALLENGE_ALREADY_HANDLED",
          `Challenge is already ${row.status}`
        );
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

      let recovered: string;
      try {
        recovered = getAddress(
          verifyTypedData(
            typedData.domain,
            typedData.types,
            typedData.message,
            parsed.data.signature
          )
        );
      } catch {
        throw new AppError(
          400,
          "INVALID_SIGNATURE",
          "Invalid EIP-712 challenge signature"
        );
      }

      const d = await chain.readContract.getDelegation(row.delegation_id);
      if (recovered.toLowerCase() !== String(d.delegate).toLowerCase()) {
        throw new AppError(
          403,
          "WRONG_SIGNER",
          "Challenge must be signed by the delegation delegate"
        );
      }

      db.prepare(
        `UPDATE challenges
         SET status = 'RESPONDED', signature = ?, responded_at = ?
         WHERE challenge_id = ? AND status = 'PENDING'`
      ).run(parsed.data.signature, now, row.challenge_id);

      const updatePayload = {
        challengeId: row.challenge_id,
        status: "RESPONDED",
        delegate: recovered,
        respondedAt: now,
      };
      challengeBus.emit(row.challenge_id, updatePayload);

      res.json(updatePayload);
    } catch (err) {
      next(err);
    }
  });

  router.get("/challenge/:id", (req, res, next) => {
    try {
      const row = db
        .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
        .get(req.params.id) as ChallengeRow | undefined;

      if (!row) {
        throw new AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found");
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
    } catch (err) {
      next(err);
    }
  });

  router.get("/challenge/:id/stream", (req, res: Response, next) => {
    const row = db
      .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
      .get(req.params.id) as ChallengeRow | undefined;

    if (!row) {
      return next(
        new AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found")
      );
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent({
      challengeId: row.challenge_id,
      status: effectiveChallengeStatus(row),
      respondedAt: row.responded_at,
      consumedAt: row.consumed_at,
    });

    const listener = (payload: Record<string, unknown>) => {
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

  async function validateChallengeForExecution(
    challengeId: string,
    swapCheck?: { amount?: string; refHash?: string; scopeId?: string }
  ) {
    const row = db
      .prepare("SELECT * FROM challenges WHERE challenge_id = ?")
      .get(challengeId) as ChallengeRow | undefined;

    if (!row) {
      throw new AppError(404, "CHALLENGE_NOT_FOUND", "Challenge not found");
    }

    if (swapCheck) {
      if (
        swapCheck.amount !== undefined &&
        BigInt(swapCheck.amount).toString() !== row.amount
      ) {
        throw new AppError(
          400,
          "REQUEST_SWAP_DETECTED",
          "Requested amount does not match signed challenge amount"
        );
      }
      if (
        swapCheck.refHash !== undefined &&
        swapCheck.refHash.toLowerCase() !== row.ref_hash.toLowerCase()
      ) {
        throw new AppError(
          400,
          "REQUEST_SWAP_DETECTED",
          "Requested refHash does not match signed challenge refHash"
        );
      }
      if (
        swapCheck.scopeId !== undefined &&
        swapCheck.scopeId.toLowerCase() !== row.scope_id.toLowerCase()
      ) {
        throw new AppError(
          400,
          "REQUEST_SWAP_DETECTED",
          "Requested scopeId does not match signed challenge scopeId"
        );
      }
    }

    if (row.status === "CONSUMED") {
      throw new AppError(
        400,
        "CHALLENGE_CONSUMED",
        "Challenge has already been consumed"
      );
    }

    const now = Math.floor(Date.now() / 1000);
    if (now > row.expires_at) {
      throw new AppError(400, "CHALLENGE_EXPIRED", "Challenge has expired");
    }

    if (row.status !== "RESPONDED" || !row.signature) {
      throw new AppError(
        400,
        "CHALLENGE_NOT_RESPONDED",
        "Delegate has not signed this challenge yet"
      );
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
    const recovered = getAddress(
      verifyTypedData(
        typedData.domain,
        typedData.types,
        typedData.message,
        row.signature
      )
    );
    if (recovered.toLowerCase() !== String(d.delegate).toLowerCase()) {
      throw new AppError(
        403,
        "WRONG_SIGNER",
        "Challenge signature does not match current delegate"
      );
    }

    const r = await chain.readContract.getRules(row.delegation_id);
    const proof = resolveMerkleProof(
      row.delegation_id,
      r.allowlistRoot,
      row.ref_hash
    );

    return { row, d, r, proof };
  }

  router.post("/verify", async (req, res, next) => {
    try {
      const parsed = verifyChallengeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0].message
        );
      }

      const { row, d, r, proof } = await validateChallengeForExecution(
        parsed.data.challengeId,
        {
          amount:
            parsed.data.amount !== undefined
              ? String(parsed.data.amount)
              : undefined,
          refHash: parsed.data.refHash,
          scopeId: parsed.data.scopeId,
        }
      );

      const [valid, reasonBig] = (await chain.readContract.verify(
        row.delegation_id,
        d.delegate,
        row.scope_id,
        BigInt(row.amount),
        row.ref_hash,
        proof
      )) as [boolean, bigint];

      const reasonCode = Number(reasonBig);
      const reasonText = reasonNameFromCode(reasonCode);

      const scope = await chain.readContract.getScope(d.scopeId);
      const minimalDisclosure = {
        scopeLabel: String(scope.name || d.scopeId),
        limitPerUse: d.limitPerUse.toString(),
        validFrom: Number(d.validFrom),
        validUntil: Number(d.validUntil),
        timeWindowDescription: describeTimeWindow(
          Number(r.allowedDaysMask),
          Number(r.startMinute),
          Number(r.endMinute),
          Number(r.utcOffsetMinutes),
          "en"
        ),
        grantor: getBadge(d.grantor),
        delegate: getBadge(d.delegate),
      };

      res.json({
        valid,
        reasonCode,
        reasonText,
        minimalDisclosure,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/use", async (req, res, next) => {
    try {
      if (!chain.verifierContract) {
        throw new AppError(
          503,
          "READ_ONLY_MODE",
          "Verifier is disabled in read-only mode (VERIFIER_PRIVATE_KEY not configured)"
        );
      }

      const parsed = useChallengeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0].message
        );
      }

      const { row, d, proof } = await validateChallengeForExecution(
        parsed.data.challengeId
      );

      const now = Math.floor(Date.now() / 1000);
      const lockRes = db
        .prepare(
          `UPDATE challenges SET status = 'CONSUMED', consumed_at = ?
           WHERE challenge_id = ? AND status = 'RESPONDED'`
        )
        .run(now, row.challenge_id);

      if (lockRes.changes === 0) {
        throw new AppError(
          400,
          "CHALLENGE_CONSUMED",
          "Challenge has already been consumed"
        );
      }

      const rawRef = parsed.data.usageRef;
      const usageRefBytes32 = /^0x[0-9a-fA-F]{64}$/.test(rawRef)
        ? rawRef
        : keccak256(toUtf8Bytes(rawRef));

      const [valid, reasonBig] = (await chain.readContract.verify(
        row.delegation_id,
        d.delegate,
        row.scope_id,
        BigInt(row.amount),
        row.ref_hash,
        proof
      )) as [boolean, bigint];

      const reasonCode = Number(reasonBig);
      const reasonText = reasonNameFromCode(reasonCode);

      if (!valid) {
        const deniedTx = await chain.verifierContract.logDenied(
          row.delegation_id,
          d.delegate,
          reasonCode,
          usageRefBytes32
        );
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

        throw new AppError(
          400,
          reasonText,
          `Delegation verification failed: ${reasonText}`,
          {
            valid: false,
            reasonCode,
            reasonText,
            txHash: deniedReceipt.hash,
          }
        );
      }

      let receipt;
      try {
        const tx = await chain.verifierContract.recordUse(
          row.delegation_id,
          d.delegate,
          BigInt(row.amount),
          row.ref_hash,
          proof,
          usageRefBytes32
        );
        receipt = await tx.wait(1);
      } catch (txErr) {
        const friendly = parseContractError(txErr, chain.iface);
        throw new AppError(400, friendly.code, friendly.message);
      }

      const locationHint = parsed.data.location ?? row.location_hint ?? null;
      const locationLabel = locationHint ? "unverified location hint" : null;

      db.prepare(
        `INSERT INTO usage_logs
          (challenge_id, delegation_id, tx_hash, usage_ref, amount, location_hint, location_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        row.challenge_id,
        row.delegation_id,
        receipt.hash,
        usageRefBytes32,
        row.amount,
        locationHint,
        locationLabel,
        now
      );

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
    } catch (err) {
      next(err);
    }
  });

  return router;
}
