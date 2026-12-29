-- Improviso (aba Musica): bases salvas. Cada linha guarda a base inteira (acordes, levada, variacoes, sons, mix,
-- volumes, solto e metronomo) num json, para abrir exatamente como foi salva. Tabela nova e isolada.
create table musica_improviso_bases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  nome text not null,
  dados jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index musica_improviso_bases_user_idx on musica_improviso_bases (user_id, updated_at desc);

alter table musica_improviso_bases enable row level security;

create policy "musica_improviso_bases_owner" on musica_improviso_bases for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

notify pgrst, 'reload schema';
