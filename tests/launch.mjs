import {api,db,id} from './db.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
await db.exec('create role service_role;alter table auth.users add column raw_app_meta_data jsonb;')
await db.exec(fs.readFileSync(new URL('../accounts.sql',import.meta.url),'utf8'))
for(const name of ['planner','launch'])await db.exec(fs.readFileSync(new URL('../'+name+'.sql',import.meta.url),'utf8'))
async function launch(i, m='2027-04'){
 await api(i,'status')
 return (await db.query('select public.alt_launch($1) d',[m])).rows[0].d
}
const fresh=await launch(3)
assert.equal(fresh.pairing.handle,'user3')
assert.equal(fresh.ledger,null)
assert.equal(fresh.profiles,null)
let a=await launch(1)
const event={id:'a'.repeat(32),personal:true,name:'Private',start:'2027-04-17',end:'2027-04-17'}
await api(1,'write',{rev:a.ledger.rev,changes:[{kind:'events',id:event.id,value:event}]})
a=await launch(1)
const b=await launch(2)
assert(a.ledger.events.some(e=>e.id===event.id))
assert(!JSON.stringify(b).includes('Private'))
assert(a.state.paired&&b.state.joined)
assert.equal(a.profiles.length,2)
assert.notEqual(a.profiles.find(p=>p.mine).slot,b.profiles.find(p=>p.mine).slot)
await assert.rejects(launch(1,'2027-13'),/INVALID_MONTH/)
await db.exec('reset role;set role anon')
await assert.rejects(db.query("select public.alt_launch('2027-04')"),/permission denied/)
console.log('Launch OK: joined, unpaired, private, profile, restricted role, invalid month')
