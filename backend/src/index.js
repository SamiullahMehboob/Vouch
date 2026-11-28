"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const helmet_1 = __importDefault(require("helmet"));
const cors_1 = __importDefault(require("cors"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const config_1 = require("./config");
const db_1 = require("./db");
const chain_1 = require("./services/chain");
const indexer_1 = require("./services/indexer");
const notifications_1 = require("./services/notifications");
const anomalies_1 = require("./services/anomalies");
const exporter_1 = require("./services/exporter");
const auth_1 = require("./middleware/auth");
const errors_1 = require("./utils/errors");
const system_1 = require("./routes/system");
const auth_2 = require("./routes/auth");
const relay_1 = require("./routes/relay");
const challenge_1 = require("./routes/challenge");
const delegations_1 = require("./routes/delegations");
const adminAndFeatures_1 = require("./routes/adminAndFeatures");
const templates_1 = require("./routes/templates");
function createApp(overrides = {}) {
    const config = (0, config_1.loadConfig)(overrides);
    const logger = (0, config_1.createLogger)();
    const db = (0, db_1.openDatabase)(config.dbPath);
    const chain = new chain_1.ChainService(config, logger);
    const notifications = new notifications_1.NotificationService(db, logger);
    const anomalies = new anomalies_1.AnomalyService(db, config, notifications);
    const indexer = new indexer_1.IndexerService(db, config, chain, notifications, anomalies, logger);
    const exporter = new exporter_1.ExportService(db, config, chain);
    const app = (0, express_1.default)();
    app.use((0, helmet_1.default)());
    app.use((0, cors_1.default)({
        origin: config.frontendOrigin,
        credentials: true,
    }));
    app.use(express_1.default.json({ limit: "1mb" }));
    app.use((0, express_rate_limit_1.default)({
        windowMs: 60_000,
        limit: 500,
        standardHeaders: true,
        legacyHeaders: false,
    }));
    const authMiddleware = (0, auth_1.createAuthMiddleware)(config, chain);
    app.use("/api", (0, system_1.createSystemRouter)(config, db, indexer));
    app.use("/api", (0, templates_1.createTemplatesRouter)(config, db, authMiddleware));
    app.use("/api/auth", (0, auth_2.createAuthRouter)(config, db, chain));
    app.use("/api", (0, relay_1.createRelayRouter)(config, db, chain, indexer));
    app.use("/api", (0, challenge_1.createChallengeRouter)(config, db, chain, indexer));
    app.use("/api", (0, delegations_1.createDelegationsRouter)(config, db, chain, indexer, authMiddleware));
    app.use("/api", (0, adminAndFeatures_1.createFeaturesRouter)(config, db, chain, indexer, notifications, exporter, authMiddleware));
    app.use((0, errors_1.createErrorHandler)(logger));
    if (config.jwtSecretEphemeral) {
        logger.warn("JWT_SECRET is not configured — using an ephemeral key; sessions will NOT survive a restart");
    }
    return {
        app,
        config,
        db,
        chain,
        notifications,
        anomalies,
        indexer,
        exporter,
    };
}
if (require.main === module) {
    const logger = (0, config_1.createLogger)();
    const instance = createApp();
    instance.indexer.start();
    const server = instance.app.listen(instance.config.port, () => {
        logger.info(`Delegation Ledger backend listening on port ${instance.config.port} (readOnlyMode=${instance.config.readOnlyMode})`);
    });
    const shutdown = () => {
        instance.indexer.stop();
        server.close(() => {
            instance.db.close();
            process.exit(0);
        });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
}
