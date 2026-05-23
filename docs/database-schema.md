# Esquema Relacional

Este modelo prioriza integridade no PostgreSQL, consultas eficientes para dashboard e limites de negocio protegidos tambem no banco.

## Nucleos do Sistema

### Autenticacao e Usuarios

- `users`: identidade do usuario, email unico, senha hasheada e verificacao de email.
- `user_preferences`: tema, timezone e preferencias de UI.
- `email_verification_tokens`: tokens hasheados para verificacao de email.
- `password_reset_tokens`: tokens hasheados para recuperacao de senha.
- `refresh_tokens`: sessao segura para renovacao de JWT.

### Planos de Estudo

- `study_plans`: plano do usuario. O banco inclui trigger para limitar ate 2 planos ativos por usuario.
- `disciplines`: disciplinas do plano. `position` entre 1 e 100 garante o limite de 100 disciplinas por plano.
- `topics`: topicos da disciplina. `position` entre 1 e 100 garante o limite de 100 topicos por disciplina.
- `bulk_import_batches`: auditoria dos cadastros em massa por textarea.

### Planejamento

- `planning_settings`: horas semanais, horas diarias e modo preferido.
- `planning_rest_days`: dias de descanso normalizados.
- `plannings`: planejamento ativo de um plano, podendo ser ciclo ou cronograma.
- `study_cycles`: ate 4 ciclos por planejamento.
- `cycle_sessions`: blocos planejados dentro de cada ciclo.
- `calendar_events`: blocos planejados em calendario mensal ou continuo.

### Registro de Estudos

- `study_logs`: historico imutavel de sessoes de estudo, questoes, erros e anotacoes.
- Cada log pode se ligar a disciplina/topico e opcionalmente a um item planejado de ciclo ou calendario.
- Reset de metricas usa `is_archived`, `archived_at` e `archived_by_reset_id`.

### Revisao Espacada

- `review_items`: fila de revisao por disciplina/topico, com proficiencia, vencimento e prioridade.
- `review_logs`: historico de revisoes e calculo de proximo vencimento.
- A prioridade combina vencimento com desempenho: menor taxa de acerto deve aparecer primeiro.
- Unicidade de revisao usa indices parciais para diferenciar revisao de disciplina inteira e revisao de topico.

### Metricas

- `metric_resets`: eventos de reset do dashboard.
- `dashboard_metrics_current`: view para total de minutos, questoes, erros e taxa de acerto ignorando logs arquivados.

## Regras de Integridade Importantes

- Senhas e tokens ficam sempre hasheados.
- Email usa `citext` para unicidade case-insensitive.
- `questions_errors_valid`: erros nao podem exceder questoes.
- Pesos de disciplina: `weight` de 1 a 3 e `importance` de 1 a 5.
- Status de calendario: `pending`, `partial`, `completed`, `skipped`.
- Status de plano: `active`, `archived`.

## Indices Principais

- `users(email)` unico.
- `study_plans(user_id, status)` para listagem de planos ativos.
- `disciplines(plan_id, position)` e `topics(discipline_id, position)` unicos.
- `study_logs(user_id, is_archived, studied_at desc)` para dashboard e filtros.
- `study_logs(plan_id, discipline_id, topic_id)` para metricas profundas.
- `review_items(user_id, due_date, priority_score desc)` para fila de revisao.
