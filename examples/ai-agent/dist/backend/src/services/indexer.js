"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IndexerService = void 0;
const ethers_1 = require("ethers");
function serializeArg(value) {
    if (typeof value === "bigint") {
        return value.toString();
    }
    if (Array.isArray(value)) {
        return value.map(serializeArg);
    }
    return value;
}
class IndexerService {
    db;
    config;
    chain;
    notifications;
    anomalies;
    logger;
    timer = null;
    stopped = true;
    syncInFlight = null;
    backoffMs;
    constructor(db, config, chain, notifications, anomalies, logger) {
        this.db = db;
        this.config = config;
        this.chain = chain;
        this.notifications = notifications;
        this.anomalies = anomalies;
        this.logger = logger;
        this.backoffMs = config.pollIntervalMs;
    }
    getLastIndexedBlock() {
        const row = this.db
            .prepare("SELECT value FROM sync_state WHERE key = 'last_indexed_block'")
            .get();
        if (row)
            return Number(row.value);
        return Math.max(0, this.config.deployBlock - 1);
    }
    start() {
        if (!this.stopped)
            return;
        this.stopped = false;
        this.scheduleNext(0);
    }
    stop() {
        this.stopped = true;
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
    scheduleNext(delayMs) {
        if (this.stopped)
            return;
        this.timer = setTimeout(async () => {
            try {
                await this.syncOnce();
                this.backoffMs = this.config.pollIntervalMs;
            }
            catch (err) {
                this.logger.warn({ err, nextRetryMs: this.backoffMs }, "Indexer poll failed; backing off");
                this.backoffMs = Math.min(this.backoffMs * 2, 30000);
            }
            this.scheduleNext(this.backoffMs);
        }, delayMs);
    }
    async syncOnce() {
        if (this.syncInFlight) {
            return this.syncInFlight;
        }
        this.syncInFlight = this.runSync().finally(() => {
            this.syncInFlight = null;
        });
        return this.syncInFlight;
    }
    async runSync() {
        if (!this.config.contractAddress) {
            return 0;
        }
        const latestBlock = await this.chain.provider.getBlockNumber();
        const savedLast = this.getLastIndexedBlock();
        const startFrom = savedLast === 0 && this.config.deployBlock > 0
            ? this.config.deployBlock
            : savedLast === this.config.deployBlock - 1
                ? this.config.deployBlock
                : savedLast + 1;
        let fromBlock = startFrom;
        const blockTsCache = new Map();
        const getBlockTimestamp = async (blockNum) => {
            const cached = blockTsCache.get(blockNum);
            if (cached !== undefined)
                return cached;
            const block = await this.chain.provider.getBlock(blockNum);
            const ts = block ? Number(block.timestamp) : Math.floor(Date.now() / 1000);
            blockTsCache.set(blockNum, ts);
            return ts;
        };
        const chunkSize = 2000;
        while (fromBlock <= latestBlock) {
            const toBlock = Math.min(fromBlock + chunkSize - 1, latestBlock);
            const logs = await this.chain.provider.getLogs({
                address: this.config.contractAddress,
                fromBlock,
                toBlock,
            });
            for (const log of logs) {
                await this.processLog(log, getBlockTimestamp);
            }
            this.db
                .prepare(`INSERT INTO sync_state (key, value) VALUES ('last_indexed_block', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
                .run(String(toBlock));
            fromBlock = toBlock + 1;
        }
        await this.refreshTimeSensitiveStatuses(latestBlock, getBlockTimestamp);
        return latestBlock;
    }
    async processLog(log, getBlockTimestamp) {
        let parsed;
        try {
            parsed = this.chain.iface.parseLog({
                topics: log.topics,
                data: log.data,
            });
        }
        catch {
            return;
        }
        if (!parsed)
            return;
        const eventName = parsed.name;
        const argsObj = {};
        parsed.fragment.inputs.forEach((input, idx) => {
            argsObj[input.name] = serializeArg(parsed.args[idx]);
        });
        const rawTs = argsObj.timestamp
            ? Number(argsObj.timestamp)
            : await getBlockTimestamp(log.blockNumber);
        let delegationId = null;
        let actor = null;
        let subject = null;
        if (argsObj.id !== undefined) {
            delegationId = Number(argsObj.id);
        }
        switch (eventName) {
            case "ScopeRegistered":
                this.db
                    .prepare(`INSERT INTO scopes_cache
              (scope_id, owner, name, requires_limit, one_time_use, allow_sub_delegation, active)
             VALUES (?, ?, ?, ?, ?, ?, 1)
             ON CONFLICT(scope_id) DO UPDATE SET
               owner = excluded.owner,
               name = excluded.name,
               requires_limit = excluded.requires_limit,
               one_time_use = excluded.one_time_use,
               allow_sub_delegation = excluded.allow_sub_delegation,
               active = 1`)
                    .run(String(argsObj.scopeId), String(argsObj.owner ?? ""), String(argsObj.name), argsObj.requiresLimit ? 1 : 0, argsObj.oneTimeUse ? 1 : 0, argsObj.allowSubDelegation ? 1 : 0);
                break;
            case "VerifiedOrgChanged":
                this.db
                    .prepare(`INSERT INTO verified_orgs (address, verified, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(address) DO UPDATE SET
               verified = excluded.verified,
               updated_at = excluded.updated_at`)
                    .run(String(argsObj.org), argsObj.verified ? 1 : 0, rawTs);
                break;
            case "ScopeActiveChanged":
                this.db
                    .prepare("UPDATE scopes_cache SET active = ? WHERE scope_id = ?")
                    .run(argsObj.active ? 1 : 0, String(argsObj.scopeId));
                break;
            case "Created":
                actor = String(argsObj.grantor);
                subject = String(argsObj.delegate);
                if (delegationId)
                    await this.syncDelegation(delegationId);
                break;
            case "Approved":
                actor = String(argsObj.coSigner);
                if (delegationId)
                    await this.syncDelegation(delegationId);
                break;
            case "TriggerFired":
                actor = String(argsObj.triggerOracle);
                if (delegationId)
                    await this.syncDelegation(delegationId);
                break;
            case "Revoked":
                actor = String(argsObj.revoker);
                if (delegationId)
                    await this.syncDelegation(delegationId);
                break;
            case "Used":
                actor = String(argsObj.verifier);
                subject = String(argsObj.delegate);
                if (delegationId)
                    await this.syncDelegationChain(delegationId);
                break;
            case "Denied":
                actor = String(argsObj.verifier);
                subject = String(argsObj.delegate);
                break;
            case "Disputed":
                actor = String(argsObj.grantor);
                break;
            case "GuardianSet": {
                actor = String(argsObj.grantor);
                subject = String(argsObj.newGuardian);
                const newGuardian = String(argsObj.newGuardian);
                if (newGuardian === ethers_1.ZeroAddress) {
                    this.db
                        .prepare("DELETE FROM guardians WHERE LOWER(grantor) = LOWER(?)")
                        .run(actor);
                }
                else {
                    this.db
                        .prepare(`INSERT INTO guardians (grantor, guardian, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(grantor) DO UPDATE SET guardian = excluded.guardian, updated_at = excluded.updated_at`)
                        .run(actor, newGuardian, rawTs);
                }
                break;
            }
            case "WitnessAttested":
                actor = String(argsObj.witness);
                if (delegationId)
                    await this.syncDelegation(delegationId);
                break;
            default:
                break;
        }
        const insertRes = this.db
            .prepare(`INSERT OR IGNORE INTO events
          (block_number, log_index, tx_hash, timestamp, event_name, delegation_id, actor, subject, args_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(log.blockNumber, log.index, log.transactionHash, rawTs, eventName, delegationId, actor, subject, JSON.stringify(argsObj));
        if (insertRes.changes === 1) {
            this.notifications.handleIndexedEvent(eventName, delegationId, argsObj);
            this.anomalies.evaluateEvent({
                eventName,
                delegationId,
                timestamp: rawTs,
                txHash: log.transactionHash,
                logIndex: log.index,
                args: argsObj,
            });
        }
    }
    async syncDelegationChain(delegationId) {
        try {
            const chainIds = (await this.chain.readContract.getChain(delegationId));
            for (const id of chainIds) {
                await this.syncDelegation(Number(id));
            }
        }
        catch {
            await this.syncDelegation(delegationId);
        }
    }
    async syncDelegation(delegationId) {
        const [d, r, status, witnessCnt] = await Promise.all([
            this.chain.readContract.getDelegation(delegationId),
            this.chain.readContract.getRules(delegationId),
            this.chain.readContract.getStatus(delegationId),
            this.chain.readContract.witnessCount(delegationId),
        ]);
        if (d.grantor === ethers_1.ZeroAddress)
            return;
        this.db
            .prepare(`INSERT INTO delegations_cache (
          id, grantor, delegate, scope_id, parent_id, created_at, valid_from, valid_until,
          max_uses, uses_count, limit_per_use, total_limit, used_total, details_hash,
          can_sub_delegate, revoked, co_signer_approved, trigger_fired,
          allowlist_root, co_signer, trigger_oracle, period_seconds, period_limit,
          period_start, used_in_period, allowed_days_mask, start_minute, end_minute,
          utc_offset_minutes, status, witness_count, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?
        )
        ON CONFLICT(id) DO UPDATE SET
          uses_count = excluded.uses_count,
          used_total = excluded.used_total,
          revoked = excluded.revoked,
          co_signer_approved = excluded.co_signer_approved,
          trigger_fired = excluded.trigger_fired,
          period_start = excluded.period_start,
          used_in_period = excluded.used_in_period,
          status = excluded.status,
          witness_count = excluded.witness_count,
          updated_at = excluded.updated_at`)
            .run(delegationId, d.grantor, d.delegate, d.scopeId, Number(d.parentId), Number(d.createdAt), Number(d.validFrom), Number(d.validUntil), Number(d.maxUses), Number(d.usesCount), d.limitPerUse.toString(), d.totalLimit.toString(), d.usedTotal.toString(), d.detailsHash, d.canSubDelegate ? 1 : 0, d.revoked ? 1 : 0, d.coSignerApproved ? 1 : 0, d.triggerFired ? 1 : 0, r.allowlistRoot, r.coSigner, r.triggerOracle, Number(r.periodSeconds), r.periodLimit.toString(), Number(r.periodStart), r.usedInPeriod.toString(), Number(r.allowedDaysMask), Number(r.startMinute), Number(r.endMinute), Number(r.utcOffsetMinutes), Number(status), Number(witnessCnt), Math.floor(Date.now() / 1000));
    }
    async refreshTimeSensitiveStatuses(latestBlock, getBlockTimestamp) {
        const nowTs = await getBlockTimestamp(latestBlock);
        const stale = this.db
            .prepare(`SELECT id FROM delegations_cache
         WHERE (status = 4 AND valid_from <= ?)
            OR (status IN (1, 2, 3) AND valid_until <= ?)`)
            .all(nowTs, nowTs);
        for (const row of stale) {
            const status = Number(await this.chain.readContract.getStatus(row.id));
            this.db
                .prepare("UPDATE delegations_cache SET status = ?, updated_at = ? WHERE id = ?")
                .run(status, Math.floor(Date.now() / 1000), row.id);
        }
    }
}
exports.IndexerService = IndexerService;
