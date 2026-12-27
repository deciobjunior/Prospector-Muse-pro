import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type CommentStage, type CommentStatus, type CommentSuggestion } from "./api";

/**
 * Comentários estratégicos (aquecimento em posts de leads/parceiros).
 * A rotina diária insere sugestões via API; aqui o Decio aprova, recusa,
 * edita o texto e marca como publicado depois de comentar no Instagram.
 * Nada é publicado automaticamente.
 */

const STAGE_LABEL: Record<CommentStage, string> = {
  nova_aquecimento: "Nova em aquecimento",
  abordada_followup: "Abordada em follow-up",
  respondeu: "Respondeu",
  parceiro: "Parceiro / distribuidor",
};
const STAGE_COLOR: Record<CommentStage, string> = {
  nova_aquecimento: "#2563eb",
  abordada_followup: "#d97706",
  respondeu: "#65a30d",
  parceiro: "#7c3aed",
};

function fmtDay(iso: string): string {
  const [y = "", m = "", d = ""] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function Comentarios({ onError }: { onError: (e: unknown) => void }) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["comment-suggestions"],
    queryFn: () => api.listCommentSuggestions({ limit: 200 }),
  });
  const summary = useQuery({
    queryKey: ["comment-summary"],
    queryFn: () => api.commentSuggestionsSummary({}),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["comment-suggestions"] });
    queryClient.invalidateQueries({ queryKey: ["comment-summary"] });
  };

  const update = useMutation({
    mutationFn: (args: {
      id: number;
      status?: CommentStatus;
      suggestedComment?: string;
    }) => api.updateCommentSuggestion(args),
    onSuccess: invalidate,
    onError,
  });

  const suggestions = list.data?.suggestions ?? [];
  const pendentes = suggestions.filter((s) => s.status === "aguardando_aprovacao");
  const aprovados = suggestions.filter((s) => s.status === "aprovado");
  const publicados = suggestions.filter((s) => s.status === "publicado").slice(0, 20);
  const recusados = suggestions.filter((s) => s.status === "recusado").slice(0, 10);
  const hoje = summary.data;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-xl font-extrabold">
            Comentários estratégicos
          </h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">
            Aquecimento em posts de leads e parceiros. A rotina sugere, você aprova — nada é
            publicado sem o seu ok.
          </p>
        </div>
        {hoje && (
          <p className="rounded-full bg-[var(--surface)] px-4 py-1.5 text-sm font-semibold">
            Hoje ({fmtDay(hoje.date)}): {hoje.total} sugestões · {hoje.aguardando_aprovacao}{" "}
            aguardando · {hoje.aprovado} aprovadas · {hoje.publicado} publicadas
            {hoje.pendentesTotal > hoje.aguardando_aprovacao &&
              ` · ${hoje.pendentesTotal} pendentes no total`}
          </p>
        )}
      </div>

      {list.isPending && <p className="py-16 text-center text-[var(--dim)]">Carregando sugestões…</p>}
      {list.error && (
        <div className="py-16 text-center">
          <p className="text-[var(--rose)]">Não foi possível carregar as sugestões.</p>
          <button
            type="button"
            onClick={() => list.refetch()}
            className="mt-3 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)]"
          >
            Tentar de novo
          </button>
        </div>
      )}

      {list.data && suggestions.length === 0 && (
        <div className="mt-6 rounded-3xl bg-[var(--surface)] p-8 text-center">
          <p className="font-semibold">Nenhuma sugestão ainda.</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">
            A rotina diária de comentários (dias úteis, ~9h) insere aqui até 5 posts de leads e
            parceiros com o comentário sugerido para sua aprovação.
          </p>
        </div>
      )}

      <Section
        title={`Aguardando aprovação (${pendentes.length})`}
        empty="Nada aguardando. Quando a rotina sugerir, aparece aqui."
        show={suggestions.length > 0}
      >
        {pendentes.map((s) => (
          <SuggestionCard
            key={s.id}
            s={s}
            busy={update.isPending}
            onUpdate={(args) => update.mutate({ id: s.id, ...args })}
          />
        ))}
      </Section>

      <Section
        title={`Aprovados — prontos para publicar (${aprovados.length})`}
        empty="Nenhum aprovado aguardando publicação."
        show={suggestions.length > 0}
      >
        {aprovados.map((s) => (
          <SuggestionCard
            key={s.id}
            s={s}
            busy={update.isPending}
            onUpdate={(args) => update.mutate({ id: s.id, ...args })}
          />
        ))}
      </Section>

      {publicados.length > 0 && (
        <Section title="Publicados recentes" show>
          {publicados.map((s) => (
            <SuggestionCard
              key={s.id}
              s={s}
              busy={update.isPending}
              onUpdate={(args) => update.mutate({ id: s.id, ...args })}
            />
          ))}
        </Section>
      )}

      {recusados.length > 0 && (
        <Section title="Recusados recentes" show>
          {recusados.map((s) => (
            <SuggestionCard
              key={s.id}
              s={s}
              busy={update.isPending}
              onUpdate={(args) => update.mutate({ id: s.id, ...args })}
            />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  empty,
  show,
  children,
}: {
  title: string;
  empty?: string;
  show: boolean;
  children?: React.ReactNode;
}) {
  if (!show) return null;
  const hasChildren = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className="mt-8">
      <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--dim)]">{title}</h3>
      {hasChildren ? (
        <div className="mt-3 grid gap-3">{children}</div>
      ) : (
        empty && <p className="mt-2 text-sm text-[var(--dim)]">{empty}</p>
      )}
    </section>
  );
}

