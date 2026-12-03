'use strict';
// DTB-REVENUE-001. Disabled by default; never log recipient, payload or credentials.
const {timingSafeEqual}=require('node:crypto');
const REF=/^DTB-\d{8}-\d{4,}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL=/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const email=x=>typeof x==='string'&&x.length<=254&&EMAIL.test(x);
function settings(e=process.env){
  const url=String(e.DTB_INTAKE_SUPABASE_URL||'').replace(/\/$/,'');
  const from=String(e.DTB_NOTIFY_FROM||'').trim();
  const to=String(e.DTB_LEAD_NOTIFY_TO||'').trim();
  const key=String(e.DTB_INTAKE_SERVICE_KEY||'');
  // Vercel Cron supplies CRON_SECRET as a Bearer header. Prefer that single secret
  // when configured; the legacy worker secret is only a fallback, never a second valid token.
  const token=String(e.CRON_SECRET||e.DTB_NOTIFY_WORKER_SECRET||'');
  const resendKey=String(e.DTB_RESEND_API_KEY||'');
  const enabled=e.DTB_NOTIFY_ENABLED==='true'&&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)&&!!key&&
    email(from)&&email(to)&&token.length>=32&&!!resendKey;
  return {enabled,url,from,to,key,token,resendKey};
}
function authorised(header,secret){
  if(typeof header!=='string'||typeof secret!=='string'||secret.length<32)return false;
  const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);
  return a.length===b.length&&timingSafeEqual(a,b);
}
async function rpc(cfg,name,payload,fetcher=fetch){
  const r=await fetcher(cfg.url+'/rest/v1/rpc/'+name,{
    method:'POST',signal:AbortSignal.timeout(3500),
    headers:{apikey:cfg.key,...(cfg.key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+cfg.key}),
      'Content-Type':'application/json'},body:JSON.stringify(payload)
  });
  if(!r.ok)throw Error('database_rpc_failed');
  return r.json();
}
function message(job,cfg){
  if(!UUID.test(job.job_id)||!UUID.test(job.lease_token)||!REF.test(job.lead_reference))return null;
  const ref=job.lead_reference;
  if(job.kind==='owner'){
    const source=['contact','tradies','estimate'].includes(job.source_page)?job.source_page:'website';
    const date=new Date(job.received_at);
    return {from:cfg.from,to:[cfg.to],subject:'New DTB enquiry '+ref,text:
      'New enquiry: '+ref+'\nSource: '+source+'\nReceived: '+(Number.isNaN(date.getTime())?'Unavailable':date.toISOString())+
      '\n\nOpen the private staff inbox: https://www.dtbtech.org/dashboard/enquiries\n'};
  }
  if(job.kind==='customer'&&email(job.customer_email)){
    return {from:cfg.from,to:[job.customer_email],subject:'DTB Technologies enquiry received — '+ref,text:
      'Thank you for contacting DTB Technologies. We have received your project enquiry.\n\nReference: '+ref+
      '\nOur team will review the details and contact you about your enquiry. This is a receipt, not a confirmed quote or booking.\n\nDTB Technologies'};
  }
  return null;
}
async function deliver(job,cfg,fetcher=fetch){
  const msg=message(job,cfg);
  if(!msg)return {outcome:'failed',error:'invalid_recipient'};
  try{
    const r=await fetcher('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(3500),
      headers:{Authorization:'Bearer '+cfg.resendKey,'Content-Type':'application/json',
        'Idempotency-Key':'dtb-enquiry/'+job.job_id},body:JSON.stringify(msg)});
    if(r.ok){
      const body=await r.json();
      if(typeof body.id==='string'&&body.id.length>0&&body.id.length<=200)return {outcome:'accepted',providerId:body.id};
      return {outcome:'retry',error:'transport'};
    }
    // A conflict may mean an in-progress request with the same idempotency key.
    if(r.status===408||r.status===409||r.status===429||r.status>=500)return {outcome:'retry',error:'provider_retry'};
    return {outcome:'failed',error:'provider_rejected'};
  }catch{return {outcome:'retry',error:'transport'};}
}
async function drain(cfg,{reference=null,limit=2,fetcher=fetch}={}){
  if(!cfg.enabled)return {enabled:false,claimed:0};
  if(reference!==null&&!REF.test(reference))throw Error('invalid_reference');
  const jobs=await rpc(cfg,'dtb_claim_notifications',{p_reference:reference,p_limit:limit},fetcher);
  if(!Array.isArray(jobs))throw Error('invalid_claim');
  const result={enabled:true,claimed:jobs.length,accepted:0,retry:0,failed:0,unconfirmed:0};
  // Serial delivery avoids exceeding normal provider request-rate limits.
  for(const job of jobs){
    if(!UUID.test(job.job_id)||!UUID.test(job.lease_token)){result.unconfirmed++;continue;}
    const d=await deliver(job,cfg,fetcher);
    try{
      const confirmed=await rpc(cfg,'dtb_finish_notification',{
        p_id:job.job_id,p_lease:job.lease_token,p_outcome:d.outcome,
        p_provider_id:d.providerId||null,p_error:d.error||null
      },fetcher);
      if(confirmed===true)result[d.outcome]++;
      else result.unconfirmed++;
    }catch{result.unconfirmed++;}
  }
  return result;
}
module.exports={settings,authorised,message,deliver,drain};
