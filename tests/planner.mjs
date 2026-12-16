import {db,api} from './db.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
await db.exec(fs.readFileSync(new URL('../planner.sql',import.meta.url),'utf8'))
async function read(i,since=-1,full=false){
 await api(i,'status')
 return (await db.query('select public.alt_plan_read($1) d',[{month:'2027-04',since,full}])).rows[0].d
}
await assert.rejects(read(3),/NO_BOOK/)
const charge='1'.repeat(32),ev='2'.repeat(32),save='3'.repeat(32),other='4'.repeat(32)
const event={id:ev,name:'Private',start:'2027-04-16',end:'2027-04-18',charges:[charge],personal:true,budget:800000}
const changes=[charge,save,other].map(id=>({kind:'rows',id,value:{id,date:'2026-01-03',amount:10,cat:'a',t:id===save?4:0}}))
await api(1,'write',{rev:(await read(1)).rev,changes:[...changes,{kind:'events',id:ev,value:event}]})
let a=await read(1),b=await read(2)
assert.equal(a.rows.length,2);assert.equal(b.rows.length,1)
assert(!JSON.stringify(b).includes(ev))
assert.equal((await read(2,-1,true)).rows.length,3)
assert(!JSON.stringify(await read(2,-1,true)).includes(ev))
await api(1,'write',{rev:a.rev,changes:[{kind:'events',id:ev,value:{...event,personal:false}}]})
let delta=await read(2,b.rev)
assert.equal(delta.rows[0].id,charge)
assert.equal(delta.events[0].budget,800000)
await api(2,'write',{rev:delta.rev,changes:[{kind:'events',id:ev}]})
assert.equal((await read(1,-1,true)).rows.length,3)
assert.equal((await read(1)).rows.length,1)
console.log("OK: scoped history, cross-period links, session isolation, unlink, full backup")
