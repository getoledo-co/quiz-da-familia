# Quiz da Família 💜

Um quiz de amigo secreto em família: cada pessoa entra pelo próprio celular, digita o **código da sala**, joga no seu ritmo e tenta descobrir quem é a pessoa misteriosa. No fim, todo mundo vê a revelação e o **pódio com o ranking da sala**.

- **Front-end:** HTML + CSS + JavaScript puro, sem framework, em `docs/`.
- **Backend/banco:** [Supabase](https://supabase.com) (Postgres + Auth anônimo + RPCs). Não há servidor Node/Express rodando; o original com SQLite foi substituído pelo Supabase a pedido.
- **Publicação:** GitHub Pages servindo a pasta `docs/`.
- **Visual:** design system de palco de auditório de TV (roxo profundo, letreiro com luzinhas, holofotes, cartões Kahoot, cortina vermelha e pódio).

## Link público

- **Site:** `https://getoledo-co.github.io/quiz-da-familia/`
- **Painel do anfitrião:** `https://getoledo-co.github.io/quiz-da-familia/admin.html`

> O link da sala é o site com `?sala=CODIGO`. Exemplo: `.../quiz-da-familia/?sala=FAMILIA2026`.

## Como jogar

1. O anfitrião abre o site e toca em **Criar sala**.
2. Escolhe o código (4 a 12 letras/números) e compartilha o link ou o código no grupo.
3. Cada pessoa abre o link, digita o código e o próprio nome. A lista de jogadores na sala atualiza sozinha.
4. Cada uma responde as pistas no seu ritmo. O tempo e a pontuação são calculados no servidor.
5. No fim aparece a cortina, a revelação, o pódio e o ranking. Quem terminar depois aparece nas próximas atualizações (a cada 2 s, e na hora ao voltar para a aba).
6. O anfitrião pode abrir o **Painel do anfitrião**, ver quem terminou e **resetar a sala**.

## Sala e anfitrião

- Qualquer pessoa autenticada anonimamente no Supabase pode criar uma sala. O criador fica como **anfitrião** daquela sala.
- Sala = grupo de jogadores + ranking. **O quiz e a revelação atuais são compartilhados por todas as salas** criadas enquanto aquele quiz está ativo.
- Cada navegador tem uma identidade anônima do Supabase. Não existe tela de login nem senha.
- O controle de anfitrião fica vinculado ao navegador que criou a sala. Limpar os dados do site perde esse vínculo. O acesso ao painel não depende de senha fixa (o `ADMIN_PASSWORD` do projeto original não existe mais).
- Por segurança, o criador da sala só vê resultados da própria sala. O painel não mostra a revelação antes de o anfitrião finalizar como jogador.

## Estrutura

```
.
├─ docs/                     # site publicado no GitHub Pages
│  ├─ index.html
│  ├─ style.css
│  ├─ app.js
│  ├─ admin.html / admin.js
│  ├─ config.js              # URL + chave pública do Supabase (segura para o front)
│  ├─ vendor/supabase.js     # build UMD do supabase-js
│  ├─ favicon.svg
│  └─ .nojekyll
├─ supabase/migrations/      # tabelas, RLS, funções RPC
├─ scripts/seed.cjs          # publica quiz.config.js (privado) no Supabase
├─ scripts/copy-vendor.cjs
├─ tests/smoke.cjs           # teste de integração do fluxo completo
├─ quiz.config.example.js    # modelo público sem o quiz real
├─ quiz.config.js            # GABARITO REAL — fica fora do repo público
├─ package.json
├─ .env.example
└─ README.md
```

## Rodar localmente

Pré-requisitos: Node.js 22.5+ (recomendado Node 24) e acesso ao projeto Supabase já configurado.

```bash
npm install
npm run serve
```

Abra `http://localhost:4173`. O front se conecta ao Supabase configurado em `docs/config.js`. Para usar no celular na mesma Wi-Fi, use o IP da máquina na porta 4173.

## Publicar no GitHub Pages

1. Crie um repositório público `quiz-da-familia` no GitHub.
2. Envie `docs/`, `supabase/`, `scripts/`, `tests/`, `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `quiz.config.example.js` e este README.
   **Não envie** `quiz.config.js`, `private/`, `.env` nem `node_modules/`.
3. Em **Settings → Pages**, selecione:
   - Source: **Deploy from a branch**
   - Branch: **main** / pasta **/docs**
4. Aguarde alguns minutos. O site ficará em `https://getoledo-co.github.io/quiz-da-familia/`.

Também funciona em qualquer host estático (Netlify, Vercel, Cloudflare Pages) apontando para a pasta `docs/`.

## Configurar o Supabase

O projeto já tem um Supabase configurado. Para recriar do zero:

1. Crie um projeto no Supabase (região mais próxima, por exemplo `sa-east-1`).
2. No painel, ative **Authentication → Sign In / Providers → Anonymous sign-ins**.
3. Aplique `supabase/migrations/20261221000001_init.sql` no banco. Pode ser pelo SQL Editor do painel ou pelo CLI:

   ```bash
   supabase login
   supabase link --project-ref SEU-PROJECT-REF
   supabase db query --remote --yes --file supabase/migrations/20261221000001_init.sql
   ```

4. Pegue a **Project URL** e a **chave pública (anon/publishable)** em **Project Settings → API** e coloque em `docs/config.js`:

   ```js
   window.QUIZ_CONFIG = {
     supabaseUrl: "https://SEU-PROJETO.supabase.co",
     supabaseAnonKey: "SUA-CHAVE-PUBLICA"
   };
   ```

   A chave pública pode ficar no repositório. **Nunca** coloque a `service_role` (ou `sb_secret_...`) no front.

5. Publique o quiz (veja abaixo).

As tabelas ficam com RLS ativa e **sem acesso direto** para `anon`/`authenticated`. O navegador só usa as funções RPC, que calculam pontos e escondem o gabarito.

## Editar as perguntas

O gabarito real vive em `quiz.config.js`, que está no `.gitignore`. Guarde esse arquivo só com o anfitrião.

```bash
cp quiz.config.example.js quiz.config.js   # primeira vez
# edite quiz.config.js
npm run seed
```

Para `npm run seed`, crie um `.env` **local e não commitado**:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sua-service-role-key
SUPABASE_ANON_KEY=sua-chave-publica
```

O seed cria um **quiz novo**, com ID novo, e o coloca como ativo. Salas antigas continuam apontando para a versão antiga, então resultados e jogos em andamento não quebram. Para usar as perguntas novas, crie uma sala nova depois do seed.

No `quiz.config.js`:

- `titulo`, `subtitulo`, `tempoPadraoSegundos` e `pontuacao` são gerais.
- `revelacao.nome` e `revelacao.frase` só são entregues depois que o jogador termina.
- Cada pergunta tem `id` único, `pista`, exatamente 4 `alternativas`, `correta` (índice 0–3) e, opcionalmente, `tempoSegundos`.
- A quantidade de perguntas é livre. Ao adicionar ou remover, o site adapta as telas, o timer e o pódio.

## Painel do anfitrião e reset

Abra `admin.html?sala=CODIGO` no mesmo navegador em que a sala foi criada (ou toque em **Painel do anfitrião** no lobby).

- Mostra todos os jogadores da sala, quem terminou, pontos, acertos, tempo e horário de término.
- **Resetar sala** apaga jogadores, respostas e resultados daquela sala. O código continua valendo para novas rodadas.
- A atualização é automática a cada 2 s (e na hora ao voltar para a aba).

## Testes

```bash
npm test
```

O teste cria duas identidades anônimas, uma sala, joga com dois jogadores e verifica cálculo de pontos, sequência, ranking, revelação protegida, painel do anfitrião e reset. Ele usa o quiz ativo no Supabase e precisa do `quiz.config.js` local com o mesmo conteúdo; sem esse arquivo o teste é pulado.

## Regras e segurança

- Corrigido no servidor: o navegador nunca recebe `questions.correta` antes da resposta.
- O tempo oficial da pergunta é medido no servidor (há 1,2 s de tolerância para latência).
- Pontuação: `base + bônus de velocidade + bônus de sequência`. O bônus de sequência vale `bonusSequencia × acertos consecutivos já acumulados` (o primeiro acerto não ganha bônus de sequência). Erro ou tempo esgotado zera a sequência.
- Uma resposta por pergunta e um resultado por jogador, garantidos por constraints.
- O ranking só é visível para quem entrou na sala.
- A revelação só é devolvida a quem terminou a sala (`finish_game`) ou já está finalizado.
- O tempo é calculado no servidor, mas o cliente ainda controla quando inicia a pergunta; é um anti-trapaça básico, adequado para brincadeira em família.
- Limitações conhecidas: sem login de verdade, limpar os dados do navegador cria nova identidade anônima; o código da sala pode ser adivinhado; a `service_role` do Supabase não deve ser compartilhada.
- Respeita `prefers-reduced-motion`: holofotes, confete e animações são reduzidos; sons são sintetizados via WebAudio e podem ser desligados.

## RPCs principais

| RPC | Para que serve |
| --- | --- |
| `create_room(p_code)` | Cria a sala com o código escolhido. |
| `join_room(p_code, p_name)` | Entra na sala (ou devolve o jogador já existente). |
| `get_game_state(p_code)` | Estado público da sala/jogador, perguntas sem gabarito, resultado e revelação só se finalizado. |
| `start_next_question(p_code)` | Inicia/retoma a próxima pergunta e marca o tempo no servidor. |
| `answer_question(p_code, p_question_id, p_alternativa)` | Corrige uma resposta, uma única vez, e devolve o feedback. |
| `finish_game(p_code)` | Calcula e grava o resultado oficial; devolve a revelação. |
| `get_ranking(p_code)` | Ranking da sala (apenas para membros). |
| `host_list_rooms()` / `host_get_room(p_code)` / `host_reset_room(p_code)` | Painel e reset do anfitrião. |
| `admin_seed_quiz(...)` | Só para a service role; usado por `npm run seed`. |

## Créditos

Design system do Quiz da Família: roxo profundo, dourado, cortina vermelha, cartões Kahoot e pódio de auditório. Feito para a família 💜.
