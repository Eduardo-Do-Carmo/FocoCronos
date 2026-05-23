# Sistema de Estudos

Plataforma SaaS para planejamento, execucao e metricas de estudos.

Stack proposta:

- `apps/api`: Backend Node.js com Express, JWT, Bcrypt, Zod e persistencia PostgreSQL quando `DATABASE_URL` estiver configurada.
- `apps/web`: Frontend Next.js com Tailwind CSS, tema claro/escuro e componentes modulares.
- `packages/shared`: Schemas, tipos e constantes compartilhadas entre API e frontend.
- `database`: SQL base e futuras migrations.
- `docs`: Decisoes de arquitetura, modelagem e estrutura do projeto.

## Rodar Localmente

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:3000` ou a proxima porta livre indicada pelo Next.js.
- API: `http://localhost:4000`.
- Persistencia local sem `DATABASE_URL`: `.data/dev-db.json`.
- Persistencia de producao: PostgreSQL via `DATABASE_URL`.

## Banco de Dados

```bash
npm run db:migrate
```

O comando aplica `database/schema.sql` no PostgreSQL configurado por `DATABASE_URL`.

## Validacao

```bash
npm run typecheck
npm test
npm run build
npm audit --audit-level=moderate
```
