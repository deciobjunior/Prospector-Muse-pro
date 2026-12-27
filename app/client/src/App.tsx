import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, auth, type ApiResponse } from "./api";
import { Diagnostico } from "./Diagnostico";
import { Apresentacao } from "./Apresentacao";
import { Comentarios } from "./Comentarios";
// Limites dos inputs espelhando a validação zod do servidor (server/src/actions.ts).
const FIELDS = {
  addInteraction: { text: { maxLength: 3000, required: true } },
  createLead: {
    name: { maxLength: 160, required: true },
    segment: { maxLength: 160 },
    city: { maxLength: 120 },
    instagram: { maxLength: 80 },
    followers: { type: "number", min: 0, max: 100_000_000 },
    decisionMaker: { maxLength: 300 },
    whatsapp: { maxLength: 40 },
    channel: { maxLength: 200 },
    score: { type: "number", min: 0, max: 10 },
    scoreDor: { type: "number", min: 0, max: 3 },
    scoreDono: { type: "number", min: 0, max: 2 },
    scoreSemSite: { type: "number", min: 0, max: 2 },
    scoreCapacidade: { type: "number", min: 0, max: 2 },
    scoreVolume: { type: "number", min: 0, max: 1 },
    intentType: { maxLength: 80 },
    intentHook: { maxLength: 1000 },
    pain: { maxLength: 2000 },
    noWebsite: { maxLength: 2000 },
    capacity: { maxLength: 2000 },
    message: { maxLength: 3000 },
    nextStep: { maxLength: 500 },
    notes: { maxLength: 4000 },
  },
} as const;

type State = ApiResponse<typeof api, "getState">;
type Lead = State["leads"][number];
type Interaction = State["interactions"][number];
type Stage = Lead["stage"];

const STAGES: { key: Stage; label: string; color: string }[] = [
  { key: "novo", label: "Novo", color: "#64748b" },
  { key: "abordado", label: "Abordado", color: "#2563eb" },
  { key: "respondeu", label: "Respondeu", color: "#65a30d" },
  { key: "qualificacao", label: "Qualificação", color: "#0d9488" },
  { key: "reuniao", label: "Reunião marcada", color: "#7c3aed" },
  { key: "proposta", label: "Proposta", color: "#d97706" },
  { key: "fechado", label: "Fechado", color: "#15803d" },
  { key: "arquivado", label: "Arquivado", color: "#94a3b8" },
];
const stageLabel = (s: Stage) => STAGES.find((x) => x.key === s)?.label ?? s;
const stageColor = (s: Stage) => STAGES.find((x) => x.key === s)?.color ?? "#64748b";
const batchLabel = (b: number) => (b === 0 ? "Reserva" : `${b}ª leva`);
const RESPONDED: Stage[] = ["respondeu", "qualificacao", "reuniao", "proposta", "fechado"];
const CONTACTED: Stage[] = ["abordado", ...RESPONDED];

const SIGNAL_TYPES = [
  "sem sinal", "inauguração", "contratação", "agenda/lista de espera", "dor postada",
  "link quebrado", "campanha", "review de agendamento", "palavra-chave comentada",
  "crescimento", "mentoria",
];
const STRENGTH_LABEL = ["Sem sinal", "Morno", "Morno-alto", "Quente"];
const strengthLabel = (n: number) => STRENGTH_LABEL[n] ?? `Força ${n}`;
/** Prioridade da fila: força do sinal desc, depois pontuação desc. */
const bySignalPriority = (a: Lead, b: Lead) =>
  b.intentStrength - a.intentStrength ||
  (b.score ?? -1) - (a.score ?? -1) ||
  a.batch - b.batch ||
  a.position - b.position;

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const [y = "", m = "", d = ""] = iso.slice(0, 10).split("-");
  const time = iso.length > 10 ? ` ${iso.slice(11, 16)}` : "";
  return `${d}/${m}/${y}${time}`;
}
function fmtNum(n: number | null): string {
  return n == null ? "—" : n.toLocaleString("pt-BR");
}
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function solutionFor(lead: Lead): { offer: string; how: string[] } {
  const seg = lead.segment.toLowerCase();
  if (seg.includes("contab") || seg.includes("bpo")) {
    return {
      offer: "Impulso — automação da rotina contábil",
      how: [
        "Portal do cliente para envio de documentos num canal só, com lembretes automáticos de prazos e guias.",
        "Automação das rotinas repetidas (coleta, conferência e disparo de obrigações) para liberar a equipe do retrabalho mensal.",
        "Página própria de captação (Vitrine) para quem procura contador na cidade e hoje cai no concorrente.",
      ],
    };
  }
  if (seg.includes("imóv") || seg.includes("imob") || seg.includes("corretora")) {
    return {
      offer: "Vitrine — site próprio com carteira pesquisável",
      how: [
        "Site imersivo com a carteira filtrável por bairro, preço e perfil — o interessado chega já qualificado.",
        "Página de cada imóvel compartilhável, sem depender de portal pago nem de responder preço no direct.",
        "Captura organizada de interessados com follow-up automático (Impulso) depois da Vitrine.",
      ],
    };
  }
  if (seg.includes("academia") || seg.includes("pilates") || seg.includes("studio")) {
    return {
      offer: "Vitrine + Impulso — captação e gestão",
      how: [
        "Página própria com planos, horários e aula experimental agendável, captando quem busca no Google.",
        "Sistema de planos, frequência e cobrança no lugar da planilha, com lembretes automáticos.",
        "Respostas automáticas no WhatsApp para as perguntas repetidas de preço e horário.",
      ],
    };
  }
  return {
    offer: "Vitrine — página própria com procedimentos e agendamento",
    how: [
      "Página própria com procedimentos, credenciais e caminho direto de agendamento — quem busca na cidade no Google encontra você, não só o Instagram.",
      "Agendamento e pré-qualificação organizados, tirando do WhatsApp manual o que hoje consome a equipe.",
      "Depois da Vitrine, automações de lembrete, confirmação e retorno (Impulso) sobre a base de pacientes.",
    ],
  };
}

function meetingPrep(lead: Lead): { questions: string[]; objections: { o: string; r: string }[] } {
  const city = lead.city.split("/")[0] ?? lead.city;
  return {
    questions: [
      `Situação — Hoje, quem chega pelo Instagram agenda só pelo WhatsApp, ou existe outro canal? Quem responde essas mensagens no dia a dia?`,
      `Problema — Onde esse processo mais trava: demora para responder, gente que some no meio da conversa, ou retrabalho de confirmar e remarcar?`,
      `Implicação — Quando alguém busca ${lead.segment.toLowerCase()} em ${city} no Google e não encontra uma página sua, para onde você acha que esse paciente/cliente vai?`,
      `Necessidade — Se o agendamento e as respostas repetidas saíssem do manual, o que você faria com esse tempo da equipe?`,
      `Decisão — Além de você, quem mais participaria de uma decisão sobre mudar esse processo?`,
    ],
    objections: [
      { o: "“Já tenho Instagram, funciona bem.”", r: "Instagram é vitrine alugada: quem busca no Google não te encontra e o link da bio é o único caminho. A página própria protege o funil que você já construiu." },
      { o: "“Não tenho tempo para isso agora.”", r: "É justamente o sintoma: o processo manual consome o tempo. O diagnóstico de 15 minutos entrega o mapa da rotina; a construção é com a gente, com poucas decisões suas." },
      { o: "“Quanto custa?”", r: "Depende do escopo — por isso o diagnóstico vem antes da proposta. Sem preço de prateleira: valor e prazo saem da conversa, com o mapa na mão." },
      { o: "“Meu WhatsApp dá conta.”", r: "Dá conta até travar: link quebrado, mensagem perdida, equipe sobrecarregada. Pergunte o que acontece quando a pessoa que responde falta." },
      { o: "“Vou pensar / falar com alguém.”", r: "Perfeito — quem mais deveria ver o mapa da rotina? Posso apresentar para vocês dois juntos, em 15 minutos." },
    ],
  };
}

