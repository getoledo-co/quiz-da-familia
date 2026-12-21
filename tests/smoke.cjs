/* ==========================================================================
   Teste de integração contra o Supabase configurado em docs/config.js.
   Requer o quiz semeado a partir do quiz.config.js local (privado).
   Rode com: npm test
   ========================================================================== */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const RAIZ = path.resolve(__dirname, "..");
const CAMINHO_CONFIG_PUBLICA = path.join(RAIZ, "docs", "config.js");
const CAMINHO_CONFIG_QUIZ = path.join(RAIZ, "quiz.config.js");

function carregarConfigPublica() {
  if (!fs.existsSync(CAMINHO_CONFIG_PUBLICA)) return null;
  try {
    const codigo = fs.readFileSync(CAMINHO_CONFIG_PUBLICA, "utf8");
    const contexto = { window: {} };
    vm.runInNewContext(codigo, contexto);
    const cfg = contexto.window.QUIZ_CONFIG;
    if (!cfg?.supabaseUrl || !cfg?.supabaseAnonKey) return null;
    return cfg;
  } catch {
    return null;
  }
}

function carregarConfigQuiz() {
  if (!fs.existsSync(CAMINHO_CONFIG_QUIZ)) return null;
  try {
    return require(CAMINHO_CONFIG_QUIZ);
  } catch {
    return null;
  }
}

function codigoAleatorio() {
  const base = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  return ("T" + base).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12).padEnd(4, "X");
}

