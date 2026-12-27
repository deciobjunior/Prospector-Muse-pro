# CRM de Prospecção Aceleradora.i

Ferramenta de prospecção e CRM da Aceleradora.i: painel do funil, leads em
lista/kanban, ficha com diagnóstico detalhado, diagnóstico executivo visual
(big numbers, evidência da dor, impacto, solução), apresentação em slides
e **comentários estratégicos** (sugestões diárias de aquecimento em posts
de leads/parceiros, com aprovação antes de publicar)
para o cliente com notas do apresentador e quebra de objeções — tudo com a
identidade visual da Aceleradora.i (marinho profundo + laranja).

Esta é a versão **standalone** da aplicação que roda dentro do Muse: mesmo
frontend, mesmas regras de negócio e mesmo seed de leads, sem depender da
infraestrutura do Muse. Inclui o **sinal de intenção** (tipo, força 0–3,
data detectada e gancho, com selo, filtro e fila priorizada) e
**autenticação de usuário único**, pronta para rodar na VPS em
`prospectorpro.aceleradorai.com.br` atrás de proxy reverso HTTPS.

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
| `CRM_PASSWORD_HASH` | — | Hash scrypt da senha de login (`npm run hash-password`) |
| `CRM_SESSION_SECRET` | deriva do hash | Segredo do cookie de sessão (`openssl rand -hex 32`) |
| `CRM_API_TOKEN` | — | Token das rotinas do agente, header `x-api-token` (`openssl rand -hex 32`) |
| `TRUST_PROXY` | — | `1` atrás de Caddy/Nginx |
| `COOKIE_SECURE` | — | `true` atrás de HTTPS |
| `HOST` | `0.0.0.0` | Interface de escuta |

Local em desenvolvimento (`npm run dev`) nenhuma credencial é necessária:
sem `CRM_PASSWORD_HASH` o acesso é liberado com aviso no console. **Em
produção é o contrário (fail-closed): sem `CRM_PASSWORD_HASH` o servidor
recusa servir os dados (503).** A senha em claro nunca fica no código nem
no `.env` — só o hash scrypt.

## Rodar na VPS (prospectorpro.aceleradorai.com.br)

Pré-requisitos: Docker + Docker Compose na VPS, DNS `A` de
`prospectorpro.aceleradorai.com.br` apontando para o IP público da VPS e o
proxy reverso que já atende a outra aplicação (Caddy ou Nginx) com
HTTPS. O CRM escuta só em `127.0.0.1` numa porta interna própria — não
assume 80/443 livres e não mexe na aplicação existente.

```bash
cd app
cp .env.example .env
npm run hash-password        # cole a saída em CRM_PASSWORD_HASH no .env
openssl rand -hex 32         # CRM_SESSION_SECRET
openssl rand -hex 32         # CRM_API_TOKEN (guarde: é o acesso das rotinas)
# edite o .env com os três valores
docker compose up -d --build
curl -s http://127.0.0.1:3001/api/health   # {"ok":true,"authConfigured":true}
```

Se a porta 3001 já estiver ocupada na VPS, suba com outra porta do host
(`CRM_HOST_PORT=3101 docker compose up -d`) e ajuste o proxy. Exemplos de
bloco de proxy prontos para acrescentar ao que já existe:
`deploy/Caddyfile.example` e `deploy/nginx.example.conf` (nenhum dos dois
é aplicado automaticamente).

Primeira subida: se `data/crm.db` não existir, o seed popula os 65 leads
de 18/12/2026. Para nascer com os dados atuais do CRM do Muse, importe
o export de estado para `data/crm.db` **antes** do primeiro
`docker compose up` (ou pare o container, substitua o arquivo e suba de
novo) e defina `SEED_ON_START=false`. Bancos antigos ganham as colunas do
sinal de intenção automaticamente na inicialização, sem perder dados.

### Importar dados (export do CRM do Muse)

O importador lê um JSON no formato do `getState`
(`{ "data": { leads, interactions, diagnoses, presentations } }`) e
popula o SQLite preservando ids, etapas, interações, diagnósticos,
apresentações e os campos do sinal de intenção, numa única transação:

```bash
npm run import-state -- caminho/do/export.json --db data/crm.db
# destino padrão: DATABASE_URL (file:) ou data/crm.db
```

Se o banco destino já tiver dados, a importação é recusada sem tocar em
nada; `--force` substitui todo o conteúdo. O arquivo `.db` gerado contém
dados reais de leads: transfira-o para a VPS por canal seguro e nunca o
commite (o `.gitignore` já cobre `data/*.db`).

### Deploy com um comando (deploy/deploy.sh)

