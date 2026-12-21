/* ==========================================================================
   Quiz da Família — Painel do anfitrião
   ========================================================================== */

const el = {
  adminCarregando: document.getElementById("admin-carregando"),
  adminApp: document.getElementById("admin-app"),
  salasSecao: document.getElementById("admin-salas-secao"),
  salas: document.getElementById("admin-salas"),
  semSalas: document.getElementById("admin-sem-salas"),
  salaSecao: document.getElementById("admin-sala-secao"),
  salaTitulo: document.getElementById("admin-sala-titulo"),
  salaMeta: document.getElementById("admin-sala-meta"),
  listaWrap: document.getElementById("admin-lista-wrap"),
  listaJogadores: document.getElementById("admin-lista-jogadores"),
  listaVazia: document.getElementById("admin-lista-vazia"),
  salaErro: document.getElementById("admin-sala-erro"),
  btnAtualizar: document.getElementById("btn-admin-atualizar"),
  btnResetar: document.getElementById("btn-admin-resetar"),
  toast: document.getElementById("toast")
};

const estado = {
  db: null,
  codigo: null,
  salas: [],
  sala: null,
  atualizandoSalas: false,
  atualizandoSala: false,
  pollId: null
};

function textoErro(erro) {
  const mensagem = String(erro?.message || erro || "").trim();
  if (!mensagem) return "Algo deu errado.";
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(mensagem)) {
    return "Sem conexão com o servidor. Confira a internet e tente de novo.";
  }
  if (/anonymous/i.test(mensagem) && /disabled|not enabled/i.test(mensagem)) {
    return "O login anônimo está desativado no Supabase. Ative “Anonymous sign-ins” em Authentication.";
  }
  return mensagem;
}

let toastTimer = null;
function toast(mensagem, tipo = "info") {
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
  }, 4000);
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

function formatarPontos(valor) {
  return (Number(valor) || 0).toLocaleString("pt-BR");
}

function formatarTempo(ms) {
  if (ms == null) return "—";
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const min = Math.floor(total / 60);
  const seg = total % 60;
  return `${min}:${String(seg).padStart(2, "0")}`;
}

function formatarDataHora(valor) {
  if (!valor) return "—";
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "—";
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function normalizarCodigo(valor) {
  return String(valor ?? "")
    .toUpperCase()
    .replace(/\s+/g, "");
}

function codigoValido(codigo) {
  return /^[A-Z0-9]{4,12}$/.test(codigo);
}

function codigoDaURL() {
  const raw = new URLSearchParams(window.location.search).get("sala");
  if (raw == null) return null;
  return normalizarCodigo(raw);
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
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  } catch (erro) {
    mostrarFatal("Erro ao iniciar a conexão: " + (erro?.message || erro));
    return false;
  }
  return true;
}

