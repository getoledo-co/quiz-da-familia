-- ============================================================================
-- Quiz da Família — schema, segurança e RPCs
-- ============================================================================
-- Regras importantes:
--  * O cliente só conversa com o banco através das funções (RPCs) abaixo.
--  * As tabelas ficam sem acesso direto para anon/authenticated.
--  * O gabarito (questions.correta) nunca é devolvido antes da resposta.
--  * Tempo é medido no servidor; pontuação é calculada no servidor.
-- ============================================================================

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  subtitulo text not null default '',
  tempo_padrao_segundos integer not null check (tempo_padrao_segundos > 0),
  base_pontos integer not null default 1000 check (base_pontos >= 0),
  bonus_velocidade_max integer not null default 500 check (bonus_velocidade_max >= 0),
  bonus_sequencia integer not null default 100 check (bonus_sequencia >= 0),
  revelacao_nome text not null,
  revelacao_frase text not null default '',
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id),
  slug text not null,
  ordem integer not null check (ordem > 0),
  pista text not null,
  alternativas jsonb not null check (
    jsonb_typeof(alternativas) = 'array' and jsonb_array_length(alternativas) = 4
  ),
  correta smallint not null check (correta between 0 and 3),
  tempo_segundos integer check (tempo_segundos is null or tempo_segundos > 0),
  criado_em timestamptz not null default now(),
  unique (quiz_id, slug),
  unique (quiz_id, ordem)
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{4,12}$'),
  host_user_id uuid not null references auth.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id),
  criado_em timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 24),
  current_question_id uuid references public.questions(id) on delete set null,
  question_started_at timestamptz,
  current_streak integer not null default 0 check (current_streak >= 0),
  criado_em timestamptz not null default now(),
  unique (room_id, user_id)
);

create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  alternativa smallint not null check (alternativa between -1 and 3),
  correta boolean not null,
  pontos integer not null default 0 check (pontos >= 0),
  bonus_velocidade integer not null default 0 check (bonus_velocidade >= 0),
  bonus_sequencia integer not null default 0 check (bonus_sequencia >= 0),
  tempo_ms integer not null check (tempo_ms >= 0),
  iniciado_em timestamptz not null,
  respondido_em timestamptz not null default now(),
  unique (player_id, question_id)
);

create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null unique references public.players(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  pontos integer not null check (pontos >= 0),
  acertos integer not null check (acertos >= 0),
  total_perguntas integer not null check (total_perguntas >= 0),
  tempo_total_ms integer not null check (tempo_total_ms >= 0),
  finalizado_em timestamptz not null default now()
);

-- Só um quiz pode ficar ativo por vez.
create unique index if not exists quizzes_um_ativo_uidx
  on public.quizzes ((ativo)) where ativo;

create index if not exists questions_quiz_ordem_idx on public.questions (quiz_id, ordem);
create index if not exists rooms_host_idx on public.rooms (host_user_id);
create index if not exists players_room_idx on public.players (room_id);
create index if not exists answers_player_idx on public.answers (player_id);
create index if not exists results_room_rank_idx
  on public.results (room_id, pontos desc, tempo_total_ms asc, finalizado_em asc);

-- Nada é lido/escrito diretamente pelo navegador.
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.answers enable row level security;
alter table public.results enable row level security;

revoke all on table public.quizzes from public, anon, authenticated;
revoke all on table public.questions from public, anon, authenticated;
revoke all on table public.rooms from public, anon, authenticated;
revoke all on table public.players from public, anon, authenticated;
revoke all on table public.answers from public, anon, authenticated;
revoke all on table public.results from public, anon, authenticated;

-- O seed usa a service role; os grants padrão do Supabase já cobrem isso,
-- mas deixamos explícito para o caso de um projeto novo.
grant all on table public.quizzes to service_role;
grant all on table public.questions to service_role;
grant all on table public.rooms to service_role;
grant all on table public.players to service_role;
grant all on table public.answers to service_role;
grant all on table public.results to service_role;

grant usage on schema public to authenticated;

