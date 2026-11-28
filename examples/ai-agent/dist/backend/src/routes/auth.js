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
exports.createAuthRouter = createAuthRouter;
const crypto = __importStar(require("crypto"));
const express_1 = require("express");
const ethers_1 = require("ethers");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const errors_1 = require("../utils/errors");
const nonceBodySchema = zod_1.z.object({
    address: zod_1.z.string().refine(ethers_1.isAddress, "Invalid EVM address"),
});
const loginBodySchema = zod_1.z.object({
    address: zod_1.z.string().refine(ethers_1.isAddress, "Invalid EVM address"),
    signature: zod_1.z.string().min(10, "Invalid signature"),
});
function createAuthRouter(config, db, chain) {
    const router = (0, express_1.Router)();
    router.post("/nonce", (req, res, next) => {
        try {
            const parsed = nonceBodySchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const address = (0, ethers_1.getAddress)(parsed.data.address);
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
            db.prepare(`INSERT INTO auth_nonces (address, nonce, message, expires_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(address) DO UPDATE SET
           nonce = excluded.nonce,
           message = excluded.message,
           expires_at = excluded.expires_at`).run(address, nonce, message, expiresAt);
            res.json({ address, nonce, message, expiresAt });
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/login", async (req, res, next) => {
        try {
            const parsed = loginBodySchema.safeParse(req.body);
            if (!parsed.success) {
                throw new errors_1.AppError(400, "VALIDATION_ERROR", parsed.error.issues[0].message);
            }
            const address = (0, ethers_1.getAddress)(parsed.data.address);
            const row = db
                .prepare("SELECT * FROM auth_nonces WHERE address = ?")
                .get(address);
            if (!row) {
                throw new errors_1.AppError(401, "NONCE_NOT_FOUND", "Request a sign-in nonce first");
            }
            const now = Math.floor(Date.now() / 1000);
            if (now > row.expires_at) {
                db.prepare("DELETE FROM auth_nonces WHERE address = ?").run(address);
                throw new errors_1.AppError(401, "NONCE_EXPIRED", "Sign-in nonce expired");
            }
            let recovered;
            try {
                recovered = (0, ethers_1.getAddress)((0, ethers_1.verifyMessage)(row.message, parsed.data.signature));
            }
            catch {
                throw new errors_1.AppError(401, "INVALID_SIGNATURE", "Signature verification failed");
            }
            if (recovered !== address) {
                throw new errors_1.AppError(401, "INVALID_SIGNATURE", "Signature does not match address");
            }
            db.prepare("DELETE FROM auth_nonces WHERE address = ?").run(address);
            const isAdmin = await chain.isAdmin(address);
            const expiresIn = 3600;
            const token = jsonwebtoken_1.default.sign({ sub: address, isAdmin }, config.jwtSecret, {
                expiresIn,
            });
            res.json({ token, expiresIn, address, isAdmin });
        }
        catch (err) {
            next(err);
        }
    });
    return router;
}
