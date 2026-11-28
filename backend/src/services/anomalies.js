"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AnomalyService = void 0;
const ethers_1 = require("ethers");
class AnomalyService {
    db;
    config;
    notifications;
    constructor(db, config, notifications) {
        this.db = db;
        this.config = config;
        this.notifications = notifications;
    }
    evaluateEvent(params) {
        const triggered = [];
        const { eventName, delegationId, timestamp, txHash, logIndex, args } = params;
        if (!delegationId)
            return triggered;
        const delegation = this.db
            .prepare("SELECT * FROM delegations_cache WHERE id = ?")
            .get(delegationId);
        if (!delegation)
            return triggered;
        if (eventName === "Used") {
            const amount = String(args.amount ?? "0");
            // Rule (a): 3+ uses at max per-use limit within 1 hour
            const limitPerUse = BigInt(delegation.limit_per_use || "0");
            if (limitPerUse > 0n && BigInt(amount) === limitPerUse) {
                const recentUses = this.db
                    .prepare(`SELECT args_json FROM events
             WHERE delegation_id = ? AND event_name = 'Used' AND timestamp >= ? AND timestamp <= ?`)
                    .all(delegationId, timestamp - 3600, timestamp);
                let maxLimitHits = 0;
                for (const row of recentUses) {
                    const parsed = JSON.parse(row.args_json);
                    if (BigInt(parsed.amount ?? "0") === limitPerUse) {
                        maxLimitHits += 1;
                    }
                }
                if (maxLimitHits >= 3) {
                    const rec = this.recordAnomaly({
                        dedupKey: `MAX_LIMIT_BURST:${delegationId}:${txHash}:${logIndex}`,
                        delegationId,
                        ruleCode: "MAX_LIMIT_BURST",
                        severity: "HIGH",
                        messageEn: `3+ maximum-limit uses (${maxLimitHits}x at ${limitPerUse}) within 1 hour on delegation #${delegationId}.`,
                        messageUr: `تفویض نمبر ${delegationId} پر ایک گھنٹے میں زیادہ سے زیادہ حد پر ${maxLimitHits} مرتبہ استعمال ہوا۔`,
                        metadata: { count: maxLimitHits, limitPerUse: limitPerUse.toString(), timestamp },
                        createdAt: timestamp,
                    });
                    if (rec)
                        triggered.push(rec);
                }
            }
            // Rule (b): Uses outside 06:00-22:00 in configurable timezone
            const localTs = timestamp + this.config.anomalyTzOffsetMinutes * 60;
            const modDay = ((localTs % 86400) + 86400) % 86400;
            const minuteOfDay = Math.floor(modDay / 60);
            if (minuteOfDay < 360 || minuteOfDay >= 1320) {
                const rec = this.recordAnomaly({
                    dedupKey: `OFF_HOURS_USAGE:${delegationId}:${txHash}:${logIndex}`,
                    delegationId,
                    ruleCode: "OFF_HOURS_USAGE",
                    severity: "MEDIUM",
                    messageEn: `Delegation #${delegationId} was used outside 06:00-22:00 (local minute ${minuteOfDay}).`,
                    messageUr: `تفویض نمبر ${delegationId} کو مقررہ اوقات (06:00-22:00) سے باہر استعمال کیا گیا۔`,
                    metadata: {
                        minuteOfDay,
                        tzOffsetMinutes: this.config.anomalyTzOffsetMinutes,
                        timestamp,
                    },
                    createdAt: timestamp,
                });
                if (rec)
                    triggered.push(rec);
            }
            // Rule (d): Use within 60 seconds of creation
            const delta = timestamp - Number(delegation.created_at);
            if (delta >= 0 && delta <= 60) {
                const rec = this.recordAnomaly({
                    dedupKey: `RAPID_USE_AFTER_CREATION:${delegationId}:${txHash}:${logIndex}`,
                    delegationId,
                    ruleCode: "RAPID_USE_AFTER_CREATION",
                    severity: "MEDIUM",
                    messageEn: `Delegation #${delegationId} was used within ${delta}s of creation.`,
                    messageUr: `تفویض نمبر ${delegationId} کو بننے کے ${delta} سیکنڈ کے اندر استعمال کیا گیا۔`,
                    metadata: { secondsSinceCreation: delta, timestamp },
                    createdAt: timestamp,
                });
                if (rec)
                    triggered.push(rec);
            }
            // Rule (e): Break-glass usage (triggered emergency / oracle delegation used)
            if (delegation.trigger_oracle &&
                delegation.trigger_oracle !== ethers_1.ZeroAddress) {
                const rec = this.recordAnomaly({
                    dedupKey: `BREAK_GLASS_USAGE:${delegationId}:${txHash}:${logIndex}`,
                    delegationId,
                    ruleCode: "BREAK_GLASS_USAGE",
                    severity: "HIGH",
                    messageEn: `Break-glass conditional delegation #${delegationId} (oracle ${delegation.trigger_oracle}) was exercised.`,
                    messageUr: `ہنگامی مشروط تفویض نمبر ${delegationId} استعمال کی گئی۔`,
                    metadata: {
                        triggerOracle: delegation.trigger_oracle,
                        amount,
                        timestamp,
                    },
                    createdAt: timestamp,
                });
                if (rec)
                    triggered.push(rec);
            }
        }
        if (eventName === "Denied") {
            // Rule (c): 3+ Denied events in 10 minutes
            const deniedRow = this.db
                .prepare(`SELECT COUNT(*) AS cnt FROM events
           WHERE delegation_id = ? AND event_name = 'Denied' AND timestamp >= ? AND timestamp <= ?`)
                .get(delegationId, timestamp - 600, timestamp);
            if (deniedRow.cnt >= 3) {
                const rec = this.recordAnomaly({
                    dedupKey: `REPEATED_DENIALS:${delegationId}:${txHash}:${logIndex}`,
                    delegationId,
                    ruleCode: "REPEATED_DENIALS",
                    severity: "HIGH",
                    messageEn: `${deniedRow.cnt} denied attempts within 10 minutes on delegation #${delegationId}.`,
                    messageUr: `تفویض نمبر ${delegationId} پر 10 منٹ میں ${deniedRow.cnt} مسترد کوششیں ریکارڈ ہوئیں۔`,
                    metadata: { count: deniedRow.cnt, timestamp },
                    createdAt: timestamp,
                });
                if (rec)
                    triggered.push(rec);
            }
        }
        if (eventName === "Revoked") {
            const revoker = String(args.revoker ?? "");
            if (revoker &&
                revoker.toLowerCase() !== delegation.grantor.toLowerCase()) {
                const rec = this.recordAnomaly({
                    dedupKey: `BREAK_GLASS_GUARDIAN_REVOKE:${delegationId}:${txHash}:${logIndex}`,
                    delegationId,
                    ruleCode: "BREAK_GLASS_USAGE",
                    severity: "HIGH",
                    messageEn: `Break-glass guardian revocation on delegation #${delegationId} executed by ${revoker}.`,
                    messageUr: `سرپرست ${revoker} نے ہنگامی طور پر تفویض نمبر ${delegationId} منسوخ کر دی۔`,
                    metadata: { revoker, timestamp },
                    createdAt: timestamp,
                });
                if (rec)
                    triggered.push(rec);
            }
        }
        return triggered;
    }
    recordAnomaly(input) {
        const res = this.db
            .prepare(`INSERT OR IGNORE INTO anomalies
          (dedup_key, delegation_id, rule_code, severity, message_en, message_ur, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(input.dedupKey, input.delegationId, input.ruleCode, input.severity, input.messageEn, input.messageUr, JSON.stringify(input.metadata), input.createdAt);
        if (res.changes === 0)
            return null;
        const anomalyId = Number(res.lastInsertRowid);
        const record = {
            id: anomalyId,
            dedupKey: input.dedupKey,
            delegationId: input.delegationId,
            ruleCode: input.ruleCode,
            severity: input.severity,
            messageEn: input.messageEn,
            messageUr: input.messageUr,
            metadata: input.metadata,
            createdAt: input.createdAt,
        };
        if (input.delegationId) {
            const recipients = this.notifications.getRelevantRecipients(input.delegationId);
            if (recipients.length > 0) {
                this.notifications.notifyParties({
                    recipients,
                    delegationId: input.delegationId,
                    eventType: `ANOMALY:${input.ruleCode}`,
                    titleEn: `Anomaly Alert (${input.ruleCode}) on #${input.delegationId}`,
                    messageEn: input.messageEn,
                    messageUr: input.messageUr,
                    anomalyId,
                    metadata: input.metadata,
                });
            }
        }
        return record;
    }
}
exports.AnomalyService = AnomalyService;
