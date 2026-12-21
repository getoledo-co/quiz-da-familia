#!/usr/bin/env node
/* ==========================================================================
   Publica o quiz local (quiz.config.js) no Supabase.
   Uso:
     SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed
   ou crie um .env (não commitado) com essas duas variáveis.
   A service role key é um segredo: nunca a coloque no frontend.
   ========================================================================== */

const path = require("node:path");
const fs = require("node:fs");

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(path.resolve(process.cwd(), ".env"));
  } catch {
    /* .env opcional */
  }
}

const { createClient } = require("@supabase/supabase-js");

const CAMINHO_CONFIG = path.resolve(__dirname, "..", "quiz.config.js");

function falhar(mensagem) {
  console.error("Erro: " + mensagem);
  process.exit(1);
}

function exigirInteiro(valor, nome, { minimo = 0 } = {}) {
  if (!Number.isInteger(valor) || valor < minimo) {
    falhar(`${nome} precisa ser um número inteiro maior ou igual a ${minimo}.`);
  }
  return valor;
}

function validarConfig(config) {
  if (!config || typeof config !== "object") {
    falhar("quiz.config.js precisa exportar um objeto.");
  }
  if (!config.titulo || typeof config.titulo !== "string") {
    falhar("titulo precisa ser um texto não vazio.");
  }
  if (typeof config.subtitulo !== "string") {
    falhar("subtitulo precisa ser um texto.");
  }
  exigirInteiro(config.tempoPadraoSegundos, "tempoPadraoSegundos", { minimo: 1 });

  const pontuacao = config.pontuacao || {};
  exigirInteiro(pontuacao.base, "pontuacao.base", { minimo: 0 });
  exigirInteiro(pontuacao.bonusVelocidadeMax, "pontuacao.bonusVelocidadeMax", { minimo: 0 });
  exigirInteiro(pontuacao.bonusSequencia, "pontuacao.bonusSequencia", { minimo: 0 });

  if (!config.revelacao || typeof config.revelacao !== "object") {
    falhar("revelacao precisa existir.");
  }
  if (!config.revelacao.nome || typeof config.revelacao.nome !== "string") {
    falhar("revelacao.nome precisa ser um texto não vazio.");
  }
  if (typeof config.revelacao.frase !== "string") {
    falhar("revelacao.frase precisa ser um texto.");
  }

  if (!Array.isArray(config.perguntas) || config.perguntas.length === 0) {
    falhar("perguntas precisa ser uma lista com pelo menos uma pergunta.");
  }

  const ids = new Set();
  config.perguntas.forEach((pergunta, indice) => {
    const rotulo = `perguntas[${indice}]`;
    if (!pergunta || typeof pergunta !== "object") {
      falhar(`${rotulo} precisa ser um objeto.`);
    }
    if (!pergunta.id || typeof pergunta.id !== "string") {
      falhar(`${rotulo}.id precisa ser um texto não vazio.`);
    }
    if (ids.has(pergunta.id)) {
      falhar(`O id "${pergunta.id}" está repetido. Cada pergunta precisa de um id único.`);
    }
    ids.add(pergunta.id);

    if (!pergunta.pista || typeof pergunta.pista !== "string") {
      falhar(`${rotulo}.pista precisa ser um texto não vazio.`);
    }
    if (!Array.isArray(pergunta.alternativas) || pergunta.alternativas.length !== 4) {
      falhar(`${rotulo}.alternativas precisa ter exatamente 4 textos.`);
    }
    pergunta.alternativas.forEach((alternativa, i) => {
      if (!alternativa || typeof alternativa !== "string") {
        falhar(`${rotulo}.alternativas[${i}] precisa ser um texto não vazio.`);
      }
    });
    if (!Number.isInteger(pergunta.correta) || pergunta.correta < 0 || pergunta.correta > 3) {
      falhar(`${rotulo}.correta precisa ser 0, 1, 2 ou 3.`);
    }
    if (pergunta.tempoSegundos !== undefined && pergunta.tempoSegundos !== null) {
      exigirInteiro(pergunta.tempoSegundos, `${rotulo}.tempoSegundos`, { minimo: 1 });
    }
  });
}

function montarPayload(config) {
  const p_quiz = {
    titulo: config.titulo,
    subtitulo: config.subtitulo,
    tempo_padrao_segundos: config.tempoPadraoSegundos,
    base_pontos: config.pontuacao.base,
    bonus_velocidade_max: config.pontuacao.bonusVelocidadeMax,
    bonus_sequencia: config.pontuacao.bonusSequencia,
    revelacao_nome: config.revelacao.nome,
    revelacao_frase: config.revelacao.frase
  };

  const p_questions = config.perguntas.map((pergunta, indice) => ({
    slug: pergunta.id,
    ordem: indice + 1,
    pista: pergunta.pista,
    alternativas: pergunta.alternativas,
    correta: pergunta.correta,
    tempo_segundos: pergunta.tempoSegundos ?? null
  }));

  return { p_quiz, p_questions };
}

async function main() {
  if (!fs.existsSync(CAMINHO_CONFIG)) {
    falhar("quiz.config.js não encontrado. Copie quiz.config.example.js e edite as perguntas.");
  }

  const config = require(CAMINHO_CONFIG);
  validarConfig(config);

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    falhar("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (ou em .env).");
  }

  const { p_quiz, p_questions } = montarPayload(config);
  const cliente = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data, error } = await cliente.rpc("admin_seed_quiz", { p_quiz, p_questions });
  if (error) {
    falhar(
      "não foi possível publicar o quiz: " +
        (error.message || "erro desconhecido") +
        "\nAplique a migração no Supabase antes de rodar o seed."
    );
  }

  console.log(`Quiz publicado! id=${data}`);
  console.log(`Perguntas: ${config.perguntas.length}`);
  console.log("As salas antigas continuam apontando para a versão anterior do quiz.");
}

main().catch((erro) => {
  console.error("Erro inesperado:", erro?.message || erro);
  process.exit(1);
});
