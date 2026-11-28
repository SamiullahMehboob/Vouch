import { NextFunction, Request, Response } from "express";
import { Interface } from "ethers";
import { constants as sharedConstants } from "@dl/shared";
import { Logger } from "pino";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function reasonNameFromCode(codeNum: number): string {
  const entries = Object.entries(sharedConstants.reasonCodes) as [
    string,
    number,
  ][];
  const found = entries.find(([, v]) => v === codeNum);
  return found ? found[0] : `UNKNOWN_${codeNum}`;
}

export function statusNameFromCode(codeNum: number): string {
  const entries = Object.entries(sharedConstants.statuses) as [
    string,
    number,
  ][];
  const found = entries.find(([, v]) => v === codeNum);
  return found ? found[0] : `UNKNOWN_${codeNum}`;
}

export function parseContractError(
  err: unknown,
  iface: Interface
): { code: string; message: string } {
  const e = err as {
    data?: string;
    error?: { data?: string };
    info?: { error?: { data?: string } };
    shortMessage?: string;
    reason?: string;
    message?: string;
  };

  const rawData =
    e?.data || e?.error?.data || e?.info?.error?.data || undefined;

  if (rawData && typeof rawData === "string" && rawData.startsWith("0x")) {
    try {
      const parsed = iface.parseError(rawData);
      if (parsed) {
        if (parsed.name === "DelegationInvalid") {
          const reasonCode = Number(parsed.args[1]);
          const reasonText = reasonNameFromCode(reasonCode);
          return {
            code: reasonText,
            message: `Delegation verification failed: ${reasonText} (code ${reasonCode})`,
          };
        }
        return {
          code: `CONTRACT_${parsed.name.toUpperCase()}`,
          message: `Contract rejected transaction with ${parsed.name}`,
        };
      }
    } catch {
      // Fall through to generic message
    }
  }

  return {
    code: "CONTRACT_REVERT",
    message:
      e?.reason || e?.shortMessage || "Transaction reverted on smart contract",
  };
}

export function createErrorHandler(logger: Logger) {
  return (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
  ): void => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
        },
        ...(err.details ?? {}),
      });
      return;
    }

    if (
      err instanceof SyntaxError &&
      "status" in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({
        error: {
          code: "INVALID_JSON",
          message: "Malformed JSON request body",
        },
      });
      return;
    }

    logger.error({ err }, "Unhandled server error");
    res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
      },
    });
  };
}