Na VPS (Ubuntu 24.04, usuário `ubuntu`), com o código e o banco já
transferidos para `/opt/prospectorpro/` (código na raiz, banco em
`data/crm.db`):

```bash
bash /opt/prospectorpro/deploy/deploy.sh
```

O script é idempotente: instala o Docker se faltar, cria/completa o
`.env` (gera `CRM_SESSION_SECRET` e `CRM_API_TOKEN` aleatórios sem
exibi-los; exige `CRM_PASSWORD_HASH` já definido e aborta com instrução
se faltar), desliga o seed, sobe o `docker compose`, aguarda o
`/api/health` local responder e imprime os próximos passos de DNS e
proxy reverso. Não mexe na outra aplicação da VPS nem no proxy
existente. Porta do host ocupada? `CRM_HOST_PORT=3101 bash deploy/deploy.sh`.

Atualizar depois: `git pull && docker compose up -d --build` — o banco
fica no volume `./data`, fora da imagem, e sobrevive ao rebuild.

### Backup e restore do SQLite

```bash
# Backup consistente (pode rodar com o servidor no ar):
docker compose exec crm npm run backup     # grava em backups/ dentro do container
# ou, no host, com Node instalado: npm run backup
# Agende no cron da VPS e copie backups/ para fora dela regularmente.
```

Restore: pare o container (`docker compose down`), substitua
`data/crm.db` pelo arquivo de backup (apague `data/crm.db-wal` e
`data/crm.db-shm` se existirem) e suba de novo
(`docker compose up -d`). Confira com o login e o painel de leads.

## Arquitetura

```
app/
├── client/                  # Frontend React + Vite + Tailwind CSS 4
│   ├── index.html
│   └── src/
│       ├── App.tsx          # Painel, leads (lista/kanban), ficha, dossiê, método
│       ├── Diagnostico.tsx  # Diagnóstico executivo + download HTML p/ imprimir
│       ├── Apresentacao.tsx # Slides do cliente + notas + objeções + downloads
│       ├── Comentarios.tsx  # Comentários estratégicos: aprovar/recusar/publicar
│       ├── api.ts           # Cliente RPC (POST /api/actions)
│       ├── main.tsx
│       └── theme.css        # Tokens da identidade Aceleradora.i
├── server/src/
│   ├── index.ts             # Express: API + serve o frontend buildado
│   ├── auth.ts              # Login (hash scrypt), sessão httpOnly, token de API
│   ├── actions.ts           # Regras do CRM (validação zod + handlers)
│   ├── db.ts                # SQLite local via libSQL + Drizzle ORM
│   ├── schema.ts            # Tabelas: leads, interactions, diagnoses, presentations
│   ├── diagnosis.ts         # Geração do diagnóstico executivo a partir da ficha
│   ├── presentation.ts      # Geração dos 8 slides + notas + objeções
│   ├── seed-data.ts         # Leads reais das três levas + reservas
│   └── seed.ts              # Seed manual (npm run seed)
├── drizzle/                 # DDL das tabelas (referência/migrações)
├── deploy/                  # deploy.sh (VPS) + exemplos de proxy (Caddy/Nginx)
├── scripts/                 # hash-password.mjs, backup.mjs, import-state.mjs
├── Dockerfile / docker-compose.yml
└── data/                    # Banco SQLite local (crm.db, fora do git)
```

### API

RPC único, espelhando as ações originais:

```
POST /api/actions   { "action": "getState", "args": {} }   (login ou token)
GET  /api/state     (atalho de leitura; login ou token)
GET  /api/health    (público, sem dados — healthcheck)
GET  /api/auth/status · POST /api/auth/login · POST /api/auth/logout
```

Autenticação: cookie de sessão `httpOnly` após o login, ou header
`x-api-token: <CRM_API_TOKEN>` (também aceita `Authorization: Bearer`)
para as rotinas do agente.

Ações: `getState`, `seedInitial`, `createLead`, `updateLead`, `setStage`,
`addInteraction`, `deleteInteraction`, `deleteLead`, `updateIntentSignal`,
`generateDiagnosis`, `generatePresentation`, `listCommentSuggestions`,
`createCommentSuggestion`, `updateCommentSuggestion`,
`commentSuggestionsSummary`. Cada requisição é validada com zod no servidor.
Mover um lead para a etapa **Reunião marcada** gera automaticamente o
diagnóstico executivo e a apresentação dele.

Exemplo:

```bash
curl -X POST http://localhost:3001/api/actions \
  -H 'content-type: application/json' -H "x-api-token: $CRM_API_TOKEN" \
  -d '{"action":"generateDiagnosis","args":{"instagram":"@drgustavorocha"}}'
```

### Comentários estratégicos (aquecimento em leads)

