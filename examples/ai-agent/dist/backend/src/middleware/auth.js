"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAuthMiddleware = createAuthMiddleware;
exports.isAuthorizedForDelegationDetails = isAuthorizedForDelegationDetails;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const ethers_1 = require("ethers");
const errors_1 = require("../utils/errors");
function extractToken(req) {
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
function createAuthMiddleware(config, chain) {
    function verifyToken(token) {
        try {
            const payload = jsonwebtoken_1.default.verify(token, config.jwtSecret);
            if (!payload.sub) {
                throw new errors_1.AppError(401, "UNAUTHORIZED", "Invalid authentication token");
            }
            return {
                address: (0, ethers_1.getAddress)(payload.sub),
                isAdmin: Boolean(payload.isAdmin),
            };
        }
        catch (err) {
            if (err instanceof errors_1.AppError)
                throw err;
            throw new errors_1.AppError(401, "UNAUTHORIZED", "Authentication token expired or invalid");
        }
    }
    function requireAuth(req, _res, next) {
        const token = extractToken(req);
        if (!token) {
            return next(new errors_1.AppError(401, "UNAUTHORIZED", "Authentication token required"));
        }
        try {
            req.user = verifyToken(token);
            next();
        }
        catch (err) {
            next(err);
        }
    }
    function optionalAuth(req, _res, next) {
        const token = extractToken(req);
        if (!token) {
            return next();
        }
        try {
            req.user = verifyToken(token);
            next();
        }
        catch (err) {
            next(err);
        }
    }
    async function requireAdmin(req, _res, next) {
        const token = extractToken(req);
        if (!token) {
            return next(new errors_1.AppError(401, "UNAUTHORIZED", "Admin authentication required"));
        }
        try {
            const user = verifyToken(token);
            const onChainAdmin = await chain.isAdmin(user.address);
            if (!user.isAdmin && !onChainAdmin) {
                return next(new errors_1.AppError(403, "FORBIDDEN", "Admin privileges required"));
            }
            req.user = { ...user, isAdmin: true };
            next();
        }
        catch (err) {
            next(err);
        }
    }
    return { requireAuth, optionalAuth, requireAdmin };
}
async function isAuthorizedForDelegationDetails(db, chain, delegation, requesterAddress) {
    const reqAddr = requesterAddress.toLowerCase();
    if (delegation.grantor.toLowerCase() === reqAddr)
        return true;
    if (delegation.delegate.toLowerCase() === reqAddr)
        return true;
    if (delegation.co_signer &&
        delegation.co_signer !== ethers_1.ZeroAddress &&
        delegation.co_signer.toLowerCase() === reqAddr) {
        return true;
    }
    const cachedGuardian = db
        .prepare("SELECT guardian FROM guardians WHERE LOWER(grantor) = LOWER(?)")
        .get(delegation.grantor);
    if (cachedGuardian &&
        cachedGuardian.guardian !== ethers_1.ZeroAddress &&
        cachedGuardian.guardian.toLowerCase() === reqAddr) {
        return true;
    }
    try {
        const onChainGuardian = await chain.getGuardian(delegation.grantor);
        if (onChainGuardian !== ethers_1.ZeroAddress &&
            onChainGuardian.toLowerCase() === reqAddr) {
            return true;
        }
    }
    catch {
        // Ignore RPC error and rely on cache
    }
    return false;
}
