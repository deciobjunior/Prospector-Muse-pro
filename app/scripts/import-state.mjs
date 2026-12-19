#!/usr/bin/env node
// Importa um export de estado do CRM (formato do getState do Muse /
// desta app) para o banco SQLite local, preservando ids, etapas,
// interações, diagnósticos e apresentações.
//
// Uso:
//   node scripts/import-state.mjs <export.json> [--db <caminho.db>] [--force]
//   npm run import-state -- <export.json> --db data/crm.db
//
// Formato aceito: { "data": { leads, interactions, diagnoses,
// presentations } } ou o objeto interno direto. Payloads de
// diagnóstico/apresentação podem vir como objeto JSON ou string JSON.
//
// Segurança:
// - Se o banco destino já tiver dados, recusa importar. Use --force para
//   substituir TODO o conteúdo (apaga as 4 tabelas e importa de novo).
// - A importação inteira roda numa única transação (batch "write" do
//   libSQL): ou entra tudo, ou nada muda.
// - Valida ids duplicados, etapas conhecidas e referências leadId antes
//   de tocar no banco.
//
// Destino: --db, senão DATABASE_URL (só file:), senão data/crm.db.
import { createClient } from "@libsql/client";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const STAGES = new Set([
  "novo", "abordado", "respondeu", "qualificacao",
  "reuniao", "proposta", "fechado", "arquivado",
]);

function fail(msg) {
  console.error(`Erro: ${msg}`);
  process.exit(1);
}

// --- argumentos ---
const argv = process.argv.slice(2);
let inputPath = null;
let dbPath = null;
let force = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--force") force = true;
  else if (a === "--db") dbPath = argv[++i] ?? fail("--db precisa de um caminho.");
  else if (a.startsWith("--db=")) dbPath = a.slice("--db=".length);
  else if (a === "-h" || a === "--help") {
    console.log("Uso: node scripts/import-state.mjs <export.json> [--db <caminho.db>] [--force]");
    process.exit(0);
  } else if (!inputPath) inputPath = a;
  else fail(`Argumento inesperado: ${a}`);
}
if (!inputPath) fail("Informe o arquivo JSON de export. Ex.: node scripts/import-state.mjs export.json --db data/crm.db");

if (!dbPath) {
  const url = process.env.DATABASE_URL ?? "file:./data/crm.db";
  if (!url.startsWith("file:")) fail("Importação local só para DATABASE_URL em arquivo (file:...) ou --db.");
  dbPath = url.slice("file:".length);
}
dbPath = resolve(dbPath);

// --- lê e valida o export ---
let raw;
try {
  raw = JSON.parse(readFileSync(resolve(inputPath), "utf8"));
} catch (err) {
  fail(`Não consegui ler/parsear ${inputPath}: ${err.message}`);
}
const data = raw?.data ?? raw;
for (const key of ["leads", "interactions", "diagnoses", "presentations"]) {
  if (!Array.isArray(data?.[key])) fail(`Export inválido: "${key}" não é uma lista.`);
}
const { leads, interactions, diagnoses, presentations } = data;

