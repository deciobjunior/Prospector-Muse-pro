ALTER TABLE leads ADD COLUMN intent_type TEXT NOT NULL DEFAULT 'sem sinal';
--> statement-breakpoint
ALTER TABLE leads ADD COLUMN intent_strength INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE leads ADD COLUMN intent_detected_at TEXT;
--> statement-breakpoint
ALTER TABLE leads ADD COLUMN intent_hook TEXT NOT NULL DEFAULT '';
