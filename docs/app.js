/* ==========================================================================
   Quiz da Família — front-end (vanilla JS + Supabase)
   ========================================================================== */

const CHAVE_SALA = "qdf:sala";
const CHAVE_MUDO = "qdf:mudo";

const estado = {
  telaAtual: "carregando",
  codigo: null,
  game: null,
  pergunta: null,
  perguntaEmbaralhada: [],
  perguntaRestanteMs: 0,
  perguntaJaLimitada: false,
  respostaAtual: null,
  respondendo: false,
  pendente: null,
  timerId: null,
  timerDeadline: 0,
  timerTotal: 0,
  ultimoTick: null,
  finalizando: false,
  avancando: false,
  ranking: null,
  rankingPollId: null,
  rankingAtualizando: false,
  lobbyPollId: null,
  lobbyAtualizando: false,
  revealTimers: [],
  audioDesbloqueado: false,
  mute: false,
  db: null,
  configOk: false
};

const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
const $$ = (seletor, raiz = document) => Array.from(raiz.querySelectorAll(seletor));

const el = {
  carregando: $("#carregando"),
  app: $("#app"),
  telaInicio: $("#tela-inicio"),
  telaLobby: $("#tela-lobby"),
  telaPergunta: $("#tela-pergunta"),
  telaFeedback: $("#tela-feedback"),
  telaRevelacao: $("#tela-revelacao"),
  telaPodio: $("#tela-podio"),
  toast: $("#toast"),
  btnSom: $("#btn-som"),
  abas: $$(".aba"),
  painelEntrar: $("#painel-entrar"),
  painelCriar: $("#painel-criar"),
  formEntrar: $("#form-entrar"),
  formCriar: $("#form-criar"),
  codigoEntrar: $("#codigo-entrar"),
  codigoCriar: $("#codigo-criar"),
  nomeEntrar: $("#nome-entrar"),
  erroEntrar: $("#erro-entrar"),
  erroCriar: $("#erro-criar"),
  inicioAviso: $("#inicio-aviso"),
  btnEntrar: $("#btn-entrar"),
  btnCriar: $("#btn-criar"),
  btnVoltarSala: $("#btn-voltar-sala"),
  codigoSala: $("#btn-copiar-codigo"),
  lobbyPapel: $("#lobby-papel"),
  lobbyTitulo: $("#lobby-titulo"),
  lobbyJogador: $("#lobby-jogador"),
  lobbyJogarArea: $("#lobby-jogar-area"),
  btnComecar: $("#btn-comecar"),
  lobbyHostArea: $("#lobby-host-area"),
  formHostEntrar: $("#form-host-entrar"),
  nomeHost: $("#nome-host"),
  erroHost: $("#erro-host"),
  btnCopiarLink: $("#btn-copiar-link"),
  linkAdmin: $("#link-admin"),
  lobbyContagem: $("#lobby-contagem"),
  lobbyJogadores: $("#lobby-jogadores"),
  lobbyVazio: $("#lobby-vazio"),
  qProgresso: $("#q-progresso"),
  qSequencia: $("#q-sequencia"),
  timer: $("#timer"),
  timerNumero: $("#timer-numero"),
  timerBarra: $("#timer-barra"),
  perguntaPista: $("#pergunta-pista"),
  opcoes: $("#opcoes"),
  perguntaAviso: $("#pergunta-aviso"),
  btnTentarPergunta: $("#btn-tentar-pergunta"),
  feedbackBanner: $("#feedback-banner"),
  feedbackIcone: $("#feedback-icone"),
  feedbackTitulo: $("#feedback-titulo"),
  feedbackPontos: $("#feedback-pontos"),
  feedbackPista: $("#feedback-pista"),
  feedbackOpcoes: $("#feedback-opcoes"),
  feedbackExplicacao: $("#feedback-explicacao"),
  placarParcial: $("#placar-parcial"),
  btnProxima: $("#btn-proxima"),
  palcoRevelacao: $("#palco-revelacao"),
  revelacaoNome: $("#revelacao-nome"),
  revelacaoFrase: $("#revelacao-frase"),
  btnVerPodio: $("#btn-ver-podio"),
  podioRevelacao: $("#podio-revelacao"),
  podioDegraus: $("#podio-degraus"),
  rankingContagem: $("#ranking-contagem"),
  rankingLista: $("#ranking-lista"),
  rankingVazio: $("#ranking-vazio"),
  rankingAtualizado: $("#ranking-atualizado"),
  btnAtualizar: $("#btn-atualizar"),
  btnAtualizarLobby: $("#btn-atualizar-lobby"),
  btnReverRevelacao: $("#btn-rever-revelacao"),
  btnVoltarInicio: $("#btn-voltar-inicio"),
  canvas: $("#confete")
};

const ESTILOS_OPCAO = [
  { classe: "ans-a", forma: "▲" },
  { classe: "ans-b", forma: "◆" },
  { classe: "ans-c", forma: "●" },
  { classe: "ans-d", forma: "■" }
];

const TELAS = {
  inicio: el.telaInicio,
  lobby: el.telaLobby,
  pergunta: el.telaPergunta,
  feedback: el.telaFeedback,
  revelacao: el.telaRevelacao,
  podio: el.telaPodio
};

/* --------------------------------------------------------------------------
   Utilidades gerais
   -------------------------------------------------------------------------- */

function reduzirMovimento() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function normalizarCodigo(valor) {
  return String(valor ?? "")
    .toUpperCase()
    .replace(/\s+/g, "");
}

function codigoValido(codigo) {
  return /^[A-Z0-9]{4,12}$/.test(codigo);
}

function normalizarNome(valor) {
  return String(valor ?? "").trim();
}

function nomeValido(nome) {
  if (nome.length < 2 || nome.length > 24) return false;
  return !/[\u0000-\u001f\u007f]/.test(nome);
}

function formatarPontos(valor) {
  const n = Number(valor) || 0;
  return n.toLocaleString("pt-BR");
}

function formatarTempo(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const min = Math.floor(total / 60);
  const seg = total % 60;
  return `${min}:${String(seg).padStart(2, "0")}`;
}

