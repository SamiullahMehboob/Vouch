import express, { Express } from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { AppConfig, AppConfigOverrides, loadConfig, createLogger } from "./config";
import { openDatabase, SqliteDb } from "./db";
import { ChainService } from "./services/chain";
import { IndexerService } from "./services/indexer";
import { NotificationService } from "./services/notifications";
import { AnomalyService } from "./services/anomalies";
import { ExportService } from "./services/exporter";
import { createAuthMiddleware } from "./middleware/auth";
import { createErrorHandler } from "./utils/errors";
import { createSystemRouter } from "./routes/system";
import { createAuthRouter } from "./routes/auth";
import { createRelayRouter } from "./routes/relay";
import { createChallengeRouter } from "./routes/challenge";
import { createDelegationsRouter } from "./routes/delegations";
import { createFeaturesRouter } from "./routes/adminAndFeatures";
import { createTemplatesRouter } from "./routes/templates";

export interface AppInstance {
  app: Express;
  config: AppConfig;
  db: SqliteDb;
  chain: ChainService;
  notifications: NotificationService;
  anomalies: AnomalyService;
  indexer: IndexerService;
  exporter: ExportService;
}

export function createApp(overrides: AppConfigOverrides = {}): AppInstance {
  const config = loadConfig(overrides);
  const logger = createLogger();
  const db = openDatabase(config.dbPath);
  const chain = new ChainService(config, logger);
  const notifications = new NotificationService(db, logger);
  const anomalies = new AnomalyService(db, config, notifications);
  const indexer = new IndexerService(
    db,
    config,
    chain,
    notifications,
    anomalies,
    logger
  );
  const exporter = new ExportService(db, config, chain);

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.frontendOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 500,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  const authMiddleware = createAuthMiddleware(config, chain);

  app.use("/api", createSystemRouter(config, db, indexer));
  app.use("/api", createTemplatesRouter(config, db, authMiddleware));
  app.use("/api/auth", createAuthRouter(config, db, chain));
  app.use("/api", createRelayRouter(config, db, chain, indexer));
  app.use("/api", createChallengeRouter(config, db, chain, indexer));
  app.use(
    "/api",
    createDelegationsRouter(config, db, chain, indexer, authMiddleware)
  );
  app.use(
    "/api",
    createFeaturesRouter(
      config,
      db,
      chain,
      indexer,
      notifications,
      exporter,
      authMiddleware
    )
  );

  app.use(createErrorHandler(logger));

  if (config.jwtSecretEphemeral) {
    logger.warn(
      "JWT_SECRET is not configured — using an ephemeral key; sessions will NOT survive a restart"
    );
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
  const logger = createLogger();
  const instance = createApp();
  instance.indexer.start();
  const server = instance.app.listen(instance.config.port, () => {
    logger.info(
      `Delegation Ledger backend listening on port ${instance.config.port} (readOnlyMode=${instance.config.readOnlyMode})`
    );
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
