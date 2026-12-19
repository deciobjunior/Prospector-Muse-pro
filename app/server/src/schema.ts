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