function SuggestionCard({
  s,
  busy,
  onUpdate,
}: {
  s: CommentSuggestion;
  busy: boolean;
  onUpdate: (args: { status?: CommentStatus; suggestedComment?: string }) => void;
}) {
  const [text, setText] = useState(s.suggestedComment);
  const [copied, setCopied] = useState(false);
  const dirty = text.trim() !== s.suggestedComment && text.trim().length > 0;
  const editable = s.status === "aguardando_aprovacao" || s.status === "aprovado";

  const act = (status: CommentStatus) =>
    onUpdate(dirty ? { status, suggestedComment: text.trim() } : { status });

  return (
    <article className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`https://www.instagram.com/${s.username}/`}
          target="_blank"
          rel="noreferrer"
          className="font-bold hover:underline"
        >
          @{s.username}
        </a>
        {s.leadName && <span className="text-sm text-[var(--dim)]">{s.leadName}</span>}
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white"
          style={{ background: STAGE_COLOR[s.stage] }}
        >
          {STAGE_LABEL[s.stage]}
        </span>
        {s.followFirst && (
          <span className="rounded-full bg-[var(--amber-bg)] px-2.5 py-0.5 text-xs font-extrabold text-[var(--amber)] ring-1 ring-[var(--amber)]">
            Seguir primeiro
          </span>
        )}
        <span className="ml-auto text-xs text-[var(--dim)]">{fmtDay(s.suggestionDate)}</span>
      </div>

      {s.subject && <p className="mt-2 text-sm text-[var(--dim)]">{s.subject}</p>}
      <p className="mt-1 text-sm">
        <a
          href={s.postUrl}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-[#f96d00] hover:underline"
        >
          Abrir post no Instagram ↗
        </a>
      </p>

      <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
        Comentário sugerido
      </label>
      {editable ? (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={1000}
          className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm outline-none focus:border-[#f96d00]"
        />
      ) : (
        <p className="mt-1 rounded-xl bg-[var(--bg)] px-3 py-2.5 text-sm">{s.suggestedComment}</p>
      )}
      {s.notes && <p className="mt-2 text-xs text-[var(--dim)]">Obs.: {s.notes}</p>}
      {s.status === "publicado" && s.publishedAt && (
        <p className="mt-2 text-xs font-semibold text-[var(--lime)]">
          Publicado em {fmtDay(s.publishedAt)}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {s.status === "aguardando_aprovacao" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => act("aprovado")}
              className="rounded-full bg-[#f96d00] px-4 py-2 text-sm font-bold text-white hover:bg-[#e05f00] disabled:opacity-60"
            >
              Aprovar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act("recusado")}
              className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold text-[var(--dim)] hover:text-[var(--rose)] disabled:opacity-60"
            >
              Recusar
            </button>
          </>
        )}
        {s.status === "aprovado" && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => act("publicado")}
              className="rounded-full bg-[#15803d] px-4 py-2 text-sm font-bold text-white hover:bg-[#166534] disabled:opacity-60"
            >
              Marcar publicado
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => act("recusado")}
              className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold text-[var(--dim)] hover:text-[var(--rose)] disabled:opacity-60"
            >
              Recusar
            </button>
          </>
        )}
        {(s.status === "recusado" || s.status === "publicado") && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onUpdate({ status: "aguardando_aprovacao" })}
            className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold text-[var(--dim)] disabled:opacity-60"
          >
            Voltar para aguardando
          </button>
        )}
        {editable && dirty && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onUpdate({ suggestedComment: text.trim() })}
            className="rounded-full bg-[var(--ink)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            Salvar edição
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(text.trim());
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="rounded-full bg-[var(--surface2)] px-4 py-2 text-sm font-semibold text-[var(--dim)]"
        >
          {copied ? "Copiado ✓" : "Copiar comentário"}
        </button>
      </div>
    </article>
  );
}
