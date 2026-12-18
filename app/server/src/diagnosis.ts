import type * as schema from "./schema";

type LeadRow = typeof schema.leads.$inferSelect;
type InteractionRow = typeof schema.interactions.$inferSelect;

export interface DiagnosisPayload {
  leadName: string;
  segment: string;
  city: string;
  instagram: string;
  stage: string;
  verdict: string;
  bigNumbers: { value: string; label: string; danger: boolean }[];
  evidence: { pain: string; noWebsite: string; capacity: string; reply: string; replyDate: string };
  funnel: { step: string; detail: string; status: "ok" | "alerta" | "gargalo" }[];
  impact: { title: string; desc: string }[];
  solution: { offer: string; tagline: string; how: string[] };
  nextStep: string;
  meetingAt: string | null;
  whatsapp: string;
}

const fmtNum = (n: number) => n.toLocaleString("pt-BR");

function facts(lead: LeadRow) {
  const blob = `${lead.pain} ${lead.noWebsite} ${lead.capacity}`.toLowerCase();
  const posts = lead.igInfo.match(/([\d.]+)\s*posts/i)?.[1] ?? null;
  const patients = blob.match(/(\+?\s*[\d.]+\s*pacientes)/i)?.[1]?.replace(/\s+/g, " ") ?? null;
  const broken = /malformad|quebrad|inválid|incompleto|sem o 9|sem código|não funciona/.test(blob);
  const singleChannel = /único|só (por |pelo )?whatsapp|só link|apenas (o |um )?whatsapp|100% manual|manual/.test(blob);
  const aggregator = /agregador|linktree|link na bio/.test(blob);
  const noSite = lead.noWebsite.trim().length > 0;
  return { posts, patients, broken, singleChannel, aggregator, noSite };
}

function solutionFor(lead: LeadRow): DiagnosisPayload["solution"] {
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

/**
 * Monta o diagnóstico executivo a partir dos campos verificados da ficha.
 * Nenhum número financeiro do cliente é estimado: impacto é qualitativo.
 */
export function buildDiagnosis(lead: LeadRow, interactions: InteractionRow[]): DiagnosisPayload {
  const f = facts(lead);
  const city = lead.city.split("/")[0] ?? lead.city;
  const lastReply = [...interactions].reverse().find((i) => i.kind === "resposta");

  const bigNumbers: DiagnosisPayload["bigNumbers"] = [];
  if (lead.followers != null)
    bigNumbers.push({ value: fmtNum(lead.followers), label: "seguidores no Instagram", danger: false });
  if (f.patients)
    bigNumbers.push({ value: f.patients.replace(/\s*pacientes/i, ""), label: "pacientes (alegado na bio)", danger: false });
  else if (f.posts) bigNumbers.push({ value: f.posts, label: "posts publicados", danger: false });
  if (f.noSite) bigNumbers.push({ value: "0", label: "site próprio", danger: true });
  if (f.singleChannel || f.broken)
    bigNumbers.push({
      value: "1",
      label: f.broken ? "canal de agendamento — e quebrado" : "canal de agendamento (WhatsApp manual)",
      danger: true,
    });
  if (lead.score != null)
    bigNumbers.push({ value: `${lead.score}/10`, label: "pontuação de precisão do diagnóstico", danger: false });

  const verdict = f.broken
    ? "Audiência e reputação construídas — mas o caminho até a agenda passa por um único link, e ele está quebrado."
    : f.noSite
      ? "Audiência e reputação construídas — mas sem página própria, a captação depende de um canal manual e some da busca no Google."
      : "Presença digital incompleta para o tamanho da operação: a captação ainda depende de processo manual.";

  const impact: DiagnosisPayload["impact"] = [];
  if (f.broken) {
    impact.push({
      title: "Um link quebrado no meio do funil",
      desc: "Quem decide agendar clica no único caminho disponível e encontra um link malformado. Parte dessas pessoas não volta para tentar de novo — e esse vazamento é invisível, porque ninguém avisa que desistiu.",
    });
  } else if (f.singleChannel) {
    impact.push({
      title: "Funil inteiro num canal só",
      desc: "Toda a captação depende de um único link e de resposta manual. Se esse canal trava — equipe ocupada, mensagem perdida, conta com problema — a agenda sente no mesmo dia.",
    });
  }
  if (f.noSite) {
    impact.push({
      title: `Invisível para quem busca no Google em ${city}`,
      desc: "Quem procura o serviço na cidade encontra concorrentes com página própria e, no máximo, um perfil de Instagram. A reputação construída no conteúdo não aparece onde a decisão de compra começa.",
    });
  }
  impact.push({
    title: "Captação 100% manual, sem pré-qualificação",
    desc: "Cada interessado vira uma conversa do zero no WhatsApp: preço, horário, endereço, dúvidas repetidas. Sem página de procedimentos e sem triagem, a equipe gasta tempo com quem ainda nem sabe se é o perfil certo.",
  });
  impact.push({
    title: "Audiência grande, ativo emprestado",
    desc:
      lead.followers != null
        ? `${fmtNum(lead.followers)} seguidores vivem numa plataforma que não é sua: alcance, link e regras mudam sem aviso. Sem canal próprio, não há base para remarketing, retorno de pacientes ou campanhas.`
        : "A audiência vive numa plataforma que não é sua: alcance, link e regras mudam sem aviso. Sem canal próprio, não há base para retorno de clientes ou campanhas.",
  });

  return {
    leadName: lead.name,
    segment: lead.segment,
    city: lead.city,
    instagram: lead.instagram,
    stage: lead.stage,
    verdict,
    bigNumbers,
    evidence: {
      pain: lead.pain,
      noWebsite: lead.noWebsite,
      capacity: lead.capacity,
      reply: lastReply?.text ?? "",
      replyDate: lastReply?.date ?? "",
    },
    funnel: [
      {
        step: "Audiência",
        detail: lead.followers != null ? `${fmtNum(lead.followers)} seguidores${f.posts ? ` · ${f.posts} posts` : ""}` : "Instagram ativo",
        status: "ok",
      },
      {
        step: "Caminho de contato",
        detail: f.broken ? "Link de WhatsApp da bio malformado" : f.aggregator ? "Agregador de links, sem página própria" : "Link único na bio",
        status: f.broken ? "gargalo" : "alerta",
      },
      { step: "Atendimento", detail: "WhatsApp 100% manual, sem pré-qualificação", status: "alerta" },
      { step: "Agenda", detail: "Depende de quem responde — e de responder a tempo", status: "alerta" },
    ],
    impact,
    solution: solutionFor(lead),
    nextStep: lead.nextStep,
    meetingAt: lead.meetingAt,
    whatsapp: lead.whatsapp,
  };
}
