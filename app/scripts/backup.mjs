#!/usr/bin/env node
// Backup consistente do SQLite do CRM (VACUUM INTO — seguro mesmo com o
// servidor rodando). Uso:
//   npm run backup                 # grava em backups/crm-AAAAMMDD-HHMMSS.db
//   node scripts/backup.mjs /caminho/do/backup.db
// Respeita DATABASE_URL (padrão file:./data/crm.db). Só faz sentido para
// banco em arquivo local; para Turso remoto use o backup do provedor.
import { createClient } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const url = process.env.DATABASE_URL ?? "file:./data/crm.db";
if (!url.startsWith("file:")) {
  console.error("Backup local só para DATABASE_URL em arquivo (file:...).");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const dest = resolve(process.argv[2] ?? `backups/crm-${stamp}.db`);
mkdirSync(dirname(dest), { recursive: true });

const client = createClient({ url });
await client.execute(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
client.close();
console.log(`Backup gravado em ${dest}`);
