import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { getAddress, ZeroAddress } from "ethers";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { ChainService } from "../services/chain";
import { AppError } from "../utils/errors";

export interface AuthUser {
  address: string;
  isAdmin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  const qToken = req.query.token;
  if (typeof qToken === "string" && qToken.trim().length > 0) {
    return qToken.trim();
  }
  return null;
}

export function createAuthMiddleware(config: AppConfig, chain: ChainService) {
  function verifyToken(token: string): AuthUser {
    try {
      const payload = jwt.verify(token, config.jwtSecret) as {
        sub?: string;
        isAdmin?: boolean;
      };
      if (!payload.sub) {
        throw new AppError(401, "UNAUTHORIZED", "Invalid authentication token");
      }
      return {
        address: getAddress(payload.sub),
        isAdmin: Boolean(payload.isAdmin),
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Authentication token expired or invalid"
      );
    }
  }

  function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    const token = extractToken(req);
    if (!token) {
      return next(
        new AppError(401, "UNAUTHORIZED", "Authentication token required")
      );
    }
    try {
      req.user = verifyToken(token);
      next();
    } catch (err) {
      next(err);
    }
  }

  function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
    const token = extractToken(req);
    if (!token) {
      return next();
    }
    try {
      req.user = verifyToken(token);
      next();
    } catch (err) {
      next(err);
    }
  }

  async function requireAdmin(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    const token = extractToken(req);
    if (!token) {
      return next(
        new AppError(401, "UNAUTHORIZED", "Admin authentication required")
      );
    }
    try {
      const user = verifyToken(token);
      const onChainAdmin = await chain.isAdmin(user.address);
      if (!user.isAdmin && !onChainAdmin) {
        return next(
          new AppError(403, "FORBIDDEN", "Admin privileges required")
        );
      }
      req.user = { ...user, isAdmin: true };
      next();
    } catch (err) {
      next(err);
    }
  }

  return { requireAuth, optionalAuth, requireAdmin };
}

export async function isAuthorizedForDelegationDetails(
  db: SqliteDb,
  chain: ChainService,
  delegation: {
    grantor: string;
    delegate: string;
    co_signer: string;
  },
  requesterAddress: string
): Promise<boolean> {
  const reqAddr = requesterAddress.toLowerCase();
  if (delegation.grantor.toLowerCase() === reqAddr) return true;
  if (delegation.delegate.toLowerCase() === reqAddr) return true;
  if (
    delegation.co_signer &&
    delegation.co_signer !== ZeroAddress &&
    delegation.co_signer.toLowerCase() === reqAddr
  ) {
    return true;
  }

  const cachedGuardian = db
    .prepare("SELECT guardian FROM guardians WHERE LOWER(grantor) = LOWER(?)")
    .get(delegation.grantor) as { guardian: string } | undefined;
  if (
    cachedGuardian &&
    cachedGuardian.guardian !== ZeroAddress &&
    cachedGuardian.guardian.toLowerCase() === reqAddr
  ) {
    return true;
  }

  try {
    const onChainGuardian = await chain.getGuardian(delegation.grantor);
    if (
      onChainGuardian !== ZeroAddress &&
      onChainGuardian.toLowerCase() === reqAddr
    ) {
      return true;
    }
  } catch {
    // Ignore RPC error and rely on cache
  }

  return false;
}
