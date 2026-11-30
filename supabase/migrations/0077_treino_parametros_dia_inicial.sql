-- Dia inicial da semana na Distribuicao do Treino (0 = domingo ... 6 = sabado). NULL = nunca gravado: o app usa domingo.
alter table treino_parametros add column if not exists dia_inicial_semana smallint check (dia_inicial_semana between 0 and 6);

notify pgrst, 'reload schema';