function escaparHtml(texto) {
  return String(texto ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function limparNo(no) {
  while (no.firstChild) no.removeChild(no.firstChild);
  return no;
}

let toastTimer = null;

function toast(mensagem, tipo = "info") {
  if (!el.toast) return;
  clearTimeout(toastTimer);
  el.toast.textContent = mensagem;
  el.toast.classList.toggle("toast-erro", tipo === "erro");
  el.toast.hidden = false;
  requestAnimationFrame(() => el.toast.classList.add("visivel"));
  toastTimer = setTimeout(() => {
    el.toast.classList.remove("visivel");
    setTimeout(() => {
      el.toast.hidden = true;
    }, 240);
  }, 4200);
}

function textoErro(erro) {
  const mensagem = String(erro?.message || erro || "").trim();
  if (!mensagem) return "Algo deu errado. Tente de novo.";
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(mensagem)) {
    return "Sem conexão com o servidor. Confira a internet e tente de novo.";
  }
  if (/anonymous/i.test(mensagem) && /disabled|not enabled/i.test(mensagem)) {
    return "O login anônimo está desativado no Supabase. Ative “Anonymous sign-ins” no painel de Authentication.";
  }
  return mensagem;
}

function mostrarErro(elemento, mensagem) {
  if (!elemento) return;
  if (!mensagem) {
    elemento.hidden = true;
    elemento.textContent = "";
    return;
  }
  elemento.textContent = mensagem;
  elemento.hidden = false;
}

function lerSalaSalva() {
  try {
    return localStorage.getItem(CHAVE_SALA) || null;
  } catch {
    return null;
  }
}

function salvarSala(codigo) {
  try {
    if (codigo) localStorage.setItem(CHAVE_SALA, codigo);
    else localStorage.removeItem(CHAVE_SALA);
  } catch {
    /* armazenamento indisponível: o jogo continua, só não lembra a sala */
  }
}

function atualizarURL(codigo) {
  const url = new URL(window.location.href);
  if (codigo) url.searchParams.set("sala", codigo);
  else url.searchParams.delete("sala");
  window.history.replaceState({}, "", url.toString());
}

function codigoDaURL() {
  const raw = new URLSearchParams(window.location.search).get("sala");
  if (raw == null) return null;
  return normalizarCodigo(raw);
}

function linkDaSala(codigo) {
  const url = new URL(window.location.href);
  url.searchParams.set("sala", codigo);
  url.hash = "";
  return url.toString();
}

async function copiarTexto(texto, mensagemSucesso = "Link copiado!") {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
    } else {
      const campo = document.createElement("textarea");
      campo.value = texto;
      campo.setAttribute("readonly", "");
      campo.style.position = "fixed";
      campo.style.opacity = "0";
      document.body.appendChild(campo);
      campo.select();
      document.execCommand("copy");
      campo.remove();
    }
    toast(mensagemSucesso);
  } catch {
    toast("Não consegui copiar. Copie manualmente: " + texto, "erro");
  }
}

/* --------------------------------------------------------------------------
   Configuração e Supabase
   -------------------------------------------------------------------------- */

function mostrarFatal(mensagem) {
  if (!el.carregando) return;
  limparNo(el.carregando);
  const titulo = document.createElement("div");
  titulo.className = "carregando-letreiro";
  titulo.textContent = "QUIZ DA FAMÍLIA";
  const texto = document.createElement("p");
  texto.textContent = mensagem;
  texto.style.maxWidth = "40ch";
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "btn-primario";
  botao.textContent = "Recarregar";
  botao.addEventListener("click", () => window.location.reload());
  el.carregando.append(titulo, texto, botao);
}

function initSupabase() {
  const cfg = window.QUIZ_CONFIG;
  if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    mostrarFatal("Falta configurar docs/config.js com a URL e a chave pública do Supabase.");
    return false;
  }
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    mostrarFatal("Não foi possível carregar a biblioteca do Supabase.");
    return false;
  }
  try {
    estado.db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });
  } catch (erro) {
    mostrarFatal("Erro ao iniciar a conexão: " + (erro?.message || erro));
    return false;
  }
  estado.configOk = true;
  return true;
}

async function garantirSessao() {
  const { data, error } = await estado.db.auth.getSession();
  if (error) throw error;
  if (data?.session) return data.session;

  const { data: entrada, error: autenticacaoErro } = await estado.db.auth.signInAnonymously();
  if (autenticacaoErro) throw autenticacaoErro;
  return entrada?.session;
}

async function rpc(nome, parametros = {}) {
  const { data, error } = await estado.db.rpc(nome, parametros);
  if (error) throw new Error(error.message || "Erro no servidor.");
  return data;
}

let ultimoAvisoPoll = 0;

function erroDeSessao(erro) {
  const mensagem = String(erro?.message || "");
  return /jwt|expired|expirou|token|sess[ãa]o|session|auth/i.test(mensagem);
}

async function rpcPolling(nome, parametros = {}) {
  try {
    return await rpc(nome, parametros);
  } catch (erro) {
    if (!erroDeSessao(erro)) throw erro;
    try {
      await estado.db.auth.refreshSession();
    } catch {
      /* se não der para renovar, a próxima tentativa resolve ou mostra o erro */
    }
    return await rpc(nome, parametros);
  }
}

function avisarErroPoll(erro, forcar = false) {
  const agora = Date.now();
  if (!forcar && agora - ultimoAvisoPoll < 15000) return;
  ultimoAvisoPoll = agora;
  toast(textoErro(erro), "erro");
}

/* --------------------------------------------------------------------------
   Som (WebAudio sintetizado, sem arquivos)
   -------------------------------------------------------------------------- */

let audioCtx = null;

function carregarPreferenciaMudo() {
  try {
    estado.mute = localStorage.getItem(CHAVE_MUDO) === "1";
  } catch {
    estado.mute = false;
  }
  atualizarBotaoSom();
}

function atualizarBotaoSom() {
  if (!el.btnSom) return;
  el.btnSom.textContent = estado.mute ? "🔇" : "🔊";
  el.btnSom.setAttribute("aria-pressed", estado.mute ? "true" : "false");
  el.btnSom.setAttribute("aria-label", estado.mute ? "Ligar som" : "Desligar som");
}

function desbloquearAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      audioCtx = new Ctx();
    } catch {
      return;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  estado.audioDesbloqueado = true;
}

function tom(freq, inicio, duracao, tipo = "sine", volume = 0.08) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const t = audioCtx.currentTime + inicio;
  osc.type = tipo;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.04, duracao));
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + duracao + 0.06);
}

function somAcerto() {
  if (estado.mute || !estado.audioDesbloqueado) return;
  const notas = [523.25, 659.25, 783.99, 1046.5];
  notas.forEach((f, i) => tom(f, i * 0.085, 0.2, "triangle", 0.075));
}

function somErro() {
  if (estado.mute || !estado.audioDesbloqueado) return;
  tom(196, 0, 0.22, "sawtooth", 0.07);
  tom(146.83, 0.12, 0.34, "sawtooth", 0.06);
}

function somTick() {
  if (estado.mute || !estado.audioDesbloqueado) return;
  tom(880, 0, 0.045, "square", 0.035);
}

function somRufar() {
  if (estado.mute || !estado.audioDesbloqueado) return;
  for (let i = 0; i < 15; i++) {
    const f = 92 + i * 5;
    tom(f, i * 0.075, 0.07, "triangle", 0.045);
  }
}

function somFanfarra() {
  if (estado.mute || !estado.audioDesbloqueado) return;
  const notas = [523.25, 659.25, 783.99, 1046.5];
  notas.forEach((f, i) => tom(f, i * 0.12, 0.24, "triangle", 0.08));
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => tom(f, 0.52, 0.7, "triangle", 0.045));
}

/* --------------------------------------------------------------------------
   Confete (canvas)
   -------------------------------------------------------------------------- */

const confete = {
  ctx: null,
  particulas: [],
  rodando: false,
  dpr: 1,
  cores: ["#ffc93c", "#ffe9a8", "#e21b3c", "#1368ce", "#26890c", "#ffffff", "#c81e3a"]
};

function ajustarCanvasConfete() {
  if (!el.canvas) return;
  confete.dpr = Math.min(window.devicePixelRatio || 1, 2);
  const largura = window.innerWidth;
  const altura = window.innerHeight;
  el.canvas.width = Math.floor(largura * confete.dpr);
  el.canvas.height = Math.floor(altura * confete.dpr);
  el.canvas.style.width = largura + "px";
  el.canvas.style.height = altura + "px";
  confete.ctx = el.canvas.getContext("2d");
  confete.ctx.setTransform(confete.dpr, 0, 0, confete.dpr, 0, 0);
}

