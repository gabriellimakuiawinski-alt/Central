-- Treino: ligação do exercício com a biblioteca de exercícios (fotos). 02/12/2026
-- catalog_id = id do exercício na biblioteca (free-exercise-db), usado para montar o endereço das fotos.
-- Sem índice único de propósito: dois nomes do Hevy podem apontar para a mesma foto (ex.: Crucifixo (Máquina) e Voador).
alter table public.exercises
  add column if not exists catalog_id text check (catalog_id is null or char_length(catalog_id) <= 80);
