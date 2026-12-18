import type * as schema from "./schema";
import { buildDiagnosis } from "./diagnosis";

type LeadRow = typeof schema.leads.$inferSelect;
type InteractionRow = typeof schema.interactions.$inferSelect;

export interface PresentationSlide {
  id: string;
  kicker: string;
  title: string;
  lead: string;
  bullets: string[];
  bigNumbers: { value: string; label: string; danger: boolean }[];
  cards: { title: string; desc: string }[];
  notes: { say: string; transition: string; time: string };
}

export interface PresentationPayload {
  leadName: string;
  segment: string;
  city: string;
  instagram: string;
  stage: string;
  meetingAt: string | null;
  nextStep: string;
  slides: PresentationSlide[];
  objections: { objection: string; answer: string; tip: string }[];
}

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const slide = (s: Partial<PresentationSlide> & Pick<PresentationSlide, "id" | "kicker" | "title" | "notes">): PresentationSlide => ({
  lead: "",
  bullets: [],
  bigNumbers: [],
  cards: [],
  ...s,
});

/**
 * Apresentação executiva para o cliente (guia do pitch), montada a partir da
 * ficha verificada e do diagnóstico. Slides 1–8 são para mostrar ao decisor;
 * notas do apresentador e objeções são apoio interno do Decio.
 * Sem preços nem prazos inventados: valor e prazo dependem do escopo.
 */