function dispararConfete({ quantidade = 80, chuva = false, x = window.innerWidth / 2, y = window.innerHeight / 3 } = {}) {
  if (reduzirMovimento()) return;
  if (!confete.ctx) ajustarCanvasConfete();
  if (!confete.ctx) return;

  for (let i = 0; i < quantidade; i++) {
    const angulo = Math.random() * Math.PI * 2;
    const velocidade = chuva ? 80 + Math.random() * 260 : 140 + Math.random() * 360;
    confete.particulas.push({
      x: chuva ? Math.random() * window.innerWidth : x,
      y: chuva ? -20 - Math.random() * 120 : y,
      vx: chuva ? -40 + Math.random() * 80 : Math.cos(angulo) * velocidade,
      vy: chuva ? 90 + Math.random() * 220 : Math.sin(angulo) * velocidade - 80,
      tamanho: 5 + Math.random() * 8,
      rotacao: Math.random() * Math.PI * 2,
      rotacaoVel: -6 + Math.random() * 12,
      cor: confete.cores[Math.floor(Math.random() * confete.cores.length)],
      forma: Math.random() > 0.72 ? "circulo" : "retangulo",
      vida: 0
    });
  }
  if (!confete.rodando) {
    confete.rodando = true;
    requestAnimationFrame(loopConfete);
  }
}

function pararConfete() {
  confete.particulas = [];
  confete.rodando = false;
  loopConfete.ultimo = 0;
  if (confete.ctx) confete.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
}

function loopConfete(tempo) {
  const ctx = confete.ctx;
  if (!ctx) {
    confete.rodando = false;
    return;
  }
  const anterior = loopConfete.ultimo || tempo;
  const dt = Math.min(0.05, Math.max(0.001, (tempo - anterior) / 1000));
  loopConfete.ultimo = tempo;

  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  for (const p of confete.particulas) {
    p.vida += dt;
    p.vy += 520 * dt;
    p.vx *= 0.996;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotacao += p.rotacaoVel * dt;
  }

  confete.particulas = confete.particulas.filter(
    (p) => p.y < window.innerHeight + 60 && p.x > -80 && p.x < window.innerWidth + 80 && p.vida < 8
  );

  for (const p of confete.particulas) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotacao);
    ctx.fillStyle = p.cor;
    ctx.globalAlpha = Math.max(0.2, Math.min(1, 1.1 - p.vida / 8));
    if (p.forma === "circulo") {
      ctx.beginPath();
      ctx.arc(0, 0, p.tamanho / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-p.tamanho / 2, -p.tamanho / 3, p.tamanho, p.tamanho * 0.66);
    }
    ctx.restore();
  }

  if (confete.particulas.length > 0) {
    requestAnimationFrame(loopConfete);
  } else {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    confete.rodando = false;
    loopConfete.ultimo = 0;
  }
}

/* --------------------------------------------------------------------------
   Navegação entre telas
   -------------------------------------------------------------------------- */

function pararPollingRanking() {
  if (estado.rankingPollId) {
    clearInterval(estado.rankingPollId);
    estado.rankingPollId = null;
  }
}

function pararPollingLobby() {
  if (estado.lobbyPollId) {
    clearInterval(estado.lobbyPollId);
    estado.lobbyPollId = null;
  }
}

function limparTimersRevelacao() {
  estado.revealTimers.forEach((id) => clearTimeout(id));
  estado.revealTimers = [];
}

function showScreen(nome) {
  if (!TELAS[nome]) return;

  const anterior = estado.telaAtual;
  if (anterior === nome) {
    document.body.dataset.tela = nome;
    return;
  }

  if (anterior === "podio" || nome !== "podio") {
    if (anterior === "podio") pararPollingRanking();
  }
  if (anterior === "lobby" && nome !== "lobby") pararPollingLobby();
  if (anterior === "pergunta" && nome !== "pergunta") pararTimer();
  if (anterior === "revelacao" && nome !== "revelacao") {
    limparTimersRevelacao();
    pararConfete();
  }

  estado.telaAtual = nome;
  document.body.dataset.tela = nome;

  for (const [nomeTela, secao] of Object.entries(TELAS)) {
    secao.hidden = nomeTela !== nome;
  }

  window.scrollTo(0, 0);
}

/* --------------------------------------------------------------------------
   Entrada, abas e criação/entrada de sala
   -------------------------------------------------------------------------- */

function ativarAba(nome) {
  const entrar = nome === "entrar";
  el.abas.forEach((aba) => {
    const ativa = aba.id === (entrar ? "aba-entrar" : "aba-criar");
    aba.classList.toggle("ativa", ativa);
    aba.setAttribute("aria-selected", ativa ? "true" : "false");
  });
  el.painelEntrar.hidden = !entrar;
  el.painelCriar.hidden = entrar;
}

function preencherCodigo(codigo) {
  if (codigo == null) return;
  const c = normalizarCodigo(codigo);
  if (el.codigoEntrar) el.codigoEntrar.value = c;
  if (el.codigoCriar) el.codigoCriar.value = c;
}

function mostrarInicio({ codigo = null, aviso = null, erro = null, aba = "entrar" } = {}) {
  pararPollingLobby();
  pararPollingRanking();
  pararTimer();
  limparTimersRevelacao();
  showScreen("inicio");
  ativarAba(aba);
  mostrarErro(el.erroEntrar, erro);
  mostrarErro(el.erroCriar, null);

  if (codigo) {
    preencherCodigo(codigo);
    estado.codigo = normalizarCodigo(codigo);
  }

  if (aviso) {
    el.inicioAviso.textContent = aviso;
    el.inicioAviso.hidden = false;
  } else {
    el.inicioAviso.hidden = true;
    el.inicioAviso.textContent = "";
  }

  const ultima = lerSalaSalva();
  if (ultima && codigoValido(ultima) && ultima !== estado.codigo) {
    el.btnVoltarSala.textContent = `Voltar para a sala ${ultima}`;
    el.btnVoltarSala.hidden = false;
  } else if (ultima && !estado.codigo) {
    el.btnVoltarSala.textContent = `Voltar para a sala ${ultima}`;
    el.btnVoltarSala.hidden = false;
  } else {
    el.btnVoltarSala.hidden = true;
  }

  if (!codigo && ultima && codigoValido(ultima)) {
    if (!el.codigoEntrar.value) el.codigoEntrar.value = ultima;
  }
}

function mostrarCarregandoApp() {
  el.carregando.hidden = false;
  el.carregando.classList.remove("oculto");
  el.app.hidden = true;
}

function esconderCarregandoApp() {
  el.app.hidden = false;
  el.carregando.classList.add("oculto");
  setTimeout(() => {
    el.carregando.hidden = true;
  }, 320);
}

async function carregarEstadoDaSala(codigo, { silencioso = false } = {}) {
  const normalizado = normalizarCodigo(codigo);
  if (!codigoValido(normalizado)) {
    mostrarInicio({ erro: "Código inválido. Use de 4 a 12 letras ou números." });
    return null;
  }

  try {
    if (!silencioso) {
      /* quem chamou controla o estado do botão */
    }
    const state = await rpc("get_game_state", { p_code: normalizado });
    estado.codigo = normalizado;
    estado.game = state;
    salvarSala(normalizado);
    aplicarEstado(state, { inicial: false });
    return state;
  } catch (erro) {
    mostrarInicio({ codigo: normalizado, erro: textoErro(erro) });
    return null;
  }
}

