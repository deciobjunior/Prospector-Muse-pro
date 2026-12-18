import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiResponse } from "./api";
import { api } from "./api";

type State = ApiResponse<typeof api, "getState">;
type Lead = State["leads"][number];
export type PresentationPayload = State["presentations"][number]["payload"];
export type StoredPresentation = State["presentations"][number];
type Slide = PresentationPayload["slides"][number];

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML autônomo da apresentação — abre offline, navega com setas/teclado/toque.
 *  Versão do cliente: sem notas e sem objeções. Versão interna: com tudo. */
function downloadHtml(p: PresentationPayload, includeNotes: boolean) {
  const slideHtml = (s: Slide, i: number) => `
<section class="slide${s.id === "capa" ? " capa" : ""}${s.id === "cta" ? " cta" : ""}">
  <p class="logo">Aceleradora<span>.i</span></p>
  <p class="kicker">${esc(s.kicker)}</p>
  <h1>${esc(s.title)}</h1>
  ${s.lead ? `<p class="lead">${esc(s.lead)}</p>` : ""}
  ${s.bigNumbers.length ? `<div class="bns">${s.bigNumbers.map((b) => `<div class="bn${b.danger ? " danger" : ""}"><p class="v">${esc(b.value)}</p><p class="l">${esc(b.label)}</p></div>`).join("")}</div>` : ""}
  ${s.cards.length ? `<div class="cards">${s.cards.map((c) => `<div class="card"><h3>${esc(c.title)}</h3><p>${esc(c.desc)}</p></div>`).join("")}</div>` : ""}
  ${s.bullets.length ? `<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
  ${includeNotes ? `<aside class="notes"><p class="nt">🎤 Notas do apresentador · ${esc(s.notes.time)} — uso interno, não mostrar ao cliente</p><p>${esc(s.notes.say)}</p><p><strong>Transição:</strong> ${esc(s.notes.transition)}</p></aside>` : ""}
  <p class="foot">Aceleradora.i · Seu negócio, transformação com tecnologia. <span>${i + 1}</span></p>
</section>`;
  const objections = includeNotes
    ? p.objections.map((o, i) => `
<section class="slide interno">
  <p class="logo">Aceleradora<span>.i</span></p>
  <p class="kicker interno-k">⚠️ Apoio interno — quebra de objeções · não mostrar ao cliente</p>
  <h1>${esc(o.objection)}</h1>
  <p class="lead">${esc(o.answer)}</p>
  <aside class="notes"><p class="nt">🎤 Como conduzir</p><p>${esc(o.tip)}</p></aside>
  <p class="foot">Aceleradora.i · apoio interno <span>${p.slides.length + i + 1}</span></p>
</section>`).join("")
    : "";
  const total = p.slides.length + (includeNotes ? p.objections.length : 0);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Apresentação — ${esc(p.leadName)} · Aceleradora.i${includeNotes ? " (uso interno, com notas)" : ""}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#04101f;color:#fff}
.slide{display:none;min-height:100dvh;padding:40px clamp(20px,6vw,72px) 84px;flex-direction:column;justify-content:center;max-width:1100px;margin:0 auto}
.slide.on{display:flex}
.logo{font-weight:800;font-size:20px;margin:0 0 8vh}.logo span{color:#f96d00}
.kicker{color:#fb8b2c;font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:13px;margin:0}
.kicker.interno-k{color:#fbbf24}
h1{font-size:clamp(32px,6vw,58px);line-height:1.05;letter-spacing:-.02em;margin:10px 0}
.capa h1{font-size:clamp(44px,9vw,84px)}
.lead{font-size:clamp(17px,2.4vw,22px);line-height:1.5;color:#cbd5e1;max-width:820px}
.bns{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin:26px 0}
.bn{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:20px}
.bn.danger{background:rgba(249,109,0,.14);box-shadow:inset 0 0 0 2px #f96d00}
.bn .v{font-size:44px;font-weight:800;margin:0}.bn.danger .v{color:#fb8b2c}
.bn .l{font-size:13px;font-weight:600;color:#cbd5e1;margin:6px 0 0}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin:22px 0}
.card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:18px}
.card h3{margin:0 0 8px;font-size:17px}.card p{margin:0;color:#cbd5e1;line-height:1.55;font-size:15px}
ul{font-size:clamp(16px,2vw,19px);line-height:1.6;color:#e2e8f0;padding-left:22px;max-width:860px}
li{margin:8px 0}
.cta{background:linear-gradient(160deg,#04101f 55%,rgba(249,109,0,.35))}
.interno{box-shadow:inset 0 0 0 3px rgba(251,191,36,.55)}
.notes{margin-top:26px;background:#fffbeb;color:#451a03;border:2px dashed #f59e0b;border-radius:16px;padding:16px 18px;line-height:1.55;font-size:15px;max-width:860px}
.notes .nt{font-weight:800;margin:0 0 6px}
.foot{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:space-between;padding:14px clamp(20px,6vw,72px);color:#64748b;font-size:13px;background:rgba(4,16,31,.85)}
nav{position:fixed;right:16px;bottom:48px;display:flex;gap:8px;z-index:5}
nav button{background:#f96d00;color:#fff;border:0;border-radius:999px;width:52px;height:52px;font-size:22px;font-weight:800;cursor:pointer}
#counter{position:fixed;left:16px;bottom:58px;color:#94a3b8;font-weight:700;font-size:14px;z-index:5}
@media print{body{background:#04101f;-webkit-print-color-adjust:exact;print-color-adjust:exact}.slide{display:flex!important;break-after:page;min-height:auto}nav,#counter{display:none}.foot{position:static}}
</style></head><body>
${p.slides.map(slideHtml).join("")}${objections}
<p id="counter"></p>
<nav><button id="prev" aria-label="Slide anterior">←</button><button id="next" aria-label="Próximo slide">→</button></nav>
<script>
var slides=[].slice.call(document.querySelectorAll('.slide')),i=0,total=${total};
function show(n){i=Math.max(0,Math.min(slides.length-1,n));slides.forEach(function(s,k){s.classList.toggle('on',k===i)});document.getElementById('counter').textContent=(i+1)+' / '+total;window.scrollTo(0,0)}
document.getElementById('next').onclick=function(){show(i+1)};
document.getElementById('prev').onclick=function(){show(i-1)};
document.addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key===' '||e.key==='PageDown')show(i+1);if(e.key==='ArrowLeft'||e.key==='PageUp')show(i-1);if(e.key==='Home')show(0);if(e.key==='End')show(slides.length-1)});
var tx=null;document.addEventListener('touchstart',function(e){tx=e.touches[0].clientX},{passive:true});
document.addEventListener('touchend',function(e){if(tx===null)return;var dx=e.changedTouches[0].clientX-tx;if(dx<-50)show(i+1);if(dx>50)show(i-1);tx=null},{passive:true});
show(0);
</script></body></html>`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const slug = p.leadName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-");
  a.download = `apresentacao-${slug}${includeNotes ? "-interno-com-notas" : ""}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function Logo() {
  return (
    <span className="inline-flex items-center gap-2" aria-label="Aceleradora.i">
      <svg width="30" height="22" viewBox="0 0 32 24" aria-hidden="true">
        <path d="M2 22 L16 2 L30 22" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11 22 L16 13" fill="none" stroke="#f96d00" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-white">
        Aceleradora<span className="text-[#f96d00]">.i</span>
      </span>
    </span>
  );
}

export function Apresentacao({
  lead,
  stored,
  onClose,
  onError,
  invalidate,
}: {
  lead: Lead;
  stored: StoredPresentation | null;
  onClose: () => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
}) {
  const [payload, setPayload] = useState<PresentationPayload | null>(stored?.payload ?? null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(stored?.generatedAt ?? null);
  const [busy, setBusy] = useState(false);
  const [index, setIndex] = useState(0);
  const [presenter, setPresenter] = useState(true);
  const [internal, setInternal] = useState(false);
  const touchX = useRef<number | null>(null);

  const generate = useCallback(async () => {
    setBusy(true);
    try {
      const r = await api.generatePresentation({ leadId: lead.id });
      setPayload(r.presentation);
      setGeneratedAt(r.generatedAt);
      invalidate();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }, [lead.id, invalidate, onError]);

  // Sem apresentação salva: gera e persiste ao abrir (lead quente sempre pronto).
  useEffect(() => {
    if (!stored && !payload) void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const deck = useMemo(() => {
    if (!payload) return [];
    const main = payload.slides.map((s) => ({ kind: "slide" as const, slide: s }));
    if (!internal) return main;
    return [
      ...main,
      ...payload.objections.map((o) => ({ kind: "objection" as const, objection: o })),
    ];
  }, [payload, internal]);

  const go = useCallback(
    (n: number) => setIndex(Math.max(0, Math.min(deck.length - 1, n))),
    [deck.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); go(index + 1); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(index - 1); }
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, onClose]);

  useEffect(() => { if (index > deck.length - 1) setIndex(Math.max(0, deck.length - 1)); }, [deck.length, index]);

  const current = deck[index];
  const btn = "rounded-full px-2.5 py-1.5 text-xs font-semibold sm:px-3.5 sm:py-2 sm:text-sm";
  const toggle = (on: boolean) =>
    `${btn} ${on ? "bg-[#f96d00] text-white" : "bg-white/10 text-slate-200 hover:bg-white/20"}`;

  return (
    <div className="fixed inset-0 z-40 flex h-dvh flex-col bg-[#04101f] text-white" role="dialog" aria-modal="true" aria-label={`Apresentação para o cliente — ${lead.name}`}>
      {/* Barra superior */}
      <div className="flex flex-wrap items-center gap-2 px-4 pb-2 pt-safe sm:pt-3">
        <span className="mr-1 min-w-0 truncate text-sm font-semibold text-slate-300">
          🎤 Apresentação · {lead.name}
          {generatedAt ? ` · salva ${new Date(generatedAt).toLocaleDateString("pt-BR")}` : busy ? " · gerando…" : ""}
        </span>
        <span className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={presenter} aria-label={`Notas do apresentador ${presenter ? "ON" : "OFF"}`} onClick={() => setPresenter(!presenter)} className={toggle(presenter)}>
            🎤 Notas {presenter ? "ON" : "OFF"}
          </button>
          <button type="button" aria-pressed={internal} aria-label={`Apoio interno: objeções ${internal ? "ON" : "OFF"}`} onClick={() => setInternal(!internal)} className={toggle(internal)}>
            ⚠️ Objeções {internal ? "ON" : "OFF"}
          </button>
          {payload && (
            <>
              <button type="button" aria-label="Baixar HTML (cliente)" onClick={() => downloadHtml(payload, false)} className={`${btn} bg-white font-bold text-[#04101f] hover:bg-slate-200`}>
                ⬇ HTML cliente
              </button>
              <button type="button" aria-label="Baixar c/ notas (interno)" onClick={() => downloadHtml(payload, true)} className={`${btn} bg-white/10 text-slate-200 hover:bg-white/20`}>
                ⬇ c/ notas
              </button>
            </>
          )}
          <button type="button" disabled={busy} onClick={() => void generate()} className={`${btn} bg-white/10 text-slate-200 hover:bg-white/20 disabled:opacity-50`}>
            {busy ? "Gerando…" : "Atualizar"}
          </button>
          <button type="button" onClick={onClose} aria-label="Fechar apresentação" className={`${btn} bg-white/15 text-white hover:bg-white/25`}>
            ✕
          </button>
        </span>
      </div>
      <p className="truncate px-4 pb-1 text-[11px] text-slate-400">
        {presenter
          ? "Notas amarelas = só para você. Desligue antes de compartilhar a tela."
          : "Modo cliente: só os slides, sem notas."}
        {internal ? " Objeções no fim do deck (interno)." : ""}
      </p>

      {/* Slide */}
      <div
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-8"
        onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          if (touchX.current == null) return;
          const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
          if (dx < -50) go(index + 1);
          if (dx > 50) go(index - 1);
          touchX.current = null;
        }}
      >
        {!payload && <p className="py-20 text-center text-slate-300">Gerando a apresentação a partir da ficha…</p>}
        {payload && current?.kind === "slide" && (
          <article
            className={`mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center rounded-3xl px-5 py-8 ring-1 ring-white/10 sm:px-10 ${
              current.slide.id === "cta" ? "bg-gradient-to-br from-white/5 to-[#f96d00]/30" : "bg-white/[0.04]"
            }`}
            aria-label={`Slide ${index + 1} de ${deck.length}: ${current.slide.title}`}
          >
            <Logo />
            <p className="mt-8 text-xs font-bold uppercase tracking-[0.18em] text-[#fb8b2c] sm:text-sm">{current.slide.kicker}</p>
            <h2 className={`mt-2 font-[family-name:var(--font-display)] font-extrabold leading-[1.05] tracking-tight ${current.slide.id === "capa" ? "text-5xl sm:text-7xl" : "text-4xl sm:text-6xl"}`}>
              {current.slide.title}
            </h2>
            {current.slide.lead && <p className="mt-4 max-w-3xl text-lg leading-relaxed text-slate-300 sm:text-xl">{current.slide.lead}</p>}
            {current.slide.bigNumbers.length > 0 && (
              <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {current.slide.bigNumbers.map((b) => (
                  <div key={b.label} className={`rounded-2xl p-4 ${b.danger ? "bg-[#f96d00]/15 ring-2 ring-[#f96d00]" : "bg-white/[0.06] ring-1 ring-white/10"}`}>
                    <p className={`font-[family-name:var(--font-display)] text-4xl font-extrabold tracking-tight sm:text-5xl ${b.danger ? "text-[#fb8b2c]" : ""}`}>{b.value}</p>
                    <p className="mt-1 text-xs font-semibold leading-snug text-slate-300">{b.label}</p>
                  </div>
                ))}
              </div>
            )}
            {current.slide.cards.length > 0 && (
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {current.slide.cards.map((c) => (
                  <div key={c.title} className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                    <h3 className="font-[family-name:var(--font-display)] text-base font-bold">{c.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-300">{c.desc}</p>
                  </div>
                ))}
              </div>
            )}
            {current.slide.bullets.length > 0 && (
              <ul className={`mt-6 max-w-3xl space-y-2 ${current.slide.id === "capa" ? "list-none pl-0" : "list-disc pl-5"}`}>
                {current.slide.bullets.map((b) => (
                  <li key={b} className={current.slide.id === "capa" ? "font-[family-name:var(--font-display)] text-2xl font-bold text-[#fb8b2c] sm:text-3xl" : "text-base leading-relaxed text-slate-200 sm:text-lg"}>
                    {b}
                  </li>
                ))}
              </ul>
            )}
            {presenter && (
              <aside className="mt-8 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 text-amber-950" aria-label="Notas do apresentador">
                <p className="text-sm font-extrabold">🎤 Notas do apresentador · {current.slide.notes.time} — só para você, não mostrar ao cliente</p>
                <p className="mt-1.5 text-[15px] leading-relaxed">{current.slide.notes.say}</p>
                <p className="mt-2 text-[15px]"><strong>Transição:</strong> {current.slide.notes.transition}</p>
              </aside>
            )}
          </article>
        )}
        {payload && current?.kind === "objection" && (
          <article
            className="mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center rounded-3xl bg-amber-400/[0.07] px-5 py-8 ring-2 ring-dashed ring-amber-400/70 sm:px-10"
            aria-label={`Apoio interno — objeção: ${current.objection.objection}`}
          >
            <Logo />
            <p className="mt-8 text-xs font-bold uppercase tracking-[0.18em] text-amber-300 sm:text-sm">⚠️ Apoio interno — quebra de objeções · não mostrar ao cliente</p>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
              {current.objection.objection}
            </h2>
            <p className="mt-5 max-w-3xl text-lg leading-relaxed text-slate-200 sm:text-xl">{current.objection.answer}</p>
            <aside className="mt-8 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 text-amber-950">
              <p className="text-sm font-extrabold">🎤 Como conduzir</p>
              <p className="mt-1.5 text-[15px] leading-relaxed">{current.objection.tip}</p>
            </aside>
          </article>
        )}
      </div>

      {/* Navegação */}
      <div className="px-4 pb-safe">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 pb-3 pt-1">
          <button type="button" aria-label="Slide anterior" disabled={index === 0} onClick={() => go(index - 1)} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-xl font-bold hover:bg-white/20 disabled:opacity-30">
            ←
          </button>
          <div className="min-w-0 flex-1">
            <div className="h-1.5 overflow-hidden rounded bg-white/10" aria-hidden="true">
              <div className="h-full rounded bg-[#f96d00] transition-all" style={{ width: deck.length ? `${((index + 1) / deck.length) * 100}%` : "0%" }} />
            </div>
            <p className="mt-1.5 flex flex-wrap gap-1" aria-label={`Slide ${index + 1} de ${deck.length}`}>
              {deck.map((d, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Ir para o slide ${i + 1}${d.kind === "objection" ? " (objeção, interno)" : `: ${d.slide.title}`}`}
                  aria-current={i === index}
                  onClick={() => go(i)}
                  className={`h-6 min-w-6 rounded-full px-1 text-[11px] font-bold ${i === index ? "bg-[#f96d00] text-white" : d.kind === "objection" ? "bg-amber-400/20 text-amber-200" : "bg-white/10 text-slate-300"}`}
                >
                  {i + 1}
                </button>
              ))}
              <span className="ml-2 self-center text-xs font-semibold text-slate-400">
                {index + 1} / {deck.length}{internal && payload ? ` (${payload.slides.length} do cliente + ${payload.objections.length} objeções)` : " slides do cliente"} · setas, espaço ou deslize
              </span>
            </p>
          </div>
          <button type="button" aria-label="Próximo slide" disabled={index >= deck.length - 1} onClick={() => go(index + 1)} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#f96d00] text-xl font-bold text-white hover:bg-[#e05f00] disabled:opacity-30">
            →
          </button>
        </div>
      </div>
    </div>
  );
}