-- ----------------------------------------------------------------------------
-- Criar sala. O código é escolhido pelo anfitrião.
-- ----------------------------------------------------------------------------
create or replace function public.create_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_quiz_id uuid;
  v_room_id uuid;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;
  if v_code !~ '^[A-Z0-9]{4,12}$' then
    raise exception 'Código inválido. Use de 4 a 12 letras ou números.' using errcode = 'P0001';
  end if;

  select id into v_quiz_id
  from public.quizzes
  where ativo
  order by criado_em desc
  limit 1;

  if v_quiz_id is null then
    raise exception 'Nenhum quiz ativo. O administrador precisa publicar as perguntas.' using errcode = 'P0001';
  end if;

  begin
    insert into public.rooms (code, host_user_id, quiz_id)
    values (v_code, v_uid, v_quiz_id)
    returning id into v_room_id;
  exception when unique_violation then
    raise exception 'Esse código já está em uso. Escolha outro.' using errcode = 'P0001';
  end;

  return jsonb_build_object('room_id', v_room_id, 'code', v_code);
end;
$$;

-- ----------------------------------------------------------------------------
-- Entrar na sala. Se o mesmo usuário já entrou, devolve o jogador existente.
-- ----------------------------------------------------------------------------
create or replace function public.join_room(p_code text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_name text := btrim(coalesce(p_name, ''));
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 24 or v_name ~ '[[:cntrl:]]' then
    raise exception 'Nome inválido. Use de 2 a 24 caracteres.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;

  select * into v_player
  from public.players
  where room_id = v_room.id and user_id = v_uid;

  if not found then
    begin
      insert into public.players (room_id, user_id, nome)
      values (v_room.id, v_uid, v_name)
      returning * into v_player;
    exception when unique_violation then
      select * into v_player
      from public.players
      where room_id = v_room.id and user_id = v_uid;
    end;
  end if;

  return jsonb_build_object(
    'player_id', v_player.id,
    'room_id', v_room.id,
    'code', v_room.code,
    'nome', v_player.nome,
    'host', (v_room.host_user_id = v_uid)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Estado da sala/jogador. Também serve para a tela de entrada e lobby.
-- ----------------------------------------------------------------------------
create or replace function public.get_game_state(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
  v_quiz public.quizzes%rowtype;
  v_player public.players%rowtype;
  v_is_host boolean;
  v_total integer;
  v_questions jsonb;
  v_players jsonb;
  v_answers jsonb;
  v_progress jsonb;
  v_summary jsonb;
  v_result jsonb;
  v_reveal jsonb;
  v_result_row public.results%rowtype;
  v_answered integer := 0;
  v_points integer := 0;
  v_correct integer := 0;
  v_next_question_id uuid;
  v_next_ordem integer;
  v_quiz_json jsonb;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;

  select * into v_quiz from public.quizzes where id = v_room.quiz_id;
  v_is_host := (v_room.host_user_id = v_uid);

  select count(*) into v_total from public.questions where quiz_id = v_quiz.id;

  v_quiz_json := jsonb_build_object(
    'titulo', v_quiz.titulo,
    'subtitulo', v_quiz.subtitulo,
    'tempo_padrao_segundos', v_quiz.tempo_padrao_segundos,
    'total_perguntas', v_total,
    'pontuacao', jsonb_build_object(
      'base', v_quiz.base_pontos,
      'bonusVelocidadeMax', v_quiz.bonus_velocidade_max,
      'bonusSequencia', v_quiz.bonus_sequencia
    )
  );

  select * into v_player
  from public.players
  where room_id = v_room.id and user_id = v_uid;

  if not found then
    -- Quem criou a sala vê quem já entrou, mesmo sem jogar.
    if v_is_host then
      select coalesce(jsonb_agg(jsonb_build_object(
        'nome', p.nome,
        'finalizado', (r.id is not null),
        'criado_em', p.criado_em
      ) order by p.criado_em, p.id), '[]'::jsonb)
      into v_players
      from public.players p
      left join public.results r on r.player_id = p.id
      where p.room_id = v_room.id;
    end if;

    return jsonb_build_object(
      'joined', false,
      'host', v_is_host,
      'room', jsonb_build_object('id', v_room.id, 'code', v_room.code, 'criado_em', v_room.criado_em),
      'quiz', v_quiz_json,
      'players', coalesce(v_players, '[]'::jsonb),
      'total_jogadores', (select count(*) from public.players where room_id = v_room.id),
      'total_finalizados', (
        select count(*) from public.results r
        join public.players p on p.id = r.player_id
        where p.room_id = v_room.id
      )
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'nome', p.nome,
    'finalizado', (r.id is not null),
    'criado_em', p.criado_em
  ) order by p.criado_em, p.id), '[]'::jsonb)
  into v_players
  from public.players p
  left join public.results r on r.player_id = p.id
  where p.room_id = v_room.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'slug', q.slug,
    'ordem', q.ordem,
    'pista', q.pista,
    'alternativas', q.alternativas,
    'tempo_limite_ms', coalesce(q.tempo_segundos, v_quiz.tempo_padrao_segundos) * 1000
  ) order by q.ordem), '[]'::jsonb)
  into v_questions
  from public.questions q
  where q.quiz_id = v_quiz.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'question_id', a.question_id,
    'ordem', q.ordem,
    'alternativa', a.alternativa,
    'correta', a.correta,
    'alternativa_correta', q.correta,
    'pontos', a.pontos,
    'bonus_velocidade', a.bonus_velocidade,
    'bonus_sequencia', a.bonus_sequencia,
    'tempo_ms', a.tempo_ms,
    'tempo_esgotado', (a.alternativa = -1),
    'iniciado_em', a.iniciado_em,
    'respondido_em', a.respondido_em
  ) order by q.ordem), '[]'::jsonb)
  into v_answers
  from public.answers a
  join public.questions q on q.id = a.question_id
  where a.player_id = v_player.id;

  select count(*), coalesce(sum(a.pontos), 0), count(*) filter (where a.correta)
  into v_answered, v_points, v_correct
  from public.answers a
  where a.player_id = v_player.id;

  v_summary := jsonb_build_object(
    'pontos', v_points,
    'acertos', v_correct,
    'respondidas', v_answered,
    'total_perguntas', v_total
  );

  if v_player.current_question_id is not null then
    select jsonb_build_object(
      'question_id', q.id,
      'ordem', q.ordem,
      'iniciado_em', v_player.question_started_at,
      'tempo_limite_ms', coalesce(q.tempo_segundos, v_quiz.tempo_padrao_segundos) * 1000,
      'restante_ms', greatest(
        0,
        (coalesce(q.tempo_segundos, v_quiz.tempo_padrao_segundos) * 1000)
        - floor(extract(epoch from (now() - v_player.question_started_at)) * 1000)::bigint
      )
    )
    into v_progress
    from public.questions q
    where q.id = v_player.current_question_id;
  end if;

  select q.id, q.ordem
  into v_next_question_id, v_next_ordem
  from public.questions q
  where q.quiz_id = v_quiz.id
    and not exists (
      select 1 from public.answers a
      where a.player_id = v_player.id and a.question_id = q.id
    )
  order by q.ordem
  limit 1;

  select * into v_result_row from public.results where player_id = v_player.id;

  if found then
    v_result := jsonb_build_object(
      'id', v_result_row.id,
      'pontos', v_result_row.pontos,
      'acertos', v_result_row.acertos,
      'total_perguntas', v_result_row.total_perguntas,
      'tempo_total_ms', v_result_row.tempo_total_ms,
      'finalizado_em', v_result_row.finalizado_em
    );
    v_reveal := jsonb_build_object('nome', v_quiz.revelacao_nome, 'frase', v_quiz.revelacao_frase);
  end if;

  return jsonb_build_object(
    'joined', true,
    'host', v_is_host,
    'room', jsonb_build_object('id', v_room.id, 'code', v_room.code, 'criado_em', v_room.criado_em),
    'quiz', v_quiz_json,
    'player', jsonb_build_object(
      'id', v_player.id,
      'nome', v_player.nome,
      'current_streak', v_player.current_streak
    ),
    'players', v_players,
    'questions', v_questions,
    'answers', v_answers,
    'summary', v_summary,
    'in_progress', v_progress,
    'next_question_id', v_next_question_id,
    'next_ordem', v_next_ordem,
    'finalizado', (v_result_row.id is not null),
    'resultado', v_result,
    'revelacao', v_reveal,
    'total_jogadores', (select count(*) from public.players where room_id = v_room.id),
    'total_finalizados', (
      select count(*) from public.results r
      join public.players p on p.id = r.player_id
      where p.room_id = v_room.id
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Inicia a próxima pergunta (ou retoma a que já está aberta).
-- O tempo começa a contar aqui, no servidor.
-- ----------------------------------------------------------------------------
create or replace function public.start_next_question(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
  v_quiz public.quizzes%rowtype;
  v_player public.players%rowtype;
  v_question public.questions%rowtype;
  v_limit_ms bigint;
  v_remaining_ms bigint;
  v_all_answered boolean := false;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;

  select * into v_player
  from public.players
  where room_id = v_room.id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Você ainda não entrou nesta sala.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.results where player_id = v_player.id) then
    raise exception 'Você já terminou este quiz.' using errcode = 'P0001';
  end if;

  select * into v_quiz from public.quizzes where id = v_room.quiz_id;

  select q.* into v_question
  from public.questions q
  where q.quiz_id = v_quiz.id
    and not exists (
      select 1 from public.answers a
      where a.player_id = v_player.id and a.question_id = q.id
    )
  order by q.ordem
  limit 1;

  if not found then
    v_all_answered := true;
    return jsonb_build_object('finalizar', true);
  end if;

  v_limit_ms := coalesce(v_question.tempo_segundos, v_quiz.tempo_padrao_segundos) * 1000;

  if v_player.current_question_id is null
     or v_player.current_question_id <> v_question.id
     or v_player.question_started_at is null then
    update public.players
    set current_question_id = v_question.id,
        question_started_at = now()
    where id = v_player.id
    returning * into v_player;
  end if;

  v_remaining_ms := greatest(
    0,
    v_limit_ms - floor(extract(epoch from (now() - v_player.question_started_at)) * 1000)::bigint
  );

  return jsonb_build_object(
    'finalizar', false,
    'ordem', v_question.ordem,
    'question', jsonb_build_object(
      'id', v_question.id,
      'slug', v_question.slug,
      'ordem', v_question.ordem,
      'pista', v_question.pista,
      'alternativas', v_question.alternativas,
      'tempo_limite_ms', v_limit_ms
    ),
    'iniciado_em', v_player.question_started_at,
    'remaining_ms', v_remaining_ms
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Responde uma pergunta. Uma resposta por pergunta.
-- Retorno idempotente se a mesma pergunta já foi respondida (retry de rede).
-- ----------------------------------------------------------------------------
create or replace function public.answer_question(
  p_code text,
  p_question_id uuid,
  p_alternativa integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
  v_quiz public.quizzes%rowtype;
  v_player public.players%rowtype;
  v_question public.questions%rowtype;
  v_existing public.answers%rowtype;
  v_answer public.answers%rowtype;
  v_limit_ms bigint;
  v_elapsed_ms bigint;
  v_timeout boolean;
  v_correct boolean;
  v_points integer;
  v_bonus_velocidade integer;
  v_bonus_sequencia integer;
  v_new_streak integer;
  v_tempo_ms integer;
  v_answered integer;
  v_total integer;
  v_points_total integer;
  v_correct_total integer;
  v_next_question_id uuid;
  v_escolhida integer;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;

  select * into v_player
  from public.players
  where room_id = v_room.id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Você ainda não entrou nesta sala.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.results where player_id = v_player.id) then
    raise exception 'Você já terminou este quiz.' using errcode = 'P0001';
  end if;

  select * into v_quiz from public.quizzes where id = v_room.quiz_id;

  select * into v_question
  from public.questions
  where id = p_question_id and quiz_id = v_quiz.id;
  if not found then
    raise exception 'Pergunta inválida.' using errcode = 'P0001';
  end if;

  -- Retry idempotente: se já existe resposta para esta pergunta, devolve o mesmo resultado.
  select * into v_existing
  from public.answers
  where player_id = v_player.id and question_id = v_question.id;
  if found then
    select count(*), coalesce(sum(a.pontos), 0), count(*) filter (where a.correta)
    into v_answered, v_points_total, v_correct_total
    from public.answers a
    where a.player_id = v_player.id;

    select count(*) into v_total from public.questions where quiz_id = v_quiz.id;

    select q2.id into v_next_question_id
    from public.questions q2
    where q2.quiz_id = v_quiz.id
      and not exists (
        select 1 from public.answers a2
        where a2.player_id = v_player.id and a2.question_id = q2.id
      )
    order by q2.ordem
    limit 1;

    return jsonb_build_object(
      'question_id', v_question.id,
      'ordem', v_question.ordem,
      'correta', v_existing.correta,
      'alternativa_correta', v_question.correta,
      'alternativa_escolhida', v_existing.alternativa,
      'tempo_esgotado', (v_existing.alternativa = -1),
      'tempo_ms', v_existing.tempo_ms,
      'pontos', v_existing.pontos,
      'bonus_velocidade', v_existing.bonus_velocidade,
      'bonus_sequencia', v_existing.bonus_sequencia,
      'sequencia_atual', v_player.current_streak,
      'resumo', jsonb_build_object(
        'pontos', v_points_total,
        'acertos', v_correct_total,
        'respondidas', v_answered,
        'total_perguntas', v_total
      ),
      'acabou', (v_answered >= v_total),
      'proxima_pergunta_id', v_next_question_id
    );
  end if;

  if p_alternativa is not null and (p_alternativa < -1 or p_alternativa > 3) then
    raise exception 'Alternativa inválida.' using errcode = 'P0001';
  end if;

  -- Precisa ter iniciado esta pergunta e é preciso ser a próxima na ordem.
  if v_player.current_question_id is distinct from v_question.id
     or v_player.question_started_at is null then
    raise exception 'Esta pergunta ainda não foi iniciada.' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.questions q
    where q.quiz_id = v_quiz.id
      and q.ordem < v_question.ordem
      and not exists (
        select 1 from public.answers a
        where a.player_id = v_player.id and a.question_id = q.id
      )
  ) then
    raise exception 'Responda as perguntas em ordem.' using errcode = 'P0001';
  end if;

  v_limit_ms := coalesce(v_question.tempo_segundos, v_quiz.tempo_padrao_segundos) * 1000;
  v_elapsed_ms := greatest(
    0,
    floor(extract(epoch from (now() - v_player.question_started_at)) * 1000)::bigint
  );

  -- 1200ms de tolerância para latência de rede. Depois disso, vale tempo esgotado.
  v_timeout := (p_alternativa is null or p_alternativa = -1 or v_elapsed_ms > v_limit_ms + 1200);
  v_correct := (not v_timeout and p_alternativa = v_question.correta);

  if v_correct then
    v_bonus_velocidade := round(
      v_quiz.bonus_velocidade_max::numeric
      * greatest(0, v_limit_ms - v_elapsed_ms)::numeric
      / v_limit_ms::numeric
    )::integer;
    v_bonus_sequencia := v_quiz.bonus_sequencia * v_player.current_streak;
    v_points := v_quiz.base_pontos + v_bonus_velocidade + v_bonus_sequencia;
    v_new_streak := v_player.current_streak + 1;
  else
    v_bonus_velocidade := 0;
    v_bonus_sequencia := 0;
    v_points := 0;
    v_new_streak := 0;
  end if;

  v_escolhida := case when v_timeout then -1 else p_alternativa end;
  v_tempo_ms := least(v_elapsed_ms, v_limit_ms)::integer;

  insert into public.answers (
    player_id, question_id, alternativa, correta, pontos,
    bonus_velocidade, bonus_sequencia, tempo_ms, iniciado_em
  )
  values (
    v_player.id, v_question.id, v_escolhida, v_correct, v_points,
    v_bonus_velocidade, v_bonus_sequencia, v_tempo_ms, v_player.question_started_at
  )
  returning * into v_answer;

  update public.players
  set current_streak = v_new_streak,
      current_question_id = null,
      question_started_at = null
  where id = v_player.id;

  select count(*), coalesce(sum(a.pontos), 0), count(*) filter (where a.correta)
  into v_answered, v_points_total, v_correct_total
  from public.answers a
  where a.player_id = v_player.id;

  select count(*) into v_total from public.questions where quiz_id = v_quiz.id;

  select q2.id into v_next_question_id
  from public.questions q2
  where q2.quiz_id = v_quiz.id
    and not exists (
      select 1 from public.answers a2
      where a2.player_id = v_player.id and a2.question_id = q2.id
    )
  order by q2.ordem
  limit 1;

  return jsonb_build_object(
    'question_id', v_question.id,
    'ordem', v_question.ordem,
    'correta', v_correct,
    'alternativa_correta', v_question.correta,
    'alternativa_escolhida', v_escolhida,
    'tempo_esgotado', v_timeout,
    'tempo_ms', v_tempo_ms,
    'pontos', v_points,
    'bonus_velocidade', v_bonus_velocidade,
    'bonus_sequencia', v_bonus_sequencia,
    'sequencia_atual', v_new_streak,
    'resumo', jsonb_build_object(
      'pontos', v_points_total,
      'acertos', v_correct_total,
      'respondidas', v_answered,
      'total_perguntas', v_total
    ),
    'acabou', (v_answered >= v_total),
    'proxima_pergunta_id', v_next_question_id
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Finaliza o jogo: calcula o resultado oficial e libera a revelação.
-- ----------------------------------------------------------------------------
create or replace function public.finish_game(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
  v_quiz public.quizzes%rowtype;
  v_player public.players%rowtype;
  v_result public.results%rowtype;
  v_total integer;
  v_answered integer;
  v_points integer;
  v_correct integer;
  v_time integer;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;

  select * into v_player
  from public.players
  where room_id = v_room.id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Você ainda não entrou nesta sala.' using errcode = 'P0001';
  end if;

  select * into v_quiz from public.quizzes where id = v_room.quiz_id;

  select * into v_result from public.results where player_id = v_player.id;

  if not found then
    select count(*) into v_total from public.questions where quiz_id = v_quiz.id;
    select count(*), coalesce(sum(a.pontos), 0), count(*) filter (where a.correta),
           coalesce(sum(a.tempo_ms), 0)
    into v_answered, v_points, v_correct, v_time
    from public.answers a
    where a.player_id = v_player.id;

    if v_answered < v_total then
      raise exception 'Ainda faltam perguntas para responder.' using errcode = 'P0001';
    end if;

    insert into public.results (
      player_id, room_id, pontos, acertos, total_perguntas, tempo_total_ms
    )
    values (
      v_player.id, v_room.id, v_points, v_correct, v_total, v_time
    )
    returning * into v_result;
  end if;

  return jsonb_build_object(
    'resultado', jsonb_build_object(
      'id', v_result.id,
      'pontos', v_result.pontos,
      'acertos', v_result.acertos,
      'total_perguntas', v_result.total_perguntas,
      'tempo_total_ms', v_result.tempo_total_ms,
      'finalizado_em', v_result.finalizado_em
    ),
    'revelacao', jsonb_build_object(
      'nome', v_quiz.revelacao_nome,
      'frase', v_quiz.revelacao_frase
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Ranking da sala. Só quem entrou pode ver.
-- ----------------------------------------------------------------------------
create or replace function public.get_ranking(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
  v_player public.players%rowtype;
  v_ranking jsonb;
  v_total_jogadores integer;
  v_total_finalizados integer;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;

  select * into v_player
  from public.players
  where room_id = v_room.id and user_id = v_uid;
  if not found then
    raise exception 'Você ainda não entrou nesta sala.' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'posicao', ranked.posicao,
    'nome', ranked.nome,
    'pontos', ranked.pontos,
    'acertos', ranked.acertos,
    'total_perguntas', ranked.total_perguntas,
    'tempo_total_ms', ranked.tempo_total_ms,
    'finalizado_em', ranked.finalizado_em,
    'me', (ranked.player_id = v_player.id)
  ) order by ranked.posicao), '[]'::jsonb)
  into v_ranking
  from (
    select
      r.id, r.player_id, p.nome, r.pontos, r.acertos, r.total_perguntas,
      r.tempo_total_ms, r.finalizado_em,
      row_number() over (
        order by r.pontos desc, r.tempo_total_ms asc, r.finalizado_em asc, r.id asc
      ) as posicao
    from public.results r
    join public.players p on p.id = r.player_id
    where r.room_id = v_room.id
  ) ranked;

  select count(*),
         count(*) filter (where r.id is not null)
  into v_total_jogadores, v_total_finalizados
  from public.players p
  left join public.results r on r.player_id = p.id
  where p.room_id = v_room.id;

  return jsonb_build_object(
    'ranking', v_ranking,
    'total_jogadores', v_total_jogadores,
    'total_finalizados', v_total_finalizados
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Painel do anfitrião: listar minhas salas, ver resultados e resetar.
-- ----------------------------------------------------------------------------
create or replace function public.host_list_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_rooms jsonb;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'code', r.code,
    'titulo', q.titulo,
    'criado_em', r.criado_em,
    'total_jogadores', (
      select count(*) from public.players p where p.room_id = r.id
    ),
    'total_finalizados', (
      select count(*) from public.results x
      join public.players p on p.id = x.player_id
      where p.room_id = r.id
    )
  ) order by r.criado_em desc), '[]'::jsonb)
  into v_rooms
  from public.rooms r
  join public.quizzes q on q.id = r.quiz_id
  where r.host_user_id = v_uid;

  return jsonb_build_object('rooms', v_rooms);
end;
$$;

create or replace function public.host_get_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
  v_quiz public.quizzes%rowtype;
  v_players jsonb;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;
  if v_room.host_user_id <> v_uid then
    raise exception 'Só o anfitrião desta sala pode ver esse painel.' using errcode = 'P0001';
  end if;

  select * into v_quiz from public.quizzes where id = v_room.quiz_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'nome', p.nome,
    'criado_em', p.criado_em,
    'finalizado', (r.id is not null),
    'pontos', r.pontos,
    'acertos', r.acertos,
    'total_perguntas', r.total_perguntas,
    'tempo_total_ms', r.tempo_total_ms,
    'finalizado_em', r.finalizado_em
  ) order by p.criado_em, p.id), '[]'::jsonb)
  into v_players
  from public.players p
  left join public.results r on r.player_id = p.id
  where p.room_id = v_room.id;

  return jsonb_build_object(
    'room', jsonb_build_object(
      'code', v_room.code,
      'criado_em', v_room.criado_em,
      'quiz_titulo', v_quiz.titulo
    ),
    'players', v_players,
    'total_jogadores', (select count(*) from public.players where room_id = v_room.id),
    'total_finalizados', (
      select count(*) from public.results r
      join public.players p on p.id = r.player_id
      where p.room_id = v_room.id
    )
  );
