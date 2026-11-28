"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationService = exports.MockSmsNotificationChannel = exports.MockEmailNotificationChannel = exports.ConsoleNotificationChannel = void 0;
const events_1 = require("events");
const ethers_1 = require("ethers");
class ConsoleNotificationChannel {
    logger;
    name = "console";
    constructor(logger) {
        this.logger = logger;
    }
    send(n) {
        this.logger.info({
            channel: this.name,
            recipient: n.recipient,
            eventType: n.eventType,
            delegationId: n.delegationId,
        }, `[NOTIFY] ${n.titleEn}: ${n.messageEn}`);
    }
}
exports.ConsoleNotificationChannel = ConsoleNotificationChannel;
class MockEmailNotificationChannel {
    logger;
    name = "mock-email";
    constructor(logger) {
        this.logger = logger;
    }
    send(n) {
        this.logger.info({
            channel: this.name,
            toWallet: n.recipient,
            subject: n.titleEn,
        }, `[MOCK EMAIL] To=${n.recipient} | ${n.messageEn}`);
    }
}
exports.MockEmailNotificationChannel = MockEmailNotificationChannel;
class MockSmsNotificationChannel {
    logger;
    name = "mock-sms";
    constructor(logger) {
        this.logger = logger;
    }
    send(n) {
        this.logger.info({
            channel: this.name,
            toWallet: n.recipient,
        }, `[MOCK SMS] To=${n.recipient} | ${n.messageUr}`);
    }
}
exports.MockSmsNotificationChannel = MockSmsNotificationChannel;
class NotificationService extends events_1.EventEmitter {
    db;
    channels;
    constructor(db, logger, channels) {
        super();
        this.db = db;
        this.channels = channels ?? [
            new ConsoleNotificationChannel(logger),
            new MockEmailNotificationChannel(logger),
            new MockSmsNotificationChannel(logger),
        ];
    }
    getRelevantRecipients(delegationId) {
        const row = this.db
            .prepare("SELECT grantor, delegate, co_signer FROM delegations_cache WHERE id = ?")
            .get(delegationId);
        if (!row)
            return [];
        const set = new Set([row.grantor, row.delegate]);
        if (row.co_signer && row.co_signer !== ethers_1.ZeroAddress) {
            set.add(row.co_signer);
        }
        const guard = this.db
            .prepare("SELECT guardian FROM guardians WHERE LOWER(grantor) = LOWER(?)")
            .get(row.grantor);
        if (guard && guard.guardian !== ethers_1.ZeroAddress) {
            set.add(guard.guardian);
        }
        return Array.from(set);
    }
    notifyParties(params) {
        const now = Math.floor(Date.now() / 1000);
        const uniqueRecipients = Array.from(new Set(params.recipients.filter((r) => r && r !== ethers_1.ZeroAddress)));
        const insertStmt = this.db.prepare(`INSERT INTO notifications
        (recipient, delegation_id, event_type, title_en, message_en, message_ur, anomaly_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        const created = [];
        for (const recipient of uniqueRecipients) {
            const result = insertStmt.run(recipient, params.delegationId, params.eventType, params.titleEn, params.messageEn, params.messageUr, params.anomalyId ?? null, params.metadata ? JSON.stringify(params.metadata) : null, now);
            const record = {
                id: Number(result.lastInsertRowid),
                recipient,
                delegationId: params.delegationId,
                eventType: params.eventType,
                titleEn: params.titleEn,
                messageEn: params.messageEn,
                messageUr: params.messageUr,
                anomalyId: params.anomalyId ?? null,
                metadata: params.metadata ?? null,
                createdAt: now,
            };
            created.push(record);
            this.emit("notification", record);
            for (const ch of this.channels) {
                ch.send(record);
            }
        }
        return created;
    }
    handleIndexedEvent(eventName, delegationId, args) {
        if (!delegationId)
            return;
        const recipients = this.getRelevantRecipients(delegationId);
        if (recipients.length === 0)
            return;
        const messages = formatEventNotification(eventName, delegationId, args);
        if (!messages)
            return;
        this.notifyParties({
            recipients,
            delegationId,
            eventType: eventName,
            titleEn: messages.titleEn,
            messageEn: messages.messageEn,
            messageUr: messages.messageUr,
            metadata: args,
        });
    }
}
exports.NotificationService = NotificationService;
function formatEventNotification(eventName, delegationId, args) {
    switch (eventName) {
        case "Created":
            return {
                titleEn: `Delegation #${delegationId} Created`,
                messageEn: `Delegation #${delegationId} was created for ${args.delegate}.`,
                messageUr: `تفویض نمبر ${delegationId} نمائندہ ${args.delegate} کے لیے بنائی گئی۔`,
            };
        case "Approved":
            return {
                titleEn: `Delegation #${delegationId} Approved`,
                messageEn: `Co-signer ${args.coSigner} approved delegation #${delegationId}.`,
                messageUr: `شریک دستخط کنندہ ${args.coSigner} نے تفویض نمبر ${delegationId} کی منظوری دی۔`,
            };
        case "TriggerFired":
            return {
                titleEn: `Delegation #${delegationId} Activated`,
                messageEn: `Oracle ${args.triggerOracle} fired activation trigger for delegation #${delegationId}.`,
                messageUr: `اوریکل ${args.triggerOracle} نے تفویض نمبر ${delegationId} کا ٹرگر فعال کر دیا۔`,
            };
        case "Used":
            return {
                titleEn: `Delegation #${delegationId} Used`,
                messageEn: `Delegate ${args.delegate} used delegation #${delegationId} (amount: ${args.amount}).`,
                messageUr: `نمائندہ ${args.delegate} نے تفویض نمبر ${delegationId} استعمال کی (مقدار: ${args.amount})۔`,
            };
        case "Denied":
            return {
                titleEn: `Delegation #${delegationId} Usage Denied`,
                messageEn: `Action under delegation #${delegationId} was denied (reason code: ${args.reason}).`,
                messageUr: `تفویض نمبر ${delegationId} کے تحت کارروائی مسترد کر دی گئی (وجہ کوڈ: ${args.reason})۔`,
            };
        case "Revoked":
            return {
                titleEn: `Delegation #${delegationId} Revoked`,
                messageEn: `Delegation #${delegationId} was revoked by ${args.revoker}.`,
                messageUr: `تفویض نمبر ${delegationId} کو ${args.revoker} نے منسوخ کر دیا۔`,
            };
        case "Disputed":
            return {
                titleEn: `Delegation #${delegationId} Disputed`,
                messageEn: `Grantor ${args.grantor} flagged a dispute on delegation #${delegationId}.`,
                messageUr: `اجازت دہندہ ${args.grantor} نے تفویض نمبر ${delegationId} پر تنازعہ درج کرایا۔`,
            };
        case "WitnessAttested":
            return {
                titleEn: `Delegation #${delegationId} Witnessed`,
                messageEn: `Witness ${args.witness} attested delegation #${delegationId}.`,
                messageUr: `گواہ ${args.witness} نے تفویض نمبر ${delegationId} کی تصدیق کی۔`,
            };
        default:
            return null;
    }
}