function mostrarFatal(mensagem) {
  if (!el.adminCarregando) return;
  while (el.adminCarregando.firstChild) el.adminCarregando.removeChild(el.adminCarregando.firstChild);
  const titulo = document.createElement("div");
  titulo.className = "carregando-letreiro";
  titulo.textContent = "PAINEL DO ANFITRIÃO";
  const texto = document.createElement("p");
  texto.textContent = mensagem;
  texto.style.maxWidth = "40ch";
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = "btn-primario";
  botao.textContent = "Recarregar";
  botao.addEventListener("click", () => window.location.reload());
  el.adminCarregando.append(titulo, texto, botao);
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

function atualizarURL(codigo) {
  const url = new URL(window.location.href);
  if (codigo) url.searchParams.set("sala", codigo);
  else url.searchParams.delete("sala");
  window.history.replaceState({}, "", url.toString());
}

function renderSalas() {
  while (el.salas.firstChild) el.salas.removeChild(el.salas.firstChild);

  const salas = Array.isArray(estado.salas) ? estado.salas : [];
  el.semSalas.hidden = salas.length > 0;

  for (const sala of salas) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "admin-sala" + (sala.code === estado.codigo ? " ativa" : "");
    botao.addEventListener("click", () => abrirSala(sala.code));

    const esquerda = document.createElement("span");
    esquerda.style.display = "flex";
    esquerda.style.flexDirection = "column";
    esquerda.style.gap = "3px";
    esquerda.style.minWidth = "0";

    const codigo = document.createElement("span");
    codigo.className = "admin-sala-codigo";
    codigo.textContent = sala.code;

    const meta = document.createElement("span");
    meta.className = "admin-sala-meta";
    meta.textContent = `${sala.titulo} · criada em ${formatarDataHora(sala.criado_em)}`;

    esquerda.append(codigo, meta);

    const contagem = document.createElement("span");
    contagem.className = "admin-sala-contagem";
    contagem.textContent = `${sala.total_jogadores ?? 0} jogador${(sala.total_jogadores ?? 0) === 1 ? "" : "es"} · ${(sala.total_finalizados ?? 0) === 1 ? "1 terminou" : `${sala.total_finalizados ?? 0} terminaram`}`;

    botao.append(esquerda, contagem);
    el.salas.appendChild(botao);
  }
}

function renderSala() {
  const sala = estado.sala;
  if (!sala) {
    el.salaSecao.hidden = true;
    return;
  }

  el.salaSecao.hidden = false;
  el.salaTitulo.textContent = `Sala ${sala.room.code}`;
  el.salaMeta.textContent = `${sala.room.quiz_titulo} · ${sala.total_jogadores} jogador${sala.total_jogadores === 1 ? "" : "es"} · ${sala.total_finalizados === 1 ? "1 terminou" : `${sala.total_finalizados} terminaram`}`;

  while (el.listaJogadores.firstChild) el.listaJogadores.removeChild(el.listaJogadores.firstChild);

  const jogadores = Array.isArray(sala.players) ? [...sala.players] : [];
  jogadores.sort((a, b) => {
    if (a.finalizado !== b.finalizado) return a.finalizado ? -1 : 1;
    if (a.finalizado && b.finalizado) {
      if ((b.pontos ?? 0) !== (a.pontos ?? 0)) return (b.pontos ?? 0) - (a.pontos ?? 0);
      if ((a.tempo_total_ms ?? 0) !== (b.tempo_total_ms ?? 0)) return (a.tempo_total_ms ?? 0) - (b.tempo_total_ms ?? 0);
    }
    return String(a.criado_em).localeCompare(String(b.criado_em));
  });

  el.listaWrap.hidden = jogadores.length === 0;
  el.listaVazia.hidden = jogadores.length > 0;

  for (const jogador of jogadores) {
    const li = document.createElement("li");
    li.className = "admin-jogador";

    const topo = document.createElement("div");
    topo.className = "admin-jogador-topo";

    const nome = document.createElement("span");
    nome.className = "admin-jogador-nome";
    nome.textContent = jogador.nome;

    const status = document.createElement("span");
    status.className = "admin-jogador-status " + (jogador.finalizado ? "finalizado" : "pendente");
    status.textContent = jogador.finalizado ? "Terminou" : "Jogando";

    topo.append(nome, status);

    const linha = document.createElement("div");
    linha.className = "admin-jogador-linha";

    if (jogador.finalizado) {
      const pontos = document.createElement("span");
      pontos.className = "admin-jogador-pontos";
      pontos.textContent = `${formatarPontos(jogador.pontos)} pts`;

      const acertos = document.createElement("span");
      acertos.textContent = `${jogador.acertos}/${jogador.total_perguntas} acertos`;

      const tempo = document.createElement("span");
      tempo.textContent = `tempo ${formatarTempo(jogador.tempo_total_ms)}`;

      const fim = document.createElement("span");
      fim.textContent = `terminou em ${formatarDataHora(jogador.finalizado_em)}`;

      linha.append(pontos, acertos, tempo, fim);
    } else {
      const entrada = document.createElement("span");
      entrada.textContent = `entrou em ${formatarDataHora(jogador.criado_em)}`;
      linha.append(entrada);
    }

    li.append(topo, linha);
    el.listaJogadores.appendChild(li);
  }
}