const leadIds = new Set();
for (const l of leads) {
  if (!Number.isInteger(l.id)) fail(`Lead sem id inteiro: ${JSON.stringify(l.name ?? l)}`);
  if (leadIds.has(l.id)) fail(`Id de lead duplicado no export: ${l.id}`);
  leadIds.add(l.id);
  if (!l.name || typeof l.name !== "string") fail(`Lead ${l.id} sem nome.`);
  if (l.stage != null && !STAGES.has(l.stage)) fail(`Lead ${l.id} com etapa desconhecida: ${l.stage}`);
  if (l.intentStrength != null && (!Number.isInteger(l.intentStrength) || l.intentStrength < 0 || l.intentStrength > 3)) {
    fail(`Lead ${l.id} com intentStrength fora de 0-3: ${l.intentStrength}`);
  }
}
const interactionIds = new Set();
for (const it of interactions) {
  if (!Number.isInteger(it.id)) fail("Interação sem id inteiro.");
  if (interactionIds.has(it.id)) fail(`Id de interação duplicado no export: ${it.id}`);
  interactionIds.add(it.id);
  if (!leadIds.has(it.leadId)) fail(`Interação ${it.id} aponta para lead inexistente: ${it.leadId}`);
}
for (const [label, rows] of [["diagnóstico", diagnoses], ["apresentação", presentations]]) {
  const seen = new Set();
  for (const r of rows) {
    if (!leadIds.has(r.leadId)) fail(`${label} aponta para lead inexistente: ${r.leadId}`);
    if (seen.has(r.leadId)) fail(`Mais de um ${label} para o lead ${r.leadId}.`);
    seen.add(r.leadId);
    if (r.payload == null) fail(`${label} do lead ${r.leadId} sem payload.`);
    if (typeof r.payload === "string") {
      try { JSON.parse(r.payload); } catch { fail(`Payload do ${label} do lead ${r.leadId} não é JSON válido.`); }
    }
  }
}

// --- helpers de conversão ---
const now = Date.now();
const txt = (v, fallback = "") => (v == null ? fallback : String(v));
const txtOrNull = (v) => (v == null ? null : String(v));
const intOrNull = (v) => (v == null ? null : Math.trunc(Number(v)));
const intOr = (v, fallback) => (v == null ? fallback : Math.trunc(Number(v)));
const payloadText = (p) => (typeof p === "string" ? p : JSON.stringify(p));
const generatedMs = (v) => {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  const t = Date.parse(v ?? "");
  return Number.isNaN(t) ? now : t;
};

// --- abre o banco, garante schema (mesmo DDL de server/src/db.ts) ---
mkdirSync(dirname(dbPath), { recursive: true });
const client = createClient({ url: `file:${dbPath}` });

await client.batch(
  [
    `CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL, segment TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
      instagram TEXT NOT NULL DEFAULT '', followers INTEGER, ig_info TEXT NOT NULL DEFAULT '',
      decision_maker TEXT NOT NULL DEFAULT '', score INTEGER, score_dor INTEGER,
      score_dono INTEGER, score_sem_site INTEGER, score_capacidade INTEGER, score_volume INTEGER,
      no_website TEXT NOT NULL DEFAULT '', pain TEXT NOT NULL DEFAULT '',
      capacity TEXT NOT NULL DEFAULT '', channel TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
      intent_type TEXT NOT NULL DEFAULT 'sem sinal', intent_strength INTEGER NOT NULL DEFAULT 0,
      intent_detected_at TEXT, intent_hook TEXT NOT NULL DEFAULT '',
      stage TEXT NOT NULL DEFAULT 'novo', notes TEXT NOT NULL DEFAULT '',
      next_step TEXT NOT NULL DEFAULT '', next_step_date TEXT, contacted_at TEXT, meeting_at TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL,
      kind TEXT NOT NULL DEFAULT 'nota', date TEXT NOT NULL, text TEXT NOT NULL,
      created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS diagnoses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL UNIQUE,
      stage TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, generated_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS presentations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL UNIQUE,
      stage TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL, generated_at INTEGER NOT NULL)`,
  ],
  "write",
);
// Bancos antigos (pré-sinal de intenção): adiciona colunas que faltarem.
const cols = await client.execute("PRAGMA table_info(leads)");
const existing = new Set(cols.rows.map((r) => String(r.name)));
for (const [name, ddl] of [
  ["intent_type", "TEXT NOT NULL DEFAULT 'sem sinal'"],
  ["intent_strength", "INTEGER NOT NULL DEFAULT 0"],
  ["intent_detected_at", "TEXT"],
  ["intent_hook", "TEXT NOT NULL DEFAULT ''"],
]) {
  if (!existing.has(name)) await client.execute(`ALTER TABLE leads ADD COLUMN ${name} ${ddl}`);
}

