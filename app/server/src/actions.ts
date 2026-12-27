import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db";
import * as schema from "./schema";
import { SEED_LEADS } from "./seed-data";
import { buildDiagnosis, type DiagnosisPayload } from "./diagnosis";
import { buildPresentation, type PresentationPayload } from "./presentation";


/**
 * Define uma ação da API (equivalente standalone do defineAction do Muse):
 * descrição + schema zod da requisição/resposta + handler(db, args) tipado.
 * O servidor (server/src/index.ts) valida `request` com zod antes de chamar
 * o handler, via POST /api/actions { action, args }.
 */
function defineAction<Req extends z.ZodType, Res>(def: {
  description: string;
  request: Req;
  response: Res;
  handler: (db: Db, args: z.infer<Req>) => Promise<unknown>;
}) {
  return def;
}

const stageEnum = z.enum(schema.STAGES);

const leadSchema = z.object({
  id: z.number(),
  batch: z.number(),
  position: z.number(),
  name: z.string(),
  segment: z.string(),
  city: z.string(),
  instagram: z.string(),
  followers: z.number().nullable(),
  igInfo: z.string(),
  decisionMaker: z.string(),
  score: z.number().nullable(),
  scoreDor: z.number().nullable(),
  scoreDono: z.number().nullable(),
  scoreSemSite: z.number().nullable(),
  scoreCapacidade: z.number().nullable(),
  scoreVolume: z.number().nullable(),
  noWebsite: z.string(),
  pain: z.string(),
  capacity: z.string(),
  channel: z.string(),
  whatsapp: z.string(),
  message: z.string(),
  intentType: z.string(),
  intentStrength: z.number(),
  intentDetectedAt: z.string().nullable(),
  intentHook: z.string(),
  stage: stageEnum,
  notes: z.string(),
  nextStep: z.string(),
  nextStepDate: z.string().nullable(),
  contactedAt: z.string().nullable(),
  meetingAt: z.string().nullable(),
});

const interactionSchema = z.object({
  id: z.number(),
  leadId: z.number(),
  kind: z.string(),
  date: z.string(),
  text: z.string(),
});

const editableLead = {
  name: z.string().trim().min(1).max(160),
  segment: z.string().max(160),
  city: z.string().max(120),
  instagram: z.string().max(80),
  followers: z.number().int().min(0).max(100_000_000).nullable(),
  decisionMaker: z.string().max(300),
  score: z.number().int().min(0).max(10).nullable(),
  scoreDor: z.number().int().min(0).max(3).nullable(),
  scoreDono: z.number().int().min(0).max(2).nullable(),
  scoreSemSite: z.number().int().min(0).max(2).nullable(),
  scoreCapacidade: z.number().int().min(0).max(2).nullable(),
  scoreVolume: z.number().int().min(0).max(1).nullable(),
  noWebsite: z.string().max(2000),
  pain: z.string().max(2000),
  capacity: z.string().max(2000),
  channel: z.string().max(200),
  whatsapp: z.string().max(40),
  message: z.string().max(3000),
  intentType: z.string().trim().min(1).max(80),
  intentStrength: z.number().int().min(0).max(3),
  intentDetectedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  intentHook: z.string().max(1000),
  stage: stageEnum,
  notes: z.string().max(4000),
  nextStep: z.string().max(500),
  nextStepDate: z.string().max(30).nullable(),
  contactedAt: z.string().max(30).nullable(),
  meetingAt: z.string().max(30).nullable(),
  batch: z.number().int().min(0).max(99),
};

const diagnosisPayloadSchema = z.object({
  leadName: z.string(),
  segment: z.string(),
  city: z.string(),
  instagram: z.string(),
  stage: z.string(),
  verdict: z.string(),
  bigNumbers: z.array(z.object({ value: z.string(), label: z.string(), danger: z.boolean() })),
  evidence: z.object({
    pain: z.string(), noWebsite: z.string(), capacity: z.string(), reply: z.string(), replyDate: z.string(),
  }),
  funnel: z.array(z.object({ step: z.string(), detail: z.string(), status: z.enum(["ok", "alerta", "gargalo"]) })),
  impact: z.array(z.object({ title: z.string(), desc: z.string() })),
  solution: z.object({ offer: z.string(), tagline: z.string(), how: z.array(z.string()) }),
  nextStep: z.string(),
  meetingAt: z.string().nullable(),
  whatsapp: z.string(),
});