async function carregarSalas({ silencioso = false } = {}) {
  if (estado.atualizandoSalas) return;
  estado.atualizandoSalas = true;
  try {
    const retorno = await rpc("host_list_rooms");
    estado.salas = Array.isArray(retorno?.rooms) ? retorno.rooms : [];
    renderSalas();
  } catch (erro) {
    if (!silencioso) toast(textoErro(erro), "erro");
  } finally {
    estado.atualizandoSalas = false;
  }
}

async function carregarSala({ silencioso = false } = {}) {
  if (!estado.codigo || estado.atualizandoSala) return;
  estado.atualizandoSala = true;
  el.btnAtualizar.disabled = true;
  mostrarErro(el.salaErro, null);
  try {
    const retorno = await rpc("host_get_room", { p_code: estado.codigo });
    estado.sala = retorno;
    renderSala();
  } catch (erro) {
    if (!silencioso) {
      mostrarErro(el.salaErro, textoErro(erro));
      estado.sala = null;
      el.salaSecao.hidden = true;
    }
  } finally {
    estado.atualizandoSala = false;
    el.btnAtualizar.disabled = false;
  }
}

async function abrirSala(codigo) {
  const c = normalizarCodigo(codigo);
  if (!codigoValido(c)) {
    toast("Código de sala inválido.", "erro");
    return;
  }
  estado.codigo = c;
  atualizarURL(c);
  renderSalas();
  await carregarSala();
}

async function resetarSala() {
  if (!estado.codigo) return;
  const confirmar = window.confirm(
    `Resetar a sala ${estado.codigo}?\n\nIsso apaga TODOS os jogadores e resultados dessa sala. O código da sala continua valendo. Não dá para desfazer.`
  );
  if (!confirmar) return;

  el.btnResetar.disabled = true;
  try {
    await rpc("host_reset_room", { p_code: estado.codigo });
    toast("Sala resetada.");
    await carregarSala();
    await carregarSalas();
  } catch (erro) {
    toast(textoErro(erro), "erro");
  } finally {
    el.btnResetar.disabled = false;
  }
}

async function iniciarAdmin() {
  if (!initSupabase()) return;

  try {
    await garantirSessao();
  } catch (erro) {
    mostrarFatal("Não foi possível iniciar a sessão: " + textoErro(erro));
    return;
  }

  try {
    await carregarSalas();
  } catch (erro) {
    mostrarFatal("Não foi possível carregar as salas: " + textoErro(erro));
    return;
  }

  el.adminCarregando.classList.add("oculto");
  el.adminApp.hidden = false;
  setTimeout(() => {
    el.adminCarregando.hidden = true;
  }, 320);

  const code = codigoDaURL();
  if (code && codigoValido(code)) {
    await abrirSala(code);
  } else if (code) {
    toast("Código de sala inválido.", "erro");
  }

  el.btnAtualizar.addEventListener("click", () => {
    carregarSala();
    carregarSalas({ silencioso: true });
  });
  el.btnResetar.addEventListener("click", resetarSala);

  const atualizarAdmin = () => {
    if (document.hidden) return;
    carregarSalas({ silencioso: true });
    if (estado.codigo) carregarSala({ silencioso: true });
  };

  estado.pollId = setInterval(atualizarAdmin, 2000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") atualizarAdmin();
  });
  window.addEventListener("focus", atualizarAdmin);
  window.addEventListener("online", atualizarAdmin);
  window.addEventListener("pageshow", (evento) => {
    if (evento.persisted) atualizarAdmin();
  });
}

iniciarAdmin();