// --- recusa sobrescrever banco populado sem --force ---
const counts = {};
for (const t of ["leads", "interactions", "diagnoses", "presentations"]) {
  const r = await client.execute(`SELECT COUNT(*) AS n FROM ${t}`);
  counts[t] = Number(r.rows[0].n);
}
const populated = Object.values(counts).some((n) => n > 0);
if (populated && !force) {
  client.close();
  fail(
    `Banco destino já tem dados (${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(", ")}) ` +
    `em ${dbPath}. Nada foi alterado. Use --force para substituir todo o conteúdo, ` +
    `ou aponte --db para um arquivo novo.`,
  );
}

// --- monta a transação ---
const stmts = [];
if (force && populated) {
  stmts.push(
    "DELETE FROM presentations",
    "DELETE FROM diagnoses",
    "DELETE FROM interactions",
    "DELETE FROM leads",
  );
}
for (const l of leads) {
  stmts.push({
    sql: `INSERT INTO leads (id, batch, position, name, segment, city, instagram, followers,
            ig_info, decision_maker, score, score_dor, score_dono, score_sem_site,
            score_capacidade, score_volume, no_website, pain, capacity, channel, whatsapp,
            message, intent_type, intent_strength, intent_detected_at, intent_hook, stage,
            notes, next_step, next_step_date, contacted_at, meeting_at, created_at, updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      l.id, intOr(l.batch, 0), intOr(l.position, 0), l.name, txt(l.segment), txt(l.city),
      txt(l.instagram), intOrNull(l.followers), txt(l.igInfo), txt(l.decisionMaker),
      intOrNull(l.score), intOrNull(l.scoreDor), intOrNull(l.scoreDono),
      intOrNull(l.scoreSemSite), intOrNull(l.scoreCapacidade), intOrNull(l.scoreVolume),
      txt(l.noWebsite), txt(l.pain), txt(l.capacity), txt(l.channel), txt(l.whatsapp),
      txt(l.message), txt(l.intentType, "sem sinal"), intOr(l.intentStrength, 0),
      txtOrNull(l.intentDetectedAt), txt(l.intentHook), txt(l.stage, "novo"), txt(l.notes),
      txt(l.nextStep), txtOrNull(l.nextStepDate), txtOrNull(l.contactedAt),
      txtOrNull(l.meetingAt), now, now,
    ],
  });
}
for (const it of interactions) {
  stmts.push({
    sql: "INSERT INTO interactions (id, lead_id, kind, date, text, created_at) VALUES (?,?,?,?,?,?)",
    args: [it.id, it.leadId, txt(it.kind, "nota"), txt(it.date), txt(it.text), now],
  });
}
for (const [table, rows] of [["diagnoses", diagnoses], ["presentations", presentations]]) {
  for (const r of rows) {
    // Export não traz id próprio: o autoincrement gera; lead_id é a chave.
    const args = [r.leadId, txt(r.stage), payloadText(r.payload), generatedMs(r.generatedAt)];
    if (Number.isInteger(r.id)) {
      stmts.push({
        sql: `INSERT INTO ${table} (id, lead_id, stage, payload, generated_at) VALUES (?,?,?,?,?)`,
        args: [r.id, ...args],
      });
    } else {
      stmts.push({
        sql: `INSERT INTO ${table} (lead_id, stage, payload, generated_at) VALUES (?,?,?,?)`,
        args,
      });
    }
  }
}

await client.batch(stmts, "write");

// --- confere o resultado ---
const after = {};
for (const t of ["leads", "interactions", "diagnoses", "presentations"]) {
  const r = await client.execute(`SELECT COUNT(*) AS n FROM ${t}`);
  after[t] = Number(r.rows[0].n);
}
const stageRows = await client.execute("SELECT stage, COUNT(*) AS n FROM leads GROUP BY stage ORDER BY stage");
client.close();

console.log(`Importação concluída em ${dbPath}${force && populated ? " (conteúdo anterior substituído)" : ""}.`);
console.log(`  leads=${after.leads} interactions=${after.interactions} diagnoses=${after.diagnoses} presentations=${after.presentations}`);
console.log(`  etapas: ${stageRows.rows.map((r) => `${r.stage}=${r.n}`).join(", ")}`);
