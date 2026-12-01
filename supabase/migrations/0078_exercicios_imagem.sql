-- Foto do exercicio (a maquina), pra reconhecer pelo visual e nao so pelo nome.
-- A imagem fica no bucket publico "exercicios" (foto de maquina, sem dado pessoal), numa pasta por usuario;
-- so o dono escreve/edita/apaga. A coluna guarda o caminho do arquivo dentro do bucket.
alter table exercicios add column if not exists imagem_path text;

insert into storage.buckets (id, name, public)
values ('exercicios', 'exercicios', true)
on conflict (id) do nothing;

create policy "exercicios_imagem_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'exercicios' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "exercicios_imagem_update" on storage.objects for update to authenticated
  using (bucket_id = 'exercicios' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "exercicios_imagem_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'exercicios' and (storage.foldername(name))[1] = auth.uid()::text);

notify pgrst, 'reload schema';
