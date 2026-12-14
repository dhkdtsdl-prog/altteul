import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
export const db = new PGlite();
export const id = (i) => "00000000-0000-4000-8000-00000000000" + i;
await db.exec(
  `create publication supabase_realtime;create role anon;create role authenticated; create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.uid',true),'')::uuid$$; insert into auth.users select ('00000000-0000-4000-8000-00000000000'||i)::uuid,'user'||i||'@test.com',now() from generate_series(1,8) i;`,
);
await db.exec(
  fs
    .readFileSync(new URL("../setup.sql", import.meta.url), "utf8")
    .replaceAll("USER_A", id(1))
    .replaceAll("USER_B", id(2)),
);
await db.exec(
  "update public.family_book set db='{" +
    '"events":[{"id":"cccccccccccccccccccccccccccccccc","name":"기념일","start":"2026-12-13","end":"2026-12-16"}]}' +
    "'",
);
await db.exec(
  fs.readFileSync(new URL("../upgrade.sql", import.meta.url), "utf8"),
);
export async function api(i, op, p = {}) {
  await db.exec(`reset role;set app.uid='${id(i)}';set role authenticated;`);
  return (
    await db.query("select public.alt_api($1,$2) d", [op, JSON.stringify(p)])
  ).rows[0].d;
}
await db.exec("alter table auth.users add column created_at timestamptz default now(), add column raw_user_meta_data jsonb")
await db.exec(fs.readFileSync(new URL('../income-names.sql',import.meta.url),'utf8'))
