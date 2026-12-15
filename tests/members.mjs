import { api, db, id } from "./db.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
await db.exec(
  "create role service_role;alter table auth.users add column raw_app_meta_data jsonb,add column last_sign_in_at timestamptz;",
);
for (const file of ["accounts", "members"])
  await db.exec(
    fs.readFileSync(new URL("../" + file + ".sql", import.meta.url), "utf8"),
  );
await db.query("update alt_private.control set operator_id=$1", [id(1)]);
const list = async () =>
  (await db.query("select public.alt_members() as d")).rows[0].d;
await api(2, "status");
await assert.rejects(list(), /DENIED/);
await db.exec("reset role;set role anon");
await assert.rejects(list(), /permission denied/);
await api(1, "status");
const all = await list();
assert.equal(all.length, 8);
assert.equal(all.find((m) => m.self).partner, "user2");
assert.equal(all.find((m) => m.handle === "user5").status, "none");
assert(!JSON.stringify(all).includes("기념일"));
await api(3, "create");
await db.exec("reset role");
await db.query(
  "insert into alt_private.items select book,'events',repeat('a',32),member,jsonb_build_object('id',repeat('a',32),'name','private','personal',true,'start','2026-12-13','end','2026-12-13'),1 from public.alt_ticks where member=$1",
  [id(2)],
);
await db.query("delete from auth.users where id in ($1,$2,$3)", [
  id(2),
  id(3),
  id(5),
]);
assert.equal(
  (await db.query("select * from alt_private.books")).rows.length,
  1,
);
assert.equal((await api(1, "read", { month: "2026-12" })).events.length, 1);
assert.equal((await list()).find((m) => m.self).status, "single");
assert.equal((await list()).length, 5);
console.log(
  "directory permissions, partner, standalone cleanup, retained shared events OK",
);