function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      await auth.login(password);
      onLoggedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 text-[var(--text)]">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#fb8b2c]">Aceleradora.i · SDR</p>
        <h1 className="mt-1 text-2xl font-extrabold">Prospecção &amp; CRM</h1>
        <p className="mt-1 text-sm text-[var(--dim)]">Área restrita. Digite sua senha para acessar os leads.</p>
        <label className="mt-5 block text-sm font-semibold" htmlFor="crm-password">Senha</label>
        <input
          id="crm-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 outline-none focus:border-[#f96d00]"
        />
        {error && <p role="alert" className="mt-3 rounded-xl bg-[var(--rose-bg)] px-3 py-2 text-sm text-[var(--rose)]">{error}</p>}
        <button
          type="submit"
          disabled={sending}
          className="mt-5 w-full rounded-full bg-[#f96d00] px-4 py-2.5 font-bold text-white hover:bg-[#e05f00] disabled:opacity-60"
        >
          {sending ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const authStatus = useQuery({ queryKey: ["auth"], queryFn: auth.status });
  const loggedIn = authStatus.data?.authenticated === true;
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    enabled: loggedIn,
  });
  const commentSummary = useQuery({
    queryKey: ["comment-summary"],
    queryFn: () => api.commentSuggestionsSummary({}),
    enabled: loggedIn,
  });
  const [tab, setTab] = useState<"painel" | "leads" | "comentarios" | "metodo">("painel");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dossierId, setDossierId] = useState<number | null>(null);
  const [diagId, setDiagId] = useState<number | null>(null);
  const [presId, setPresId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [stageFilter, setStageFilter] = useState<string>("");
  const [signalFilter, setSignalFilter] = useState<string>("");
  const [leadSort, setLeadSort] = useState<"leva" | "prioridade" | "pontuacao" | "nome">("leva");
  const [notice, setNotice] = useState("");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const onError = (e: unknown) => setNotice(e instanceof Error ? e.message : "Algo falhou. Tente de novo.");

  const leads = state.data?.leads ?? [];
  const interactions = state.data?.interactions ?? [];
  const diagnoses = state.data?.diagnoses ?? [];
  const presentations = state.data?.presentations ?? [];
  const selected = leads.find((l) => l.id === selectedId) ?? null;
  const dossier = leads.find((l) => l.id === dossierId) ?? null;
  const diag = leads.find((l) => l.id === diagId) ?? null;
  const pres = leads.find((l) => l.id === presId) ?? null;

  const goLeads = (stage: string) => {
    setStageFilter(stage);
    setTab("leads");
  };
  const goSignalQueue = () => {
    setStageFilter("novo");
    setSignalFilter("1");
    setLeadSort("prioridade");
    setTab("leads");
  };

  if (authStatus.isPending) {
    return <p className="py-16 text-center text-[var(--dim)]">Verificando sessão…</p>;
  }
  if (!loggedIn) {
    return (
      <LoginScreen
        onLoggedIn={() => {
          queryClient.invalidateQueries({ queryKey: ["auth"] });
          queryClient.invalidateQueries({ queryKey: ["state"] });
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="no-print bg-[var(--ink)] text-white">
        <div className="mx-auto max-w-6xl px-4 pt-safe">
          <div className="flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#fb8b2c]">Aceleradora.i · SDR</p>
              <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold leading-tight">
                Prospecção &amp; CRM
              </h1>
              <p className="text-sm text-slate-300">
                {leads.length} leads · {leads.filter((l) => CONTACTED.includes(l.stage)).length} abordados ·{" "}
                {leads.filter((l) => RESPONDED.includes(l.stage)).length} responderam
              </p>
            </div>
            <div className="flex items-center gap-2">
            {authStatus.data?.authRequired && (
              <button
                type="button"
                onClick={async () => {
                  await auth.logout();
                  queryClient.clear();
                  queryClient.invalidateQueries({ queryKey: ["auth"] });
                }}
                className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-white/20"
              >
                Sair
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-full bg-[#f96d00] px-4 py-2 text-sm font-bold text-white hover:bg-[#e05f00]"
            >
              + Novo lead
            </button>
            </div>
          </div>
          <nav aria-label="Seções" className="flex gap-1 pb-3">
            {(
              [
                ["painel", "Painel"],
                ["leads", "Leads"],
                ["comentarios", "Comentários"],
                ["metodo", "Método"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
                  tab === key ? "bg-white text-slate-900" : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                {label}
                {key === "comentarios" && (commentSummary.data?.pendentesTotal ?? 0) > 0 && (
                  <span className="ml-1.5 rounded-full bg-[#f96d00] px-1.5 py-0.5 text-[11px] font-extrabold text-white">
                    {commentSummary.data?.pendentesTotal}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-5">
        {notice && (
          <p role="alert" className="mb-4 rounded-xl bg-[var(--rose-bg)] px-4 py-3 text-sm text-[var(--rose)]">
            {notice}{" "}
            <button type="button" className="font-semibold underline" onClick={() => setNotice("")}>
              Fechar
            </button>
          </p>
        )}
        {state.isPending && <p className="py-16 text-center text-[var(--dim)]">Carregando o CRM…</p>}
        {state.error && (
          <div className="py-16 text-center">
            <p className="text-[var(--rose)]">Não foi possível carregar os leads.</p>
            <button type="button" onClick={() => state.refetch()} className="mt-3 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
              Tentar de novo
            </button>
          </div>
        )}
        {state.data && leads.length === 0 && (
          <EmptyState onSeeded={invalidate} onError={onError} onCreate={() => setCreating(true)} />
        )}
        {state.data && leads.length > 0 && tab === "painel" && (
          <Painel leads={leads} diagnoses={diagnoses} presentations={presentations} onOpen={setSelectedId} onStage={goLeads} onSignalQueue={goSignalQueue} onDiagnostico={setDiagId} onApresentacao={setPresId} />
        )}
        {state.data && leads.length > 0 && tab === "leads" && (
          <LeadsView
            leads={leads}
            stageFilter={stageFilter}
            setStageFilter={setStageFilter}
            signalFilter={signalFilter}
            setSignalFilter={setSignalFilter}
            sort={leadSort}
            setSort={setLeadSort}
            onOpen={setSelectedId}
            onError={onError}
            invalidate={invalidate}
          />
        )}
        {state.data && tab === "comentarios" && <Comentarios onError={onError} />}
        {tab === "metodo" && <Metodo />}
      </main>

      {selected && (
        <LeadDetail
          lead={selected}
          interactions={interactions.filter((i) => i.leadId === selected.id)}
          onClose={() => setSelectedId(null)}
          onDossier={() => setDossierId(selected.id)}
          onDiagnostico={() => setDiagId(selected.id)}
          onApresentacao={() => setPresId(selected.id)}
          onError={onError}
          invalidate={invalidate}
        />
      )}
      {diag && (
        <Diagnostico
          lead={diag}
          interactions={interactions.filter((i) => i.leadId === diag.id)}
          stored={diagnoses.find((x) => x.leadId === diag.id) ?? null}
          onClose={() => setDiagId(null)}
          onError={onError}
          invalidate={invalidate}
        />
      )}
      {pres && (
        <Apresentacao
          lead={pres}
          stored={presentations.find((x) => x.leadId === pres.id) ?? null}
          onClose={() => setPresId(null)}
          onError={onError}
          invalidate={invalidate}
        />
      )}
      {dossier && (
        <Dossier
          lead={dossier}
          interactions={interactions.filter((i) => i.leadId === dossier.id)}
          onClose={() => setDossierId(null)}
        />
      )}
      {creating && (
        <LeadForm
          title="Novo lead"
          initial={blankLead()}
          onClose={() => setCreating(false)}
          onError={onError}
          onSave={async (values) => {
            const { id } = await api.createLead(values);
            invalidate();
            setCreating(false);
            setSelectedId(id);
          }}
        />
      )}
    </div>
  );
}

function blankLead(): Lead {
  return {
    id: 0, batch: 0, position: 999, name: "", segment: "", city: "", instagram: "", followers: null,
    igInfo: "", decisionMaker: "", score: null, scoreDor: null, scoreDono: null, scoreSemSite: null,
    scoreCapacidade: null, scoreVolume: null, noWebsite: "", pain: "", capacity: "", channel: "Direct Instagram",
    whatsapp: "", message: "", intentType: "sem sinal", intentStrength: 0, intentDetectedAt: null,
    intentHook: "", stage: "novo", notes: "", nextStep: "", nextStepDate: null,
    contactedAt: null, meetingAt: null,
  };
}

function EmptyState({ onSeeded, onError, onCreate }: { onSeeded: () => void; onError: (e: unknown) => void; onCreate: () => void }) {
  const seed = useMutation({ mutationFn: () => api.seedInitial({}), onSuccess: onSeeded, onError });
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <h2 className="font-[family-name:var(--font-display)] text-xl font-bold">CRM vazio</h2>
      <p className="mt-2 text-sm text-[var(--dim)]">
        Carregue os leads reais das três levas de prospecção (com fichas de diagnóstico e estados de 18/12/2026) ou cadastre o primeiro lead manualmente.
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <button type="button" disabled={seed.isPending} onClick={() => seed.mutate()} className="rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50">
          {seed.isPending ? "Carregando…" : "Carregar levas de prospecção"}
        </button>
        <button type="button" onClick={onCreate} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-semibold">
          Cadastrar lead
        </button>
      </div>
    </div>
  );
}

/* ---------------- Painel ---------------- */

function Painel({ leads, diagnoses, presentations, onOpen, onStage, onSignalQueue, onDiagnostico, onApresentacao }: { leads: Lead[]; diagnoses: State["diagnoses"]; presentations: State["presentations"]; onOpen: (id: number) => void; onStage: (s: string) => void; onSignalQueue: () => void; onDiagnostico: (id: number) => void; onApresentacao: (id: number) => void }) {
  const contacted = leads.filter((l) => CONTACTED.includes(l.stage));
  const responded = leads.filter((l) => RESPONDED.includes(l.stage));
  const rate = contacted.length ? Math.round((responded.length / contacted.length) * 100) : 0;
  const meetings = leads.filter((l) => l.stage === "reuniao" || l.meetingAt);
  const today = todayISO();
  const upcoming = leads
    .filter((l) => l.nextStep && l.stage !== "arquivado" && l.stage !== "fechado")
    .sort((a, b) => (a.nextStepDate ?? "9999").localeCompare(b.nextStepDate ?? "9999") || b.batch - a.batch);
  const hot = leads.filter((l) => ["respondeu", "qualificacao", "reuniao", "proposta"].includes(l.stage));
  const signalQueue = leads.filter((l) => l.stage === "novo" && l.intentStrength > 0).sort(bySignalPriority);
  const signalHot = signalQueue.filter((l) => l.intentStrength === 3).length;
  const signalWarm = signalQueue.length - signalHot;
  const maxStage = Math.max(1, ...STAGES.map((s) => leads.filter((l) => l.stage === s.key).length));

  return (
    <div className="space-y-8">
      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="Leads no CRM" value={String(leads.length)} sub="3 levas + reservas" />
        <Kpi label="Abordados" value={String(contacted.length)} sub={`${leads.filter((l) => l.stage === "novo").length} aguardando abordagem`} />
        <Kpi label="Taxa de resposta" value={`${rate}%`} sub={`${responded.length} de ${contacted.length} abordados`} accent />
        <Kpi label="Reuniões" value={String(meetings.length)} sub={meetings.length ? "marcadas / em fechamento" : "nenhuma marcada ainda"} />
      </section>

      <section aria-label="Sinais de intenção aguardando abordagem" className="rounded-2xl bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">📡 Sinais de intenção aguardando abordagem</h2>
            <p className="mt-0.5 text-sm text-[var(--dim)]">
              {signalQueue.length === 0
                ? "Nenhum lead novo com sinal registrado ainda — a fila aparece aqui quando o monitoramento detectar um sinal (inauguração, contratação, agenda cheia, dor postada…)."
                : `${signalHot} quente${signalHot === 1 ? "" : "s"} (força 3) · ${signalWarm} morno${signalWarm === 1 ? "" : "s"} (força 1–2), ainda não abordados. Aborde nesta ordem: sinal mais forte primeiro.`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-2xl bg-[var(--rose-bg)] px-3.5 py-2 text-center">
              <span className="block font-[family-name:var(--font-display)] text-2xl font-extrabold leading-none text-[var(--rose)]">{signalHot}</span>
              <span className="text-xs font-semibold text-[var(--rose)]">quentes</span>
            </span>
            <span className="rounded-2xl bg-[var(--amber-bg)] px-3.5 py-2 text-center">
              <span className="block font-[family-name:var(--font-display)] text-2xl font-extrabold leading-none text-[var(--amber)]">{signalWarm}</span>
              <span className="text-xs font-semibold text-[var(--amber)]">mornos</span>
            </span>
            {signalQueue.length > 0 && (
              <button type="button" onClick={onSignalQueue} className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]">
                Ver fila priorizada
              </button>
            )}
          </div>
        </div>
        {signalQueue.length > 0 && (
          <ol className="mt-3 space-y-2">
            {signalQueue.slice(0, 5).map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => onOpen(l.id)} className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-[var(--surface2)] px-3.5 py-2.5 text-left hover:ring-2 hover:ring-[var(--accent)]">
                  <span className="font-semibold">{l.name}</span>
                  <SignalBadge lead={l} />
                  <ScoreBadge score={l.score} />
                  <span className="text-xs text-[var(--dim)]">{l.city} · {batchLabel(l.batch)}</span>
                  {l.intentHook && <span className="block w-full text-sm text-[var(--dim)]">Gancho: “{l.intentHook}”</span>}
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {hot.length > 0 && (
        <section aria-label="Leads quentes">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">🔥 Em conversa agora</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {hot.map((l) => (
              <div key={l.id} className="rounded-2xl border-2 border-[var(--brand)] bg-[var(--surface)] p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-[family-name:var(--font-display)] text-lg font-extrabold">{l.name}</p>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                    {l.intentStrength > 0 && <SignalBadge lead={l} />}
                    <StageBadge stage={l.stage} />
                  </span>
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {l.segment} · {l.city}
                  {l.followers != null ? ` · ${fmtNum(l.followers)} seguidores` : ""}
                  {l.score != null ? ` · ${l.score}/10` : ""}
                </p>
                {l.pain && <p className="mt-2 text-sm">{l.pain}</p>}
                {l.nextStep && <p className="mt-2 text-sm"><strong>Próximo passo:</strong> {l.nextStep}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => onDiagnostico(l.id)} className="rounded-full bg-[#f96d00] px-4 py-2 text-sm font-bold text-white hover:bg-[#e05f00]">
                    📊 Diagnóstico executivo{diagnoses.some((x) => x.leadId === l.id) ? " · pronto ✓" : ""}
                  </button>
                  <button type="button" onClick={() => onApresentacao(l.id)} className="rounded-full bg-[var(--ink)] px-4 py-2 text-sm font-bold text-white hover:opacity-85">
                    🎤 Apresentação do cliente{presentations.some((x) => x.leadId === l.id) ? " · pronta ✓" : ""}
                  </button>
                  <button type="button" onClick={() => onOpen(l.id)} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface2)]">
                    Abrir ficha
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-label="Funil">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Funil de prospecção</h2>
          <div className="mt-3 space-y-1.5">
            {STAGES.map((s) => {
              const n = leads.filter((l) => l.stage === s.key).length;
              return (
                <button key={s.key} type="button" onClick={() => onStage(s.key)} className="flex w-full items-center gap-3 rounded-xl bg-[var(--surface)] px-3 py-2 text-left hover:ring-2 hover:ring-[var(--accent)]">
                  <span className="w-32 shrink-0 text-sm font-medium">{s.label}</span>
                  <span className="h-5 flex-1 overflow-hidden rounded bg-[var(--surface2)]">
                    <span className="block h-full rounded" style={{ width: `${(n / maxStage) * 100}%`, background: s.color }} />
                  </span>
                  <span className="w-8 text-right font-[family-name:var(--font-display)] text-lg font-bold">{n}</span>
                </button>
              );
            })}
          </div>

          <h3 className="mt-6 font-[family-name:var(--font-display)] text-base font-bold">Resposta por leva</h3>
          <div className="mt-2 overflow-hidden rounded-2xl bg-[var(--surface)]">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-[var(--dim)]">
                  <th className="px-4 py-2 font-medium">Leva</th>
                  <th className="px-2 py-2 font-medium">Leads</th>
                  <th className="px-2 py-2 font-medium">Abordados</th>
                  <th className="px-2 py-2 font-medium">Respostas</th>
                  <th className="px-4 py-2 text-right font-medium">Taxa</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 0].map((b) => {
                  const bl = leads.filter((l) => l.batch === b);
                  if (!bl.length) return null;
                  const bc = bl.filter((l) => CONTACTED.includes(l.stage)).length;
                  const br = bl.filter((l) => RESPONDED.includes(l.stage)).length;
                  return (
                    <tr key={b} className="border-b border-[var(--border)] last:border-0">
                      <td className="px-4 py-2.5 font-semibold">{batchLabel(b)}</td>
                      <td className="px-2 py-2.5">{bl.length}</td>
                      <td className="px-2 py-2.5">{bc}</td>
                      <td className="px-2 py-2.5">{br}</td>
                      <td className="px-4 py-2.5 text-right font-bold">{bc ? `${Math.round((br / bc) * 100)}%` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">
            Leitura honesta: amostras pequenas são sinal, não estatística. A 2ª leva (precisão reforçada, sem site verificado) gerou a primeira resposta.
          </p>
        </section>

        <section aria-label="Próximos passos">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Próximos passos</h2>
          <ol className="mt-3 space-y-2">
            {upcoming.slice(0, 14).map((l) => {
              const overdue = l.nextStepDate != null && l.nextStepDate < today;
              const dueToday = l.nextStepDate === today;
              return (
                <li key={l.id}>
                  <button type="button" onClick={() => onOpen(l.id)} className="flex w-full items-start gap-3 rounded-2xl bg-[var(--surface)] p-3.5 text-left hover:ring-2 hover:ring-[var(--accent)]">
                    <span className={`mt-0.5 shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${overdue ? "bg-[var(--rose-bg)] text-[var(--rose)]" : dueToday ? "bg-[var(--amber-bg)] text-[var(--amber)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                      {l.nextStepDate ? fmtDate(l.nextStepDate).slice(0, 5) : "fila"}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{l.name} <span className="text-xs font-medium text-[var(--dim)]">· {batchLabel(l.batch)}</span></span>
                      <span className="block text-sm text-[var(--dim)]">{l.nextStep}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ${accent ? "bg-[var(--ink)] text-white" : "bg-[var(--surface)]"}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide ${accent ? "text-[#fb8b2c]" : "text-[var(--dim)]"}`}>{label}</p>
      <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-extrabold">{value}</p>
      <p className={`mt-0.5 text-xs ${accent ? "text-slate-300" : "text-[var(--dim)]"}`}>{sub}</p>
    </div>
  );
}

function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold text-white" style={{ background: stageColor(stage) }}>
      {stageLabel(stage)}
    </span>
  );
}

function ScoreBadge({ score }: { score: number | null }) {
  if (score == null) return <span className="text-xs text-[var(--dim)]">sem pontuação</span>;
  const cls = score >= 9 ? "bg-[var(--lime-bg)] text-[var(--lime)]" : score >= 8 ? "bg-[var(--amber-bg)] text-[var(--amber)]" : "bg-[var(--surface2)] text-[var(--dim)]";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${cls}`}>{score}/10</span>;
}

function SignalBadge({ lead }: { lead: Lead }) {
  const n = lead.intentStrength;
  if (n <= 0) {
    return <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs font-semibold text-[var(--dim)]">Sem sinal</span>;
  }
  const cls =
    n === 3
      ? "bg-[var(--rose)] text-white"
      : n === 2
        ? "bg-[var(--amber-bg)] text-[var(--amber)] ring-1 ring-[var(--amber)]"
        : "bg-[var(--amber-bg)] text-[var(--amber)]";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${cls}`}
      title={`Sinal de intenção: ${lead.intentType} · força ${n}/3 (${strengthLabel(n)})${lead.intentDetectedAt ? ` · detectado em ${fmtDate(lead.intentDetectedAt)}` : ""}`}
    >
      {n === 3 ? "🔥 " : "📡 "}Sinal {strengthLabel(n).toLowerCase()} · {lead.intentType}
      {lead.intentDetectedAt ? ` · ${fmtDate(lead.intentDetectedAt).slice(0, 5)}` : ""}
    </span>
  );
}

/* ---------------- Leads ---------------- */

function LeadsView({
  leads, stageFilter, setStageFilter, signalFilter, setSignalFilter, sort, setSort, onOpen, onError, invalidate,
}: {
  leads: Lead[];
  stageFilter: string;
  setStageFilter: (s: string) => void;
  signalFilter: string;
  setSignalFilter: (s: string) => void;
  sort: "leva" | "prioridade" | "pontuacao" | "nome";
  setSort: (s: "leva" | "prioridade" | "pontuacao" | "nome") => void;
  onOpen: (id: number) => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
}) {
  const [query, setQuery] = useState("");
  const [batch, setBatch] = useState("");
  const [city, setCity] = useState("");
  const [segment, setSegment] = useState("");
  const [minScore, setMinScore] = useState("");
  const [mode, setMode] = useState<"lista" | "kanban">("lista");

  const cities = useMemo(() => [...new Set(leads.map((l) => l.city).filter(Boolean))].sort(), [leads]);
  const segments = useMemo(() => [...new Set(leads.map((l) => l.segment).filter(Boolean))].sort(), [leads]);

  const filtered = leads.filter((l) => {
    const q = query.trim().toLowerCase();
    if (q && !`${l.name} ${l.instagram} ${l.city} ${l.segment} ${l.decisionMaker} ${l.intentType} ${l.intentHook}`.toLowerCase().includes(q)) return false;
    if (batch !== "" && l.batch !== Number(batch)) return false;
    if (stageFilter && l.stage !== stageFilter) return false;
    if (city && l.city !== city) return false;
    if (segment && l.segment !== segment) return false;
    if (minScore !== "" && (l.score == null || l.score < Number(minScore))) return false;
    if (signalFilter !== "" && l.intentStrength < Number(signalFilter)) return false;
    return true;
  }).sort((a, b) =>
    sort === "prioridade"
      ? bySignalPriority(a, b)
      : sort === "pontuacao"
        ? (b.score ?? -1) - (a.score ?? -1) || bySignalPriority(a, b)
        : sort === "nome"
          ? a.name.localeCompare(b.name, "pt-BR")
          : a.batch - b.batch || a.position - b.position,
  );

  const selectCls = "rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Buscar lead"
          placeholder="Buscar por nome, @, cidade…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-48 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
        />
        <div className="flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1" role="group" aria-label="Modo de visualização">
          {(["lista", "kanban"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-1 text-sm font-semibold capitalize ${mode === m ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--dim)]"}`}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <select aria-label="Filtrar por leva" value={batch} onChange={(e) => setBatch(e.target.value)} className={selectCls}>
          <option value="">Todas as levas</option>
          <option value="1">1ª leva</option>
          <option value="2">2ª leva</option>
          <option value="3">3ª leva</option>
          <option value="0">Reservas</option>
        </select>
        <select aria-label="Filtrar por etapa" value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className={selectCls}>
          <option value="">Todas as etapas</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select aria-label="Filtrar por cidade" value={city} onChange={(e) => setCity(e.target.value)} className={selectCls}>
          <option value="">Todas as cidades</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Filtrar por segmento" value={segment} onChange={(e) => setSegment(e.target.value)} className={`${selectCls} max-w-56`}>
          <option value="">Todos os segmentos</option>
          {segments.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Pontuação mínima" value={minScore} onChange={(e) => setMinScore(e.target.value)} className={selectCls}>
          <option value="">Qualquer pontuação</option>
          <option value="10">10/10</option>
          <option value="9">9+/10</option>
          <option value="8">8+/10</option>
        </select>
        <select aria-label="Força mínima do sinal de intenção" value={signalFilter} onChange={(e) => setSignalFilter(e.target.value)} className={selectCls}>
          <option value="">Qualquer sinal</option>
          <option value="1">Sinal morno+ (força 1–3)</option>
          <option value="2">Sinal morno-alto+ (força 2–3)</option>
          <option value="3">Só sinal quente (força 3)</option>
        </select>
        <select aria-label="Ordenar leads" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={selectCls}>
          <option value="leva">Ordenar: leva e posição</option>
          <option value="prioridade">Ordenar: prioridade sinal + pontuação</option>
          <option value="pontuacao">Ordenar: maior pontuação</option>
          <option value="nome">Ordenar: nome (A–Z)</option>
        </select>
      </div>
      <p className="mt-3 text-sm text-[var(--dim)]">{filtered.length} lead{filtered.length === 1 ? "" : "s"}</p>

      {filtered.length === 0 && <p className="py-12 text-center text-[var(--dim)]">Nenhum lead com esses filtros.</p>}

      {mode === "lista" && (
        <ul className="mt-2 space-y-2">
          {filtered.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => onOpen(l.id)} className="w-full rounded-2xl bg-[var(--surface)] p-4 text-left hover:ring-2 hover:ring-[var(--accent)]">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{l.name}</span>
                  {l.intentStrength > 0 && <SignalBadge lead={l} />}
                  <ScoreBadge score={l.score} />
                  <StageBadge stage={l.stage} />
                  <span className="text-xs font-medium text-[var(--dim)]">{batchLabel(l.batch)}{l.position < 99 && l.batch > 0 ? ` · #${l.position}` : ""}</span>
                </span>
                <span className="mt-1 block text-sm text-[var(--dim)]">
                  {l.segment} · {l.city}{l.instagram ? ` · ${l.instagram}` : ""}{l.followers ? ` · ${fmtNum(l.followers)} seguidores` : ""}
                </span>
                {l.pain && <span className="mt-1.5 block text-sm">{l.pain}</span>}
                {l.intentStrength > 0 && l.intentHook && <span className="mt-1.5 block text-sm text-[var(--dim)]">Gancho: “{l.intentHook}”</span>}
                {l.nextStep && <span className="mt-1.5 block text-xs text-[var(--dim)]">→ {l.nextStep}{l.nextStepDate ? ` (${fmtDate(l.nextStepDate)})` : ""}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {mode === "kanban" && (
        <div className="mt-2 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STAGES.filter((s) => filtered.some((l) => l.stage === s.key)).map((s) => (
            <section key={s.key} aria-label={`Etapa ${s.label}`} className="rounded-2xl bg-[var(--surface2)] p-3">
              <h3 className="flex items-center gap-2 px-1 font-[family-name:var(--font-display)] text-sm font-bold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                {s.label}
                <span className="text-[var(--dim)]">{filtered.filter((l) => l.stage === s.key).length}</span>
              </h3>
              <ul className="mt-2 space-y-2">
                {filtered.filter((l) => l.stage === s.key).map((l) => (
                  <KanbanCard key={l.id} lead={l} onOpen={onOpen} onError={onError} invalidate={invalidate} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function KanbanCard({ lead, onOpen, onError, invalidate }: { lead: Lead; onOpen: (id: number) => void; onError: (e: unknown) => void; invalidate: () => void }) {
  const move = useMutation({
    mutationFn: (stage: Stage) => api.setStage({ id: lead.id, stage }),
    onSuccess: invalidate,
    onError,
  });
  return (
    <li className="rounded-xl bg-[var(--surface)] p-3 shadow-sm">
      <button type="button" onClick={() => onOpen(lead.id)} className="w-full text-left">
        <span className="flex items-start justify-between gap-2">
          <span className="font-semibold leading-snug">{lead.name}</span>
          <ScoreBadge score={lead.score} />
        </span>
        <span className="mt-0.5 block text-xs text-[var(--dim)]">{lead.city} · {batchLabel(lead.batch)}</span>
        {lead.intentStrength > 0 && <span className="mt-1.5 block"><SignalBadge lead={lead} /></span>}
      </button>
      <label className="mt-2 block text-xs text-[var(--dim)]">
        Mover para
        <select
          aria-label={`Mover ${lead.name} de etapa`}
          value={lead.stage}
          disabled={move.isPending}
          onChange={(e) => move.mutate(e.target.value as Stage)}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]"
        >
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
    </li>
  );
}

/* ---------------- Ficha do lead ---------------- */

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-black/50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="mx-auto my-0 min-h-full w-full max-w-3xl bg-[var(--bg)] shadow-xl sm:my-6 sm:min-h-0 sm:rounded-3xl">
        <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 rounded-t-3xl bg-[var(--ink)] px-4 py-3 pt-safe text-white sm:pt-3">
          <h2 className="truncate font-[family-name:var(--font-display)] text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="shrink-0 rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-semibold hover:bg-white/25">
            Fechar ✕
          </button>
        </div>
        <div className="px-4 pb-10 pt-4">{children}</div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 rounded-2xl bg-[var(--surface)] p-4">
      <h3 className="font-[family-name:var(--font-display)] text-sm font-extrabold uppercase tracking-wide text-[var(--dim)]">{title}</h3>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function ScoreBar({ label, value, max }: { label: string; value: number | null; max: number }) {
  return (
    <div className="flex items-center gap-3 py-1">
      <span className="w-36 shrink-0 text-sm">{label}</span>
      <span className="flex flex-1 gap-1" aria-label={`${label}: ${value ?? "—"} de ${max}`}>
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className="h-2.5 flex-1 rounded" style={{ background: value != null && i < value ? "var(--accent)" : "var(--border)" }} />
        ))}
      </span>
      <span className="w-10 text-right text-sm font-bold">{value ?? "—"}/{max}</span>
    </div>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold hover:bg-[var(--surface2)]"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? "Copiado ✓" : label}
    </button>
  );
}

const KIND_LABEL: Record<string, string> = {
  envio: "📤 Envio", resposta: "💬 Resposta", conferencia: "👀 Conferência",
  followup: "↩️ Follow-up", reuniao: "🤝 Reunião", nota: "📝 Nota", etapa: "🔀 Etapa", sinal: "📡 Sinal",
};

function LeadDetail({
  lead, interactions, onClose, onDossier, onDiagnostico, onApresentacao, onError, invalidate,
}: {
  lead: Lead;
  interactions: Interaction[];
  onClose: () => void;
  onDossier: () => void;
  onDiagnostico: () => void;
  onApresentacao: () => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [kind, setKind] = useState<"envio" | "resposta" | "conferencia" | "followup" | "reuniao" | "nota">("nota");
  const [date, setDate] = useState(todayISO());
  const [text, setText] = useState("");
  const [formError, setFormError] = useState("");

  const move = useMutation({ mutationFn: (stage: Stage) => api.setStage({ id: lead.id, stage }), onSuccess: invalidate, onError });
  const addInteraction = useMutation({
    mutationFn: () => api.addInteraction({ leadId: lead.id, kind, date, text: text.trim() }),
    onSuccess: () => { setText(""); invalidate(); },
    onError,
  });
  const delInteraction = useMutation({ mutationFn: (id: number) => api.deleteInteraction({ id }), onSuccess: invalidate, onError });
  const delLead = useMutation({ mutationFn: () => api.deleteLead({ id: lead.id }), onSuccess: () => { invalidate(); onClose(); }, onError });

  const sol = solutionFor(lead);
  const prep = meetingPrep(lead);
  const handle = lead.instagram.replace(/^@/, "");

  const submitInteraction = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) { setFormError("Escreva o que aconteceu antes de registrar."); return; }
    setFormError("");
    addInteraction.mutate();
  };

  if (editing) {
    return (
      <LeadForm
        title={`Editar — ${lead.name}`}
        initial={lead}
        onClose={() => setEditing(false)}
        onError={onError}
        onSave={async (values) => {
          await api.updateLead({ id: lead.id, ...values });
          invalidate();
          setEditing(false);
        }}
      />
    );
  }

  return (
    <Sheet title={lead.name} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <StageBadge stage={lead.stage} />
        <SignalBadge lead={lead} />
        <ScoreBadge score={lead.score} />
        <span className="text-sm text-[var(--dim)]">
          {batchLabel(lead.batch)}{lead.position < 99 && lead.batch > 0 ? ` · posição ${lead.position}` : ""} · {lead.segment} · {lead.city}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <label className="flex items-center gap-2 text-sm font-medium">
          Etapa
          <select
            aria-label="Etapa do lead"
            value={lead.stage}
            disabled={move.isPending}
            onChange={(e) => move.mutate(e.target.value as Stage)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold"
          >
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={onDiagnostico} className="rounded-xl bg-[#f96d00] px-4 py-2 text-sm font-bold text-white hover:bg-[#e05f00]">
          📊 Diagnóstico executivo
        </button>
        <button type="button" onClick={onApresentacao} className="rounded-xl bg-[var(--ink)] px-4 py-2 text-sm font-bold text-white hover:opacity-85">
          🎤 Apresentação do cliente
        </button>
        <button type="button" onClick={onDossier} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold">
          Dossiê de reunião
        </button>
        <button type="button" onClick={() => setEditing(true)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold">
          Editar ficha
        </button>
      </div>

      {(lead.nextStep || lead.meetingAt) && (
        <div className="mt-4 rounded-2xl bg-[var(--amber-bg)] p-4 text-sm">
          {lead.meetingAt && <p><strong>Reunião:</strong> {fmtDate(lead.meetingAt)}</p>}
          {lead.nextStep && <p><strong>Próximo passo:</strong> {lead.nextStep}{lead.nextStepDate ? ` — ${fmtDate(lead.nextStepDate)}` : ""}</p>}
        </div>
      )}
      {lead.notes && (
        <div className="mt-3 rounded-2xl bg-[var(--surface)] p-4 text-sm">
          <strong>Observações:</strong> {lead.notes}
        </div>
      )}

      <Section title="Sinal de intenção">
        {lead.intentStrength > 0 ? (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <SignalBadge lead={lead} />
              <span className="text-[var(--dim)]">
                força {lead.intentStrength}/3 ({strengthLabel(lead.intentStrength)})
                {lead.intentDetectedAt ? ` · detectado em ${fmtDate(lead.intentDetectedAt)}` : " · sem data registrada"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="w-36 shrink-0">Força do sinal</span>
              <span className="flex flex-1 gap-1" aria-label={`Força do sinal: ${lead.intentStrength} de 3`}>
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-2.5 flex-1 rounded" style={{ background: i < lead.intentStrength ? (lead.intentStrength === 3 ? "var(--rose)" : "var(--amber)") : "var(--border)" }} />
                ))}
              </span>
              <span className="w-10 text-right font-bold">{lead.intentStrength}/3</span>
            </div>
            {lead.intentHook ? (
              <div>
                <p className="font-bold">Gancho sugerido (abertura citando o sinal)</p>
                <blockquote className="mt-1.5 rounded-xl bg-[var(--surface2)] p-3.5 leading-relaxed">“{lead.intentHook}”</blockquote>
                <div className="mt-2.5"><CopyButton text={lead.intentHook} label="Copiar gancho" /></div>
              </div>
            ) : (
              <p className="text-[var(--dim)]">Sem gancho registrado — edite a ficha e escreva a frase de abertura que cita o sinal.</p>
            )}
            <p className="text-xs text-[var(--dim)]">Sinal esfria rápido: aborde citando o fato enquanto ele é recente; se passar da janela, rebaixe a força na edição da ficha.</p>
          </div>
        ) : (
          <p className="text-sm text-[var(--dim)]">
            Nenhum sinal de intenção registrado (força 0). Quando o monitoramento detectar um fato público — inauguração,
            contratação, agenda/lista de espera, dor postada, link quebrado, campanha, review de agendamento,
            palavra-chave comentada, crescimento ou mentoria — registre tipo, força, data e gancho em “Editar ficha”.
          </p>
        )}
      </Section>

      <Section title="Diagnóstico">
        <dl className="space-y-3 text-sm">
          {lead.decisionMaker && <div><dt className="font-bold">Decisor</dt><dd>{lead.decisionMaker}</dd></div>}
          {lead.instagram && (
            <div>
              <dt className="font-bold">Instagram</dt>
              <dd>
                <a className="font-semibold text-[var(--accent)] underline" href={`https://www.instagram.com/${handle}/`} target="_blank" rel="noreferrer">
                  {lead.instagram}
                </a>
                {lead.followers != null && <> · {fmtNum(lead.followers)} seguidores</>}
                {lead.igInfo && <span className="block text-[var(--dim)]">{lead.igInfo}</span>}
              </dd>
            </div>
          )}
          {lead.whatsapp && <div><dt className="font-bold">WhatsApp público</dt><dd>{lead.whatsapp}</dd></div>}
          {lead.channel && <div><dt className="font-bold">Canal de abordagem</dt><dd>{lead.channel}</dd></div>}
          {lead.contactedAt && <div><dt className="font-bold">Abordado em</dt><dd>{fmtDate(lead.contactedAt)}</dd></div>}
          {lead.pain && <div><dt className="font-bold">Sinal de dor observado</dt><dd>{lead.pain}</dd></div>}
          {lead.noWebsite && <div><dt className="font-bold">Verificação “sem site”</dt><dd>{lead.noWebsite}</dd></div>}
          {lead.capacity && <div><dt className="font-bold">Capacidade de pagar (inferência)</dt><dd>{lead.capacity}</dd></div>}
          {!lead.pain && !lead.noWebsite && <dd className="text-[var(--dim)]">Ficha de evidência ainda não montada — edite a ficha para registrar dor, verificação sem site e capacidade antes de abordar.</dd>}
        </dl>
      </Section>

      {lead.score != null && (
        <Section title={`Pontuação de precisão — ${lead.score}/10`}>
          <ScoreBar label="Dor visível" value={lead.scoreDor} max={3} />
          <ScoreBar label="Dono acessível" value={lead.scoreDono} max={2} />
          <ScoreBar label="Sem site próprio" value={lead.scoreSemSite} max={2} />
          <ScoreBar label="Capacidade de pagar" value={lead.scoreCapacidade} max={2} />
          <ScoreBar label="Volume operacional" value={lead.scoreVolume} max={1} />
          <p className="mt-2 text-xs text-[var(--dim)]">Critério das levas: só aborda com 8+/10, com evidência verificada na bio + busca web. Reconfirmar a bio antes de cada envio.</p>
        </Section>
      )}

      {lead.message && (
        <Section title={lead.contactedAt ? "Mensagem de abordagem" : "Mensagem pronta (aguardando envio)"}>
          <blockquote className="rounded-xl bg-[var(--surface2)] p-3.5 text-sm leading-relaxed">“{lead.message}”</blockquote>
          <div className="mt-2.5"><CopyButton text={lead.message} label="Copiar mensagem" /></div>
        </Section>
      )}

      <Section title="Preparação para a reunião de 15 min">
        <p className="text-sm"><strong>Solução sugerida:</strong> {sol.offer}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {sol.how.map((h) => <li key={h}>{h}</li>)}
        </ul>
        <h4 className="mt-4 text-sm font-bold">Perguntas de abertura (SPIN, uma por vez)</h4>
        <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-sm">
          {prep.questions.map((q) => <li key={q}>{q}</li>)}
        </ol>
        <h4 className="mt-4 text-sm font-bold">Objeções prováveis</h4>
        <dl className="mt-1.5 space-y-2.5 text-sm">
          {prep.objections.map(({ o, r }) => (
            <div key={o}><dt className="font-semibold">{o}</dt><dd className="text-[var(--dim)]">{r}</dd></div>
          ))}
        </dl>
      </Section>

      <Section title="Histórico de interações">
        {interactions.length === 0 && <p className="text-sm text-[var(--dim)]">Nenhuma interação registrada ainda.</p>}
        <ol className="space-y-3">
          {interactions.map((i) => (
            <li key={i.id} className="flex gap-3 text-sm">
              <span className="w-20 shrink-0 font-semibold text-[var(--dim)]">{fmtDate(i.date).slice(0, 5)}</span>
              <span className="min-w-0 flex-1">
                <strong>{KIND_LABEL[i.kind] ?? i.kind}</strong> — {i.text}
              </span>
              <button type="button" aria-label="Excluir registro" onClick={() => delInteraction.mutate(i.id)} className="shrink-0 px-1 text-[var(--dim)] hover:text-[var(--rose)]">✕</button>
            </li>
          ))}
        </ol>
        <form onSubmit={submitInteraction} className="mt-4 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap gap-2">
            <select aria-label="Tipo de interação" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
              <option value="envio">Envio</option>
              <option value="resposta">Resposta do lead</option>
              <option value="conferencia">Conferência</option>
              <option value="followup">Follow-up</option>
              <option value="reuniao">Reunião</option>
              <option value="nota">Nota</option>
            </select>
            <input aria-label="Data da interação" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" />
          </div>
          <textarea
            {...FIELDS.addInteraction.text}
            aria-label="Descrição da interação"
            placeholder="O que aconteceu? (ex.: respondeu pedindo mais informações)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
          />
          {formError && <p role="alert" className="mt-1 text-sm text-[var(--rose)]">{formError}</p>}
          <button type="submit" disabled={addInteraction.isPending} className="mt-2 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50">
            Registrar interação
          </button>
        </form>
      </Section>

      <div className="mt-6 text-right">
        {confirmDelete ? (
          <span className="text-sm">
            Excluir {lead.name} e todo o histórico?{" "}
            <button type="button" onClick={() => delLead.mutate()} className="font-bold text-[var(--rose)] underline">Sim, excluir</button>{" "}
            <button type="button" onClick={() => setConfirmDelete(false)} className="font-semibold underline">Cancelar</button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-medium text-[var(--dim)] underline">
            Excluir lead
          </button>
        )}
      </div>
    </Sheet>
  );
}

/* ---------------- Dossiê de reunião ---------------- */

function Dossier({ lead, interactions, onClose }: { lead: Lead; interactions: Interaction[]; onClose: () => void }) {
  const sol = solutionFor(lead);
  const prep = meetingPrep(lead);
  const dossierText = [
    `DOSSIÊ — ${lead.name}`,
    `${lead.segment} · ${lead.city} · ${lead.instagram}`,
    `Decisor: ${lead.decisionMaker || "—"}`,
    lead.meetingAt ? `Reunião: ${fmtDate(lead.meetingAt)}` : "",
    "",
    lead.intentStrength > 0
      ? `Sinal de intenção: ${lead.intentType} — força ${lead.intentStrength}/3 (${strengthLabel(lead.intentStrength)})${lead.intentDetectedAt ? `, detectado em ${fmtDate(lead.intentDetectedAt)}` : ""}${lead.intentHook ? `\nGancho: “${lead.intentHook}”` : ""}`
      : "",
    `Sinal de dor observado: ${lead.pain || "—"}`,
    `Sem site (verificação): ${lead.noWebsite || "—"}`,
    `Capacidade: ${lead.capacity || "—"}`,
    lead.score != null ? `Pontuação: ${lead.score}/10 (dor ${lead.scoreDor ?? "—"} · dono ${lead.scoreDono ?? "—"} · sem site ${lead.scoreSemSite ?? "—"} · capacidade ${lead.scoreCapacidade ?? "—"} · volume ${lead.scoreVolume ?? "—"})` : "",
    "",
    `Solução proposta: ${sol.offer}`,
    ...sol.how.map((h) => `- ${h}`),
    "",
    "Perguntas de abertura:",
    ...prep.questions.map((q, i) => `${i + 1}. ${q}`),
    "",
    "Histórico:",
    ...interactions.map((i) => `- ${fmtDate(i.date)} ${KIND_LABEL[i.kind] ?? i.kind}: ${i.text}`),
    lead.nextStep ? `\nPróximo passo: ${lead.nextStep}` : "",
  ].filter(Boolean).join("\n");

  return (
    <Sheet title={`Dossiê — ${lead.name}`} onClose={onClose}>
      <div className="rounded-2xl bg-[var(--surface)] p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--accent)]">Aceleradora.i · reunião de diagnóstico (15 min)</p>
        <h3 className="mt-1 font-[family-name:var(--font-display)] text-2xl font-extrabold">{lead.name}</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {lead.segment} · {lead.city}{lead.instagram ? ` · ${lead.instagram}` : ""}
          {lead.followers != null ? ` · ${fmtNum(lead.followers)} seguidores` : ""}
        </p>
        <dl className="mt-4 space-y-3 text-sm">
          {lead.decisionMaker && <div><dt className="font-bold">Decisor</dt><dd>{lead.decisionMaker}</dd></div>}
          {lead.meetingAt && <div><dt className="font-bold">Reunião</dt><dd>{fmtDate(lead.meetingAt)}</dd></div>}
          {lead.intentStrength > 0 && (
            <div>
              <dt className="font-bold">Sinal de intenção</dt>
              <dd>
                <SignalBadge lead={lead} />{" "}
                <span className="text-[var(--dim)]">força {lead.intentStrength}/3{lead.intentDetectedAt ? ` · detectado em ${fmtDate(lead.intentDetectedAt)}` : ""}</span>
                {lead.intentHook && <span className="mt-1 block">Gancho: “{lead.intentHook}”</span>}
              </dd>
            </div>
          )}
          {lead.pain && <div><dt className="font-bold">Sinal que motivou a abordagem</dt><dd>{lead.pain}</dd></div>}
          {lead.noWebsite && <div><dt className="font-bold">Presença digital hoje</dt><dd>{lead.noWebsite}</dd></div>}
          {lead.capacity && <div><dt className="font-bold">Contexto do negócio</dt><dd>{lead.capacity}</dd></div>}
          {lead.notes && <div><dt className="font-bold">Observações</dt><dd>{lead.notes}</dd></div>}
        </dl>

        <h4 className="mt-6 font-[family-name:var(--font-display)] text-base font-bold">Como resolveríamos — {sol.offer}</h4>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
          {sol.how.map((h) => <li key={h}>{h}</li>)}
        </ol>
        <p className="mt-3 text-sm text-[var(--dim)]">Processo consultivo: primeiro entender, depois construir. Ao final dos 15 minutos, o lead sai com o mapa da rotina — mesmo se não fechar.</p>

        <h4 className="mt-6 font-[family-name:var(--font-display)] text-base font-bold">Perguntas para abrir</h4>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
          {prep.questions.map((q) => <li key={q}>{q}</li>)}
        </ol>

        <h4 className="mt-6 font-[family-name:var(--font-display)] text-base font-bold">Objeções prováveis</h4>
        <dl className="mt-2 space-y-2.5 text-sm">
          {prep.objections.map(({ o, r }) => (
            <div key={o}><dt className="font-semibold">{o}</dt><dd className="text-[var(--dim)]">{r}</dd></div>
          ))}
        </dl>

        {interactions.length > 0 && (
          <>
            <h4 className="mt-6 font-[family-name:var(--font-display)] text-base font-bold">Conversa até aqui</h4>
            <ol className="mt-2 space-y-1.5 text-sm">
              {interactions.map((i) => (
                <li key={i.id}><strong>{fmtDate(i.date).slice(0, 5)}</strong> {KIND_LABEL[i.kind] ?? i.kind} — {i.text}</li>
              ))}
            </ol>
          </>
        )}
      </div>
      <div className="no-print mt-4 flex gap-2">
        <CopyButton text={dossierText} label="Copiar dossiê em texto" />
      </div>
    </Sheet>
  );
}

/* ---------------- Formulário de lead ---------------- */

type LeadValues = Omit<Lead, "id" | "position" | "igInfo">;

function LeadForm({
  title, initial, onClose, onSave, onError,
}: {
  title: string;
  initial: Lead;
  onClose: () => void;
  onSave: (values: LeadValues) => Promise<void>;
  onError: (e: unknown) => void;
}) {
  const [v, setV] = useState<LeadValues>({
    batch: initial.batch, name: initial.name, segment: initial.segment, city: initial.city,
    instagram: initial.instagram, followers: initial.followers, decisionMaker: initial.decisionMaker,
    score: initial.score, scoreDor: initial.scoreDor, scoreDono: initial.scoreDono,
    scoreSemSite: initial.scoreSemSite, scoreCapacidade: initial.scoreCapacidade, scoreVolume: initial.scoreVolume,
    noWebsite: initial.noWebsite, pain: initial.pain, capacity: initial.capacity, channel: initial.channel,
    whatsapp: initial.whatsapp, message: initial.message,
    intentType: initial.intentType, intentStrength: initial.intentStrength,
    intentDetectedAt: initial.intentDetectedAt, intentHook: initial.intentHook,
    stage: initial.stage, notes: initial.notes,
    nextStep: initial.nextStep, nextStepDate: initial.nextStepDate, contactedAt: initial.contactedAt,
    meetingAt: initial.meetingAt,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof LeadValues>(k: K, val: LeadValues[K]) => setV((prev) => ({ ...prev, [k]: val }));
  const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!v.name.trim()) { setError("O nome do lead é obrigatório."); return; }
    setSaving(true);
    try {
      await onSave(v);
    } catch (err) {
      onError(err);
      setSaving(false);
    }
  };

  const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm";
  const labelCls = "block text-sm font-semibold";
  const Field = ({ label, children }: { label: string; children: ReactNode }) => (
    <label className={labelCls}>{label}<span className="mt-1 block font-normal">{children}</span></label>
  );

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome *"><input {...FIELDS.createLead.name} aria-label="Nome" value={v.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder="Ex.: Clínica Sorriso" /></Field>
          <Field label="Segmento"><input {...FIELDS.createLead.segment} aria-label="Segmento" value={v.segment} onChange={(e) => set("segment", e.target.value)} className={inputCls} placeholder="Ex.: Odontologia estética" /></Field>
          <Field label="Cidade/UF"><input {...FIELDS.createLead.city} aria-label="Cidade" value={v.city} onChange={(e) => set("city", e.target.value)} className={inputCls} placeholder="Ex.: Campinas/SP" /></Field>
          <Field label="Instagram"><input {...FIELDS.createLead.instagram} aria-label="Instagram" value={v.instagram} onChange={(e) => set("instagram", e.target.value)} className={inputCls} placeholder="@perfil" /></Field>
          <Field label="Seguidores"><input {...FIELDS.createLead.followers} aria-label="Seguidores" value={v.followers ?? ""} onChange={(e) => set("followers", numOrNull(e.target.value))} className={inputCls} /></Field>
          <Field label="Decisor"><input {...FIELDS.createLead.decisionMaker} aria-label="Decisor" value={v.decisionMaker} onChange={(e) => set("decisionMaker", e.target.value)} className={inputCls} placeholder="Nome de quem decide" /></Field>
          <Field label="WhatsApp público"><input {...FIELDS.createLead.whatsapp} aria-label="WhatsApp" value={v.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} className={inputCls} placeholder="(19) 99999-0000" /></Field>
          <Field label="Canal de abordagem"><input {...FIELDS.createLead.channel} aria-label="Canal" value={v.channel} onChange={(e) => set("channel", e.target.value)} className={inputCls} /></Field>
          <Field label="Leva">
            <select aria-label="Leva" value={v.batch} onChange={(e) => set("batch", Number(e.target.value))} className={inputCls}>
              <option value={1}>1ª leva</option>
              <option value={2}>2ª leva</option>
              <option value={3}>3ª leva</option>
              <option value={0}>Reserva / manual</option>
            </select>
          </Field>
          <Field label="Etapa">
            <select aria-label="Etapa" value={v.stage} onChange={(e) => set("stage", e.target.value as Stage)} className={inputCls}>
              {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
        </div>

        <fieldset className="rounded-2xl bg-[var(--surface)] p-4">
          <legend className="px-1 text-sm font-bold">Pontuação de precisão</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Total (0–10)"><input {...FIELDS.createLead.score} aria-label="Pontuação total" value={v.score ?? ""} onChange={(e) => set("score", numOrNull(e.target.value))} className={inputCls} /></Field>
            <Field label="Dor (0–3)"><input {...FIELDS.createLead.scoreDor} aria-label="Dor" value={v.scoreDor ?? ""} onChange={(e) => set("scoreDor", numOrNull(e.target.value))} className={inputCls} /></Field>
            <Field label="Dono acessível (0–2)"><input {...FIELDS.createLead.scoreDono} aria-label="Dono acessível" value={v.scoreDono ?? ""} onChange={(e) => set("scoreDono", numOrNull(e.target.value))} className={inputCls} /></Field>
            <Field label="Sem site (0–2)"><input {...FIELDS.createLead.scoreSemSite} aria-label="Sem site" value={v.scoreSemSite ?? ""} onChange={(e) => set("scoreSemSite", numOrNull(e.target.value))} className={inputCls} /></Field>
            <Field label="Capacidade (0–2)"><input {...FIELDS.createLead.scoreCapacidade} aria-label="Capacidade" value={v.scoreCapacidade ?? ""} onChange={(e) => set("scoreCapacidade", numOrNull(e.target.value))} className={inputCls} /></Field>
            <Field label="Volume (0–1)"><input {...FIELDS.createLead.scoreVolume} aria-label="Volume" value={v.scoreVolume ?? ""} onChange={(e) => set("scoreVolume", numOrNull(e.target.value))} className={inputCls} /></Field>
          </div>
        </fieldset>

        <fieldset className="rounded-2xl bg-[var(--surface)] p-4">
          <legend className="px-1 text-sm font-bold">Sinal de intenção (momento certo)</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Tipo de sinal">
              <select {...FIELDS.createLead.intentType} aria-label="Tipo de sinal de intenção" value={v.intentType} onChange={(e) => set("intentType", e.target.value)} className={inputCls}>
                {[...new Set([v.intentType, ...SIGNAL_TYPES])].map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Força do sinal">
              <select aria-label="Força do sinal de intenção" value={v.intentStrength} onChange={(e) => set("intentStrength", Number(e.target.value))} className={inputCls}>
                <option value={0}>0 — sem sinal</option>
                <option value={1}>1 — morno</option>
                <option value={2}>2 — morno-alto</option>
                <option value={3}>3 — quente</option>
              </select>
            </Field>
            <Field label="Data detectada">
              <input aria-label="Data em que o sinal foi detectado" type="date" value={v.intentDetectedAt ?? ""} onChange={(e) => set("intentDetectedAt", e.target.value || null)} className={inputCls} />
            </Field>
          </div>
          <div className="mt-3">
            <Field label="Gancho sugerido (frase de abertura citando o sinal)">
              <textarea {...FIELDS.createLead.intentHook} aria-label="Gancho sugerido" rows={2} value={v.intentHook} onChange={(e) => set("intentHook", e.target.value)} className={inputCls} placeholder="Ex.: Vi que vocês inauguraram a segunda unidade em Campinas — parabéns! Com o movimento novo, o agendamento ainda é só pelo WhatsApp?" />
            </Field>
          </div>
          <p className="mt-2 text-xs text-[var(--dim)]">
            Força 3 (quente) = fato recente que cria dor agora (inaugurou, contratou, agenda lotada, dor postada, link quebrado).
            2 = movimento claro sem urgência imediata. 1 = indício fraco. Sem fato público verificável, mantenha 0/sem sinal.
          </p>
        </fieldset>

        <Field label="Sinal de dor observado"><textarea {...FIELDS.createLead.pain} aria-label="Sinal de dor" rows={2} value={v.pain} onChange={(e) => set("pain", e.target.value)} className={inputCls} placeholder="Evidência concreta, não genérica" /></Field>
        <Field label="Verificação “sem site”"><textarea {...FIELDS.createLead.noWebsite} aria-label="Verificação sem site" rows={2} value={v.noWebsite} onChange={(e) => set("noWebsite", e.target.value)} className={inputCls} placeholder="Bio + busca web nome+cidade: o que foi encontrado" /></Field>
        <Field label="Capacidade de pagar (inferência)"><textarea {...FIELDS.createLead.capacity} aria-label="Capacidade" rows={2} value={v.capacity} onChange={(e) => set("capacity", e.target.value)} className={inputCls} /></Field>
        <Field label="Mensagem de abordagem"><textarea {...FIELDS.createLead.message} aria-label="Mensagem" rows={3} value={v.message} onChange={(e) => set("message", e.target.value)} className={inputCls} placeholder="Profissional, ~50 palavras: gancho + dor + diagnóstico de 15 min + convite de interesse" /></Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Próximo passo"><input {...FIELDS.createLead.nextStep} aria-label="Próximo passo" value={v.nextStep} onChange={(e) => set("nextStep", e.target.value)} className={inputCls} /></Field>
          <Field label="Data do próximo passo"><input aria-label="Data do próximo passo" type="date" value={v.nextStepDate ?? ""} onChange={(e) => set("nextStepDate", e.target.value || null)} className={inputCls} /></Field>
          <Field label="Abordado em"><input aria-label="Abordado em" type="date" value={v.contactedAt?.slice(0, 10) ?? ""} onChange={(e) => set("contactedAt", e.target.value || null)} className={inputCls} /></Field>
          <Field label="Reunião (data e hora)"><input aria-label="Reunião" type="datetime-local" value={v.meetingAt?.slice(0, 16) ?? ""} onChange={(e) => set("meetingAt", e.target.value || null)} className={inputCls} /></Field>
        </div>
        <Field label="Observações"><textarea {...FIELDS.createLead.notes} aria-label="Observações" rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} className={inputCls} /></Field>

        {error && <p role="alert" className="text-sm text-[var(--rose)]">{error}</p>}
        <div className="flex gap-2 pb-safe">
          <button type="submit" disabled={saving} className="rounded-full bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50">
            {saving ? "Salvando…" : "Salvar lead"}
          </button>
          <button type="button" onClick={onClose} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-6 py-2.5 text-sm font-semibold">
            Cancelar
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/* ---------------- Método ---------------- */

function Metodo() {
  const offers = [
    ["Vitrine", "Site imersivo que apresenta a empresa com personalidade e leva ao orçamento. Porta de entrada para quem tem Instagram ativo e nenhum site próprio."],
    ["Impulso", "Sistemas e automações sob medida para a rotina: menos repetição, ferramentas conectadas, tarefas repetidas automáticas."],
    ["Prático", "Transformar uma ideia em sistema por assinatura."],
  ];
  const experts = [
    ["Jason Bay", "Abordagem centrada no problema e CTA de interesse (“faz sentido eu mostrar?”) em vez de pedir tempo de cara. Mensagem curta, uma ideia, um pedido."],
    ["Aaron Ross", "SDR como função própria: cliente ideal definido antes de abordar, cadência organizada. Prospectar/qualificar/marcar é do SDR; fechar é do Decio."],
    ["Jeb Blount", "Persistência com método — aqui, um follow-up bem feito vale mais que insistência (direct frio em excesso gera restrição)."],
    ["Neil Rackham (SPIN)", "Qualificação por perguntas em ordem: Situação → Problema → Implicação → Necessidade, uma por vez."],
    ["Alex Hormozi", "Valor antes da venda: os 15 minutos são diagnóstico gratuito que entrega o mapa da rotina mesmo para quem não compra."],
    ["Chris Voss", "Empatia tática e perguntas calibradas (“como isso funciona hoje aí?”), sem pressionar."],
  ];
  return (
    <div className="space-y-8">
      <section>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">O que vendemos — “Primeiro entender. Depois construir.”</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {offers.map(([name, desc]) => (
            <div key={name} className="rounded-2xl bg-[var(--surface)] p-4">
              <h3 className="font-[family-name:var(--font-display)] font-extrabold text-[var(--accent)]">{name}</h3>
              <p className="mt-1 text-sm">{desc}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">Sem preço publicado: valor e prazo dependem do escopo e saem da conversa de diagnóstico.</p>
      </section>

      <section>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Cliente ideal — quem mais fecha</h2>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
          <li><strong>Dono acessível e decisor</strong> — quem lê o direct é quem decide. Fator nº 1 de velocidade.</li>
          <li><strong>Dor operacional diária e cara</strong> — tarefa manual repetida, mesma informação em vários lugares, agenda/cobrança/documento no WhatsApp e no papel.</li>
          <li><strong>Presença digital incompleta</strong> — Instagram ativo, sem site próprio: a dor é óbvia e demonstrável no Google.</li>
          <li><strong>Capacidade de pagar</strong> — negócio estabelecido, com clientes e receita recorrente.</li>
          <li><strong>Volume que justifica sistema</strong> — agenda cheia, muitos pacientes/pedidos/documentos.</li>
        </ol>
        <p className="mt-3 text-sm">
          <strong>Segmentos em ordem:</strong> clínicas de saúde/odontologia → contabilidade e BPO → academias e estúdios →
          autônomos premium sem site → imobiliárias pequenas. <strong>Evitar:</strong> grande empresa, franquia com sistema imposto,
          micro sem caixa, quem já tem sistema completo e TI.
        </p>
        <div className="mt-3 rounded-2xl bg-[var(--surface)] p-4 text-sm">
          <strong>Pontuação de precisão (só aborda com 8+/10):</strong> dor visível 0–3 · dono acessível 0–2 · sem site 0–2 ·
          capacidade de pagar 0–2 · volume 0–1. “Sem site” exige verificação dupla: bio do Instagram <em>e</em> busca web
          nome+cidade — vários candidatos caem porque têm site que não aparece na bio.
        </div>
      </section>

      <section>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Prospecção por sinal de intenção — o momento certo</h2>
        <p className="mt-2 text-sm">
          A pontuação de precisão diz <em>quem</em> abordar; o sinal de intenção diz <em>quando</em>. Um fato público recente
          (inauguração, contratação, agenda cheia) significa que a dor está acontecendo agora — é quando a abordagem
          converte mais e a mensagem pode citar o fato em vez de ser genérica.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-[var(--surface)] p-4 text-sm">
            <h3 className="font-bold">Sinais que monitoramos</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              <li><strong>Inauguração / nova unidade</strong> — estrutura nova sem presença digital à altura.</li>
              <li><strong>Contratação</strong> (recepção, marketing, comercial) — crescimento ou gargalo assumido.</li>
              <li><strong>Agenda cheia / lista de espera</strong> postada — volume que o WhatsApp manual não sustenta.</li>
              <li><strong>Dor postada</strong> — reclamação pública de rotina, falta de tempo, retrabalho.</li>
              <li><strong>Link quebrado / agendamento falhando</strong> — paciente tentando marcar e não conseguindo.</li>
              <li><strong>Campanha, review de agendamento, palavra-chave comentada, crescimento, mentoria</strong> — demanda sendo gerada sem funil próprio para recebê-la.</li>
            </ul>
          </div>
          <div className="rounded-2xl bg-[var(--surface)] p-4 text-sm">
            <h3 className="font-bold">Força do sinal e prioridade</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              <li><strong>3 — quente:</strong> fato recente que cria dor agora. Abordar primeiro, citando o fato no gancho.</li>
              <li><strong>2 — morno-alto:</strong> movimento claro, sem urgência imediata.</li>
              <li><strong>1 — morno:</strong> indício fraco; entra na fila depois dos fortes.</li>
              <li><strong>0 — sem sinal:</strong> só perfil/pontuação; abordagem padrão da leva.</li>
            </ul>
            <p className="mt-2">
              Fila do dia = força do sinal, depois pontuação (ordenação “prioridade sinal + pontuação” na lista de leads;
              contagem de quentes/mornos aguardando abordagem no Painel). Sinal tem validade: passou da janela sem
              abordar, rebaixe a força em vez de citar fato velho.
            </p>
          </div>
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">
          Regra de honestidade: só registra sinal com fato público verificável (post, bio, review, link testado) e data
          detectada. Sem fato, força 0 — nunca inventar sinal para “aquecer” um lead.
        </p>
      </section>

      <section>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Rotina de resposta</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
          <li><strong>Conferência 2x ao dia</strong> (manhã ~9h e fim de tarde ~17h) em todas as conversas em aberto. Silêncio = ninguém respondeu.</li>
          <li><strong>Lead respondeu:</strong> aviso no mesmo dia com as palavras dele + próxima pergunta SPIN pronta, uma por vez. Nada sai sem aprovação do texto exato.</li>
          <li><strong>Dor nomeada:</strong> convite de 15 minutos com dois horários concretos. Fechou horário → dossiê + evento no Google Agenda.</li>
          <li><strong>Sem resposta:</strong> um único follow-up no próximo dia útil após 3 dias, com aprovação; depois arquiva e não aborda de novo.</li>
          <li><strong>Recusa ou pedido para parar:</strong> agradecer, encerrar e arquivar, sem insistir.</li>
          <li><strong>Ritmo:</strong> cerca de 5 abordagens por dia útil, na ordem da pontuação, bio reconfirmada antes de cada envio.</li>
        </ul>
      </section>

      <section>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Referências de abordagem</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {experts.map(([name, desc]) => (
            <div key={name} className="rounded-2xl bg-[var(--surface)] p-4">
              <h3 className="font-bold">{name}</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">{desc}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-[var(--dim)]">
          Mensagem padrão: profissional, cerca de 50 palavras — apresentação breve, observação personalizada com a cidade do lead,
          dor em uma frase, diagnóstico gratuito de 15 minutos com mapa da rotina e convite de interesse.
        </p>
      </section>
    </div>
  );
}
