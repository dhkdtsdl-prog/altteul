import {api,db} from './db.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
await db.exec(fs.readFileSync(new URL('../planner.sql',import.meta.url),'utf8'))
async function read(i,month,since=-1){
  await api(i,'status')
  return (await db.query('select public.alt_plan_read($1) d',[{month,since}])).rows[0].d
}
const id='a'.repeat(32)
const charge={id,cat:'교통비',date:'2027-12-22',amount:50000,t:0,note:'',payment:'pay0',person:''}
const bill={day:14,cut:31,n:3,first:'2028-01-14'}
const write=(i,rev,value)=>api(i,'write',{rev,changes:[{kind:'rows',id,value}]})
await write(1,(await read(1,'2027-12')).rev,{...charge,bill})
const jan=await read(2,'2028-01')
assert.equal(jan.rows.length,1)
assert.equal(jan.rows[0].date,charge.date)
assert.equal(jan.rows[0].bill.n,3)
const paid={...bill,paid:{0:{date:'2028-01-13',cash:true}}}
await write(2,jan.rev,{...charge,bill:paid})
await assert.rejects(write(1,jan.rev,{...charge,bill}),/STALE/)
const feb=await read(1,'2028-02')
assert.deepEqual(feb.rows[0].bill,paid)
await write(1,feb.rev,charge)
const delta=await read(2,'2028-01',jan.rev)
assert(!delta.keep.includes('rows'+id))
assert.equal(delta.rows.length,0)
assert.equal((await read(2,'2027-12')).rows[0].amount,50000)
await assert.rejects(read(3,'2028-02'),/NO_BOOK/)
console.log('Credit: cross-year, shared settlement, stale conflict, reconciliation and access OK')
