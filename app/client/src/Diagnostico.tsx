import { useState } from "react";
import type { ApiResponse } from "./api";
import { api } from "./api";

type State = ApiResponse<typeof api, "getState">;
type Lead = State["leads"][number];
type Interaction = State["interactions"][number];
export type DiagnosisPayload = State["diagnoses"][number]["payload"];
export type StoredDiagnosis = State["diagnoses"][number];

function fmtNum(n: number | null): string {
  return n == null ? "—" : n.toLocaleString("pt-BR");
}
function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const [y = "", m = "", d = ""] = iso.slice(0, 10).split("-");
  const time = iso.length > 10 ? ` às ${iso.slice(11, 16)}` : "";
  return `${d}/${m}/${y}${time}`;
}
function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/* Fatos derivados da ficha — nada além do que foi verificado na prospecção. */
function facts(lead: Lead) {
  const blob = `${lead.pain} ${lead.noWebsite} ${lead.capacity}`.toLowerCase();
  const posts = lead.igInfo.match(/([\d.]+)\s*posts/i)?.[1] ?? null;
  const patients = blob.match(/(\+?\s*[\d.]+\s*pacientes)/i)?.[1]?.replace(/\s+/g, " ") ?? null;
  const broken = /malformad|quebrad|inválid|incompleto|sem o 9|sem código|não funciona/.test(blob);
  const singleChannel = /único|só (por |pelo )?whatsapp|só link|apenas (o |um )?whatsapp|100% manual|manual/.test(blob);
  const aggregator = /agregador|linktree|link na bio/.test(blob);
  const noSite = lead.noWebsite.trim().length > 0;
  return { posts, patients, broken, singleChannel, aggregator, noSite };
}

function solutionFor(lead: Lead): { offer: string; tagline: string; how: string[] } {
  const seg = lead.segment.toLowerCase();
  if (seg.includes("contab") || seg.includes("bpo")) {
    return {
      offer: "Impulso",
      tagline: "Sistemas e automações sob medida para a rotina contábil",
      how: [
        "Portal do cliente: documentos num canal só, com lembretes automáticos de prazos e guias.",
        "Automação das rotinas repetidas — coleta, conferência e disparo de obrigações sem retrabalho mensal.",
        "Vitrine como complemento: página própria para quem procura contador na cidade encontrar vocês no Google.",
      ],
    };
  }
  if (seg.includes("imóv") || seg.includes("imob") || seg.includes("corretora")) {
    return {
      offer: "Vitrine",
      tagline: "Site próprio com carteira pesquisável",
      how: [
        "Site imersivo com a carteira filtrável por bairro, preço e perfil — o interessado chega já qualificado.",
        "Página de cada imóvel compartilhável, sem depender de portal pago nem de responder preço no direct.",
        "Impulso depois da Vitrine: captura organizada de interessados com follow-up automático.",
      ],
    };
  }
  if (seg.includes("academia") || seg.includes("pilates") || seg.includes("studio")) {
    return {
      offer: "Vitrine + Impulso",
      tagline: "Captação própria e gestão sem planilha",
      how: [
        "Página própria com planos, horários e aula experimental agendável, captando quem busca no Google.",
        "Sistema de planos, frequência e cobrança no lugar da planilha, com lembretes automáticos.",
        "Respostas automáticas no WhatsApp para as perguntas repetidas de preço e horário.",
      ],
    };
  }
  return {
    offer: "Vitrine",
    tagline: "Página própria com procedimentos e agendamento — e automação em seguida",
    how: [
      "Página própria com procedimentos, credenciais e caminho direto de agendamento: quem busca na cidade no Google encontra você, não só o Instagram.",
      "Agendamento com pré-qualificação organizada, tirando do WhatsApp manual o que hoje consome a equipe.",
      "Impulso na sequência: lembretes, confirmações e retornos automáticos sobre a base de pacientes.",
    ],
  };
}

