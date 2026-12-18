# CRM de Prospecção Aceleradora.i

Ferramenta de prospecção e CRM da Aceleradora.i: painel do funil, leads em
lista/kanban, ficha com diagnóstico detalhado, diagnóstico executivo visual
(big numbers, evidência da dor, impacto, solução) e apresentação em slides
para o cliente com notas do apresentador e quebra de objeções — tudo com a
identidade visual da Aceleradora.i (marinho profundo + laranja).

Esta é a versão **standalone** da aplicação que roda dentro do Muse: mesmo
frontend, mesmas regras de negócio e mesmo seed de leads, sem depender da
infraestrutura do Muse.

## Como rodar

Pré-requisito: Node.js 20+.

```bash
cd app
npm install

# Desenvolvimento (API na 3001 + frontend Vite na 5173, com proxy /api)
npm run dev
# abra http://localhost:5173

# Produção local (build do frontend + servidor único na 3001)
npm run build
npm start
# abra http://localhost:3001
```

Na primeira execução o servidor cria o banco SQLite em `data/crm.db`,
popula os **65 leads reais** das três levas de prospecção + reservas
(estados de 18/12/2026) e gera diagnóstico + apresentação dos leads
quentes. O seed nunca sobrescreve dados existentes; para desligar o seed
automático, `SEED_ON_START=false`. Seed manual: `npm run seed`.

## Configuração

Variáveis de ambiente (veja `.env.example` — copie para `.env` se quiser;
o servidor lê as variáveis do ambiente, ex. `PORT=8080 npm start`):

| Variável | Padrão | Uso |
| --- | --- | --- |
| `PORT` | `3001` | Porta da API/servidor |
| `DATABASE_URL` | `file:./data/crm.db` | SQLite local ou `libsql://…` (Turso) |
| `DATABASE_AUTH_TOKEN` | — | Token, só para banco remoto |
| `SEED_ON_START` | `true` | Seed automático na primeira execução |

Nenhuma credencial é necessária para rodar localmente.

## Arquitetura

```
app/
├── client/                  # Frontend React + Vite + Tailwind CSS 4
│   ├── index.html
│   └── src/
│       ├── App.tsx          # Painel, leads (lista/kanban), ficha, dossiê, método
│       ├── Diagnostico.tsx  # Diagnóstico executivo + download HTML p/ imprimir
│       ├── Apresentacao.tsx # Slides do cliente + notas + objeções + downloads
│       ├── api.ts           # Cliente RPC (POST /api/actions)
│       ├── main.tsx
│       └── theme.css        # Tokens da identidade Aceleradora.i
├── server/src/
│   ├── index.ts             # Express: API + serve o frontend buildado
│   ├── actions.ts           # Regras do CRM (validação zod + handlers)
│   ├── db.ts                # SQLite local via libSQL + Drizzle ORM
│   ├── schema.ts            # Tabelas: leads, interactions, diagnoses, presentations
│   ├── diagnosis.ts         # Geração do diagnóstico executivo a partir da ficha
│   ├── presentation.ts      # Geração dos 8 slides + notas + objeções
│   ├── seed-data.ts         # Leads reais das três levas + reservas
│   └── seed.ts              # Seed manual (npm run seed)
├── drizzle/                 # DDL das tabelas (referência/migrações)
└── data/                    # Banco SQLite local (crm.db, fora do git)
```

### API

RPC único, espelhando as ações originais:

```
POST /api/actions   { "action": "getState", "args": {} }
GET  /api/health
GET  /api/state     (atalho de leitura)
```

Ações: `getState`, `seedInitial`, `createLead`, `updateLead`, `setStage`,
`addInteraction`, `deleteInteraction`, `deleteLead`, `generateDiagnosis`,
`generatePresentation`. Cada requisição é validada com zod no servidor.
Mover um lead para a etapa **Reunião marcada** gera automaticamente o
diagnóstico executivo e a apresentação dele.

Exemplo:

```bash
curl -X POST http://localhost:3001/api/actions \
  -H 'content-type: application/json' \
  -d '{"action":"generateDiagnosis","args":{"instagram":"@drgustavorocha"}}'
```

## O que mudou em relação à versão do Muse

| Dentro do Muse | Standalone (este pacote) |
| --- | --- |
| `@hatch/space-sdk` (RPC, QueryClient, safe-area) | `fetch` para `/api/actions`, `QueryClient` próprio, utilitários CSS `pt-safe`/`pb-safe` |
| Banco gerenciado pelo Muse (`ctx.db`) | SQLite local em `data/crm.db` (libSQL + Drizzle, mesmo schema) |
| Migrações aplicadas pela plataforma | Tabelas criadas na inicialização (`ensureSchema`); DDL em `drizzle/` |
| Seed via ação pós-publicação | Seed automático na primeira execução (ou `npm run seed`) |
| Rotina do agente atualiza estados (respostas, reuniões) | Manual pela UI/API — sem integração com Instagram/Gmail/Calendar |
| Hospedagem e autenticação do Muse | Sem autenticação: rode local ou atrás do seu próprio proxy/login |

**Atenção:** a aplicação contém dados reais de prospecção (leads, mensagens
e estados). Mantenha o repositório **privado** e não exponha o servidor na
internet sem autenticação na frente.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API (tsx watch) + frontend (Vite) em paralelo |
| `npm run build` | Build do frontend em `dist/client` |
| `npm start` | Servidor de produção (API + frontend) |
| `npm run seed` | Popula o banco se estiver vazio |
| `npm run typecheck` | TypeScript do client e do server |