const diagnosisSchema = z.object({
  leadId: z.number(),
  stage: z.string(),
  generatedAt: z.string(),
  payload: diagnosisPayloadSchema,
});

const presentationPayloadSchema = z.object({
  leadName: z.string(),
  segment: z.string(),
  city: z.string(),
  instagram: z.string(),
  stage: z.string(),
  meetingAt: z.string().nullable(),
  nextStep: z.string(),
  slides: z.array(z.object({
    id: z.string(), kicker: z.string(), title: z.string(), lead: z.string(),
    bullets: z.array(z.string()),
    bigNumbers: z.array(z.object({ value: z.string(), label: z.string(), danger: z.boolean() })),
    cards: z.array(z.object({ title: z.string(), desc: z.string() })),
    notes: z.object({ say: z.string(), transition: z.string(), time: z.string() }),
  })),
  objections: z.array(z.object({ objection: z.string(), answer: z.string(), tip: z.string() })),
});

const presentationSchema = z.object({
  leadId: z.number(),
  stage: z.string(),
  generatedAt: z.string(),
  payload: presentationPayloadSchema,
});

/** Gera/atualiza e persiste o diagnóstico executivo de um lead a partir da ficha. */
async function upsertDiagnosis(db: Db, leadId: number): Promise<{ generatedAt: Date; payload: DiagnosisPayload }> {
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId));
  if (!lead) throw new Error("Lead não encontrado.");
  const interactions = await db
    .select()
    .from(schema.interactions)
    .where(eq(schema.interactions.leadId, leadId))
    .orderBy(asc(schema.interactions.date), asc(schema.interactions.id));
  const payload = buildDiagnosis(lead, interactions);
  const generatedAt = new Date();
  await db
    .insert(schema.diagnoses)
    .values({ leadId, stage: lead.stage, payload: JSON.stringify(payload), generatedAt })
    .onConflictDoUpdate({
      target: schema.diagnoses.leadId,
      set: { stage: lead.stage, payload: JSON.stringify(payload), generatedAt },
    });
  return { generatedAt, payload };
}

/** Gera/atualiza e persiste a apresentação do cliente (slides + notas do pitch + objeções). */
async function upsertPresentation(db: Db, leadId: number): Promise<{ generatedAt: Date; payload: PresentationPayload }> {
  const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, leadId));
  if (!lead) throw new Error("Lead não encontrado.");
  const interactions = await db
    .select()
    .from(schema.interactions)
    .where(eq(schema.interactions.leadId, leadId))
    .orderBy(asc(schema.interactions.date), asc(schema.interactions.id));
  const payload = buildPresentation(lead, interactions);
  const generatedAt = new Date();
  await db
    .insert(schema.presentations)
    .values({ leadId, stage: lead.stage, payload: JSON.stringify(payload), generatedAt })
    .onConflictDoUpdate({
      target: schema.presentations.leadId,
      set: { stage: lead.stage, payload: JSON.stringify(payload), generatedAt },
    });
  return { generatedAt, payload };
}

const INTENT_LABELS = ["sem sinal", "morno", "morno-alto", "quente"] as const;

/** Registra no histórico quando o sinal de intenção de um lead muda. */
async function logIntentChange(
  db: Db,
  leadId: number,
  before: { intentType: string; intentStrength: number },
  after: { intentType: string; intentStrength: number; intentDetectedAt: string | null },
) {
  if (before.intentType === after.intentType && before.intentStrength === after.intentStrength) return;
  const detected = after.intentDetectedAt ? ` (detectado em ${after.intentDetectedAt})` : "";
  await db.insert(schema.interactions).values({
    leadId,
    kind: "sinal",
    date: after.intentDetectedAt ?? new Date().toISOString().slice(0, 10),
    text: `Sinal de intenção: ${after.intentType} — força ${after.intentStrength} (${INTENT_LABELS[after.intentStrength] ?? ""})${detected}. Antes: ${before.intentType}, força ${before.intentStrength}.`,
  });
}