export function buildPresentation(lead: LeadRow, interactions: InteractionRow[]): PresentationPayload {
  const d = buildDiagnosis(lead, interactions);
  const city = lead.city.split("/")[0] ?? lead.city;
  const firstName = lead.name.replace(/^(Dr\.|Dra\.)\s*/i, "").split(" ")[0] ?? lead.name;
  // Pontuação de precisão é critério interno de prospecção — fora do deck do cliente.
  const bigNumbers = d.bigNumbers.filter((b) => !b.label.includes("pontuação"));
  const broken = d.bigNumbers.some((b) => b.label.includes("quebrado"));

  const slides: PresentationSlide[] = [
    slide({
      id: "capa",
      kicker: "Aceleradora.i · apresentação executiva",
      title: lead.name,
      lead: `${lead.segment} · ${lead.city}${lead.instagram ? ` · ${lead.instagram}` : ""}`,
      bullets: ["Primeiro entender. Depois construir."],
      notes: {
        say: `Abertura curta e pessoal: “${firstName}, obrigado pelo tempo. Em poucos minutos eu mostro o que observei na sua presença digital, o que isso pode estar custando e como resolveríamos — sem compromisso. No fim, você fica com o mapa, feche ou não.” Não venda ainda; prometa clareza.`,
        transition: "“Começando pelo que qualquer pessoa vê de fora, hoje…”",
        time: "1 min",
      },
    }),
    slide({
      id: "numeros",
      kicker: "O que observamos",
      title: "Reputação construída. Caminho estreito.",
      lead: d.verdict,
      bigNumbers,
      bullets: ["Números públicos do perfil e verificação da presença digital (bio + busca web)."],
      notes: {
        say: "Leia os números bons primeiro — reconheça a conquista antes de apontar o problema. Depois pause nos números em laranja: são o gargalo. Deixe o silêncio trabalhar; quem nomeia o problema é o cliente, não você.",
        transition: `“Isso não é impressão minha — deixa eu te mostrar o que foi verificado.”`,
        time: "2 min",
      },
    }),
    slide({
      id: "evidencia",
      kicker: "Evidência da dor",
      title: "Fato, não achismo",
      bullets: [
        d.evidence.pain ? `Sinal observado: ${cap(d.evidence.pain)}.` : "",
        d.evidence.noWebsite ? `Presença digital verificada: ${cap(d.evidence.noWebsite)}.` : "",
        d.evidence.capacity ? `O negócio por trás: ${cap(d.evidence.capacity)} — demanda e posicionamento existem; falta o caminho.` : "",
      ].filter(Boolean),
      cards: d.funnel.map((f) => ({ title: f.step, desc: f.detail })),
      notes: {
        say: broken
          ? "Se possível, abra o Instagram dele ao vivo e clique no link da bio na frente dele. Ver o link falhar vale mais que qualquer slide. Pergunte: “Você sabia que esse link estava assim? Quantas pessoas você acha que desistiram aí?”"
          : "Mostre a busca no Google ao vivo (nome + cidade) e compare com quem aparece com página própria. Pergunte: “Quando alguém procura em " + city + ", é assim que você quer ser encontrado?”",
        transition: "“E o que esse caminho estreito custa no dia a dia?”",
        time: "3 min",
      },
    }),
    slide({
      id: "impacto",
      kicker: "Impacto no negócio",
      title: "O que isso custa — em captação e em tempo",
      lead: "Impacto qualitativo, a partir dos fatos: os números reais da sua operação só você conhece — e é isso que mapeamos juntos.",
      cards: d.impact.map((i) => ({ title: i.title, desc: i.desc })),
      notes: {
        say: "Não invente valor financeiro. Faça o cliente calcular: “Quantos interessados por semana chegam pelo WhatsApp? Quanto tempo da equipe vai em preço, horário e endereço? Se 2 ou 3 por mês desistem no caminho, o que isso representa num procedimento premium?” Deixe ele dizer o número.",
        transition: "“Agora imagina esse mesmo funil, mas com caminho próprio…”",
        time: "3 min",
      },
    }),
    slide({
      id: "futuro",
      kicker: "Como poderia ser",
      title: "O mesmo funil, com caminho próprio",
      cards: [
        { title: "1. Ser encontrado", desc: `Quem busca em ${city} no Google — e quem vem do Instagram — encontra uma página sua, com procedimentos, credenciais e prova social.` },
        { title: "2. Entender antes de chamar", desc: "Procedimentos, indicações e diferenciais explicados: o interessado chega sabendo o que quer, não perguntando do zero." },
        { title: "3. Agendar sem atrito", desc: "Caminho direto de agendamento com pré-qualificação organizada — o WhatsApp recebe quem já está pronto para conversar." },
        { title: "4. Não perder ninguém", desc: "Lembretes, confirmações e retornos automáticos sobre a sua base: menos falta, menos conversa esquecida, mais retorno." },
      ],
      bullets: ["O Instagram continua sendo a vitrine de conteúdo — a página própria vira a porta de entrada que você controla."],
      notes: {
        say: "Descreva o futuro na rotina dele, não em tecnologia: “Sua equipe para de responder o básico e passa a atender quem já quer agendar.” Pergunte de calibragem: “Dessas quatro etapas, qual faria mais diferença hoje?” A resposta dele define o escopo.",
        transition: "“É exatamente isso que a gente constrói — em camadas, começando pelo essencial.”",
        time: "2–3 min",
      },
    }),
    slide({
      id: "solucao",
      kicker: "Solução proposta",
      title: `Começamos pela ${d.solution.offer.split(" ")[0]}`,
      lead: `${d.solution.tagline}. Sem preço de prateleira: valor e prazo saem do escopo que desenharmos juntos.`,
      bullets: d.solution.how,
      cards: [
        { title: "Vitrine — entrada", desc: "Site imersivo que apresenta o negócio com personalidade e leva ao agendamento. Para quem tem Instagram ativo e nenhum site próprio." },
        { title: "Impulso — automação", desc: "Sistemas e automações sob medida para a rotina: lembretes, confirmações, retornos e tarefas repetidas no automático." },
        { title: "Prático — assinatura", desc: "Transformar uma ideia em sistema por assinatura, quando fizer sentido evoluir para uma operação contínua." },
      ],
      notes: {
        say: "Ancore na oferta de entrada (Vitrine) e mostre Impulso/Prático como evolução, não como pacote empurrado. Se perguntar preço aqui: “Depende do escopo — por isso o próximo passo é desenhar o mapa antes de qualquer número. Você avalia com clareza, sem surpresa.”",
        transition: "“E como a gente trabalha, na prática?”",
        time: "2–3 min",
      },
    }),
    slide({
      id: "processo",
      kicker: "Como trabalhamos",
      title: "Entender → construir → acompanhar",
      cards: [
        { title: "1. Entender", desc: "Mapeamos a sua rotina e onde ela trava. Você valida o mapa antes de qualquer construção." },
        { title: "2. Dar forma", desc: "Escopo claro, com o que entra e o que fica para depois — para você avaliar antes de decidir." },
        { title: "3. Construir", desc: "Versão para validar com você e sua equipe, ajustando no caminho. Prazo definido a partir do escopo aprovado." },
        { title: "4. Acompanhar", desc: "Depois no ar, acompanhamos o uso e evoluímos: automações e melhorias conforme a operação pede." },
      ],
      bullets: ["Seu negócio, transformação com tecnologia. · aceleradorai.com.br"],
      notes: {
        say: "Reforce o risco baixo: ele aprova o mapa e o escopo antes de construir; nada de projeto fechado no escuro. Não prometa prazo em dias sem escopo — “prazo a gente fecha junto, com o escopo na mão”.",
        transition: "“Então o próximo passo é simples…”",
        time: "2 min",
      },
    }),
    slide({
      id: "cta",
      kicker: "Próximos passos",
      title: d.meetingAt ? "Vamos desenhar o seu mapa" : "15 minutos para mapear a sua rotina",
      lead: d.meetingAt
        ? "Nesta conversa, percorremos este diagnóstico juntos e desenhamos o caminho: o que construir primeiro, em que ordem e com qual escopo."
        : `${d.nextStep ? `${cap(d.nextStep)}. ` : ""}Sem compromisso: ao final dos 15 minutos, o mapa da rotina é seu — feche ou não.`,
      bullets: [
        "Você sai com o mapa da rotina e as prioridades claras.",
        "Escopo e investimento apresentados com transparência, a partir do mapa.",
        "Decisão no seu tempo — sem pressão e sem preço de prateleira.",
      ],
      notes: {
        say: "Feche com escolha, não com pergunta aberta: ofereça dois horários concretos ou o próximo passo combinado. Depois de perguntar, silêncio — quem fala primeiro depois do fechamento perde força. Se travar, vá ao apêndice de objeções (apoio interno).",
        transition: "“Qual dos dois horários funciona melhor para você?”",
        time: "1–2 min",
      },
    }),
  ];

  const objections: PresentationPayload["objections"] = [
    {
      objection: "“Já tenho Instagram e WhatsApp, funciona bem.”",
      answer: `E funciona mesmo — ${lead.followers ? `${lead.followers.toLocaleString("pt-BR")} seguidores` : "a audiência"} provam isso. A questão não é trocar o Instagram, é proteger o funil que você construiu: hoje ele depende de um único link${broken ? ", que está quebrado" : ""} e some da busca no Google em ${city}. A página própria é a porta que você controla.`,
      tip: "Valide primeiro, depois mostre o gargalo ao vivo (link da bio / busca no Google). Nunca desmereça o canal atual dele.",
    },
    {
      objection: "“Não tenho tempo para isso agora.”",
      answer: "É justamente o sintoma que a gente resolve: o processo manual consome o tempo. O mapa leva 15 minutos da sua agenda; a construção é com a gente, com poucas decisões suas nos pontos certos.",
      tip: "Transforme a objeção em evidência da dor. Ofereça o menor passo possível: os 15 minutos do mapa.",
    },
    {
      objection: "“Quanto custa?”",
      answer: "Depende do escopo — e eu prefiro não chutar um número que depois muda. Primeiro desenhamos o mapa da rotina e o que construir; aí apresento investimento e prazo com transparência, para você avaliar com clareza.",
      tip: "Nunca invente preço nem faixa sem escopo. Se insistir, volte ao valor: “antes do número, deixa eu te mostrar exatamente o que entraria”.",
    },
    {
      objection: "“Já tentei site antes e não deu resultado.”",
      answer: "Acontece muito: site parado, sem caminho de agendamento e sem ligação com a rotina, vira cartão de visita caro. Aqui a página nasce ligada ao seu funil — procedimentos, pré-qualificação e automação — e a gente acompanha depois que entra no ar.",
      tip: "Pergunte o que falhou da outra vez (“o que aconteceu?”) e diferencie pelo processo: entender → construir → acompanhar.",
    },
    {
      objection: "“Minha agenda já está cheia.”",
      answer: "Ótimo sinal — então o problema não é captar mais, é captar melhor: pré-qualificar quem chega, reduzir falta e retrabalho, e proteger a agenda de um canal único. Agenda cheia com processo manual é onde o vazamento mais custa.",
      tip: "Mude o ângulo de volume para qualidade/proteção. Pergunte sobre faltas, remarcação e tempo de resposta da equipe.",
    },
    {
      objection: "“Preciso pensar / falar com alguém.”",
      answer: "Perfeito — decisão assim merece ser pensada. Quem mais deveria ver o mapa da rotina? Posso apresentar para vocês dois juntos em 15 minutos, e aí você decide com tudo na mão.",
      tip: "Descubra quem é o outro decisor e inclua na próxima conversa. Combine data de retorno antes de encerrar — “pensar” sem data vira esquecimento.",
    },
  ];

  return {
    leadName: lead.name,
    segment: lead.segment,
    city: lead.city,
    instagram: lead.instagram,
    stage: lead.stage,
    meetingAt: lead.meetingAt,
    nextStep: lead.nextStep,
    slides,
    objections,
  };
}