test("fluxo completo: sala, respostas, ranking, revelação protegida e reset", { timeout: 180000 }, async (t) => {
  const cfgPublica = carregarConfigPublica();
  const cfgQuiz = carregarConfigQuiz();
  if (!cfgPublica || !cfgQuiz) {
    t.skip("docs/config.js ou quiz.config.js ausente; teste de integração pulado.");
    return;
  }

  const { createClient } = require("@supabase/supabase-js");

  const opcoes = { auth: { persistSession: false, autoRefreshToken: false } };

  async function novoCliente() {
    const cliente = createClient(cfgPublica.supabaseUrl, cfgPublica.supabaseAnonKey, opcoes);
    const { error } = await cliente.auth.signInAnonymously();
    assert.ifError(error);
    return cliente;
  }

  async function ok(cliente, funcao, parametros = {}) {
    const { data, error } = await cliente.rpc(funcao, parametros);
    if (error) throw new Error(`RPC ${funcao} falhou: ${error.message}`);
    return data;
  }

  async function erro(cliente, funcao, parametros = {}) {
    const { error } = await cliente.rpc(funcao, parametros);
    assert.ok(error, `Era esperado erro em ${funcao}`);
    return error.message;
  }

  const perguntasPorSlug = new Map(cfgQuiz.perguntas.map((p) => [p.id, p]));
  const tempos = cfgQuiz.perguntas.map((p) => p.tempoSegundos ?? cfgQuiz.tempoPadraoSegundos);
  const codigo = codigoAleatorio();
  const codigoMinusculo = codigo.toLowerCase();

  const host = await novoCliente();
  const jogador1 = await novoCliente();

  const criada = await ok(host, "create_room", { p_code: codigoMinusculo });
  assert.equal(criada.code, codigo);
  assert.ok(criada.room_id);

  await erro(host, "create_room", { p_code: codigo });

  await erro(jogador1, "join_room", { p_code: "NAOEXISTE", p_name: "Jogador" });
  await erro(jogador1, "join_room", { p_code: codigo, p_name: "A" });

  const entrada1 = await ok(jogador1, "join_room", { p_code: codigo, p_name: "  Jogador Teste  " });
  assert.equal(entrada1.nome, "Jogador Teste");
  assert.equal(entrada1.host, false);

  const estadoInicial = await ok(jogador1, "get_game_state", { p_code: codigo });
  assert.equal(estadoInicial.joined, true);
  assert.equal(estadoInicial.finalizado, false);
  assert.equal(estadoInicial.revelacao, null);
  assert.equal(estadoInicial.questions.length, cfgQuiz.perguntas.length);
  for (const q of estadoInicial.questions) {
    assert.ok(!("correta" in q), "A resposta certa não pode aparecer nas perguntas públicas.");
    assert.ok(Array.isArray(q.alternativas) && q.alternativas.length === 4);
  }

  const estadoHost = await ok(host, "get_game_state", { p_code: codigo });
  assert.equal(estadoHost.joined, false);
  assert.equal(estadoHost.host, true);
  assert.ok(Array.isArray(estadoHost.players));
  assert.equal(estadoHost.players.length, 1);
  assert.ok(!("revelacao" in estadoHost), "Host não pode receber a revelação antes de finalizar como jogador.");

  const minhasSalas = await ok(host, "host_list_rooms");
  assert.ok(minhasSalas.rooms.some((sala) => sala.code === codigo));

  const rankingVazio = await ok(jogador1, "get_ranking", { p_code: codigo });
  assert.equal(rankingVazio.ranking.length, 0);
  assert.equal(rankingVazio.total_jogadores, 1);
  await erro(host, "get_ranking", { p_code: codigo });

  async function jogar(cliente, acertar, indiceFalha) {
    let totalPontos = 0;
    let acertos = 0;
    let sequencia = 0;
    const respostas = [];

    for (let i = 0; i < cfgQuiz.perguntas.length; i++) {
      const inicio = await ok(cliente, "start_next_question", { p_code: codigo });
      assert.equal(inicio.finalizar, false);
      assert.ok(!("correta" in inicio.question));

      const pergunta = perguntasPorSlug.get(inicio.question.slug);
      assert.ok(pergunta, `Pergunta ${inicio.question.slug} não está no quiz.config.js`);
      assert.ok(inicio.remaining_ms > 0, "A pergunta deve começar com tempo restante.");

      const alternativaCerta = pergunta.correta;
      const deveAcertar = acertar(i, indiceFalha);
      const escolha = deveAcertar ? alternativaCerta : (alternativaCerta + 1) % 4;

      const resposta = await ok(cliente, "answer_question", {
        p_code: codigo,
        p_question_id: inicio.question.id,
        p_alternativa: escolha
      });

      assert.equal(resposta.correta, deveAcertar);
      if (deveAcertar) {
        const bonusSequenciaEsperado = cfgQuiz.pontuacao.bonusSequencia * sequencia;
        assert.equal(resposta.bonus_sequencia, bonusSequenciaEsperado);
        assert.equal(
          resposta.pontos,
          cfgQuiz.pontuacao.base + resposta.bonus_velocidade + bonusSequenciaEsperado
        );
        assert.ok(resposta.bonus_velocidade >= 0 && resposta.bonus_velocidade <= cfgQuiz.pontuacao.bonusVelocidadeMax);
        totalPontos += resposta.pontos;
        acertos += 1;
        sequencia += 1;
      } else {
        assert.equal(resposta.pontos, 0);
        assert.equal(resposta.bonus_sequencia, 0);
        assert.equal(resposta.sequencia_atual, 0);
        sequencia = 0;
      }
      assert.equal(resposta.sequencia_atual, sequencia);
      assert.equal(resposta.resumo.pontos, totalPontos);
      assert.equal(resposta.resumo.acertos, acertos);
      assert.equal(resposta.resumo.respondidas, i + 1);
      respostas.push({ perguntaId: inicio.question.id, escolha, resposta });

      // Retry idempotente na primeira pergunta: não pode somar pontos duas vezes.
      if (i === 0) {
        const retry = await ok(cliente, "answer_question", {
          p_code: codigo,
          p_question_id: inicio.question.id,
          p_alternativa: escolha
        });
        assert.equal(retry.pontos, resposta.pontos);
        assert.equal(retry.resumo.pontos, resposta.resumo.pontos);
        assert.equal(retry.resumo.respondidas, 1);
      }

      if (resposta.acabou) {
        assert.equal(i, cfgQuiz.perguntas.length - 1);
        break;
      }

      // Não se pode responder uma pergunta que ainda não foi iniciada.
      if (i === 0) {
        const proxima = await ok(cliente, "get_game_state", { p_code: codigo });
        assert.ok(proxima.next_question_id);
        await erro(cliente, "answer_question", {
          p_code: codigo,
          p_question_id: proxima.next_question_id,
          p_alternativa: 0
        });
      }
    }

    const fim = await ok(cliente, "start_next_question", { p_code: codigo });
    assert.equal(fim.finalizar, true);

    const finalizado = await ok(cliente, "finish_game", { p_code: codigo });
    assert.equal(finalizado.resultado.pontos, totalPontos);
    assert.equal(finalizado.resultado.acertos, acertos);
    assert.equal(finalizado.resultado.total_perguntas, cfgQuiz.perguntas.length);
    assert.equal(finalizado.revelacao.nome, cfgQuiz.revelacao.nome);

    const finalizadoDeNovo = await ok(cliente, "finish_game", { p_code: codigo });
    assert.equal(finalizadoDeNovo.resultado.id, finalizado.resultado.id);

    return finalizado.resultado;
  }

  const resultado1 = await jogar(jogador1, (i) => i % 3 !== 2);
  assert.ok(resultado1.pontos > 0);

  const estadoFinal1 = await ok(jogador1, "get_game_state", { p_code: codigo });
  assert.equal(estadoFinal1.finalizado, true);
  assert.equal(estadoFinal1.revelacao.nome, cfgQuiz.revelacao.nome);
  assert.equal(estadoFinal1.resultado.id, resultado1.id);

  const ranking1 = await ok(jogador1, "get_ranking", { p_code: codigo });
  assert.equal(ranking1.ranking.length, 1);
  assert.equal(ranking1.ranking[0].me, true);
  assert.equal(ranking1.ranking[0].posicao, 1);

  const salaHost = await ok(host, "host_get_room", { p_code: codigo });
  assert.equal(salaHost.total_jogadores, 1);
  assert.equal(salaHost.total_finalizados, 1);
  assert.ok(!("revelacao" in salaHost), "Host não pode ver a revelação na lista de resultados.");

  const jogador2 = await novoCliente();
  await ok(jogador2, "join_room", { p_code: codigo, p_name: "Jogador Dois" });

  const estadoAntes2 = await ok(jogador2, "get_game_state", { p_code: codigo });
  assert.equal(estadoAntes2.finalizado, false);
  assert.equal(estadoAntes2.revelacao, null, "Quem não finalizou não pode receber a revelação.");
  await erro(jogador2, "finish_game", { p_code: codigo });

  await erro(jogador2, "host_get_room", { p_code: codigo });
  await erro(jogador2, "host_reset_room", { p_code: codigo });

  const resultado2 = await jogar(jogador2, () => false);
  assert.equal(resultado2.acertos, 0);

  const ranking2 = await ok(jogador2, "get_ranking", { p_code: codigo });
  assert.equal(ranking2.ranking.length, 2);
  assert.equal(ranking2.ranking[0].nome, "Jogador Teste");
  assert.equal(ranking2.ranking[0].posicao, 1);
  assert.equal(ranking2.ranking[0].me, false);
  assert.equal(ranking2.ranking[1].posicao, 2);
  assert.equal(ranking2.ranking[1].me, true);

  const reset = await ok(host, "host_reset_room", { p_code: codigo });
  assert.equal(reset.ok, true);

  const salaVazia = await ok(host, "host_get_room", { p_code: codigo });
  assert.equal(salaVazia.total_jogadores, 0);

  const estadoDepoisReset = await ok(jogador1, "get_game_state", { p_code: codigo });
  assert.equal(estadoDepoisReset.joined, false);
  assert.ok(!("revelacao" in estadoDepoisReset));

  // Usa tempos apenas para documentar que a configuração foi lida.
  assert.equal(tempos.length, cfgQuiz.perguntas.length);
});