function aplicarEstado(state, { inicial = false } = {}) {
  estado.game = state;

  if (!state.joined) {
    if (state.host) {
      mostrarLobby();
    } else {
      const aviso = `Sala ${state.room.code} encontrada: ${state.quiz.titulo}. Digite seu nome para entrar.`;
      mostrarInicio({ codigo: state.room.code, aviso });
    }
    return;
  }

  if (state.finalizado) {
    estado.ranking = null;
    estado.revealTimers.forEach((id) => clearTimeout(id));
    estado.revealTimers = [];
    mostrarPodio();
    return;
  }

  if (state.in_progress) {
    retomarPerguntaEmAndamento(state);
    return;
  }

  mostrarLobby();
}

async function entrarNaSala(codigo, nome) {
  const c = normalizarCodigo(codigo);
  const n = normalizarNome(nome);
  if (!codigoValido(c)) {
    mostrarErro(el.erroEntrar, "Código inválido. Use de 4 a 12 letras ou números.");
    el.codigoEntrar.focus();
    return;
  }
  if (!nomeValido(n)) {
    mostrarErro(el.erroEntrar, "Seu nome precisa ter de 2 a 24 letras.");
    el.nomeEntrar.focus();
    return;
  }

  mostrarErro(el.erroEntrar, null);
  el.btnEntrar.disabled = true;
  const textoOriginal = el.btnEntrar.textContent;
  el.btnEntrar.textContent = "Entrando...";

  try {
    await rpc("join_room", { p_code: c, p_name: n });
    const url = new URL(window.location.href);
    url.searchParams.set("sala", c);
    window.history.replaceState({}, "", url.toString());
    estado.codigo = c;
    salvarSala(c);
    const state = await rpc("get_game_state", { p_code: c });
    aplicarEstado(state, { inicial: false });
  } catch (erro) {
    mostrarErro(el.erroEntrar, textoErro(erro));
  } finally {
    el.btnEntrar.disabled = false;
    el.btnEntrar.textContent = textoOriginal;
  }
}

async function criarSala(codigo) {
  const c = normalizarCodigo(codigo);
  if (!codigoValido(c)) {
    mostrarErro(el.erroCriar, "Código inválido. Use de 4 a 12 letras ou números.");
    el.codigoCriar.focus();
    return;
  }

  mostrarErro(el.erroCriar, null);
  el.btnCriar.disabled = true;
  const textoOriginal = el.btnCriar.textContent;
  el.btnCriar.textContent = "Criando...";

  try {
    await rpc("create_room", { p_code: c });
    const url = new URL(window.location.href);
    url.searchParams.set("sala", c);
    window.history.replaceState({}, "", url.toString());
    estado.codigo = c;
    salvarSala(c);

    const state = await rpc("get_game_state", { p_code: c });
    estado.game = state;
    mostrarLobby();
    toast("Sala criada! Compartilhe o código ou o link.");
  } catch (erro) {
    mostrarErro(el.erroCriar, textoErro(erro));
  } finally {
    el.btnCriar.disabled = false;
    el.btnCriar.textContent = textoOriginal;
  }
}

/* --------------------------------------------------------------------------
   Lobby
   -------------------------------------------------------------------------- */

function jogadorEstaFinalizado(state) {
  return Boolean(state?.finalizado);
}

function estadoDoLobby(state) {
  const total = state?.quiz?.total_perguntas ?? state?.questions?.length ?? 0;
  const respondidas = state?.summary?.respondidas ?? state?.answers?.length ?? 0;
  const temProgresso = respondidas > 0;
  const todasRespondidas = total > 0 && respondidas >= total;
  return { total, respondidas, temProgresso, todasRespondidas };
}

function atualizarLobbyUI() {
  const state = estado.game;
  if (!state) return;

  const host = Boolean(state.host);
  const joined = Boolean(state.joined);
  const code = state.room?.code || estado.codigo || "";
  const titulo = state.quiz?.titulo || "Quiz da Família";
  const total = state.quiz?.total_perguntas ?? 0;
  const tempoPadrao = state.quiz?.tempo_padrao_segundos ?? "—";

  el.codigoSala.textContent = code;
  el.codigoSala.setAttribute("aria-label", `Copiar link da sala ${code}`);
  el.lobbyTitulo.textContent = titulo;
  el.lobbyPapel.hidden = !host;
  el.linkAdmin.hidden = !host;
  el.linkAdmin.href = `./admin.html?sala=${encodeURIComponent(code)}`;

  el.lobbyHostArea.hidden = !(host && !joined);
  el.lobbyJogarArea.hidden = !(joined && !state.finalizado);

  if (joined) {
    const nome = state.player?.nome || "";
    let texto = `Olá, ${nome}!`;
    const respondidas = state.summary?.respondidas ?? 0;
    if (respondidas > 0 && !state.finalizado) {
      texto += ` Você já respondeu ${respondidas} de ${total} pistas e tem ${formatarPontos(state.summary?.pontos)} pontos.`;
    }
    el.lobbyJogador.textContent = texto;
  } else if (host) {
    el.lobbyJogador.textContent = "Você criou esta sala. Entre com um nome para jogar também ou acompanhe pelo painel do anfitrião.";
  } else {
    el.lobbyJogador.textContent = "Entre na sala para jogar.";
  }

  const cont = estadoDoLobby(state);
  if (joined && !state.finalizado) {
    if (cont.todasRespondidas) {
      el.btnComecar.textContent = "Ver revelação";
    } else if (cont.temProgresso) {
      el.btnComecar.textContent = "Continuar de onde parei";
    } else {
      el.btnComecar.textContent = "Começar";
    }
  }

  const totalFinalizados = state.total_finalizados ?? 0;
  el.lobbyContagem.textContent = `${state.total_jogadores ?? 0} jogador${(state.total_jogadores ?? 0) === 1 ? "" : "es"} · ${totalFinalizados === 1 ? "1 já terminou" : `${totalFinalizados} já terminaram`}`;

  limparNo(el.lobbyJogadores);
  const jogadores = Array.isArray(state.players) ? state.players : [];
  el.lobbyVazio.hidden = jogadores.length > 0;

  for (const jogador of jogadores) {
    const li = document.createElement("li");
    li.className = "item-jogador" + (jogador.finalizado ? " finalizado" : "");
    const marcador = document.createElement("span");
    marcador.className = "marcador";
    marcador.setAttribute("aria-hidden", "true");
    marcador.textContent = jogador.finalizado ? "✓" : "⏳";
    const nome = document.createElement("span");
    nome.textContent = jogador.nome;
    li.append(marcador, nome);

    if (joined && state.player?.nome === jogador.nome) {
      const eu = document.createElement("span");
      eu.className = "eu";
      eu.textContent = "você";
      li.appendChild(eu);
    }

    el.lobbyJogadores.appendChild(li);
  }
}

function mostrarLobby() {
  const state = estado.game;
  if (!state) {
    mostrarInicio();
    return;
  }
  if (!state.joined && !state.host) {
    mostrarInicio({ codigo: state.room?.code, aviso: `Sala ${state.room?.code} encontrada. Digite seu nome para entrar.` });
    return;
  }

  showScreen("lobby");
  atualizarLobbyUI();
  iniciarPollingLobby();
}

