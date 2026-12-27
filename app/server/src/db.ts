import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema";

/**
 * Banco SQLite local (arquivo em data/crm.db por padrão).
 * Para usar outro arquivo ou um Turso/libSQL remoto, defina DATABASE_URL
 * (ex.: file:./data/outro.db ou libsql://... com DATABASE_AUTH_TOKEN).
 */
const url = process.env.DATABASE_URL ?? "file:./data/crm.db";
if (url.startsWith("file:")) {
  const path = url.slice("file:".length);
  if (path && path !== ":memory:") mkdirSync(dirname(path) || ".", { recursive: true });
}

export const client = createClient({
  url,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
});

export const db = drizzle(client, { schema });
export type Db = typeof db;

/** Cria as tabelas se ainda não existirem (mesmo DDL de drizzle/*.sql). */
export async function ensureSchema(): Promise<void> {
  await client.batch(
    [
      `CREATE TABLE IF NOT EXISTS leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch INTEGER NOT NULL DEFAULT 0,
        position INTEGER NOT NULL DEFAULT 0,
        name TEXT NOT NULL,
        segment TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        instagram TEXT NOT NULL DEFAULT '',
        followers INTEGER,
        ig_info TEXT NOT NULL DEFAULT '',
        decision_maker TEXT NOT NULL DEFAULT '',
        score INTEGER,
        score_dor INTEGER,
        score_dono INTEGER,
        score_sem_site INTEGER,
        score_capacidade INTEGER,
        score_volume INTEGER,
        no_website TEXT NOT NULL DEFAULT '',
        pain TEXT NOT NULL DEFAULT '',
        capacity TEXT NOT NULL DEFAULT '',
        channel TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL DEFAULT '',
        intent_type TEXT NOT NULL DEFAULT 'sem sinal',
        intent_strength INTEGER NOT NULL DEFAULT 0,
        intent_detected_at TEXT,
        intent_hook TEXT NOT NULL DEFAULT '',
        stage TEXT NOT NULL DEFAULT 'novo',
        notes TEXT NOT NULL DEFAULT '',
        next_step TEXT NOT NULL DEFAULT '',
        next_step_date TEXT,
        contacted_at TEXT,
        meeting_at TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS interactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL,
        kind TEXT NOT NULL DEFAULT 'nota',
        date TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS diagnoses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL UNIQUE,
        stage TEXT NOT NULL DEFAULT '',
        payload TEXT NOT NULL,
        generated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS comment_suggestions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER,
        username TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT 'nova_aquecimento',
        post_url TEXT NOT NULL UNIQUE,
        subject TEXT NOT NULL DEFAULT '',
        suggested_comment TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'aguardando_aprovacao',
        follow_first INTEGER NOT NULL DEFAULT 0,
        suggestion_date TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        approved_at INTEGER,
        published_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS comment_suggestions_status_date_idx
        ON comment_suggestions (status, suggestion_date)`,
      `CREATE TABLE IF NOT EXISTS presentations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL UNIQUE,
        stage TEXT NOT NULL DEFAULT '',
        payload TEXT NOT NULL,
        generated_at INTEGER NOT NULL
      )`,
    ],
    "write",
  );
  // Migração idempotente para bancos criados antes do sinal de intenção
  // (19/12/2026): adiciona as colunas que faltarem, sem tocar nos dados.
  const cols = await client.execute("PRAGMA table_info(leads)");
  const existing = new Set(cols.rows.map((r) => String(r.name)));
  const wanted: [string, string][] = [
    ["intent_type", "TEXT NOT NULL DEFAULT 'sem sinal'"],
    ["intent_strength", "INTEGER NOT NULL DEFAULT 0"],
    ["intent_detected_at", "TEXT"],
    ["intent_hook", "TEXT NOT NULL DEFAULT ''"],
  ];
  for (const [name, ddl] of wanted) {
    if (!existing.has(name)) {
      await client.execute(`ALTER TABLE leads ADD COLUMN ${name} ${ddl}`);
    }
  }
}
