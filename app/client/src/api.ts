// Cliente RPC standalone: POST /api/actions { action, args }.
// Substitui o createActionClient do SDK do Muse mantendo a mesma
// interface (api.getState({}), api.createLead({...}), ...).
import type { DiagnosisPayload } from "../../server/src/diagnosis";
import type { PresentationPayload } from "../../server/src/presentation";

export type Stage =
  | "novo" | "abordado" | "respondeu" | "qualificacao"
  | "reuniao" | "proposta" | "fechado" | "arquivado";

export interface Lead {
  id: number;
  batch: number;
  position: number;
  name: string;
  segment: string;
  city: string;
  instagram: string;
  followers: number | null;
  igInfo: string;
  decisionMaker: string;
  score: number | null;
  scoreDor: number | null;
  scoreDono: number | null;
  scoreSemSite: number | null;
  scoreCapacidade: number | null;
  scoreVolume: number | null;
  noWebsite: string;
  pain: string;
  capacity: string;
  channel: string;
  whatsapp: string;
  message: string;
  intentType: string;
  intentStrength: number;
  intentDetectedAt: string | null;
  intentHook: string;
  stage: Stage;
  notes: string;
  nextStep: string;
  nextStepDate: string | null;
  contactedAt: string | null;
  meetingAt: string | null;
}

export interface Interaction {
  id: number;
  leadId: number;
  kind: string;
  date: string;
  text: string;
}


export type CommentStage =
  | "nova_aquecimento" | "abordada_followup" | "respondeu" | "parceiro";
export type CommentStatus =
  | "aguardando_aprovacao" | "aprovado" | "publicado" | "recusado";

export interface CommentSuggestion {
  id: number;
  leadId: number | null;
  leadName: string | null;
  username: string;
  stage: CommentStage;
  postUrl: string;
  subject: string;
  suggestedComment: string;
  status: CommentStatus;
  followFirst: boolean;
  suggestionDate: string;
  notes: string;
  approvedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommentSummary {
  date: string;
  total: number;
  aguardando_aprovacao: number;
  aprovado: number;
  publicado: number;
  recusado: number;
  pendentesTotal: number;
}

export interface CrmState {
  leads: Lead[];
  interactions: Interaction[];
  diagnoses: { leadId: number; stage: string; generatedAt: string; payload: DiagnosisPayload }[];
  presentations: { leadId: number; stage: string; generatedAt: string; payload: PresentationPayload }[];
}

/** Campos editáveis de um lead (mesmos limites do zod no servidor). */
export type EditableLead = Omit<Lead, "id" | "position" | "igInfo">;

async function call<T>(action: string, args: unknown): Promise<T> {
  const res = await fetch("/api/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error ?? `Erro ${res.status} ao chamar ${action}.`);
  return data;
}

export interface AuthStatus {
  authenticated: boolean;
  authRequired: boolean;
  devOpenAccess: boolean;
}

async function authCall(path: string, body?: unknown): Promise<Response> {
  return fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const auth = {
  status: async (): Promise<AuthStatus> => {
    const res = await authCall("/api/auth/status");
    if (!res.ok) throw new Error("Não foi possível verificar a sessão.");
    return (await res.json()) as AuthStatus;
  },
  login: async (password: string): Promise<void> => {
    const res = await authCall("/api/auth/login", { password });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? "Não foi possível entrar.");
    }
  },
  logout: async (): Promise<void> => {
    await authCall("/api/auth/logout", {});
  },
};

export const api = {
  getState: (args: Record<string, never>) => call<CrmState>("getState", args),
  seedInitial: (args: Record<string, never>) => call<{ seeded: number }>("seedInitial", args),
  createLead: (args: EditableLead) => call<{ id: number }>("createLead", args),
  updateLead: (args: EditableLead & { id: number }) => call<{ ok: boolean }>("updateLead", args),
  setStage: (args: { id: number; stage: Stage }) => call<{ ok: boolean }>("setStage", args),
  addInteraction: (args: {
    leadId: number;
    kind: "envio" | "resposta" | "conferencia" | "followup" | "reuniao" | "nota";
    date: string;
    text: string;
  }) => call<{ id: number }>("addInteraction", args),
  deleteInteraction: (args: { id: number }) => call<{ ok: boolean }>("deleteInteraction", args),
  deleteLead: (args: { id: number }) => call<{ ok: boolean }>("deleteLead", args),
  updateIntentSignal: (args: {
    leadId?: number;
    instagram?: string;
    intentType: string;
    intentStrength: number;
    intentDetectedAt?: string | null;
    intentHook?: string;
  }) =>
    call<{
      leadId: number;
      intentType: string;
      intentStrength: number;
      intentDetectedAt: string | null;
      intentHook: string;
    }>("updateIntentSignal", args),
  generateDiagnosis: (args: { leadId?: number; instagram?: string }) =>
    call<{ leadId: number; generatedAt: string; diagnosis: DiagnosisPayload }>("generateDiagnosis", args),
  generatePresentation: (args: { leadId?: number; instagram?: string }) =>
    call<{ leadId: number; generatedAt: string; presentation: PresentationPayload }>(
      "generatePresentation",
      args,
    ),
  listCommentSuggestions: (args: {
    status?: CommentStatus;
    date?: string;
    username?: string;
    limit?: number;
  }) => call<{ suggestions: CommentSuggestion[] }>("listCommentSuggestions", args),
  createCommentSuggestion: (args: {
    leadId?: number | null;
    username: string;
    stage: CommentStage;
    postUrl: string;
    subject?: string;
    suggestedComment: string;
    followFirst?: boolean;
    suggestionDate?: string;
    notes?: string;
  }) => call<{ id: number; suggestion: CommentSuggestion }>("createCommentSuggestion", args),
  updateCommentSuggestion: (args: {
    id: number;
    status?: CommentStatus;
    suggestedComment?: string;
    notes?: string;
    followFirst?: boolean;
  }) => call<{ ok: boolean; suggestion: CommentSuggestion }>("updateCommentSuggestion", args),
  commentSuggestionsSummary: (args: { date?: string }) =>
    call<CommentSummary>("commentSuggestionsSummary", args),
};

export type ApiResponse<T, K extends keyof T> =
  T[K] extends (...args: never[]) => Promise<infer R> ? R : never;
