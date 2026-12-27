-- Comentários estratégicos em leads (plano de aquecimento, 27/12/2026).
-- Idempotente e aditiva: cria a tabela se não existir, sem tocar nos dados.
-- O servidor também cria via ensureSchema() na inicialização (server/src/db.ts).
CREATE TABLE IF NOT EXISTS comment_suggestions (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS comment_suggestions_status_date_idx
  ON comment_suggestions (status, suggestion_date);
