-- Modulo Musica: exercicios, rotinas de estudo e registros (diario). Tudo em tabelas novas, isoladas
-- (nada de peso/treino/dieta e alterado).

-- Catalogo de exercicios musicais (ex: "Escala maior", "Arpejo Am"). O compasso fica salvo aqui: e o da ultima
-- sessao em que o exercicio foi feito.
create table musica_exercicios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  nome text not null,
  compasso_num int not null default 4 check (compasso_num between 1 and 16),
  compasso_den int not null default 4 check (compasso_den in (2, 4, 8, 16)),
  created_at timestamptz not null default now()
);

create table musica_rotinas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  nome text not null,
  ordem int not null default 0
);

create table musica_rotina_exercicios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  rotina_id uuid not null references musica_rotinas(id) on delete cascade,
  exercicio_id uuid not null references musica_exercicios(id) on delete restrict,
  -- descanso entre series (30s a 10min), como no treino
  descanso_seg int,
  observacao text,
  ordem int not null default 0
);

-- Cada linha e uma serie planejada: BPM e duracao proprios.
create table musica_rotina_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  rotina_exercicio_id uuid not null references musica_rotina_exercicios(id) on delete cascade,
  serie int not null,
  bpm int not null check (bpm between 20 and 300),
  duracao_seg int not null check (duracao_seg > 0),
  unique (rotina_exercicio_id, serie)
);

-- Diario: o que foi feito de fato em cada serie (mesmo que nao tenha concluido): BPM mais alto que o metronomo
-- chegou e o tempo realmente tocado. O historico pertence ao exercicio (apagar a rotina so desvincula).
create table musica_registros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  rotina_id uuid references musica_rotinas(id) on delete set null,
  exercicio_id uuid not null references musica_exercicios(id) on delete restrict,
  data date not null,
  serie int not null,
  bpm_max int,
  duracao_seg int,
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, rotina_id, exercicio_id, data, serie)
);

create index musica_registros_user_data_idx on musica_registros (user_id, data);
create index musica_registros_exercicio_idx on musica_registros (exercicio_id, data desc);

alter table musica_exercicios enable row level security;
alter table musica_rotinas enable row level security;
alter table musica_rotina_exercicios enable row level security;
alter table musica_rotina_series enable row level security;
alter table musica_registros enable row level security;

create policy "musica_exercicios_owner" on musica_exercicios for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "musica_rotinas_owner" on musica_rotinas for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "musica_rotina_exercicios_owner" on musica_rotina_exercicios for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "musica_rotina_series_owner" on musica_rotina_series for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "musica_registros_owner" on musica_registros for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

notify pgrst, 'reload schema';
