import {api,db,id} from './db.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
await db.exec('create role service_role;alter table auth.users add column raw_app_meta_data jsonb;')
await db.exec(fs.readFileSync(new URL('../accounts.sql',import.meta.url),'utf8'))
async function pair(i,op,v=''){
 await api(i,'status')
 return (await db.query('select public.alt_pair($1,$2) d',[op,v])).rows[0].d
}
assert.equal((await pair(3,'status')).handle,'user3')
await assert.rejects(pair(4,'claim','demo'))
await assert.rejects(pair(4,'claim','DEMO'))
await api(3,'create')
let tok=await pair(3,'issue')
await pair(4,'request',tok)
await assert.rejects(pair(5,'request',tok))
await assert.rejects(api(4,'read',{month:'2026-12'}))
let req=(await pair(3,'status')).request
await assert.rejects(pair(5,'approve',req))
await pair(3,'approve',req)
assert((await api(4,'status')).paired)
await assert.rejects(pair(5,'request',tok))
await assert.rejects(pair(3,'issue'))
const code=await pair(3,'recovery')
async function recover(){return (await db.query("select public.alt_gateway('recover',$1,'test') d",[code])).rows[0].d}
await assert.rejects(recover())
await db.exec('reset role;set role service_role')
assert.equal((await recover()).handle,'user3')
assert.equal((await recover()).id,null)
console.log('pair, uniqueness, recovery OK')
await db.exec("reset role; insert into auth.users(id,email,raw_app_meta_data) values(gen_random_uuid(),'a@accounts.invalid','{}')")
await db.exec(`update auth.users set raw_app_meta_data='{"alt_handle":"new_id"}' where email='a@accounts.invalid'`)
await assert.rejects(db.exec(`insert into auth.users(id,email,raw_app_meta_data) values(gen_random_uuid(),'b@accounts.invalid','{"alt_handle":"new_id"}')`),/unique/)
await api(5,'create')
const link=await pair(5,'issue')
await db.exec("reset role;update alt_private.links set expires=now()-interval '1 minute'")
await assert.rejects(pair(6,'request',link),/INVITE/)
console.log('delayed Auth metadata, duplicate registration and expiry OK')