function impactFor(lead: Lead, f: ReturnType<typeof facts>): { title: string; desc: string }[] {
  const city = lead.city.split("/")[0] ?? lead.city;
  const items: { title: string; desc: string }[] = [];
  if (f.broken) {
    items.push({
      title: "Um link quebrado no meio do funil",
      desc: "Quem decide agendar clica no único caminho disponível e encontra um link malformado. Parte dessas pessoas não volta para tentar de novo — e esse vazamento é invisível, porque ninguém avisa que desistiu.",
    });
  } else if (f.singleChannel) {
    items.push({
      title: "Funil inteiro num canal só",
      desc: "Toda a captação depende de um único link e de resposta manual. Se esse canal trava — equipe ocupada, mensagem perdida, conta com problema — a agenda sente no mesmo dia.",
    });
  }
  if (f.noSite) {
    items.push({
      title: `Invisível para quem busca no Google em ${city}`,
      desc: "Quem procura o serviço na cidade encontra concorrentes com página própria e, no máximo, um perfil de Instagram. A reputação construída no conteúdo não aparece onde a decisão de compra começa.",
    });
  }
  items.push({
    title: "Captação 100% manual, sem pré-qualificação",
    desc: "Cada interessado vira uma conversa do zero no WhatsApp: preço, horário, endereço, dúvidas repetidas. Sem página de procedimentos e sem triagem, a equipe gasta tempo com quem ainda nem sabe se é o perfil certo.",
  });
  items.push({
    title: "Audiência grande, ativo emprestado",
    desc: lead.followers
      ? `${fmtNum(lead.followers)} seguidores vivem numa plataforma que não é sua: alcance, link e regras mudam sem aviso. Sem canal próprio, não há base para remarketing, retorno de pacientes ou campanhas.`
      : "A audiência vive numa plataforma que não é sua: alcance, link e regras mudam sem aviso. Sem canal próprio, não há base para retorno de clientes ou campanhas.",
  });
  return items;
}

