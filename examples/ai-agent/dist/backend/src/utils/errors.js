"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.reasonNameFromCode = reasonNameFromCode;
exports.statusNameFromCode = statusNameFromCode;
exports.parseContractError = parseContractError;
exports.createErrorHandler = createErrorHandler;
const shared_1 = require("@dl/shared");
class AppError extends Error {
    statusCode;
    code;
    details;
    constructor(statusCode, code, message, details) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
    }
}
exports.AppError = AppError;
function reasonNameFromCode(codeNum) {
    const entries = Object.entries(shared_1.constants.reasonCodes);
    const found = entries.find(([, v]) => v === codeNum);
    return found ? found[0] : `UNKNOWN_${codeNum}`;
}
function statusNameFromCode(codeNum) {
    const entries = Object.entries(shared_1.constants.statuses);
    const found = entries.find(([, v]) => v === codeNum);
    return found ? found[0] : `UNKNOWN_${codeNum}`;
}
function parseContractError(err, iface) {
    const e = err;
    const rawData = e?.data || e?.error?.data || e?.info?.error?.data || undefined;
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
        }
        catch {
            // Fall through to generic message
        }
    }
    return {
        code: "CONTRACT_REVERT",
        message: e?.reason || e?.shortMessage || "Transaction reverted on smart contract",
    };
}
function createErrorHandler(logger) {
    return (err, _req, res, _next) => {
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
        if (err instanceof SyntaxError &&
            "status" in err &&
            err.status === 400) {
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
