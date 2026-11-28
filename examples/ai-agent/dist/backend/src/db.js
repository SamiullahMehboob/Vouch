"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openDatabase = openDatabase;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
function openDatabase(dbPath) {
    const db = new better_sqlite3_1.default(dbPath);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    db.exec(`
    CREATE TABLE IF NOT EXISTS sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scopes_cache (
      scope_id TEXT PRIMARY KEY,
      owner TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      requires_limit INTEGER NOT NULL,
      one_time_use INTEGER NOT NULL,
      allow_sub_delegation INTEGER NOT NULL,
      active INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verified_orgs (
      address TEXT PRIMARY KEY,
      verified INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY,
      owner_address TEXT NOT NULL,
      title_en TEXT NOT NULL,
      title_ur TEXT,
      description_en TEXT NOT NULL,
      description_ur TEXT,
      category TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      config_json TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK(visibility IN ('private', 'submitted', 'public', 'rejected')),
      rejection_reason TEXT,
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_templates_visibility ON templates(visibility);
    CREATE INDEX IF NOT EXISTS idx_templates_owner ON templates(owner_address);

    CREATE TABLE IF NOT EXISTS delegations_cache (
      id INTEGER PRIMARY KEY,
      grantor TEXT NOT NULL,
      delegate TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      parent_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      valid_from INTEGER NOT NULL,
      valid_until INTEGER NOT NULL,
      max_uses INTEGER NOT NULL,
      uses_count INTEGER NOT NULL,
      limit_per_use TEXT NOT NULL,
      total_limit TEXT NOT NULL,
      used_total TEXT NOT NULL,
      details_hash TEXT NOT NULL,
      can_sub_delegate INTEGER NOT NULL,
      revoked INTEGER NOT NULL,
      co_signer_approved INTEGER NOT NULL,
      trigger_fired INTEGER NOT NULL,
      allowlist_root TEXT NOT NULL,
      co_signer TEXT NOT NULL,
      trigger_oracle TEXT NOT NULL,
      period_seconds INTEGER NOT NULL,
      period_limit TEXT NOT NULL,
      period_start INTEGER NOT NULL,
      used_in_period TEXT NOT NULL,
      allowed_days_mask INTEGER NOT NULL,
      start_minute INTEGER NOT NULL,
      end_minute INTEGER NOT NULL,
      utc_offset_minutes INTEGER NOT NULL,
      status INTEGER NOT NULL,
      witness_count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_delegations_grantor ON delegations_cache(grantor);
    CREATE INDEX IF NOT EXISTS idx_delegations_delegate ON delegations_cache(delegate);
    CREATE INDEX IF NOT EXISTS idx_delegations_status ON delegations_cache(status);

    CREATE TABLE IF NOT EXISTS delegation_secrets (
      delegation_id INTEGER PRIMARY KEY,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      auth_tag TEXT NOT NULL,
      details_hash TEXT NOT NULL,
      allowlist_root TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      block_number INTEGER NOT NULL,
      log_index INTEGER NOT NULL,
      tx_hash TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      event_name TEXT NOT NULL,
      delegation_id INTEGER,
      actor TEXT,
      subject TEXT,
      args_json TEXT NOT NULL,
      UNIQUE(tx_hash, log_index)
    );

    CREATE INDEX IF NOT EXISTS idx_events_delegation ON events(delegation_id);
    CREATE INDEX IF NOT EXISTS idx_events_name ON events(event_name);

    CREATE TABLE IF NOT EXISTS guardians (
      grantor TEXT PRIMARY KEY,
      guardian TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_guardians_guardian ON guardians(guardian);

    CREATE TABLE IF NOT EXISTS auth_nonces (
      address TEXT PRIMARY KEY,
      nonce TEXT NOT NULL,
      message TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS relay_usage (
      address TEXT NOT NULL,
      day_utc TEXT NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (address, day_utc)
    );

    CREATE TABLE IF NOT EXISTS challenges (
      challenge_id TEXT PRIMARY KEY,
      delegation_id INTEGER NOT NULL,
      nonce TEXT NOT NULL,
      verifier TEXT NOT NULL,
      scope_id TEXT NOT NULL,
      amount TEXT NOT NULL,
      ref_hash TEXT NOT NULL,
      verifier_label TEXT NOT NULL,
      location_hint TEXT,
      expires_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      signature TEXT,
      responded_at INTEGER,
      consumed_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      challenge_id TEXT NOT NULL,
      delegation_id INTEGER NOT NULL,
      tx_hash TEXT NOT NULL,
      usage_ref TEXT NOT NULL,
      amount TEXT NOT NULL,
      location_hint TEXT,
      location_label TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS identities (
      address TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      verified_by TEXT NOT NULL,
      level TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oracle_triggers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delegation_id INTEGER NOT NULL,
      event_name TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      triggered_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient TEXT NOT NULL,
      delegation_id INTEGER,
      event_type TEXT NOT NULL,
      title_en TEXT NOT NULL,
      message_en TEXT NOT NULL,
      message_ur TEXT NOT NULL,
      anomaly_id INTEGER,
      metadata_json TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient);

    CREATE TABLE IF NOT EXISTS anomalies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dedup_key TEXT UNIQUE NOT NULL,
      delegation_id INTEGER,
      rule_code TEXT NOT NULL,
      severity TEXT NOT NULL,
      message_en TEXT NOT NULL,
      message_ur TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_anomalies_delegation ON anomalies(delegation_id);
  `);
    return db;
}
