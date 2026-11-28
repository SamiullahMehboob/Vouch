import * as crypto from "crypto";
import { Router } from "express";
import { getAddress, isAddress, verifyMessage } from "ethers";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { ChainService } from "../services/chain";
import { AppError } from "../utils/errors";

const nonceBodySchema = z.object({
  address: z.string().refine(isAddress, "Invalid EVM address"),
});

const loginBodySchema = z.object({
  address: z.string().refine(isAddress, "Invalid EVM address"),
  signature: z.string().min(10, "Invalid signature"),
});

export function createAuthRouter(
  config: AppConfig,
  db: SqliteDb,
  chain: ChainService
): Router {
  const router = Router();

  router.post("/nonce", (req, res, next) => {
    try {
      const parsed = nonceBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
      }
      const address = getAddress(parsed.data.address);
      const nonce = crypto.randomBytes(16).toString("hex");
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = now + 300;
      const message = [
        "Sign in to Delegation Ledger",
        `Address: ${address}`,
        `Chain ID: ${config.chainId}`,
        `Nonce: ${nonce}`,
        `Expires At: ${new Date(expiresAt * 1000).toISOString()}`,
      ].join("\n");

      db.prepare(
        `INSERT INTO auth_nonces (address, nonce, message, expires_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(address) DO UPDATE SET
           nonce = excluded.nonce,
           message = excluded.message,
           expires_at = excluded.expires_at`
      ).run(address, nonce, message, expiresAt);

      res.json({ address, nonce, message, expiresAt });
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      const parsed = loginBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
      }

      const address = getAddress(parsed.data.address);
      const row = db
        .prepare("SELECT * FROM auth_nonces WHERE address = ?")
        .get(address) as
        | { address: string; nonce: string; message: string; expires_at: number }
        | undefined;

      if (!row) {
        throw new AppError(401, "NONCE_NOT_FOUND", "Request a sign-in nonce first");
      }

      const now = Math.floor(Date.now() / 1000);
      if (now > row.expires_at) {
        db.prepare("DELETE FROM auth_nonces WHERE address = ?").run(address);
        throw new AppError(401, "NONCE_EXPIRED", "Sign-in nonce expired");
      }

      let recovered: string;
      try {
        recovered = getAddress(verifyMessage(row.message, parsed.data.signature));
      } catch {
        throw new AppError(401, "INVALID_SIGNATURE", "Signature verification failed");
      }

      if (recovered !== address) {
        throw new AppError(401, "INVALID_SIGNATURE", "Signature does not match address");
      }

      db.prepare("DELETE FROM auth_nonces WHERE address = ?").run(address);

      const isAdmin = await chain.isAdmin(address);
      const expiresIn = 3600;
      const token = jwt.sign({ sub: address, isAdmin }, config.jwtSecret, {
        expiresIn,
      });

      res.json({ token, expiresIn, address, isAdmin });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
