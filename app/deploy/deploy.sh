#!/usr/bin/env bash
# Deploy do CRM de Prospecção Aceleradora.i na VPS Oracle
# (Ubuntu 24.04 ARM, usuário ubuntu, https://prospectorpro.aceleradorai.com.br).
#
# Idempotente: pode rodar de novo para atualizar/reiniciar. Não mexe na
# outra aplicação da VPS nem no proxy reverso existente — só sobe o
# container do CRM escutando em 127.0.0.1:${CRM_HOST_PORT:-3001}.
#
# Layout esperado (código e banco já transferidos para a VPS):
#   /opt/prospectorpro/
#   ├── Dockerfile, docker-compose.yml, package.json, ... (código da app)
#   ├── deploy/deploy.sh          (este script)
#   ├── data/crm.db               (banco já importado; fora do git)
#   └── .env                      (opcional: criado/completado aqui;
#                                  CRM_PASSWORD_HASH precisa vir definido)
#
# Uso na VPS:  bash /opt/prospectorpro/deploy/deploy.sh
# Variáveis opcionais: APP_DIR (padrão /opt/prospectorpro),
# CRM_HOST_PORT (padrão 3001; ajuste se a porta estiver ocupada).
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/prospectorpro}"
DOMAIN="prospectorpro.aceleradorai.com.br"

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERRO: %s\n' "$*" >&2; exit 1; }

# --- diretório da aplicação ---
if [ ! -d "$APP_DIR" ]; then
  log "Criando $APP_DIR ..."
  sudo install -d -o "$(id -un)" -g "$(id -gn)" "$APP_DIR"
fi
mkdir -p "$APP_DIR/data"

missing=()
for f in Dockerfile docker-compose.yml package.json data/crm.db; do
  [ -e "$APP_DIR/$f" ] || missing+=("$f")
done
if [ "${#missing[@]}" -gt 0 ]; then
  cat >&2 <<EOF
[deploy] ERRO: faltam arquivos em $APP_DIR: ${missing[*]}

Transfira o código da app e o banco importado para este layout e rode de novo:
  $APP_DIR/
  ├── Dockerfile, docker-compose.yml, package.json, client/, server/, scripts/, deploy/
  ├── data/crm.db     (banco do CRM já importado)
  └── .env            (opcional; veja abaixo)
EOF
  exit 1
fi
cd "$APP_DIR"

# --- Docker (instala só se faltar) ---
if ! command -v docker >/dev/null 2>&1; then
  log "Docker não encontrado; instalando (docker.io + compose) ..."
  sudo apt-get update
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2
  sudo systemctl enable --now docker
  sudo usermod -aG docker "$(id -un)" || true
  log "Usuário adicionado ao grupo docker (vale no próximo login; nesta sessão uso sudo)."
fi
if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
else
  DOCKER=(sudo docker)
fi
"${DOCKER[@]}" compose version >/dev/null 2>&1 \
  || die "docker compose não disponível. Instale o plugin: sudo apt-get install -y docker-compose-v2"

# --- .env: gera segredos que faltarem, exige o hash da senha ---
ENV_FILE="$APP_DIR/.env"
touch "$ENV_FILE"
chmod 600 "$ENV_FILE"

env_get() { # imprime o valor (sem aspas) de uma chave, ou vazio
  local v
  v="$(grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- || true)"
  v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
  printf '%s' "$v"
}
env_set() { # env_set CHAVE VALOR — substitui ou acrescenta, sem imprimir o valor
  if grep -qE "^$1=" "$ENV_FILE"; then
    local tmp
    tmp="$(mktemp)"
    grep -vE "^$1=" "$ENV_FILE" > "$tmp" || true
    printf '%s=%s\n' "$1" "$2" >> "$tmp"
    cat "$tmp" > "$ENV_FILE"
    rm -f "$tmp"
  else
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"
}

if [ -z "$(env_get CRM_PASSWORD_HASH)" ]; then
  cat >&2 <<EOF
[deploy] ERRO: CRM_PASSWORD_HASH não definido em $ENV_FILE.

O CRM guarda dados reais de leads e não sobe sem login (fail-closed).
Gere o hash da senha de acesso (numa máquina com Node, dentro da pasta app):
  npm run hash-password
e grave a linha gerada em $ENV_FILE, entre aspas simples:
  CRM_PASSWORD_HASH='scrypt\$<salt>\$<hash>'
Depois rode este script de novo. (A senha em claro nunca vai para o .env.)
EOF
  exit 1
fi

for key in CRM_SESSION_SECRET CRM_API_TOKEN; do
  if [ -z "$(env_get "$key")" ]; then
    env_set "$key" "$(openssl rand -hex 32)"
    log "$key gerado e gravado em .env (valor não exibido)."
  fi
done
# Banco já importado: seed desligado para nunca repopular por cima.
[ -n "$(env_get SEED_ON_START)" ] || env_set SEED_ON_START false
HOST_PORT="${CRM_HOST_PORT:-$(env_get CRM_HOST_PORT)}"
HOST_PORT="${HOST_PORT:-3001}"

# O container roda como usuário "node" (uid 1000); garante escrita no volume.
sudo chown -R "$(id -u):$(id -g)" "$APP_DIR/data" 2>/dev/null || true
chmod 700 "$APP_DIR/data" || true

# --- sobe o container ---
log "Subindo o CRM (docker compose up -d --build) em 127.0.0.1:$HOST_PORT ..."
CRM_HOST_PORT="$HOST_PORT" "${DOCKER[@]}" compose up -d --build

# --- aguarda o healthcheck local ---
log "Aguardando http://127.0.0.1:$HOST_PORT/api/health ..."
ok=""
for _ in $(seq 1 30); do
  if curl -fsS --max-time 3 "http://127.0.0.1:$HOST_PORT/api/health" 2>/dev/null | grep -q '"ok":true'; then
    ok=1; break
  fi
  sleep 2
done
if [ -z "$ok" ]; then
  "${DOCKER[@]}" compose ps || true
  "${DOCKER[@]}" compose logs --tail=50 crm || true
  die "CRM não respondeu no healthcheck local. Veja os logs acima (porta $HOST_PORT ocupada? tente CRM_HOST_PORT=3101)."
fi
log "CRM no ar localmente: http://127.0.0.1:$HOST_PORT/api/health OK."

cat <<EOF

[deploy] Próximos passos (manuais, não alteram a outra aplicação):
  1. DNS: registro A de $DOMAIN apontando para o IP público desta VPS.
  2. Proxy reverso: acrescente o bloco de deploy/Caddyfile.example (Caddy)
     ou deploy/nginx.example.conf (Nginx) à configuração existente,
     ajustando a porta interna para $HOST_PORT se ela não for 3001,
     e recarregue o proxy (ex.: sudo systemctl reload caddy|nginx).
  3. Confira https://$DOMAIN e faça login com a senha do CRM.
  4. Guarde o CRM_API_TOKEN do .env: é o acesso das rotinas do agente
     (header x-api-token). Agende backup do data/crm.db para fora da VPS.

Atualizar depois: transfira o código novo para $APP_DIR e rode este
script de novo — o banco em data/ e o .env são preservados.
EOF
