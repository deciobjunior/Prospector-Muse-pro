/**
 * Seed manual: `npm run seed`
 * Insere os leads das três levas + reservas somente se o banco estiver
 * vazio (nunca sobrescreve edições) e gera diagnóstico/apresentação dos
 * leads quentes que ainda não tiverem.
 */
import { actions } from "./actions";
import { db, ensureSchema } from "./db";

await ensureSchema();
const { seeded } = (await actions.seedInitial.handler(db, {})) as { seeded: number };
console.log(seeded > 0 ? `${seeded} leads inseridos.` : "Banco já tinha leads; nada inserido.");
const state = (await actions.getState.handler(db, {})) as {
  leads: { id: number; name: string; stage: string }[];
  diagnoses: { leadId: number }[];
};
for (const lead of state.leads) {
  const hot = ["respondeu", "qualificacao", "reuniao", "proposta"].includes(lead.stage);
  if (hot && !state.diagnoses.some((d) => d.leadId === lead.id)) {
    await actions.generateDiagnosis.handler(db, { leadId: lead.id });
    await actions.generatePresentation.handler(db, { leadId: lead.id });
    console.log(`Diagnóstico + apresentação: ${lead.name}`);
  }
}
process.exit(0);