/* ---------------- Comentários estratégicos (aquecimento) ---------------- */

const commentStageEnum = z.enum(schema.COMMENT_STAGES);
const commentStatusEnum = z.enum(schema.COMMENT_STATUSES);

const commentSuggestionSchema = z.object({
  id: z.number(),
  leadId: z.number().nullable(),
  leadName: z.string().nullable(),
  username: z.string(),
  stage: commentStageEnum,
  postUrl: z.string(),
  subject: z.string(),
  suggestedComment: z.string(),
  status: commentStatusEnum,
  followFirst: z.boolean(),
  suggestionDate: z.string(),
  notes: z.string(),
  approvedAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type CommentRow = typeof schema.commentSuggestions.$inferSelect;

function serializeComment(row: CommentRow, leadName: string | null = null) {
  return {
    id: row.id,
    leadId: row.leadId,
    leadName,
    username: row.username,
    stage: row.stage,
    postUrl: row.postUrl,
    subject: row.subject,
    suggestedComment: row.suggestedComment,
    status: row.status,
    followFirst: row.followFirst,
    suggestionDate: row.suggestionDate,
    notes: row.notes,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Hoje em America/Sao_Paulo como YYYY-MM-DD. */
function todaySaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const usernameField = z
  .string()
  .trim()
  .transform((v) => v.replace(/^@/, "").toLowerCase())
  .pipe(z.string().regex(/^[a-z0-9._]{1,30}$/, "username inválido"));

const postUrlField = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && /(^|\.)instagram\.com$/.test(u.hostname);
    } catch {
      return false;
    }
  }, "postUrl deve ser uma URL https do Instagram");

export const actions = {
  getState: defineAction({
    description: "Retorna todos os leads e interações do CRM de prospecção.",
    request: z.object({}),
    response: z.object({
      leads: z.array(leadSchema),
      interactions: z.array(interactionSchema),
      diagnoses: z.array(diagnosisSchema),
      presentations: z.array(presentationSchema),
    }),
    async handler(db) {
          const leads = await db
        .select()
        .from(schema.leads)
        .orderBy(asc(schema.leads.batch), asc(schema.leads.position), asc(schema.leads.id));
      const interactions = await db
        .select()
        .from(schema.interactions)
        .orderBy(asc(schema.interactions.date), asc(schema.interactions.id));
      const diagnoses = await db.select().from(schema.diagnoses);
      const presentations = await db.select().from(schema.presentations);
      return {
        leads: leads.map(({ createdAt: _c, updatedAt: _u, igInfo, ...rest }) => ({ ...rest, igInfo })),
        interactions: interactions.map(({ createdAt: _c, ...rest }) => rest),
        diagnoses: diagnoses.map((d) => ({
          leadId: d.leadId,
          stage: d.stage,
          generatedAt: d.generatedAt.toISOString(),
          payload: JSON.parse(d.payload) as DiagnosisPayload,
        })),
        presentations: presentations.map((d) => ({
          leadId: d.leadId,
          stage: d.stage,
          generatedAt: d.generatedAt.toISOString(),
          payload: JSON.parse(d.payload) as PresentationPayload,
        })),
      };
    },
  }),

  seedInitial: defineAction({
    description:
      "Popula o CRM com os leads reais das três levas e reservas (somente se ainda estiver vazio; nunca sobrescreve edições).",
    request: z.object({}),
    response: z.object({ seeded: z.number() }),
    async handler(db) {
          const existing = await db.select({ id: schema.leads.id }).from(schema.leads).limit(1);
      if (existing.length > 0) return { seeded: 0 };
      let count = 0;
      for (const seed of SEED_LEADS) {
        const { interactions, ...lead } = seed;
        const [inserted] = await db
          .insert(schema.leads)
          .values({ ...lead, stage: lead.stage as schema.Stage })
          .returning({ id: schema.leads.id });
        if (!inserted) continue;
        count += 1;
        for (const it of interactions) {
          await db.insert(schema.interactions).values({ leadId: inserted.id, ...it });
        }
      }
      return { seeded: count };
    },
  }),

  createLead: defineAction({
    description: "Cadastra um novo lead no CRM.",
    request: z.object(editableLead),
    response: z.object({ id: z.number() }),
    async handler(db, args) {
          const [inserted] = await db
        .insert(schema.leads)
        .values({ ...args, position: 999 })
        .returning({ id: schema.leads.id });
      if (!inserted) throw new Error("Não foi possível cadastrar o lead.");
      return { id: inserted.id };
    },
  }),

  updateLead: defineAction({
    description: "Atualiza os campos de um lead (etapa, diagnóstico, notas, próximos passos).",
    request: z.object({ id: z.number().int().positive(), ...editableLead }),
    response: z.object({ ok: z.boolean() }),
    async handler(db, args) {
          const { id, ...fields } = args;
      const [before] = await db
        .select({ stage: schema.leads.stage, name: schema.leads.name, intentType: schema.leads.intentType, intentStrength: schema.leads.intentStrength })
        .from(schema.leads)
        .where(eq(schema.leads.id, id));
      await db
        .update(schema.leads)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(schema.leads.id, id));
      if (before) await logIntentChange(db, id, before, fields);
      if (before && before.stage !== fields.stage) {
        await db.insert(schema.interactions).values({
          leadId: id,
          kind: "etapa",
          date: new Date().toISOString().slice(0, 10),
          text: `Etapa alterada: ${before.stage} → ${fields.stage}.`,
        });
        if (fields.stage === "reuniao") { await upsertDiagnosis(db, id); await upsertPresentation(db, id); }
      }
      return { ok: true };
    },
  }),

  setStage: defineAction({
    description: "Move um lead para outra etapa do funil e registra no histórico.",
    request: z.object({ id: z.number().int().positive(), stage: stageEnum }),
    response: z.object({ ok: z.boolean() }),
    async handler(db, args) {
          const [before] = await db
        .select({ stage: schema.leads.stage })
        .from(schema.leads)
        .where(eq(schema.leads.id, args.id));
      if (!before) throw new Error("Lead não encontrado.");
      if (before.stage !== args.stage) {
        await db
          .update(schema.leads)
          .set({ stage: args.stage, updatedAt: new Date() })
          .where(eq(schema.leads.id, args.id));
        await db.insert(schema.interactions).values({
          leadId: args.id,
          kind: "etapa",
          date: new Date().toISOString().slice(0, 10),
          text: `Etapa alterada: ${before.stage} → ${args.stage}.`,
        });
        if (args.stage === "reuniao") { await upsertDiagnosis(db, args.id); await upsertPresentation(db, args.id); }
      }
      return { ok: true };
    },
  }),

  addInteraction: defineAction({
    description: "Registra uma interação (envio, resposta, conferência, reunião, nota) no histórico do lead.",
    request: z.object({
      leadId: z.number().int().positive(),
      kind: z.enum(["envio", "resposta", "conferencia", "followup", "reuniao", "nota"]),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      text: z.string().trim().min(1).max(3000),
    }),
    response: z.object({ id: z.number() }),
    async handler(db, args) {
          const [inserted] = await db
        .insert(schema.interactions)
        .values(args)
        .returning({ id: schema.interactions.id });
      if (!inserted) throw new Error("Não foi possível registrar a interação.");
      return { id: inserted.id };
    },
  }),

  deleteInteraction: defineAction({
    description: "Remove um registro do histórico de interações.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(db, args) {
          await db.delete(schema.interactions).where(eq(schema.interactions.id, args.id));
      return { ok: true };
    },
  }),

  deleteLead: defineAction({
    description: "Remove um lead e todo o seu histórico do CRM.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(db, args) {
          await db.delete(schema.interactions).where(eq(schema.interactions.leadId, args.id));
      await db.delete(schema.diagnoses).where(eq(schema.diagnoses.leadId, args.id));
      await db.delete(schema.presentations).where(eq(schema.presentations.leadId, args.id));
      await db.delete(schema.leads).where(eq(schema.leads.id, args.id));
      return { ok: true };
    },
  }),
  updateIntentSignal: defineAction({
    description:
      "Atualiza o sinal de intenção de um lead (tipo, força 0–3, data detectada e gancho sugerido) e registra a mudança no histórico; aceita leadId ou instagram. Use na rotina de monitoramento quando um sinal público for detectado (inauguração, contratação, agenda cheia, dor postada, link quebrado, campanha etc.).",
    request: z.object({
      leadId: z.number().int().positive().optional(),
      instagram: z.string().max(80).optional(),
      intentType: z.string().trim().min(1).max(80),
      intentStrength: z.number().int().min(0).max(3),
      intentDetectedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      intentHook: z.string().max(1000).optional(),
    }),
    response: z.object({
      leadId: z.number(),
      intentType: z.string(),
      intentStrength: z.number(),
      intentDetectedAt: z.string().nullable(),
      intentHook: z.string(),
    }),
    async handler(db, args) {
      let leadId = args.leadId;
      if (!leadId && args.instagram) {
        const handle = args.instagram.startsWith("@") ? args.instagram : `@${args.instagram}`;
        const [found] = await db
          .select({ id: schema.leads.id })
          .from(schema.leads)
          .where(eq(schema.leads.instagram, handle));
        leadId = found?.id;
      }
      if (!leadId) throw new Error("Informe leadId ou instagram de um lead existente.");
      const [before] = await db
        .select({ intentType: schema.leads.intentType, intentStrength: schema.leads.intentStrength, intentDetectedAt: schema.leads.intentDetectedAt, intentHook: schema.leads.intentHook })
        .from(schema.leads)
        .where(eq(schema.leads.id, leadId));
      if (!before) throw new Error("Lead não encontrado.");
      const after = {
        intentType: args.intentType,
        intentStrength: args.intentStrength,
        intentDetectedAt: args.intentDetectedAt === undefined ? before.intentDetectedAt : args.intentDetectedAt,
        intentHook: args.intentHook === undefined ? before.intentHook : args.intentHook,
      };
      await db
        .update(schema.leads)
        .set({ ...after, updatedAt: new Date() })
        .where(eq(schema.leads.id, leadId));
      await logIntentChange(db, leadId, before, after);
      return { leadId, ...after };
    },
  }),
  generateDiagnosis: defineAction({
    description:
      "Gera ou atualiza o diagnóstico executivo de um lead (big numbers, evidência, impacto, solução, próximo passo) a partir da ficha e persiste o resultado; aceita leadId ou instagram. Use quando um lead responder/aceitar reunião para deixar o diagnóstico pronto para a reunião.",
    request: z.object({
      leadId: z.number().int().positive().optional(),
      instagram: z.string().max(80).optional(),
    }),
    response: z.object({ leadId: z.number(), generatedAt: z.string(), diagnosis: diagnosisPayloadSchema }),
    async handler(db, args) {
          let leadId = args.leadId;
      if (!leadId && args.instagram) {
        const handle = args.instagram.startsWith("@") ? args.instagram : `@${args.instagram}`;
        const [found] = await db
          .select({ id: schema.leads.id })
          .from(schema.leads)
          .where(eq(schema.leads.instagram, handle));
        leadId = found?.id;
      }
      if (!leadId) throw new Error("Informe leadId ou instagram de um lead existente.");
      const { generatedAt, payload } = await upsertDiagnosis(db, leadId);
      return { leadId, generatedAt: generatedAt.toISOString(), diagnosis: payload };
    },
  }),
  generatePresentation: defineAction({
    description:
      "Gera ou atualiza a apresentação executiva do cliente (8 slides para o decisor + notas do apresentador + quebra de objeções) a partir da ficha e persiste o resultado; aceita leadId ou instagram. Use quando um lead aceitar reunião para deixar o pitch pronto.",
    request: z.object({
      leadId: z.number().int().positive().optional(),
      instagram: z.string().max(80).optional(),
    }),
    response: z.object({ leadId: z.number(), generatedAt: z.string(), presentation: presentationPayloadSchema }),
    async handler(db, args) {
          let leadId = args.leadId;
      if (!leadId && args.instagram) {
        const handle = args.instagram.startsWith("@") ? args.instagram : `@${args.instagram}`;
        const [found] = await db
          .select({ id: schema.leads.id })
          .from(schema.leads)
          .where(eq(schema.leads.instagram, handle));
        leadId = found?.id;
      }
      if (!leadId) throw new Error("Informe leadId ou instagram de um lead existente.");
      const { generatedAt, payload } = await upsertPresentation(db, leadId);
      return { leadId, generatedAt: generatedAt.toISOString(), presentation: payload };
    },
  }),
  listCommentSuggestions: defineAction({
    description:
      "Lista sugestões de comentários estratégicos (aquecimento em posts de leads/parceiros), mais recentes primeiro. Filtros opcionais: status, date (YYYY-MM-DD da sugestão), username e limit (padrão 100).",
    request: z.object({
      status: commentStatusEnum.optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      username: usernameField.optional(),
      limit: z.number().int().min(1).max(500).optional(),
    }),
    response: z.object({ suggestions: z.array(commentSuggestionSchema) }),
    async handler(db, args) {
      const conds = [];
      if (args.status) conds.push(eq(schema.commentSuggestions.status, args.status));
      if (args.date) conds.push(eq(schema.commentSuggestions.suggestionDate, args.date));
      if (args.username) conds.push(eq(schema.commentSuggestions.username, args.username));
      const rows = await db
        .select()
        .from(schema.commentSuggestions)
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(schema.commentSuggestions.suggestionDate), desc(schema.commentSuggestions.id))
        .limit(args.limit ?? 100);
      const leadIds = [...new Set(rows.map((r) => r.leadId).filter((v): v is number => v != null))];
      const names = new Map<number, string>();
      for (const id of leadIds) {
        const [lead] = await db
          .select({ name: schema.leads.name })
          .from(schema.leads)
          .where(eq(schema.leads.id, id));
        if (lead) names.set(id, lead.name);
      }
      return {
        suggestions: rows.map((r) => serializeComment(r, r.leadId != null ? names.get(r.leadId) ?? null : null)),
      };
    },
  }),

  createCommentSuggestion: defineAction({
    description:
      "Cria uma sugestão de comentário estratégico aguardando aprovação (rotina diária de comentários). postUrl é único: repetir o mesmo post retorna erro de duplicação sem criar registro. Se leadId não vier, tenta vincular pelo username (@handle no CRM).",
    request: z.object({
      leadId: z.number().int().positive().nullable().optional(),
      username: usernameField,
      stage: commentStageEnum,
      postUrl: postUrlField,
      subject: z.string().trim().max(300).optional(),
      suggestedComment: z.string().trim().min(1).max(1000),
      followFirst: z.boolean().optional(),
      suggestionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      notes: z.string().max(1000).optional(),
    }),
    response: z.object({ id: z.number(), suggestion: commentSuggestionSchema }),
    async handler(db, args) {
      const postUrl = args.postUrl.replace(/\/+$/, "");
      const [dup] = await db
        .select({ id: schema.commentSuggestions.id, status: schema.commentSuggestions.status })
        .from(schema.commentSuggestions)
        .where(eq(schema.commentSuggestions.postUrl, postUrl));
      if (dup) {
        throw new Error(
          `Post já sugerido antes (sugestão ${dup.id}, status ${dup.status}). Não duplicado.`,
        );
      }
      let leadId = args.leadId ?? null;
      let leadName: string | null = null;
      if (leadId != null) {
        const [lead] = await db
          .select({ name: schema.leads.name })
          .from(schema.leads)
          .where(eq(schema.leads.id, leadId));
        if (!lead) throw new Error("Lead não encontrado para o leadId informado.");
        leadName = lead.name;
      } else {
        const [found] = await db
          .select({ id: schema.leads.id, name: schema.leads.name })
          .from(schema.leads)
          .where(eq(schema.leads.instagram, `@${args.username}`));
        if (found) {
          leadId = found.id;
          leadName = found.name;
        }
      }
      try {
        const [inserted] = await db
          .insert(schema.commentSuggestions)
          .values({
            leadId,
            username: args.username,
            stage: args.stage,
            postUrl,
            subject: args.subject ?? "",
            suggestedComment: args.suggestedComment,
            status: "aguardando_aprovacao",
            followFirst: args.followFirst ?? false,
            suggestionDate: args.suggestionDate ?? todaySaoPaulo(),
            notes: args.notes ?? "",
          })
          .returning();
        if (!inserted) throw new Error("Não foi possível criar a sugestão.");
        return { id: inserted.id, suggestion: serializeComment(inserted, leadName) };
      } catch (err) {
        if (err instanceof Error && /UNIQUE|unique/i.test(err.message)) {
          throw new Error("Post já sugerido antes. Não duplicado.");
        }
        throw err;
      }
    },
  }),

  updateCommentSuggestion: defineAction({
    description:
      "Atualiza uma sugestão de comentário: status (aprovar, recusar, marcar publicado, voltar para aguardando), texto do comentário, observações e selo seguir-primeiro. Aprovar grava approvedAt; publicar grava publishedAt (e approvedAt se faltar).",
    request: z.object({
      id: z.number().int().positive(),
      status: commentStatusEnum.optional(),
      suggestedComment: z.string().trim().min(1).max(1000).optional(),
      notes: z.string().max(1000).optional(),
      followFirst: z.boolean().optional(),
    }),
    response: z.object({ ok: z.boolean(), suggestion: commentSuggestionSchema }),
    async handler(db, args) {
      const [before] = await db
        .select()
        .from(schema.commentSuggestions)
        .where(eq(schema.commentSuggestions.id, args.id));
      if (!before) throw new Error("Sugestão não encontrada.");
      const now = new Date();
      const set: Partial<CommentRow> = { updatedAt: now };
      if (args.suggestedComment !== undefined) set.suggestedComment = args.suggestedComment;
      if (args.notes !== undefined) set.notes = args.notes;
      if (args.followFirst !== undefined) set.followFirst = args.followFirst;
      if (args.status !== undefined) {
        set.status = args.status;
        if (args.status === "aprovado" && !before.approvedAt) set.approvedAt = now;
        if (args.status === "publicado") {
          set.publishedAt = before.publishedAt ?? now;
          if (!before.approvedAt) set.approvedAt = now;
        }
      }
      const [updated] = await db
        .update(schema.commentSuggestions)
        .set(set)
        .where(eq(schema.commentSuggestions.id, args.id))
        .returning();
      if (!updated) throw new Error("Não foi possível atualizar a sugestão.");
      let leadName: string | null = null;
      if (updated.leadId != null) {
        const [lead] = await db
          .select({ name: schema.leads.name })
          .from(schema.leads)
          .where(eq(schema.leads.id, updated.leadId));
        leadName = lead?.name ?? null;
      }
      return { ok: true, suggestion: serializeComment(updated, leadName) };
    },
  }),

  commentSuggestionsSummary: defineAction({
    description:
      "Resumo das sugestões de comentários de um dia (padrão: hoje em America/Sao_Paulo): contagens por status no dia e total aguardando aprovação (todos os dias).",
    request: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    response: z.object({
      date: z.string(),
      total: z.number(),
      aguardando_aprovacao: z.number(),
      aprovado: z.number(),
      publicado: z.number(),
      recusado: z.number(),
      pendentesTotal: z.number(),
    }),
    async handler(db, args) {
      const date = args.date ?? todaySaoPaulo();
      const rows = await db
        .select({ status: schema.commentSuggestions.status })
        .from(schema.commentSuggestions)
        .where(eq(schema.commentSuggestions.suggestionDate, date));
      const pending = await db
        .select({ id: schema.commentSuggestions.id })
        .from(schema.commentSuggestions)
        .where(eq(schema.commentSuggestions.status, "aguardando_aprovacao"));
      const count = (st: string) => rows.filter((r) => r.status === st).length;
      return {
        date,
        total: rows.length,
        aguardando_aprovacao: count("aguardando_aprovacao"),
        aprovado: count("aprovado"),
        publicado: count("publicado"),
        recusado: count("recusado"),
        pendentesTotal: pending.length,
      };
    },
  }),
};

export type ActionName = keyof typeof actions;
