import express from "express";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { actions, type ActionName } from "./actions";
import { db, ensureSchema } from "./db";

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, actions: Object.keys(actions) });
});

/** Estado completo do CRM (atalho de leitura; a UI usa POST /api/actions). */
app.get("/api/state", async (_req, res, next) => {
  try {
    res.json(await actions.getState.handler(db, {}));
  } catch (err) {
    next(err);
  }
});

/**
 * RPC das ações do CRM: POST /api/actions { "action": "getState", "args": {} }
 * A requisição é validada com o schema zod da ação antes do handler.
 * Ações: getState, seedInitial, createLead, updateLead, setStage,
 * addInteraction, deleteInteraction, deleteLead, generateDiagnosis,
 * generatePresentation.
 */
app.post("/api/actions", async (req, res) => {
  const { action, args } = (req.body ?? {}) as { action?: string; args?: unknown };
  if (!action || !(action in actions)) {
    res.status(404).json({ error: `Ação desconhecida: ${action ?? "(vazia)"}` });
    return;
  }
  const def = actions[action as ActionName];
  try {
    const parsed = def.request.parse(args ?? {});
    const result = await def.handler(db, parsed as never);
    res.json(result ?? { ok: true });
  } catch (err) {
    if (err instanceof ZodError) {
      res.status(400).json({ error: "Dados inválidos.", issues: err.issues });
      return;
    }
    console.error(`[action ${action}]`, err);
    res.status(500).json({ error: err instanceof Error ? err.message : "Erro interno." });
  }
});

// Em produção serve o frontend buildado (dist/client) com fallback SPA.
const here = dirname(fileURLToPath(import.meta.url));
const clientDist = join(here, "../../dist/client");
if (existsSync(join(clientDist, "index.html"))) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(join(clientDist, "index.html")));
} else {
  app.get("/", (_req, res) =>
    res
      .status(200)
      .send("API do CRM no ar. Rode `npm run build` para gerar o frontend, ou `npm run dev` para desenvolver."),
  );
}

const port = Number(process.env.PORT ?? 3001);

async function start() {
  await ensureSchema();
  // Primeira execução: popula com os leads reais das três levas + reservas
  // e gera diagnóstico/apresentação dos leads quentes. Desligue com
  // SEED_ON_START=false (o seed nunca sobrescreve dados existentes).
  if (process.env.SEED_ON_START !== "false") {
    const { seeded } = (await actions.seedInitial.handler(db, {})) as { seeded: number };
    if (seeded > 0) console.log(`Seed inicial: ${seeded} leads inseridos.`);
    const state = (await actions.getState.handler(db, {})) as {
      leads: { id: number; stage: string }[];
      diagnoses: { leadId: number }[];
    };
    const hot = state.leads.filter((l) =>
      ["respondeu", "qualificacao", "reuniao", "proposta"].includes(l.stage),
    );
    for (const lead of hot) {
      if (!state.diagnoses.some((d) => d.leadId === lead.id)) {
        await actions.generateDiagnosis.handler(db, { leadId: lead.id });
        await actions.generatePresentation.handler(db, { leadId: lead.id });
        console.log(`Diagnóstico + apresentação gerados para o lead ${lead.id}.`);
      }
    }
  }
  app.listen(port, () => {
    console.log(`CRM de Prospecção Aceleradora.i em http://localhost:${port}`);
  });
}

start().catch((err) => {
  console.error("Falha ao iniciar:", err);
  process.exit(1);
});
