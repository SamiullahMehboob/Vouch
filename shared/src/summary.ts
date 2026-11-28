export interface SummaryInput {
  scopeName: string;
  grantorLabel?: string;
  delegateLabel?: string;
  validFrom?: number | bigint;
  validUntil?: number | bigint;
  maxUses?: number | bigint;
  limitPerUse?: string | number | bigint;
  totalLimit?: string | number | bigint;
  periodSeconds?: number | bigint;
  periodLimit?: string | number | bigint;
  allowedDaysMask?: number;
  startMinute?: number;
  endMinute?: number;
  utcOffsetMinutes?: number;
  allowlistRoot?: string;
  allowlistCount?: number;
  coSigner?: string;
  triggerOracle?: string;
  canSubDelegate?: boolean;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const ZERO_HASH = "0x0000000000000000000000000000000000000000000000000000000000000000";
const DAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_NAMES_UR = ["اتوار", "پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ"];

function fmtTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, "0");
  const m = (totalMinutes % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

function fmtOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60)
    .toString()
    .padStart(2, "0");
  const m = (abs % 60).toString().padStart(2, "0");
  return `UTC${sign}${h}:${m}`;
}

function fmtDuration(seconds: number, lang: "en" | "ur"): string {
  if (seconds % 2592000 === 0) {
    const months = seconds / 2592000;
    return lang === "en" ? `${months} month(s)` : `${months} ماہ`;
  }
  if (seconds % 604800 === 0) {
    const weeks = seconds / 604800;
    return lang === "en" ? `${weeks} week(s)` : `${weeks} ہفتے`;
  }
  if (seconds % 86400 === 0) {
    const days = seconds / 86400;
    return lang === "en" ? `${days} day(s)` : `${days} دن`;
  }
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return lang === "en" ? `${hours} hour(s)` : `${hours} گھنٹے`;
  }
  return lang === "en" ? `${seconds}s` : `${seconds} سیکنڈ`;
}

export function describeTimeWindow(
  allowedDaysMask = 0,
  startMinute = 0,
  endMinute = 0,
  utcOffsetMinutes = 0,
  lang: "en" | "ur" = "en"
): string {
  if (!allowedDaysMask) {
    return lang === "en" ? "anytime" : "کسی بھی وقت";
  }

  const names = lang === "en" ? DAY_NAMES_EN : DAY_NAMES_UR;
  const activeDays: string[] = [];
  for (let i = 0; i < 7; i++) {
    if ((allowedDaysMask & (1 << i)) !== 0) {
      activeDays.push(names[i]);
    }
  }
  const dayLabel =
    allowedDaysMask === 62
      ? lang === "en"
        ? "Mon-Fri"
        : "پیر تا جمعہ"
      : allowedDaysMask === 65
        ? lang === "en"
          ? "Sat-Sun"
          : "ہفتہ و اتوار"
        : allowedDaysMask === 127
          ? lang === "en"
            ? "daily"
            : "روزانہ"
          : activeDays.join(", ");

  return `${dayLabel} ${fmtTime(startMinute)}-${fmtTime(endMinute)} (${fmtOffset(utcOffsetMinutes)})`;
}

export function summarizeDelegation(
  input: SummaryInput,
  lang: "en" | "ur" = "en"
): string {
  const grantor = input.grantorLabel || (lang === "en" ? "Grantor" : "اجازت دہندہ");
  const delegate = input.delegateLabel || (lang === "en" ? "Delegate" : "نمائندہ");
  const scope = input.scopeName;

  const clauses: string[] = [];
  const maxUses = Number(input.maxUses ?? 0);
  if (maxUses === 1) {
    clauses.push(lang === "en" ? "one-time use" : "ایک مرتبہ استعمال");
  } else if (maxUses > 1) {
    clauses.push(lang === "en" ? `up to ${maxUses} uses` : `زیادہ سے زیادہ ${maxUses} مرتبہ`);
  }

  const limitPerUse = BigInt(input.limitPerUse ?? 0);
  if (limitPerUse > 0n) {
    clauses.push(
      lang === "en"
        ? `max ${limitPerUse.toString()} per use`
        : `فی استعمال حد ${limitPerUse.toString()}`
    );
  }

  const totalLimit = BigInt(input.totalLimit ?? 0);
  if (totalLimit > 0n) {
    clauses.push(
      lang === "en"
        ? `total cap ${totalLimit.toString()}`
        : `کل حد ${totalLimit.toString()}`
    );
  }

  const periodSeconds = Number(input.periodSeconds ?? 0);
  const periodLimit = BigInt(input.periodLimit ?? 0);
  if (periodSeconds > 0 && periodLimit > 0n) {
    const dur = fmtDuration(periodSeconds, lang);
    clauses.push(
      lang === "en"
        ? `${periodLimit.toString()} per ${dur}`
        : `ہر ${dur} میں حد ${periodLimit.toString()}`
    );
  }

  if (input.allowedDaysMask && input.allowedDaysMask > 0) {
    const win = describeTimeWindow(
      input.allowedDaysMask,
      input.startMinute ?? 0,
      input.endMinute ?? 0,
      input.utcOffsetMinutes ?? 0,
      lang
    );
    clauses.push(lang === "en" ? `window ${win}` : `مقررہ وقت ${win}`);
  }

  if (input.allowlistRoot && input.allowlistRoot !== ZERO_HASH) {
    if (input.allowlistCount && input.allowlistCount > 0) {
      clauses.push(
        lang === "en"
          ? `restricted to ${input.allowlistCount} allowlisted reference(s)`
          : `${input.allowlistCount} منظور شدہ حوالہ جات تک محدود`
      );
    } else {
      clauses.push(
        lang === "en"
          ? "restricted by allowlist"
          : "منظور شدہ فہرست تک محدود"
      );
    }
  }

  if (input.coSigner && input.coSigner !== ZERO_ADDRESS) {
    clauses.push(lang === "en" ? "requires co-signer approval" : "شریک دستخط کی منظوری درکار");
  }

  if (input.triggerOracle && input.triggerOracle !== ZERO_ADDRESS) {
    clauses.push(lang === "en" ? "requires oracle trigger" : "اوریکل ٹرگر درکار");
  }

  if (input.canSubDelegate) {
    clauses.push(lang === "en" ? "sub-delegation allowed" : "ذیلی تفویض کی اجازت");
  }

  const validUntil = Number(input.validUntil ?? 0);
  if (validUntil > 0) {
    const iso = new Date(validUntil * 1000).toISOString().replace(".000Z", "Z");
    clauses.push(lang === "en" ? `until ${iso}` : `${iso} تک مؤثر`);
  }

  if (lang === "ur") {
    const details = clauses.length > 0 ? ` (${clauses.join("؛ ")})` : "";
    return `${grantor} نے ${delegate} کو ${scope} کا اختیار دیا ہے${details}۔`;
  }

  const details = clauses.length > 0 ? ` (${clauses.join(", ")})` : "";
  return `${grantor} authorizes ${delegate} for ${scope}${details}.`;
}
