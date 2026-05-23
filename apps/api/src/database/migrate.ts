import "dotenv/config";
import { closePostgresPool, runMigrations } from "./postgres-store.js";

try {
  const applied = await runMigrations();
  console.log(applied ? "Migrations aplicadas com sucesso." : "Banco ja estava atualizado.");
} finally {
  await closePostgresPool();
}
