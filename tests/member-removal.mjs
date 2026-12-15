// Node 24. All Auth and database calls are simulated.
import assert from 'node:assert/strict'
let handler, calls=0,allowed=true
globalThis.Deno={env:{get:()=> 'https://example.invalid'},serve:fn=>{handler=fn}}
const uid='00000000-1111-2222-3333-000000000001'
const actor='00000000-1111-2222-3333-000000000002'
globalThis.fetch=async(url,opts)=>{
 if(url.endsWith('/auth/v1/user'))return Response.json({id:actor})
 if(url.endsWith('/rpc/alt_members'))return allowed?Response.json([{uid,handle:'demo',name:'test',status:'none',partnerId:null,self:false}]):new Response(null,{status:403})
 assert.equal(url,'https://example.invalid/auth/v1/admin/users/'+uid)
 assert.equal(opts.method,'DELETE')
 calls++
 return new Response(null,{status:204})
}
await import('../supabase/functions/alt-remove-member/index.ts')
async function attempt(body){
 const request=new Request('https://example.invalid',{method:'POST',headers:{authorization:'Bearer simulated','content-type':'application/json'},body:JSON.stringify({uid,confirmation:'demo',status:'none',partnerId:null,...body})})
 return (await (await handler(request)).json()).result
}
allowed=false
assert.equal(await attempt({}),'denied')
allowed=true
assert.equal(await attempt({uid:actor}),'denied')
assert.equal(await attempt({confirmation:'oops'}),'changed')
assert.equal(await attempt({status:'pair'}),'changed')
assert.equal(calls,0)
assert.equal(await attempt({}),'removed')
assert.equal(await attempt({confirmation:'  test  '}),'removed')
assert.equal(await attempt({confirmation:''}),'changed')
assert.equal(await attempt({confirmation:uid}),'changed')
assert.equal(await attempt({uid:actor,confirmation:'test'}),'denied')
assert.equal(calls,2)
console.log('simulated removal flow OK')
