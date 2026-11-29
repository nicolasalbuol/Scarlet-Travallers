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
  // As migrations rodam duas vezes: têm que poder ser aplicadas de novo sem erro.
  ["migration Fase 1", read("../migrations/202611291200_scarlet_table_base.sql")],
  ["migration Fase 2", read("../migrations/202611301200_scarlet_table_fase2.sql")],
  ["migration Fase 3", read("../migrations/202612011200_scarlet_table_fase3.sql")],
  ["migration Fase 3 correção", read("../migrations/202612021200_scarlet_table_fase3_correcao.sql")],
  ["migration Fase 1 de novo", read("../migrations/202611291200_scarlet_table_base.sql")],
  ["migration Fase 2 de novo", read("../migrations/202611301200_scarlet_table_fase2.sql")],
  ["migration Fase 3 de novo", read("../migrations/202612011200_scarlet_table_fase3.sql")],
  ["migration Fase 3 correção de novo", read("../migrations/202612021200_scarlet_table_fase3_correcao.sql")],
  // Os testes das fases anteriores rodam sobre o banco final, para provar que nada quebrou.
  ["testes Fase 1", read("./scarlet_table.sql")],
  ["testes Fase 2", read("./scarlet_table_fase2.sql")],
  ["testes Fase 3", read("./scarlet_table_fase3.sql")],
  ["testes Fase 3 correção", read("./scarlet_table_fase3_correcao.sql")],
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
