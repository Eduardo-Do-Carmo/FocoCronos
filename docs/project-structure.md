# Estrutura de Pastas

```txt
SistemaDeEstudos/
  apps/
    api/
      src/
        common/
          filters/        # Tratamento global de erros
          guards/         # JWT guard, roles e protecao de rotas
          middlewares/    # Middlewares HTTP
          utils/          # Helpers puros e reutilizaveis
        config/           # Variaveis de ambiente e configuracoes
        database/         # PostgreSQL store e migration runner
        modules/
          auth/           # Login, registro, email verification, password reset
          users/          # Perfil, preferencias e conta
          plans/          # Planos, disciplinas, topicos e bulk insert
          planning/       # Ciclos, cronogramas e geracao automatica
          study-logs/     # Registro de estudo, cronometro e inputs manuais
          reviews/        # Repeticao espacada e fila de revisao
          metrics/        # Dashboard, filtros e reset de metricas
    web/
      src/
        app/
          (public)/       # Landing page
          (auth)/         # Login, registro e recuperacao de senha
          (dashboard)/    # Area autenticada
        components/
          charts/         # Recharts/Chart.js
          forms/          # Inputs compostos e validacao visual
          layout/         # Shell, sidebar, header
          planning/       # Ciclo, calendario e editores
          review/         # Fila e proficiencia
          study-log/      # Formulario rapido e cronometro
          ui/             # Button, Card, Modal, Toggle, etc.
        hooks/            # Hooks React
        lib/              # API client, auth client e utilitarios
        styles/           # Tailwind globals e tokens
        types/            # Tipos especificos do frontend
  packages/
    shared/
      src/
        constants/        # Limites: 2 planos, 100 disciplinas, 100 topicos
        schemas/          # Zod schemas compartilhados
        types/            # Contratos DTO/response
  database/
    migrations/           # Migrations versionadas
    schema.sql            # Esquema relacional inicial
  docs/
    database-schema.md    # Explicacao do modelo relacional
    project-structure.md  # Esta estrutura
  scripts/                # Automacoes locais/deploy
```

## Decisoes Iniciais

- Backend em NestJS para modularizacao, guards e validacao consistente.
- Frontend em Next.js para rotas protegidas, server/client components e boa base SaaS.
- PostgreSQL como fonte de verdade relacional, com constraints e indices desde o inicio.
- Zod compartilhado entre API e frontend para reduzir divergencia de validacao.
- Metricas derivadas de `study_logs`, com reset via soft archive (`is_archived`).