async function atualizarLobbyAgora({ manual = false } = {}) {
  if (estado.telaAtual !== "lobby" || estado.lobbyAtualizando || !estado.codigo) return;
  if (document.hidden) return;
  estado.lobbyAtualizando = true;
  if (manual && el.btnAtualizarLobby) el.btnAtualizarLobby.disabled = true;
  try {
    const state = await rpcPolling("get_game_state", { p_code: estado.codigo });
    estado.game = state;

    if (!state.joined) {
      if (state.host) {
        atualizarLobbyUI();
      } else {
        pararPollingLobby();
        estado.game = null;
        mostrarInicio({
          codigo: estado.codigo,
          erro: "A sala foi reiniciada pelo anfitrião. Entre de novo para continuar."
        });
      }
      return;
    }

    if (state.finalizado) {
      pararPollingLobby();
      mostrarPodio();
      return;
    }

    if (state.in_progress) {
      pararPollingLobby();
      retomarPerguntaEmAndamento(state);
      return;
    }

    atualizarLobbyUI();
  } catch (erro) {
    console.warn("Falha ao atualizar o lobby:", erro);
    avisarErroPoll(erro, manual);
  } finally {
    estado.lobbyAtualizando = false;
    if (manual && el.btnAtualizarLobby) el.btnAtualizarLobby.disabled = false;
  }
}

function iniciarPollingLobby() {
  pararPollingLobby();
  if (estado.telaAtual !== "lobby") return;
  estado.lobbyPollId = setInterval(() => {
    if (estado.telaAtual === "lobby" && !document.hidden) {
      atualizarLobbyAgora();
    }
  }, 2000);
}

async function entrarNoLobbyComoHost(nome) {
  const n = normalizarNome(nome);
  if (!nomeValido(n)) {
    mostrarErro(el.erroHost, "Seu nome precisa ter de 2 a 24 letras.");
    el.nomeHost.focus();
    return;
  }
  mostrarErro(el.erroHost, null);
  try {
    await rpc("join_room", { p_code: estado.codigo, p_name: n });
    const state = await rpc("get_game_state", { p_code: estado.codigo });
    estado.game = state;
    aplicarEstado(state, { inicial: false });
  } catch (erro) {
    mostrarErro(el.erroHost, textoErro(erro));
  }
}

/* --------------------------------------------------------------------------
   Perguntas, timer e respostas
   -------------------------------------------------------------------------- */

