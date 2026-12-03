'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {settings,authorised,message,deliver,drain}=require('../lib/enquiry-notifications');
const handler=require('../api/enquiry-notifications');
const cfg=settings({DTB_NOTIFY_ENABLED:'true',DTB_INTAKE_SUPABASE_URL:'https://example.supabase.co',DTB_INTAKE_SERVICE_KEY:'sb_secret_TEST',DTB_NOTIFY_FROM:'notices@example.com',DTB_LEAD_NOTIFY_TO:'owner@example.com',DTB_NOTIFY_WORKER_SECRET:'x'.repeat(40),DTB_RESEND_API_KEY:'test-only'});
const job={job_id:'00000000-0000-4000-8000-000000000001',lease_token:'00000000-0000-4000-8000-000000000002',lead_reference:'DTB-20261203-0001',kind:'owner',source_page:'contact',received_at:'2026-12-03T00:00:00Z',customer_email:'customer@example.com'};
const response=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
test('fail closed without complete configuration',()=>{
  assert.equal(settings({}).enabled,false);assert.equal(cfg.enabled,true);
  assert.equal(settings({DTB_NOTIFY_ENABLED:'true'}).enabled,false);
  assert.equal(authorised('Bearer '+cfg.token,cfg.token),true);
  assert.equal(authorised('Bearer wrong',cfg.token),false);
});
test('owner email excludes customer PII and uses authenticated inbox',()=>{
  const m=message(job,cfg);
  assert.deepEqual(m.to,['owner@example.com']);
  assert.ok(m.text.includes('/dashboard/enquiries'));assert.ok(!JSON.stringify(m).includes('customer@example.com'));
  assert.equal(message({...job,lead_reference:'bad'},cfg),null);
});
test('customer receipt only, validated recipient',()=>{
  const m=message({...job,kind:'customer'},cfg);
  assert.deepEqual(m.to,['customer@example.com']);
  assert.ok(m.text.includes('not a confirmed quote'));
  assert.equal(message({...job,kind:'customer',customer_email:'a@example.com\nBcc: bad@example.com'},cfg),null);
});
test('provider idempotency stable across leases',async()=>{
  const keys=[];const f=async(u,o)=>{assert.equal(u,'https://api.resend.com/emails');keys.push(o.headers['Idempotency-Key']);return response(200,{id:'test-email'});};
  assert.equal((await deliver(job,cfg,f)).outcome,'accepted');
  await deliver({...job,lease_token:'00000000-0000-4000-8000-000000000003'},cfg,f);
  assert.equal(keys[0],keys[1]);
});
test('retry transient and reject permanent responses',async()=>{
  for(const status of [408,409,429,503])assert.equal((await deliver(job,cfg,async()=>response(status,{}))).outcome,'retry');
  for(const status of [400,401,403,422])assert.equal((await deliver(job,cfg,async()=>response(status,{}))).outcome,'failed');
  assert.equal((await deliver(job,cfg,async()=>{throw Error('network')})).outcome,'retry');
  assert.equal((await deliver(job,cfg,async()=>response(200,{}))).outcome,'retry');
});
test('disabled drain never contacts providers',async()=>{
  assert.deepEqual(await drain({...cfg,enabled:false},{fetcher:async()=>{throw Error('unexpected network')}}),{enabled:false,claimed:0});
});
test('claim then finish with lease fencing; no secret in response',async()=>{
  const urls=[];
  const f=async(u,o)=>{
    urls.push(u);
    if(u.endsWith('/dtb_claim_notifications')){assert.equal(o.headers.apikey,'sb_secret_TEST');assert.equal(o.headers.Authorization,undefined);return response(200,[job]);}
    if(u.endsWith('/emails'))return response(200,{id:'email-1'});
    const body=JSON.parse(o.body);assert.equal(body.p_lease,job.lease_token);assert.equal(body.p_outcome,'accepted');
    return response(200,true);
  };
  const result=await drain(cfg,{fetcher:f});assert.equal(result.accepted,1);assert.equal(result.unconfirmed,0);assert.equal(urls.length,3);
  assert.ok(!JSON.stringify(result).includes('owner@example.com'));
});
test('lost lease or finish outage does not claim confirmed delivery',async()=>{
  const f=async(u)=>u.endsWith('/dtb_claim_notifications')?response(200,[job]):u.endsWith('/emails')?response(200,{id:'email-1'}):response(200,false);
  const result=await drain(cfg,{fetcher:f});assert.equal(result.accepted,0);assert.equal(result.unconfirmed,1);
});
test('public worker refuses unauthorized calls without network',async()=>{
  let status,body;const res={setHeader(){},status(s){status=s;return this;},json(b){body=b;return this;}};
  await handler({method:'GET',headers:{}},res);assert.equal(status,401);assert.deepEqual(body,{ok:false});
});

test('native scheduler secret takes precedence; weak tokens rejected',()=>{
  const native='n'.repeat(40),legacy='l'.repeat(40);
  const c=settings({CRON_SECRET:native,DTB_NOTIFY_WORKER_SECRET:legacy});
  assert.equal(c.token,native);assert.equal(authorised('Bearer '+native,c.token),true);
  assert.equal(authorised('Bearer '+legacy,c.token),false);
  assert.equal(settings({DTB_NOTIFY_WORKER_SECRET:legacy}).token,legacy);
  assert.equal(authorised('Bearer weak','weak'),false);
  assert.equal(settings({CRON_SECRET:'weak',DTB_NOTIFY_WORKER_SECRET:legacy}).enabled,false);
});
