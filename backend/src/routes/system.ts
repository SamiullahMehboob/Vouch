import { Router } from "express";
import { AppConfig } from "../config";
import { SqliteDb } from "../db";
import { IndexerService } from "../services/indexer";

export function createSystemRouter(
  config: AppConfig,
  db: SqliteDb,
  indexer: IndexerService
): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      network: config.networkName,
      chainId: config.chainId,
      contractAddress: config.contractAddress,
      readOnlyMode: config.readOnlyMode,
      capabilities: config.capabilities,
      lastIndexedBlock: indexer.getLastIndexedBlock(),
    });
  });

  router.get("/config", (_req, res) => {
    const scopes = db
      .prepare(
        `SELECT s.*, COALESCE(v.verified, 0) AS verified_org
         FROM scopes_cache s
         LEFT JOIN verified_orgs v ON LOWER(v.address) = LOWER(s.owner)
         ORDER BY s.name ASC`
      )
      .all() as {
      scope_id: string;
      owner: string;
      name: string;
      requires_limit: number;
      one_time_use: number;
      allow_sub_delegation: number;
      active: number;
      verified_org: number;
    }[];

    const scopeList =
      scopes.length > 0
        ? scopes.map((s) => ({
            id: s.scope_id,
            owner: s.owner,
            verifiedOrg: Boolean(s.verified_org),
            name: s.name,
            requiresLimit: Boolean(s.requires_limit),
            oneTimeUse: Boolean(s.one_time_use),
            allowSubDelegation: Boolean(s.allow_sub_delegation),
            active: Boolean(s.active),
          }))
        : Object.entries(config.constants.scopes).map(([name, info]) => ({
            ...(info as Record<string, unknown>),
            owner: "",
            verifiedOrg: true,
            name,
            active: true,
          }));

    res.json({
      chainId: config.chainId,
      network: config.networkName,
      address: config.contractAddress,
      deployBlock: config.deployBlock,
      explorerBaseUrl: config.explorerBaseUrl,
      readOnlyMode: config.readOnlyMode,
      capabilities: config.capabilities,
      scopes: scopeList,
      reasonCodes: config.constants.reasonCodes,
      statuses: config.constants.statuses,
      eip712: config.constants.eip712,
      challengeEip712: config.constants.challengeEip712,
      offlineEip712: config.constants.offlineEip712,
    });
  });

  return router;
}