function hashTexto(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(semente) {
  let a = semente >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function embaralharAlternativas(alternativas, perguntaId) {
  const jogadorId = estado.game?.player?.id || "privado";
  const semente = hashTexto(`${jogadorId}:${perguntaId}`);
  const aleatorio = mulberry32(semente);
  const copia = alternativas.map((texto, indiceOriginal) => ({ texto, indiceOriginal }));
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function criarBotaoOpcao(opcao, posicao, { feedback = false, correta = -1, escolhida = -1, tempoEsgotado = false } = {}) {
  const estilo = ESTILOS_OPCAO[posicao % ESTILOS_OPCAO.length];
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = `opcao ${estilo.classe}`;
  botao.dataset.indiceOriginal = String(opcao.indiceOriginal);

  const forma = document.createElement("span");
  forma.className = "opcao-forma";
  forma.setAttribute("aria-hidden", "true");
  forma.textContent = estilo.forma;

  const texto = document.createElement("span");
  texto.className = "opcao-texto";
  texto.textContent = opcao.texto;

  botao.append(forma, texto);

  if (feedback) {
    botao.disabled = true;
    if (opcao.indiceOriginal === correta) {
      botao.classList.add("correta");
    } else if (!tempoEsgotado && opcao.indiceOriginal === escolhida) {
      botao.classList.add("errada");
    } else {
      botao.classList.add("apagada");
    }
  } else {
    botao.addEventListener("click", () => responder(opcao.indiceOriginal));
  }

  return botao;
}

function renderOpcoesPergunta(pergunta) {
  limparNo(el.opcoes);
  estado.perguntaEmbaralhada.forEach((opcao, posicao) => {
    el.opcoes.appendChild(criarBotaoOpcao(opcao, posicao));
  });
}

function renderPergunta() {
  const pergunta = estado.pergunta;
  if (!pergunta) return;
  const total = estado.game?.quiz?.total_perguntas ?? 0;

  el.qProgresso.textContent = `PISTA ${pergunta.ordem}${total ? ` DE ${total}` : ""}`;
  el.perguntaPista.textContent = pergunta.pista;
  el.qSequencia.hidden = true;
  el.perguntaAviso.textContent = "";
  el.btnTentarPergunta.hidden = true;
  el.btnTentarPergunta.disabled = false;

  const streak = estado.game?.player?.current_streak ?? 0;
  if (streak > 0) {
    el.qSequencia.textContent = `🔥 ${streak} em sequência`;
    el.qSequencia.hidden = false;
  }

  renderOpcoesPergunta(pergunta);

  showScreen("pergunta");
  iniciarTimer(estado.perguntaRestanteMs, pergunta.tempo_limite_ms || 20000);
}

function retomarPerguntaEmAndamento(state) {
  const progresso = state.in_progress;
  if (!progresso) {
    mostrarLobby();
    return;
  }
  const pergunta = (state.questions || []).find((q) => q.id === progresso.question_id);
  if (!pergunta) {
    mostrarLobby();
    return;
  }
  estado.pergunta = {
    ...pergunta,
    tempo_limite_ms: progresso.tempo_limite_ms ?? pergunta.tempo_limite_ms
  };
  estado.perguntaRestanteMs = progresso.restante_ms ?? 0;
  estado.perguntaEmbaralhada = embaralharAlternativas(pergunta.alternativas, pergunta.id);
  estado.respostaAtual = null;
  estado.respondendo = false;
  estado.pendente = null;
  renderPergunta();
}

async function iniciarProximaPergunta() {
  if (estado.avancando) return;
  estado.avancando = true;
  el.btnComecar.disabled = true;
  el.btnProxima.disabled = true;
  const textoComecar = el.btnComecar.textContent;
  const textoProxima = el.btnProxima.textContent;

  try {
    pararPollingLobby();
    const retorno = await rpc("start_next_question", { p_code: estado.codigo });

    if (retorno?.finalizar) {
      await finalizarJogo();
      return;
    }

    const pergunta = retorno.question;
    estado.pergunta = pergunta;
    estado.perguntaRestanteMs = retorno.remaining_ms ?? pergunta.tempo_limite_ms ?? 20000;
    estado.perguntaEmbaralhada = embaralharAlternativas(pergunta.alternativas, pergunta.id);
    estado.respostaAtual = null;
    estado.respondendo = false;
    estado.pendente = null;

    if (estado.game?.player) {
      estado.game.player.current_streak = estado.game.player.current_streak ?? 0;
    }

    renderPergunta();
  } catch (erro) {
    toast(textoErro(erro), "erro");
    if (/já terminou|finalizad/i.test(String(erro?.message || ""))) {
      await carregarEstadoDaSala(estado.codigo);
    }
  } finally {
    estado.avancando = false;
    el.btnComecar.disabled = false;
    el.btnProxima.disabled = false;
    el.btnComecar.textContent = textoComecar;
    el.btnProxima.textContent = textoProxima;
  }
}

function pararTimer() {
  if (estado.timerId) {
    clearInterval(estado.timerId);
    estado.timerId = null;
  }
  if (el.timer) el.timer.classList.remove("urgente");
}

function atualizarTimer() {
  const restante = Math.max(0, estado.timerDeadline - performance.now());
  const total = estado.timerTotal || 1;
  const percentual = Math.max(0, Math.min(100, (restante / total) * 100));
  const segundos = Math.ceil(restante / 1000);

  el.timerBarra.style.width = percentual + "%";
  el.timerNumero.textContent = String(Math.max(0, segundos));

  if (restante <= 5000 && restante > 0) {
    el.timer.classList.add("urgente");
  } else {
    el.timer.classList.remove("urgente");
  }

  if (restante <= 5000 && restante > 0 && segundos !== estado.ultimoTick) {
    estado.ultimoTick = segundos;
    somTick();
  }

  if (restante <= 0) {
    pararTimer();
    el.timerBarra.style.width = "0%";
    el.timerNumero.textContent = "0";
    if (!estado.respondendo && !estado.respostaAtual) {
      responder(-1);
    }
  }
}

function iniciarTimer(restanteMs, totalMs) {
  pararTimer();
  estado.timerTotal = Math.max(1, Number(totalMs) || 20000);
  estado.timerDeadline = performance.now() + Math.max(0, Number(restanteMs) || 0);
  estado.ultimoTick = null;
  el.timer.classList.remove("urgente");
  atualizarTimer();
  estado.timerId = setInterval(atualizarTimer, 100);
}

async function responder(alternativa) {
  if (estado.respondendo || estado.respostaAtual) return;
  if (!estado.pergunta) return;

  estado.respondendo = true;
  estado.pendente = { perguntaId: estado.pergunta.id, alternativa };
  pararTimer();

  $$(".opcao", el.opcoes).forEach((botao) => {
    botao.disabled = true;
    if (alternativa >= 0 && Number(botao.dataset.indiceOriginal) === alternativa) {
      botao.classList.add("escolhida");
    }
  });

  el.perguntaAviso.textContent = "Conferindo sua resposta...";
  el.btnTentarPergunta.hidden = true;

  try {
    const retorno = await rpc("answer_question", {
      p_code: estado.codigo,
      p_question_id: estado.pergunta.id,
      p_alternativa: alternativa
    });

    estado.respondendo = false;
    estado.pendente = null;
    estado.respostaAtual = retorno;

    if (estado.game) {
      if (estado.game.player) {
        estado.game.player.current_streak = retorno.sequencia_atual ?? 0;
      }
      estado.game.summary = retorno.resumo || estado.game.summary;
      estado.game.player.respostas = (estado.game.player.respostas || 0) + 1;
    }

    mostrarFeedback(retorno);
  } catch (erro) {
    estado.respondendo = false;
    el.perguntaAviso.textContent = "Não deu para enviar: " + textoErro(erro);
    el.btnTentarPergunta.hidden = false;
    const mensagem = String(erro?.message || "");
    if (/já terminou|finalizad/i.test(mensagem)) {
      toast(textoErro(erro), "erro");
      await carregarEstadoDaSala(estado.codigo);
    }
  }
}

function mostrarFeedback(resposta) {
  const pergunta = estado.pergunta;
  if (!pergunta) return;

  const correta = !resposta.tempo_esgotado && Boolean(resposta.correta);
  const escolhida = resposta.alternativa_escolhida;
  const alternativaCorreta = resposta.alternativa_correta;

  el.feedbackBanner.classList.remove("certo", "errado", "tempo");
  el.feedbackBanner.classList.add(resposta.tempo_esgotado ? "tempo" : correta ? "certo" : "errado");

  if (resposta.tempo_esgotado) {
    el.feedbackIcone.textContent = "⏰";
    el.feedbackTitulo.textContent = "TEMPO ESGOTADO!";
  } else if (correta) {
    el.feedbackIcone.textContent = "🎉";
    el.feedbackTitulo.textContent = "ACERTOU!";
  } else {
    el.feedbackIcone.textContent = "😅";
    el.feedbackTitulo.textContent = "ERROU!";
  }

  if (correta) {
    const partes = [`+${formatarPontos(resposta.pontos)} pontos`];
    partes.push(`base + velocidade ${formatarPontos(resposta.bonus_velocidade)}${resposta.bonus_sequencia ? ` + sequência ${formatarPontos(resposta.bonus_sequencia)}` : ""}`);
    el.feedbackPontos.textContent = partes.join(" · ");
  } else {
    el.feedbackPontos.textContent = "0 pontos nesta pista";
  }

  el.feedbackPista.textContent = pergunta.pista;
  limparNo(el.feedbackOpcoes);
  estado.perguntaEmbaralhada.forEach((opcao, posicao) => {
    el.feedbackOpcoes.appendChild(
      criarBotaoOpcao(opcao, posicao, {
        feedback: true,
        correta: alternativaCorreta,
        escolhida,
        tempoEsgotado: Boolean(resposta.tempo_esgotado)
      })
    );
  });

  const textoCerto = pergunta.alternativas[alternativaCorreta] ?? "";
  if (correta) {
    el.feedbackExplicacao.textContent = `Resposta certa: ${textoCerto}`;
  } else if (resposta.tempo_esgotado) {
    el.feedbackExplicacao.textContent = `O tempo acabou. A resposta certa era: ${textoCerto}`;
  } else {
    el.feedbackExplicacao.textContent = `A resposta certa era: ${textoCerto}`;
  }

  const resumo = resposta.resumo || {};
  renderPlacarParcial(resumo.pontos ?? 0, resumo.acertos ?? 0, resposta.sequencia_atual ?? 0);

  el.btnProxima.textContent = resposta.acabou ? "Ver revelação" : "Próxima pista";

  showScreen("feedback");

  if (correta) {
    somAcerto();
    dispararConfete({ quantidade: 34, chuva: false, x: window.innerWidth / 2, y: window.innerHeight * 0.32 });
  } else {
    somErro();
  }
}

function renderPlacarParcial(pontos, acertos, sequencia) {
  limparNo(el.placarParcial);
  const itens = [
    { valor: formatarPontos(pontos), rotulo: "pontos" },
    { valor: String(acertos), rotulo: "acertos" },
    { valor: String(sequencia), rotulo: "sequência" }
  ];
  for (const item of itens) {
    const div = document.createElement("div");
    div.className = "placar-item";
    const valor = document.createElement("span");
    valor.className = "placar-valor";
    valor.textContent = item.valor;
    const rotulo = document.createElement("span");
    rotulo.className = "placar-rotulo";
    rotulo.textContent = item.rotulo;
    div.append(valor, rotulo);
    el.placarParcial.appendChild(div);
  }
}

/* --------------------------------------------------------------------------
   Finalização, revelação e pódio
   -------------------------------------------------------------------------- */

async function finalizarJogo() {
  if (estado.finalizando) return;
  estado.finalizando = true;
  el.btnProxima.disabled = true;
  const textoOriginal = el.btnProxima.textContent;
  el.btnProxima.textContent = "Abrindo a cortina...";

  try {
    const retorno = await rpc("finish_game", { p_code: estado.codigo });
    estado.game.finalizado = true;
    estado.game.resultado = retorno.resultado;
    estado.game.revelacao = retorno.revelacao;
    estado.respostaAtual = null;
    mostrarRevelacao();
  } catch (erro) {
    toast(textoErro(erro), "erro");
    if (/já terminou|finalizado/i.test(String(erro?.message || ""))) {
      await carregarEstadoDaSala(estado.codigo);
    } else if (/faltam perguntas/i.test(String(erro?.message || ""))) {
      await carregarEstadoDaSala(estado.codigo);
    }
  } finally {
    estado.finalizando = false;
    el.btnProxima.disabled = false;
    el.btnProxima.textContent = textoOriginal;
  }
}

function mostrarRevelacao() {
  const reveal = estado.game?.revelacao;
  if (!reveal) {
    mostrarPodio();
    return;
  }

  limparTimersRevelacao();
  pararConfete();
  showScreen("revelacao");
  el.revelacaoNome.textContent = reveal.nome || "A PESSOA MISTERIOSA!";
  el.revelacaoFrase.textContent = reveal.frase || "";
  el.palcoRevelacao.classList.remove("aberto");
  el.btnVerPodio.hidden = true;

  if (reduzirMovimento()) {
    el.palcoRevelacao.classList.add("aberto");
    el.btnVerPodio.hidden = false;
    return;
  }

  somRufar();
  const id1 = setTimeout(() => {
    el.palcoRevelacao.classList.add("aberto");
    const id2 = setTimeout(() => {
      el.btnVerPodio.hidden = false;
      dispararConfete({ quantidade: 130, chuva: true });
    }, 550);
    estado.revealTimers.push(id2);
  }, 1150);
  estado.revealTimers.push(id1);
}

function mostrarPodio({ tocarFanfarra = true } = {}) {
  const state = estado.game;
  if (!state) {
    mostrarInicio();
    return;
  }
  if (!state.finalizado) {
    mostrarLobby();
    return;
  }

  pararConfete();
  showScreen("podio");
  const reveal = state.revelacao || {};
  el.podioRevelacao.textContent = reveal.nome
    ? `A pessoa misteriosa era ${reveal.nome}`
    : "O ranking da família está pronto.";

  estado.ranking = estado.ranking || null;
  el.rankingAtualizado.textContent = "Atualizando...";
  renderRanking();
  carregarRanking();
  pararPollingRanking();
  estado.rankingPollId = setInterval(() => {
    if (estado.telaAtual === "podio" && !document.hidden) carregarRanking();
  }, 2000);

  if (tocarFanfarra) somFanfarra();
}

async function carregarRanking(manual = false) {
  if (!estado.codigo || estado.rankingAtualizando) return;
  estado.rankingAtualizando = true;
  if (manual && el.btnAtualizar) el.btnAtualizar.disabled = true;
  try {
    const retorno = await rpcPolling("get_ranking", { p_code: estado.codigo });
    estado.ranking = retorno;
    renderRanking();
    const agora = new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    el.rankingAtualizado.textContent = `Atualizado às ${agora}`;
  } catch (erro) {
    const mensagem = String(erro?.message || "");
    if (/ainda não entrou|não encontrada/i.test(mensagem)) {
      pararPollingRanking();
      toast("A sala foi reiniciada ou você não está mais nela.", "erro");
      await carregarEstadoDaSala(estado.codigo);
    } else {
      avisarErroPoll(erro, manual);
    }
  } finally {
    estado.rankingAtualizando = false;
    if (manual && el.btnAtualizar) el.btnAtualizar.disabled = false;
  }
}

function renderRanking() {
  const dados = estado.ranking;
  const ranking = Array.isArray(dados?.ranking) ? dados.ranking : [];
  const total = ranking.length;

  const totalJogadores = dados?.total_jogadores ?? total;
  const finalizados = dados?.total_finalizados ?? total;
  el.rankingContagem.textContent = dados
    ? `${finalizados} de ${totalJogadores} jogador${totalJogadores === 1 ? "" : "es"} ${totalJogadores === 1 ? "já terminou" : "já terminaram"}`
    : "Carregando...";

  limparNo(el.rankingLista);
  el.rankingVazio.hidden = ranking.length > 0;

  if (ranking.length === 0) {
    renderPodioSemDados();
    return;
  }

  renderPodio(ranking);
  renderListaRanking(ranking);
}

function renderPodioSemDados() {
  limparNo(el.podioDegraus);
  for (const posicao of [2, 1, 3]) {
    const degrau = document.createElement("div");
    degrau.className = "degrau vazio " + (posicao === 1 ? "primeiro" : posicao === 2 ? "segundo" : "terceiro");
    const topo = document.createElement("div");
    topo.className = "degrau-topo";
    const nome = document.createElement("span");
    nome.className = "degrau-nome";
    nome.textContent = "—";
    const pontos = document.createElement("span");
    pontos.className = "degrau-pontos";
    pontos.textContent = "aguardando";
    topo.append(nome, pontos);
    const bloco = document.createElement("div");
    bloco.className = "degrau-bloco";
    bloco.textContent = posicao === 1 ? "1º" : posicao === 2 ? "2º" : "3º";
    degrau.append(topo, bloco);
    el.podioDegraus.appendChild(degrau);
  }
}

function renderPodio(ranking) {
  limparNo(el.podioDegraus);
  const porPosicao = new Map(ranking.map((r) => [Number(r.posicao), r]));
  const classes = { 1: "primeiro", 2: "segundo", 3: "terceiro" };
  const ordem = [2, 1, 3];

  for (const posicao of ordem) {
    const item = porPosicao.get(posicao);
    const degrau = document.createElement("div");
    degrau.className = "degrau " + classes[posicao] + (item ? "" : " vazio");

    const topo = document.createElement("div");
    topo.className = "degrau-topo";

    if (item) {
      if (posicao === 1) {
        const coroa = document.createElement("span");
        coroa.className = "coroa";
        coroa.setAttribute("aria-hidden", "true");
        coroa.textContent = "👑";
        topo.appendChild(coroa);
      }
      const nome = document.createElement("span");
      nome.className = "degrau-nome";
      nome.textContent = item.nome;
      const pontos = document.createElement("span");
      pontos.className = "degrau-pontos";
      pontos.textContent = `${formatarPontos(item.pontos)} pts`;
      topo.append(nome, pontos);
    } else {
      const nome = document.createElement("span");
      nome.className = "degrau-nome";
      nome.textContent = "—";
      const pontos = document.createElement("span");
      pontos.className = "degrau-pontos";
      pontos.textContent = "sem jogador";
      topo.append(nome, pontos);
    }

    const bloco = document.createElement("div");
    bloco.className = "degrau-bloco";
    bloco.textContent = posicao === 1 ? "1º" : posicao === 2 ? "2º" : "3º";

    degrau.append(topo, bloco);
    el.podioDegraus.appendChild(degrau);
  }
}

function renderListaRanking(ranking) {
  limparNo(el.rankingLista);
  const total = ranking.length;

  ranking.forEach((item, indice) => {
    const li = document.createElement("li");
    li.className = "ranking-item" + (item.me ? " eu" : "") + (indice === total - 1 && total >= 2 ? " ultimo" : "");

    const posicao = document.createElement("span");
    posicao.className = "ranking-posicao";
    posicao.textContent = item.posicao === 1 ? "🥇" : item.posicao === 2 ? "🥈" : item.posicao === 3 ? "🥉" : String(item.posicao);

    const nomeWrap = document.createElement("div");
    const nome = document.createElement("div");
    nome.className = "ranking-nome";
    const nomeTexto = document.createElement("span");
    nomeTexto.textContent = item.nome;
    nome.appendChild(nomeTexto);

    if (item.me) {
      const selo = document.createElement("span");
      selo.className = "ranking-selo";
      selo.textContent = "você";
      nome.appendChild(selo);
    }
    if (indice === total - 1 && total >= 2) {
      const selo = document.createElement("span");
      selo.className = "ranking-selo louca";
      selo.textContent = "lava a louça 🍽️";
      nome.appendChild(selo);
    }
    nomeWrap.appendChild(nome);

    const pontosWrap = document.createElement("div");
    pontosWrap.className = "ranking-pontos-wrap";
    const pontos = document.createElement("div");
    pontos.className = "ranking-pontos";
    pontos.textContent = formatarPontos(item.pontos);
    const detalhe = document.createElement("div");
    detalhe.className = "ranking-detalhe";
    detalhe.textContent = `${item.acertos}/${item.total_perguntas} acertos · ${formatarTempo(item.tempo_total_ms)}`;
    pontosWrap.append(pontos, detalhe);

    li.append(posicao, nomeWrap, pontosWrap);
    el.rankingLista.appendChild(li);
  });
}

/* --------------------------------------------------------------------------
   Inicialização e eventos
   -------------------------------------------------------------------------- */

function ligarEventos() {
  document.addEventListener(
    "pointerdown",
    () => {
      desbloquearAudio();
    },
    { passive: true }
  );
  document.addEventListener(
    "keydown",
    () => {
      desbloquearAudio();
    },
    { passive: true }
  );

  el.btnSom?.addEventListener("click", () => {
    estado.mute = !estado.mute;
    try {
      localStorage.setItem(CHAVE_MUDO, estado.mute ? "1" : "0");
    } catch {
      /* ignora */
    }
    atualizarBotaoSom();
    if (!estado.mute) {
      desbloquearAudio();
      somTick();
    }
  });

  el.abas.forEach((aba) => {
    aba.addEventListener("click", () => ativarAba(aba.id === "aba-entrar" ? "entrar" : "criar"));
  });

  el.formEntrar?.addEventListener("submit", (evento) => {
    evento.preventDefault();
    entrarNaSala(el.codigoEntrar.value, el.nomeEntrar.value);
  });

  el.formCriar?.addEventListener("submit", (evento) => {
    evento.preventDefault();
    criarSala(el.codigoCriar.value);
  });

  el.formHostEntrar?.addEventListener("submit", (evento) => {
    evento.preventDefault();
    entrarNoLobbyComoHost(el.nomeHost.value);
  });

  for (const campo of [el.codigoEntrar, el.codigoCriar]) {
    campo?.addEventListener("input", () => {
      const antes = campo.value;
      const depois = normalizarCodigo(antes);
      if (antes !== depois) campo.value = depois;
    });
  }

  el.btnVoltarSala?.addEventListener("click", () => {
    const ultima = lerSalaSalva();
    if (!ultima) return;
    abrirSalaPorCodigo(ultima);
  });

  el.btnCopiarCodigo?.addEventListener("click", () => {
    if (!estado.codigo) return;
    copiarTexto(linkDaSala(estado.codigo));
  });

  el.btnCopiarLink?.addEventListener("click", () => {
    if (!estado.codigo) return;
    copiarTexto(linkDaSala(estado.codigo));
  });

  el.btnComecar?.addEventListener("click", async () => {
    const state = estado.game;
    if (!state || !state.joined) return;
    if (state.finalizado) {
      mostrarPodio();
      return;
    }
    const cont = estadoDoLobby(state);
    if (cont.todasRespondidas) {
      await finalizarJogo();
      return;
    }
    await iniciarProximaPergunta();
  });

  el.btnProxima?.addEventListener("click", async () => {
    if (!estado.respostaAtual) return;
    if (estado.respostaAtual.acabou) {
      await finalizarJogo();
    } else {
      await iniciarProximaPergunta();
    }
  });

  el.btnTentarPergunta?.addEventListener("click", () => {
    if (!estado.pendente) return;
    const { alternativa } = estado.pendente;
    estado.pendente = null;
    responder(alternativa);
  });

  el.btnVerPodio?.addEventListener("click", () => {
    mostrarPodio();
  });

  el.btnReverRevelacao?.addEventListener("click", () => {
    mostrarRevelacao();
  });

  el.btnAtualizar?.addEventListener("click", () => {
    carregarRanking(true);
  });

  el.btnAtualizarLobby?.addEventListener("click", () => {
    atualizarLobbyAgora({ manual: true });
  });

  el.btnVoltarInicio?.addEventListener("click", () => {
    irParaInicio();
  });

  const atualizarTelaAtiva = () => {
    if (document.visibilityState === "hidden") return;
    if (estado.telaAtual === "lobby") atualizarLobbyAgora();
    if (estado.telaAtual === "podio") carregarRanking();
  };

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") atualizarTelaAtiva();
  });
  window.addEventListener("focus", atualizarTelaAtiva);
  window.addEventListener("online", atualizarTelaAtiva);
  window.addEventListener("pageshow", (evento) => {
    if (evento.persisted) atualizarTelaAtiva();
  });

  window.addEventListener("resize", () => {
    ajustarCanvasConfete();
  });
}

async function abrirSalaPorCodigo(codigo) {
  const c = normalizarCodigo(codigo);
  if (!codigoValido(c)) {
    mostrarInicio({ erro: "Código inválido. Use de 4 a 12 letras ou números." });
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.set("sala", c);
  window.history.replaceState({}, "", url.toString());
  estado.codigo = c;
  await carregarEstadoDaSala(c);
}

function irParaInicio() {
  pararPollingLobby();
  pararPollingRanking();
  pararTimer();
  limparTimersRevelacao();
  estado.game = null;
  estado.pergunta = null;
  estado.respostaAtual = null;
  estado.ranking = null;
  estado.codigo = null;
  atualizarURL(null);
  mostrarInicio();
  esconderCarregandoApp();
}

async function iniciarAplicacao() {
  carregarPreferenciaMudo();
  ligarEventos();

  if (!initSupabase()) return;

  try {
    await garantirSessao();
  } catch (erro) {
    mostrarFatal("Não foi possível iniciar a sessão do jogo: " + textoErro(erro));
    return;
  }

  const code = codigoDaURL();

  if (code) {
    if (!codigoValido(code)) {
      esconderCarregandoApp();
      mostrarInicio({ codigo: code, erro: "Código inválido. Use de 4 a 12 letras ou números." });
      return;
    }
    estado.codigo = code;
    try {
      const state = await rpc("get_game_state", { p_code: code });
      estado.game = state;
      estado.codigo = code;
      salvarSala(code);
      esconderCarregandoApp();
      aplicarEstado(state, { inicial: true });
    } catch (erro) {
      esconderCarregandoApp();
      mostrarInicio({ codigo: code, erro: textoErro(erro) });
    }
    return;
  }

  esconderCarregandoApp();
  mostrarInicio();
}

ajustarCanvasConfete();
iniciarAplicacao();
