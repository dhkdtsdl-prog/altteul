import { db, api, id } from "./db.mjs";
import assert from "node:assert/strict";
const read = (i, extra) => api(i, "read", { month: "2026-12", ...extra }),
  write = (i, rev, changes, extra) =>
    api(i, "write", { rev, changes, ...extra });
const event = (n, personal) => ({
  kind: "events",
  id: String(n).repeat(32),
  value: {
    name: "workshop",
    start: "2026-12-25",
    end: "2027-01-05",
    personal,
    id: String(n).repeat(32),
  },
});
assert.equal((await read(2)).events.length, 1);
await assert.rejects(read(3), /NO_BOOK/);
await api(3, "create");
const invite = await api(3, "invite", { email: "user4@test.com" });
await assert.rejects(api(5, "join", { token: invite }), /INVITE/);
await api(4, "join", { token: invite });
await assert.rejects(api(5, "join", { token: invite }), /INVITE/);
await assert.rejects(api(3, "invite", { email: "user5@test.com" }), /FULL/);
await write(1, 1, [event(1, true)]);
assert.equal((await read(2, { full: true })).events.length, 1);
assert.equal((await read(2)).rev, 1);
assert.equal((await read(1, { month: "2027-01" })).events.length, 1);
await assert.rejects(write(2, 1, [event(1, false)]), /NOT_VISIBLE/);
await write(2, 1, [event(2, false)]);
assert.equal((await read(1)).events.length, 3);
assert.equal((await read(3, { full: true })).events.length, 0);
await assert.rejects(write(1, 2, []), /STALE/);
const row = (n, date, t = 4) => ({
  kind: "rows",
  id: String(n).repeat(32),
  value: {
    id: String(n).repeat(32),
    cat: "저축",
    amount: 100,
    t,
    date,
    person: "",
    note: "",
  },
});
await write(1, 3, [event(2, true), row(4, "2025-10-01"), row(5, "2026-12-05")]);
const delta = await read(2, { since: 3 });
assert.equal(delta.prior, 100);
assert.equal(delta.rows.length, 1);
assert.equal(delta.events.length, 0);
assert.equal(delta.keep.length, 1);
await write(1, 4, [{ kind: "rows", id: "5".repeat(32) }], {
  rename: { t: 4, old: "저축", name: "새 저축" },
});
assert.equal((await read(2, { full: true })).rows[0].cat, "새 저축");
assert.equal((await read(2)).rows.length, 0);
const code = await api(1, "code");
await db.exec("set role anon");
assert.equal(
  (await db.query("select public.alt_email($1) email", [code])).rows[0].email,
  "user1@test.com",
);
await assert.rejects(db.query("select * from alt_private.items"));
await assert.rejects(db.query("select * from public.family_book"));
await assert.rejects(db.query("select public.alt_api('status')"));
await api(1, "status");
await assert.rejects(db.query("select * from alt_private.items"));
await assert.rejects(db.query("select * from public.family_book"));
console.log(
  "PASS isolation, migration, invite, privacy, period, deltas, stale, recovery",
);
await write(1, 5, [event(5, false)]);
assert.equal((await read(2, { since: 5 })).keep, null);
await api(5, "create");
const exp = await api(5, "invite", { email: "user6@test.com" });
await db.exec(
  "reset role;update alt_private.books set expires=now()-interval '1 second' where invitation is not null",
);
await assert.rejects(api(6, "join", { token: exp }), /INVITE/);
const newlink = await api(5, "invite", { email: "user6@test.com" });
await api(5, "cancel");
await assert.rejects(api(6, "join", { token: newlink }), /INVITE/);
console.log("PASS expired, cancelled and incremental");
await db.exec(
  "reset role; update alt_private.control set operator_id='00000000-0000-4000-8000-000000000001'",
);
assert.equal((await api(1, "status")).operator, true);
assert.equal((await api(2, "status")).operator, false);
await assert.rejects(api(2, "operator"), /DENIED/);
await assert.rejects(api(3, "enrollment", { accepting: false }), /DENIED/);
assert.equal((await api(1, "operator")).pairs, 2);
await api(1, "enrollment", { accepting: false });
await assert.rejects(api(7, "create"), /PAUSED/);
await api(1, "enrollment", { accepting: true });
await api(7, "create");
console.log("PASS operator");
await db.exec("reset role; update auth.users set raw_user_meta_data=jsonb_build_object('altteul_name','이름'||right(id::text,1))")
async function labels(i){
 await api(i,'status')
 return (await db.query("select * from public.alt_income_names()")).rows
}
assert.deepEqual((await labels(1)).map(r=>r.label),['이름1','이름2'])
assert.deepEqual((await labels(4)).map(r=>r.mine),[false,true])
assert.deepEqual((await labels(3)).map(r=>r.label),['이름3','이름4'])
await db.exec("reset role;update auth.users set raw_user_meta_data=jsonb_build_object('altteul_name','새이름') where right(id::text,1)='4'")
assert.equal((await labels(3))[1].label,'새이름')
assert.equal((await labels(7)).length,1)
await db.exec("set role anon")
await assert.rejects(db.query("select * from public.alt_income_names()"))
console.log("PASS income names")
