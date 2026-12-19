#!/usr/bin/env node
// Gera o hash scrypt da senha do CRM para a variável CRM_PASSWORD_HASH.
// Uso (sem deixar a senha no histórico do shell):
//   npm run hash-password            # lê a senha da entrada padrão
//   printf '%s' 'minha-senha' | npm run --silent hash-password
// Saída: CRM_PASSWORD_HASH=scrypt$<salt>$<hash>
import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";

let password = process.argv[2] ?? "";
if (!password) {
  process.stderr.write("Digite a senha do CRM e pressione Enter: ");
  password = readFileSync(0, "utf8").split("\n")[0] ?? "";
}
if (!password || password.length < 10) {
  console.error("Senha muito curta: use pelo menos 10 caracteres.");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64);
console.log(`CRM_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${hash.toString("hex")}`);
