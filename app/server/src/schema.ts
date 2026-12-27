import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const STAGES = [
  "novo",
  "abordado",
  "respondeu",
  "qualificacao",
  "reuniao",
  "proposta",
  "fechado",
  "arquivado",
] as const;
export type Stage = (typeof STAGES)[number];

export const leads = sqliteTable("leads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  batch: integer("batch").notNull().default(0), // 1,2,3 = levas; 0 = reserva/manual
  position: integer("position").notNull().default(0),
  name: text("name").notNull(),
  segment: text("segment").notNull().default(""),
  city: text("city").notNull().default(""),
  instagram: text("instagram").notNull().default(""),
  followers: integer("followers"),
  igInfo: text("ig_info").notNull().default(""),
  decisionMaker: text("decision_maker").notNull().default(""),
  score: integer("score"),
  scoreDor: integer("score_dor"),
  scoreDono: integer("score_dono"),
  scoreSemSite: integer("score_sem_site"),
  scoreCapacidade: integer("score_capacidade"),
  scoreVolume: integer("score_volume"),
  noWebsite: text("no_website").notNull().default(""),
  pain: text("pain").notNull().default(""),
  capacity: text("capacity").notNull().default(""),
  channel: text("channel").notNull().default(""),
  whatsapp: text("whatsapp").notNull().default(""),
  message: text("message").notNull().default(""),
  intentType: text("intent_type").notNull().default("sem sinal"), // inauguração | contratação | agenda/lista de espera | dor postada | link quebrado | campanha | review de agendamento | palavra-chave comentada | crescimento | mentoria | sem sinal
  intentStrength: integer("intent_strength").notNull().default(0), // 0 sem sinal · 1 morno · 2 morno-alto · 3 quente
  intentDetectedAt: text("intent_detected_at"),
  intentHook: text("intent_hook").notNull().default(""),
  stage: text("stage", { enum: STAGES }).notNull().default("novo"),
  notes: text("notes").notNull().default(""),
  nextStep: text("next_step").notNull().default(""),
  nextStepDate: text("next_step_date"),
  contactedAt: text("contacted_at"),
  meetingAt: text("meeting_at"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const interactions = sqliteTable("interactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  leadId: integer("lead_id").notNull(),
  kind: text("kind").notNull().default("nota"), // envio | resposta | conferencia | followup | reuniao | nota | etapa
  date: text("date").notNull(),
  text: text("text").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const diagnoses = sqliteTable("diagnoses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  leadId: integer("lead_id").notNull().unique(),
  stage: text("stage").notNull().default(""),
  payload: text("payload").notNull(),
  generatedAt: integer("generated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const presentations = sqliteTable("presentations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  leadId: integer("lead_id").notNull().unique(),
  stage: text("stage").notNull().default(""),
  payload: text("payload").notNull(),
  generatedAt: integer("generated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const COMMENT_STAGES = [
  "nova_aquecimento",
  "abordada_followup",
  "respondeu",
  "parceiro",
] as const;
export type CommentStage = (typeof COMMENT_STAGES)[number];

export const COMMENT_STATUSES = [
  "aguardando_aprovacao",
  "aprovado",
  "publicado",
  "recusado",
] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

/** Sugestões diárias de comentários estratégicos em posts de leads/parceiros
 *  (plano de aquecimento de 27/12/2026). Nada é publicado sem aprovação. */
export const commentSuggestions = sqliteTable("comment_suggestions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  leadId: integer("lead_id"), // FK lógica para leads.id; null = parceiro/fora do CRM
  username: text("username").notNull(), // sem @
  stage: text("stage", { enum: COMMENT_STAGES }).notNull().default("nova_aquecimento"),
  postUrl: text("post_url").notNull().unique(), // nunca sugerir o mesmo post 2x
  subject: text("subject").notNull().default(""), // assunto/resumo do post em 1 linha
  suggestedComment: text("suggested_comment").notNull(),
  status: text("status", { enum: COMMENT_STATUSES }).notNull().default("aguardando_aprovacao"),
  followFirst: integer("follow_first", { mode: "boolean" }).notNull().default(false),
  suggestionDate: text("suggestion_date").notNull(), // YYYY-MM-DD (America/Sao_Paulo)
  notes: text("notes").notNull().default(""),
  approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
