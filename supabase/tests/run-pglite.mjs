// Roda os testes do banco num Postgres de mentira, dentro do Node (PGlite): não precisa instalar
// Postgres e nunca toca no Supabase de verdade. Uso: npm run test:db
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(here(p), "utf8");

// stub.sql é escrito para o psql: tira a criação/troca de banco (o PGlite tem um banco só).
const stub = read("./stub.sql")
  .split("\n")
  .filter((l) => !/^(drop database|create database|\\c )/.test(l))
  .join("\n");

const steps = [
  ["ambiente falso do Supabase", stub],
  ["schema.sql", read("../schema.sql")],
  ["audit_log.sql", read("../audit_log.sql")],
  // Cada migration roda duas vezes: tem que poder ser aplicada de novo sem erro.
  ["migration sessões", read("../migrations/202612030100_table_sessions.sql")],
  ["migration chat", read("../migrations/202612040100_table_chat.sql")],
  ["migration mapa", read("../migrations/202612050100_table_map.sql")],
  ["migration chamada", read("../migrations/20261217210715_table_call_access.sql")],
  ["migration sessões de novo", read("../migrations/202612030100_table_sessions.sql")],
  ["migration chat de novo", read("../migrations/202612040100_table_chat.sql")],
  ["migration mapa de novo", read("../migrations/202612050100_table_map.sql")],
  ["migration chamada de novo", read("../migrations/20261217210715_table_call_access.sql")],
  ["testes sessões", read("./table_sessions.sql")],
  ["testes chat", read("./table_chat.sql")],
  ["testes mapa", read("./table_map.sql")],
  ["testes chamada", read("./table_call.sql")],
];

const db = await PGlite.create({ extensions: { pgcrypto } });
try {
  for (const [name, sql] of steps) {
    try {
      await db.exec(sql);
    } catch (e) {
      console.error(`✖ ${name}: ${e.message}`);
      process.exit(1);
    }
  }
  const { rows } = await db.query("select name, detail from test.results order by n");
  for (const r of rows) console.log(`  ok  ${r.name}${r.detail ? `  (bloqueado: ${r.detail})` : ""}`);
  console.log(`\n${rows.length} testes do banco passaram.`);
} finally {
  await db.close();
}
