import { Router } from "express";
import { TEMPLATES, summarizeDelegation } from "@dl/shared";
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
      .prepare("SELECT * FROM scopes_cache ORDER BY name ASC")
      .all() as {
      scope_id: string;
      name: string;
      requires_limit: number;
      one_time_use: number;
      allow_sub_delegation: number;
      active: number;
    }[];

    const scopeList =
      scopes.length > 0
        ? scopes.map((s) => ({
            id: s.scope_id,
            name: s.name,
            requiresLimit: Boolean(s.requires_limit),
            oneTimeUse: Boolean(s.one_time_use),
            allowSubDelegation: Boolean(s.allow_sub_delegation),
            active: Boolean(s.active),
          }))
        : Object.entries(config.constants.scopes).map(([name, info]) => ({
            ...(info as Record<string, unknown>),
            name,
            active: true,
          }));

    res.json({
      chainId: config.chainId,
      network: config.networkName,
      address: config.contractAddress,
      deployBlock: config.deployBlock,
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

  router.get("/templates", (_req, res) => {
    const enriched = TEMPLATES.map((t) => ({
      ...t,
      sampleSummaryEn: summarizeDelegation(
        {
          scopeName: t.scopeName,
          limitPerUse: t.defaults.limitPerUse,
          totalLimit: t.defaults.totalLimit,
          maxUses: t.defaults.maxUses,
          periodSeconds: t.defaults.periodSeconds,
          periodLimit: t.defaults.periodLimit,
          allowedDaysMask: t.defaults.allowedDaysMask,
          startMinute: t.defaults.startMinute,
          endMinute: t.defaults.endMinute,
          utcOffsetMinutes: t.defaults.utcOffsetMinutes,
          canSubDelegate: t.defaults.canSubDelegate,
          allowlistCount: t.defaults.allowlistExample.length,
          allowlistRoot:
            t.defaults.allowlistExample.length > 0 ? "0x01" : undefined,
        },
        "en"
      ),
      sampleSummaryUr: summarizeDelegation(
        {
          scopeName: t.scopeName,
          limitPerUse: t.defaults.limitPerUse,
          totalLimit: t.defaults.totalLimit,
          maxUses: t.defaults.maxUses,
          periodSeconds: t.defaults.periodSeconds,
          periodLimit: t.defaults.periodLimit,
          allowedDaysMask: t.defaults.allowedDaysMask,
          startMinute: t.defaults.startMinute,
          endMinute: t.defaults.endMinute,
          utcOffsetMinutes: t.defaults.utcOffsetMinutes,
          canSubDelegate: t.defaults.canSubDelegate,
          allowlistCount: t.defaults.allowlistExample.length,
          allowlistRoot:
            t.defaults.allowlistExample.length > 0 ? "0x01" : undefined,
        },
        "ur"
      ),
    }));
    res.json({ templates: enriched });
  });

  return router;
}