end;
$$;

create or replace function public.host_reset_room(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Recarregue a página e tente de novo.' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where code = v_code;
  if not found then
    raise exception 'Sala "%" não encontrada. Confira o código.', v_code using errcode = 'P0001';
  end if;
  if v_room.host_user_id <> v_uid then
    raise exception 'Só o anfitrião desta sala pode resetá-la.' using errcode = 'P0001';
  end if;

  -- answers e results caem por cascade ao apagar os jogadores.
  delete from public.players where room_id = v_room.id;

  return jsonb_build_object('ok', true, 'code', v_room.code);
end;
$$;

-- ----------------------------------------------------------------------------
-- Seed do quiz: chamado só pela service role (npm run seed).
-- Cria um quiz novo e o ativa em uma única transação; salas antigas continuam
-- apontando para a versão antiga do quiz.
-- ----------------------------------------------------------------------------
create or replace function public.admin_seed_quiz(p_quiz jsonb, p_questions jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quiz_id uuid;
begin
  if p_quiz is null or jsonb_typeof(p_quiz) <> 'object' then
    raise exception 'Payload de quiz inválido.';
  end if;
  if p_questions is null or jsonb_typeof(p_questions) <> 'array' then
    raise exception 'Lista de perguntas inválida.';
  end if;

  insert into public.quizzes (
    titulo, subtitulo, tempo_padrao_segundos,
    base_pontos, bonus_velocidade_max, bonus_sequencia,
    revelacao_nome, revelacao_frase, ativo
  )
  values (
    p_quiz->>'titulo',
    coalesce(p_quiz->>'subtitulo', ''),
    (p_quiz->>'tempo_padrao_segundos')::integer,
    coalesce((p_quiz->>'base_pontos')::integer, 1000),
    coalesce((p_quiz->>'bonus_velocidade_max')::integer, 500),
    coalesce((p_quiz->>'bonus_sequencia')::integer, 100),
    p_quiz->>'revelacao_nome',
    coalesce(p_quiz->>'revelacao_frase', ''),
    false
  )
  returning id into v_quiz_id;

  insert into public.questions (
    quiz_id, slug, ordem, pista, alternativas, correta, tempo_segundos
  )
  select
    v_quiz_id, x.slug, x.ordem, x.pista, x.alternativas, x.correta, x.tempo_segundos
  from jsonb_to_recordset(p_questions) as x(
    slug text, ordem integer, pista text, alternativas jsonb,
    correta smallint, tempo_segundos integer
  );

  update public.quizzes set ativo = false where ativo = true and id <> v_quiz_id;
  update public.quizzes set ativo = true where id = v_quiz_id;

  return v_quiz_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Permissões das RPCs.
-- ----------------------------------------------------------------------------
revoke all on function public.admin_seed_quiz(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.create_room(text) from public, anon, authenticated;
revoke all on function public.join_room(text, text) from public, anon, authenticated;
revoke all on function public.get_game_state(text) from public, anon, authenticated;
revoke all on function public.start_next_question(text) from public, anon, authenticated;
revoke all on function public.answer_question(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.finish_game(text) from public, anon, authenticated;
revoke all on function public.get_ranking(text) from public, anon, authenticated;
revoke all on function public.host_list_rooms() from public, anon, authenticated;
revoke all on function public.host_get_room(text) from public, anon, authenticated;
revoke all on function public.host_reset_room(text) from public, anon, authenticated;

grant execute on function public.create_room(text) to authenticated;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.get_game_state(text) to authenticated;
grant execute on function public.start_next_question(text) to authenticated;
grant execute on function public.answer_question(text, uuid, integer) to authenticated;
grant execute on function public.finish_game(text) to authenticated;
grant execute on function public.get_ranking(text) to authenticated;
grant execute on function public.host_list_rooms() to authenticated;
grant execute on function public.host_get_room(text) to authenticated;
grant execute on function public.host_reset_room(text) to authenticated;

grant execute on function public.admin_seed_quiz(jsonb, jsonb) to service_role;
grant execute on function public.create_room(text) to service_role;
grant execute on function public.join_room(text, text) to service_role;
grant execute on function public.get_game_state(text) to service_role;
grant execute on function public.start_next_question(text) to service_role;
grant execute on function public.answer_question(text, uuid, integer) to service_role;
grant execute on function public.finish_game(text) to service_role;
grant execute on function public.get_ranking(text) to service_role;
grant execute on function public.host_list_rooms() to service_role;
grant execute on function public.host_get_room(text) to service_role;
grant execute on function public.host_reset_room(text) to service_role;