function Logo({ light = true }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label="Aceleradora.i">
      <svg width="30" height="22" viewBox="0 0 32 24" aria-hidden="true">
        <path d="M2 22 L16 2 L30 22" fill="none" stroke={light ? "#ffffff" : "#04101f"} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11 22 L16 13" fill="none" stroke="#f96d00" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className={`font-[family-name:var(--font-display)] text-lg font-bold tracking-tight ${light ? "text-white" : "text-[#04101f]"}`}>
        Aceleradora<span className="text-[#f96d00]">.i</span>
      </span>
    </span>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="rounded-full bg-[#f96d00] px-4 py-2 text-sm font-bold text-white hover:bg-[#e05f00]"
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

function buildPayload(lead: Lead, interactions: Interaction[]): DiagnosisPayload {
  const f = facts(lead);
  const lastReply = [...interactions].reverse().find((i) => i.kind === "resposta");
  const bigNumbers: DiagnosisPayload["bigNumbers"] = [];
  if (lead.followers != null) bigNumbers.push({ value: fmtNum(lead.followers), label: "seguidores no Instagram", danger: false });
  if (f.patients) bigNumbers.push({ value: f.patients.replace(/\s*pacientes/i, ""), label: "pacientes (alegado na bio)", danger: false });
  else if (f.posts) bigNumbers.push({ value: f.posts, label: "posts publicados", danger: false });
  if (f.noSite) bigNumbers.push({ value: "0", label: "site próprio", danger: true });
  if (f.singleChannel || f.broken)
    bigNumbers.push({ value: "1", label: f.broken ? "canal de agendamento — e quebrado" : "canal de agendamento (WhatsApp manual)", danger: true });
  if (lead.score != null) bigNumbers.push({ value: `${lead.score}/10`, label: "pontuação de precisão do diagnóstico", danger: false });
  return {
    leadName: lead.name,
    segment: lead.segment,
    city: lead.city,
    instagram: lead.instagram,
    stage: lead.stage,
    verdict: f.broken
      ? "Audiência e reputação construídas — mas o caminho até a agenda passa por um único link, e ele está quebrado."
      : f.noSite
        ? "Audiência e reputação construídas — mas sem página própria, a captação depende de um canal manual e some da busca no Google."
        : "Presença digital incompleta para o tamanho da operação: a captação ainda depende de processo manual.",
    bigNumbers,
    evidence: {
      pain: lead.pain, noWebsite: lead.noWebsite, capacity: lead.capacity,
      reply: lastReply?.text ?? "", replyDate: lastReply?.date ?? "",
    },
    funnel: [
      { step: "Audiência", detail: lead.followers != null ? `${fmtNum(lead.followers)} seguidores${f.posts ? ` · ${f.posts} posts` : ""}` : "Instagram ativo", status: "ok" },
      { step: "Caminho de contato", detail: f.broken ? "Link de WhatsApp da bio malformado" : f.aggregator ? "Agregador de links, sem página própria" : "Link único na bio", status: f.broken ? "gargalo" : "alerta" },
      { step: "Atendimento", detail: "WhatsApp 100% manual, sem pré-qualificação", status: "alerta" },
      { step: "Agenda", detail: "Depende de quem responde — e de responder a tempo", status: "alerta" },
    ],
    impact: impactFor(lead, f),
    solution: solutionFor(lead),
    nextStep: lead.nextStep,
    meetingAt: lead.meetingAt,
    whatsapp: lead.whatsapp,
  };
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML autônomo do diagnóstico, com a identidade Aceleradora.i — abrir e imprimir/salvar em PDF. */
function downloadHtml(d: DiagnosisPayload) {
  const bn = d.bigNumbers
    .map((b) => `<div class="bn${b.danger ? " danger" : ""}"><p class="v">${esc(b.value)}</p><p class="l">${esc(b.label)}</p></div>`)
    .join("");
  const ev = [
    d.evidence.pain && `<div class="ev">⚠️ <strong>Sinal de dor observado.</strong> ${esc(cap(d.evidence.pain))}.</div>`,
    d.evidence.noWebsite && `<div class="ev">🔍 <strong>Presença digital verificada.</strong> ${esc(cap(d.evidence.noWebsite))}.</div>`,
    d.evidence.capacity && `<div class="ev">🏆 <strong>O negócio por trás.</strong> ${esc(cap(d.evidence.capacity))}.</div>`,
    d.evidence.reply && `<div class="ev ok">💬 <strong>Conversa aberta.</strong> ${esc(d.evidence.reply)}</div>`,
  ].filter(Boolean).join("");
  const funnel = d.funnel.map((s, i) => `<div class="fn"><p class="fs">${i + 1}. ${esc(s.step)}</p><p>${esc(s.detail)}</p></div>`).join("");
  const impact = d.impact
    .map((it, i) => `<div class="im"><p class="n">${String(i + 1).padStart(2, "0")}</p><h4>${esc(it.title)}</h4><p>${esc(it.desc)}</p></div>`)
    .join("");
  const how = d.solution.how.map((h, i) => `<li><span class="num">${i + 1}</span>${esc(h)}</li>`).join("");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Diagnóstico executivo — ${esc(d.leadName)} · Aceleradora.i</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;margin:0;color:#0a1526;background:#fff}
.wrap{max-width:860px;margin:0 auto}
header{background:#04101f;color:#fff;padding:36px 40px}
.logo{font-weight:800;font-size:20px}.logo span{color:#f96d00}
.kicker{color:#fb8b2c;font-weight:700;letter-spacing:.12em;text-transform:uppercase;font-size:13px;margin-top:28px}
h1{font-size:44px;margin:6px 0;letter-spacing:-.02em}
.sub{color:#cbd5e1}
.verdict{border-left:4px solid #f96d00;padding-left:16px;font-size:21px;font-weight:600;line-height:1.4;margin-top:24px}
section{padding:28px 40px}
h2{font-size:26px;letter-spacing:-.01em}h2 span{color:#f96d00}
.bns{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.bn{background:#f4f6fa;border-radius:16px;padding:16px}.bn.danger{background:#fff1e6;box-shadow:inset 0 0 0 2px #f96d00}
.bn .v{font-size:34px;font-weight:800;margin:0}.bn.danger .v{color:#d95404}
.bn .l{font-size:12px;font-weight:600;color:#55677f;margin:4px 0 0}
.ev{background:#f4f6fa;border-radius:16px;padding:16px;margin:10px 0;line-height:1.55}
.ev.ok{background:#ecfccb}
.fns{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
.fn{border:1px solid #d7dfea;border-radius:16px;padding:14px}.fs{font-size:12px;font-weight:700;text-transform:uppercase;color:#55677f;margin:0 0 6px}
.dark{background:#04101f;color:#fff}.dark h2 span{color:#fb8b2c}
.ims{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.im{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:16px}
.im .n{color:#fb8b2c;font-size:28px;font-weight:800;margin:0}.im h4{margin:4px 0}.im p{color:#cbd5e1;line-height:1.55;font-size:14px}
ol{list-style:none;padding:0}li{display:flex;gap:12px;margin:14px 0;line-height:1.55}
.num{background:#f96d00;color:#fff;border-radius:50%;width:30px;height:30px;flex:0 0 30px;display:flex;align-items:center;justify-content:center;font-weight:800}
.cta{background:#f96d00;color:#fff;border-radius:24px;padding:28px}
.cta h2{margin:4px 0}.cta p{line-height:1.55}
footer{padding:20px 40px 36px;color:#55677f;font-size:13px;border-top:1px solid #d7dfea}
@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}section,header{break-inside:avoid}}
</style></head><body><div class="wrap">
<header><p class="logo">Aceleradora<span>.i</span></p><p class="kicker">Diagnóstico executivo</p>
<h1>${esc(d.leadName)}</h1><p class="sub">${esc(d.segment)} · ${esc(d.city)}${d.instagram ? ` · ${esc(d.instagram)}` : ""}</p>
<p class="verdict">${esc(d.verdict)}</p></header>
<section><div class="bns">${bn}</div>
<p style="font-size:12px;color:#55677f">Números públicos do perfil e verificação da ficha de prospecção (bio + busca web nome+cidade). Sem estimativas financeiras do cliente.</p></section>
<section><h2>A evidência <span>— fato, não achismo</span></h2>${ev}
<h3>O funil de captação hoje</h3><div class="fns">${funnel}</div></section>
<section class="dark"><h2>O que isso custa <span>ao negócio</span></h2>
<p style="color:#94a3b8;font-size:14px">Impacto qualitativo, a partir dos fatos acima — os números reais saem da conversa.</p>
<div class="ims">${impact}</div></section>
<section><h2>A oportunidade <span>— ${esc(d.solution.offer)}</span></h2><p style="color:#55677f">${esc(d.solution.tagline)}.</p>
<ol>${how}</ol><p style="text-align:center;font-weight:600;color:#55677f">Primeiro entender. Depois construir.</p></section>
<section><div class="cta"><p style="text-transform:uppercase;letter-spacing:.12em;font-weight:700;font-size:13px;margin:0">Próximo passo</p>
<h2>${d.meetingAt ? `Reunião marcada — ${esc(fmtDate(d.meetingAt))}` : "15 minutos para mapear a sua rotina"}</h2>
<p>${d.meetingAt ? "Na conversa, percorremos este diagnóstico juntos e desenhamos o caminho: o que construir primeiro, em que ordem e com qual escopo." : `${d.nextStep ? `${esc(cap(d.nextStep))}. ` : ""}Sem compromisso e sem preço de prateleira: ao final dos 15 minutos, o mapa da rotina é seu — feche ou não.`}</p></div></section>
<footer><strong>Aceleradora.i</strong> · Seu negócio, transformação com tecnologia. · aceleradorai.com.br</footer>
</div></body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `diagnostico-${d.leadName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function Diagnostico({
  lead,
  interactions,
  stored,
  onClose,
  onError,
  invalidate,
}: {
  lead: Lead;
  interactions: Interaction[];
  stored: StoredDiagnosis | null;
  onClose: () => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
}) {
  const [updating, setUpdating] = useState(false);
  const d = stored?.payload ?? buildPayload(lead, interactions);
  const sol = d.solution;
  const impact = d.impact;
  const bigNumbers = d.bigNumbers;
  const verdict = d.verdict;
  const funnel = d.funnel;
  const city = d.city.split("/")[0] ?? d.city;
  const today = stored
    ? new Date(stored.generatedAt).toLocaleDateString("pt-BR")
    : new Date().toLocaleDateString("pt-BR");
  const statusStyle = {
    ok: { dot: "#65a30d", label: "funciona" },
    alerta: { dot: "#d97706", label: "frágil" },
    gargalo: { dot: "#e11d48", label: "gargalo" },
  } as const;

  const textVersion = [
    `DIAGNÓSTICO EXECUTIVO — ${lead.name}`,
    `${lead.segment} · ${lead.city} · ${lead.instagram}`,
    `Aceleradora.i — Primeiro entender. Depois construir.`,
    "",
    verdict,
    "",
    "BIG NUMBERS",
    ...bigNumbers.map((b) => `- ${b.value} ${b.label}`),
    "",
    "EVIDÊNCIA DA DOR (verificado na prospecção)",
    d.evidence.pain ? `- Sinal observado: ${d.evidence.pain}` : "",
    d.evidence.noWebsite ? `- Presença digital: ${d.evidence.noWebsite}` : "",
    d.evidence.capacity ? `- Contexto: ${d.evidence.capacity}` : "",
    "",
    "IMPACTO NO NEGÓCIO (qualitativo — validar na conversa)",
    ...impact.map((i) => `- ${i.title}: ${i.desc}`),
    "",
    `SOLUÇÃO PROPOSTA — ${sol.offer}: ${sol.tagline}`,
    ...sol.how.map((h) => `- ${h}`),
    "",
    "PRÓXIMO PASSO",
    d.meetingAt
      ? `Reunião de diagnóstico marcada: ${fmtDate(d.meetingAt)}.`
      : `Conversa de 15 minutos para mapear a rotina${d.nextStep ? ` — ${d.nextStep}` : ""}. Ao final, o mapa fica com você, feche ou não.`,
    "",
    "Aceleradora.i · aceleradorai.com.br · Seu negócio, transformação com tecnologia.",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-black/60" role="dialog" aria-modal="true" aria-label={`Diagnóstico executivo — ${lead.name}`}>
      <div className="mx-auto my-0 w-full max-w-4xl bg-white text-[#0a1526] shadow-2xl sm:my-6 sm:rounded-3xl">
        {/* Barra de ações */}
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-[#04101f] px-4 py-3 pt-safe sm:rounded-t-3xl sm:pt-3">
          <span className="w-full text-sm font-semibold text-slate-300 sm:w-auto">
            Diagnóstico executivo · {stored ? `gerado em ${today} · salvo` : "prévia — ainda não salvo"}
          </span>
          <span className="flex min-w-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadHtml(d)}
              className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#04101f] hover:bg-slate-200"
            >
              ⬇ Baixar p/ imprimir (PDF)
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={async () => {
                setUpdating(true);
                try {
                  await api.generateDiagnosis({ leadId: lead.id });
                  invalidate();
                } catch (e) {
                  onError(e);
                } finally {
                  setUpdating(false);
                }
              }}
              className="rounded-full bg-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/25 disabled:opacity-50"
            >
              {updating ? "Atualizando…" : stored ? "Atualizar diagnóstico" : "Salvar diagnóstico"}
            </button>
            <CopyButton text={textVersion} label="Copiar" />
            <button type="button" onClick={onClose} aria-label="Fechar diagnóstico" className="rounded-full bg-white/15 px-3.5 py-2 text-sm font-semibold text-white hover:bg-white/25">
              Fechar ✕
            </button>
          </span>
        </div>

        {/* Capa */}
        <header className="bg-[#04101f] px-5 pb-8 pt-6 text-white sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Logo />
            <span className="text-xs font-medium uppercase tracking-widest text-slate-400">Diagnóstico · {today}</span>
          </div>
          <p className="mt-8 text-sm font-bold uppercase tracking-widest text-[#fb8b2c]">Diagnóstico executivo</p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            {lead.name}
          </h2>
          <p className="mt-2 text-base text-slate-300">
            {lead.segment} · {lead.city}
            {lead.instagram ? ` · ${lead.instagram}` : ""}
          </p>
          <p className="mt-6 max-w-2xl border-l-4 border-[#f96d00] pl-4 font-[family-name:var(--font-display)] text-xl font-semibold leading-snug sm:text-2xl">
            {verdict}
          </p>
          {d.evidence.reply && (
            <p className="mt-5 inline-block rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-medium text-slate-200">
              💬 Já respondeu{d.evidence.replyDate ? ` em ${fmtDate(d.evidence.replyDate)}` : ""} — conversa aberta
            </p>
          )}
        </header>

        {/* Big numbers */}
        <section aria-label="Big numbers" className="px-5 py-7 sm:px-8">
          <div className={`grid grid-cols-2 gap-3 ${bigNumbers.length >= 5 ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
            {bigNumbers.map((b) => (
              <div
                key={b.label}
                className={`rounded-2xl p-4 ${b.danger ? "bg-[#fff1e6] ring-2 ring-[#f96d00]" : "bg-[#f4f6fa]"}`}
              >
                <p
                  className={`font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight sm:text-4xl ${
                    b.danger ? "text-[#d95404]" : "text-[#04101f]"
                  }`}
                >
                  {b.value}
                </p>
                <p className="mt-1 text-xs font-semibold leading-snug text-[#55677f]">{b.label}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-[#55677f]">
            Números públicos do perfil e verificação da ficha de prospecção (bio + busca web nome+cidade). Sem estimativas financeiras do cliente.
          </p>
        </section>

        {/* Evidência */}
        <section aria-label="Evidência da dor" className="px-5 pb-7 sm:px-8">
          <h3 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">
            A evidência <span className="text-[#f96d00]">— fato, não achismo</span>
          </h3>
          <div className="mt-4 space-y-3">
            {d.evidence.pain && (
              <div className="flex gap-3 rounded-2xl bg-[#f4f6fa] p-4">
                <span aria-hidden="true" className="text-xl">⚠️</span>
                <p className="text-[15px] leading-relaxed">
                  <strong>Sinal de dor observado.</strong> {cap(d.evidence.pain)}.
                </p>
              </div>
            )}
            {d.evidence.noWebsite && (
              <div className="flex gap-3 rounded-2xl bg-[#f4f6fa] p-4">
                <span aria-hidden="true" className="text-xl">🔍</span>
                <p className="text-[15px] leading-relaxed">
                  <strong>Presença digital verificada.</strong> {cap(d.evidence.noWebsite)}.
                </p>
              </div>
            )}
            {d.evidence.capacity && (
              <div className="flex gap-3 rounded-2xl bg-[#f4f6fa] p-4">
                <span aria-hidden="true" className="text-xl">🏆</span>
                <p className="text-[15px] leading-relaxed">
                  <strong>O negócio por trás.</strong> {cap(d.evidence.capacity)} — ou seja: demanda e posicionamento existem; o que falta é o caminho.
                </p>
              </div>
            )}
            {d.evidence.reply && (
              <div className="flex gap-3 rounded-2xl bg-[#ecfccb] p-4">
                <span aria-hidden="true" className="text-xl">💬</span>
                <p className="text-[15px] leading-relaxed">
                  <strong>Conversa aberta.</strong> {d.evidence.reply}
                </p>
              </div>
            )}
          </div>

          {/* Funil hoje */}
          <h4 className="mt-7 font-[family-name:var(--font-display)] text-base font-bold">O funil de captação hoje</h4>
          <ol className="mt-3 grid gap-2 sm:grid-cols-4">
            {funnel.map((s, i) => (
              <li key={s.step} className="relative rounded-2xl border border-[#d7dfea] p-3.5">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#55677f]">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: statusStyle[s.status].dot }} aria-hidden="true" />
                  {i + 1}. {s.step}
                </p>
                <p className="mt-1.5 text-sm font-medium leading-snug">{s.detail}</p>
                <p className="mt-1 text-xs font-semibold" style={{ color: statusStyle[s.status].dot }}>
                  {statusStyle[s.status].label}
                </p>
                {i < funnel.length - 1 && (
                  <span aria-hidden="true" className="absolute -right-2 top-1/2 z-10 hidden -translate-y-1/2 text-lg font-bold text-[#f96d00] sm:block">
                    →
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>

        {/* Impacto */}
        <section aria-label="Impacto no negócio" className="bg-[#04101f] px-5 py-7 text-white sm:px-8">
          <h3 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">
            O que isso custa <span className="text-[#fb8b2c]">ao negócio</span>
          </h3>
          <p className="mt-1 text-sm text-slate-400">Impacto qualitativo, a partir dos fatos acima — os números reais saem da conversa, não de estimativa nossa.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {impact.map((item, i) => (
              <div key={item.title} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
                <p className="font-[family-name:var(--font-display)] text-3xl font-extrabold text-[#fb8b2c]">{String(i + 1).padStart(2, "0")}</p>
                <h4 className="mt-1 font-[family-name:var(--font-display)] text-base font-bold">{item.title}</h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Solução */}
        <section aria-label="Solução proposta" className="px-5 py-7 sm:px-8">
          <h3 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">
            A oportunidade <span className="text-[#f96d00]">— {sol.offer}</span>
          </h3>
          <p className="mt-1 text-[15px] text-[#55677f]">{sol.tagline}.</p>
          <ol className="mt-4 space-y-3">
            {sol.how.map((h, i) => (
              <li key={h} className="flex gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f96d00] font-[family-name:var(--font-display)] text-sm font-extrabold text-white">
                  {i + 1}
                </span>
                <p className="pt-1 text-[15px] leading-relaxed">{h}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 grid gap-2 text-center text-sm font-semibold sm:grid-cols-3">
            {[
              ["1 · Entender", "Mapeamos a rotina e onde ela trava"],
              ["2 · Dar forma", "Escopo claro para você avaliar antes"],
              ["3 · Construir", "Versão para validar com a sua equipe"],
            ].map(([t, d]) => (
              <div key={t} className="rounded-2xl bg-[#f4f6fa] p-3.5">
                <p className="font-[family-name:var(--font-display)] font-bold text-[#04101f]">{t}</p>
                <p className="mt-0.5 text-xs font-medium text-[#55677f]">{d}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-center text-sm font-semibold text-[#55677f]">Primeiro entender. Depois construir.</p>
        </section>

        {/* CTA */}
        <section aria-label="Próximo passo" className="px-5 pb-8 sm:px-8">
          <div className="rounded-3xl bg-[#f96d00] p-6 text-white sm:p-8">
            <p className="text-sm font-bold uppercase tracking-widest text-white/80">Próximo passo</p>
            <h3 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight">
              {d.meetingAt ? `Reunião marcada — ${fmtDate(d.meetingAt)}` : "15 minutos para mapear a sua rotina"}
            </h3>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/90">
              {d.meetingAt
                ? "Na conversa, percorremos este diagnóstico juntos e desenhamos o caminho: o que construir primeiro, em que ordem e com qual escopo."
                : `${d.nextStep ? `${cap(d.nextStep)}. ` : ""}Sem compromisso e sem preço de prateleira: ao final dos 15 minutos, o mapa da rotina é seu — feche ou não.`}
            </p>
            {d.whatsapp && <p className="mt-3 text-sm font-semibold">Canal atual do lead: WhatsApp {d.whatsapp}</p>}
          </div>
          <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#d7dfea] pt-4">
            <Logo light={false} />
            <p className="text-xs font-medium text-[#55677f]">
              Seu negócio, transformação com tecnologia. · aceleradorai.com.br
              {city ? ` · Diagnóstico preparado para ${city}` : ""}
            </p>
          </footer>
        </section>
      </div>
    </div>
  );
}