Plano de 27/12/2026: a rotina diária sugere até 5 comentários em posts de
trabalho de leads (novas em aquecimento, abordadas em follow-up, que
responderam) e parceiros/distribuidores. O Decio aprova na aba
**Comentários** da ferramenta (badge com pendentes); nada é publicado
automaticamente. Tabela `comment_suggestions` (migração
`drizzle/0005_comentarios_estrategicos.sql`, criada também pelo
`ensureSchema` na inicialização — aditiva, sem tocar nos dados).

Estágios: `nova_aquecimento`, `abordada_followup`, `respondeu`, `parceiro`.
Status: `aguardando_aprovacao` → `aprovado` → `publicado` (ou `recusado`).
`postUrl` é único: sugerir o mesmo post de novo retorna erro claro sem
duplicar. Sem `leadId`, o servidor tenta vincular pelo `username`
(`@handle` igual ao instagram do lead no CRM); parceiro fora do CRM fica
com `leadId: null`. `followFirst: true` = selo "seguir primeiro" na UI.

Inserir sugestão (rotina diária, com token):

```bash
curl -X POST https://prospectorpro.aceleradorai.com.br/api/actions \
  -H 'content-type: application/json' -H "x-api-token: $CRM_API_TOKEN" \
  -d '{"action":"createCommentSuggestion","args":{
        "username":"dra.exemplo",
        "stage":"abordada_followup",
        "postUrl":"https://www.instagram.com/p/ABC123/",
        "subject":"Post sobre agenda de janeiro",
        "suggestedComment":"Que bom ver a agenda de janeiro aberta, doutora. Como está a procura?",
        "followFirst":false,
        "suggestionDate":"2026-12-28",
        "notes":""
      }}'
# -> { "id": 1, "suggestion": { ... "status": "aguardando_aprovacao" } }
```

Ler aprovações / pendentes e resumo do dia:

```bash
# aprovados aguardando publicação (a rotina publica pelo navegador e marca):
curl -X POST https://prospectorpro.aceleradorai.com.br/api/actions \
  -H 'content-type: application/json' -H "x-api-token: $CRM_API_TOKEN" \
  -d '{"action":"listCommentSuggestions","args":{"status":"aprovado"}}'

# resumo de hoje (America/Sao_Paulo) + pendentes totais:
curl -X POST https://prospectorpro.aceleradorai.com.br/api/actions \
  -H 'content-type: application/json' -H "x-api-token: $CRM_API_TOKEN" \
  -d '{"action":"commentSuggestionsSummary","args":{}}'
```

Atualizar (aprovar/recusar/publicar/editar texto):

```bash
curl -X POST https://prospectorpro.aceleradorai.com.br/api/actions \
  -H 'content-type: application/json' -H "x-api-token: $CRM_API_TOKEN" \
  -d '{"action":"updateCommentSuggestion","args":{"id":1,"status":"publicado"}}'
```

## O que mudou em relação à versão do Muse

| Dentro do Muse | Standalone (este pacote) |
| --- | --- |
| `@hatch/space-sdk` (RPC, QueryClient, safe-area) | `fetch` para `/api/actions`, `QueryClient` próprio, utilitários CSS `pt-safe`/`pb-safe` |
| Banco gerenciado pelo Muse (`ctx.db`) | SQLite local em `data/crm.db` (libSQL + Drizzle, mesmo schema) |
| Migrações aplicadas pela plataforma | Tabelas criadas na inicialização (`ensureSchema`); DDL em `drizzle/` |
| Seed via ação pós-publicação | Seed automático na primeira execução (ou `npm run seed`) |
| Rotina do agente atualiza estados (respostas, reuniões) | Pela API com `CRM_API_TOKEN` (sem integração direta com Instagram/Gmail/Calendar) |
| Hospedagem e autenticação do Muse | Login próprio (hash scrypt + cookie httpOnly) atrás do proxy HTTPS da VPS |

**Atenção:** a aplicação contém dados reais de prospecção (leads, mensagens
e estados). Mantenha o repositório **privado**, o `.env` fora do git e o
container escutando só em `127.0.0.1` atrás do proxy HTTPS — nunca exponha
a porta do CRM direto na internet.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API (tsx watch) + frontend (Vite) em paralelo |
| `npm run build` | Build do frontend em `dist/client` |
| `npm start` | Servidor de produção (API + frontend) |
| `npm run seed` | Popula o banco se estiver vazio |
| `npm run typecheck` | TypeScript do client e do server |
| `npm run hash-password` | Gera o `CRM_PASSWORD_HASH` da senha de login |
| `npm run backup` | Backup consistente do SQLite em `backups/` |
| `npm run import-state -- export.json --db data/crm.db` | Importa export de estado (ids/etapas preservados; `--force` substitui) |
