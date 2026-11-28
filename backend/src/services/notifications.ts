import { EventEmitter } from "events";
import { ZeroAddress } from "ethers";
import { Logger } from "pino";
import { SqliteDb } from "../db";

export interface NotificationRecord {
  id: number;
  recipient: string;
  delegationId: number | null;
  eventType: string;
  titleEn: string;
  messageEn: string;
  messageUr: string;
  anomalyId: number | null;
  metadata: Record<string, unknown> | null;
  createdAt: number;
}

export interface NotificationChannel {
  readonly name: string;
  send(notification: NotificationRecord): void;
}

export class ConsoleNotificationChannel implements NotificationChannel {
  public readonly name = "console";
  constructor(private readonly logger: Logger) {}

  send(n: NotificationRecord): void {
    this.logger.info(
      {
        channel: this.name,
        recipient: n.recipient,
        eventType: n.eventType,
        delegationId: n.delegationId,
      },
      `[NOTIFY] ${n.titleEn}: ${n.messageEn}`
    );
  }
}

export class MockEmailNotificationChannel implements NotificationChannel {
  public readonly name = "mock-email";
  constructor(private readonly logger: Logger) {}

  send(n: NotificationRecord): void {
    this.logger.info(
      {
        channel: this.name,
        toWallet: n.recipient,
        subject: n.titleEn,
      },
      `[MOCK EMAIL] To=${n.recipient} | ${n.messageEn}`
    );
  }
}

export class MockSmsNotificationChannel implements NotificationChannel {
  public readonly name = "mock-sms";
  constructor(private readonly logger: Logger) {}

  send(n: NotificationRecord): void {
    this.logger.info(
      {
        channel: this.name,
        toWallet: n.recipient,
      },
      `[MOCK SMS] To=${n.recipient} | ${n.messageUr}`
    );
  }
}

export class NotificationService extends EventEmitter {
  private readonly channels: NotificationChannel[];

  constructor(
    private readonly db: SqliteDb,
    logger: Logger,
    channels?: NotificationChannel[]
  ) {
    super();
    this.channels = channels ?? [
      new ConsoleNotificationChannel(logger),
      new MockEmailNotificationChannel(logger),
      new MockSmsNotificationChannel(logger),
    ];
  }

  public getRelevantRecipients(delegationId: number): string[] {
    const row = this.db
      .prepare(
        "SELECT grantor, delegate, co_signer FROM delegations_cache WHERE id = ?"
      )
      .get(delegationId) as
      | { grantor: string; delegate: string; co_signer: string }
      | undefined;
    if (!row) return [];

    const set = new Set<string>([row.grantor, row.delegate]);
    if (row.co_signer && row.co_signer !== ZeroAddress) {
      set.add(row.co_signer);
    }

    const guard = this.db
      .prepare("SELECT guardian FROM guardians WHERE LOWER(grantor) = LOWER(?)")
      .get(row.grantor) as { guardian: string } | undefined;
    if (guard && guard.guardian !== ZeroAddress) {
      set.add(guard.guardian);
    }

    return Array.from(set);
  }

  public notifyParties(params: {
    recipients: string[];
    delegationId: number | null;
    eventType: string;
    titleEn: string;
    messageEn: string;
    messageUr: string;
    anomalyId?: number | null;
    metadata?: Record<string, unknown>;
  }): NotificationRecord[] {
    const now = Math.floor(Date.now() / 1000);
    const uniqueRecipients = Array.from(
      new Set(params.recipients.filter((r) => r && r !== ZeroAddress))
    );
    const insertStmt = this.db.prepare(
      `INSERT INTO notifications
        (recipient, delegation_id, event_type, title_en, message_en, message_ur, anomaly_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const created: NotificationRecord[] = [];
    for (const recipient of uniqueRecipients) {
      const result = insertStmt.run(
        recipient,
        params.delegationId,
        params.eventType,
        params.titleEn,
        params.messageEn,
        params.messageUr,
        params.anomalyId ?? null,
        params.metadata ? JSON.stringify(params.metadata) : null,
        now
      );
      const record: NotificationRecord = {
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

  public handleIndexedEvent(
    eventName: string,
    delegationId: number | null,
    args: Record<string, unknown>
  ): void {
    if (!delegationId) return;
    const recipients = this.getRelevantRecipients(delegationId);
    if (recipients.length === 0) return;

    const messages = formatEventNotification(eventName, delegationId, args);
    if (!messages) return;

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

function formatEventNotification(
  eventName: string,
  delegationId: number,
  args: Record<string, unknown>
): { titleEn: string; messageEn: string; messageUr: string } | null {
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
