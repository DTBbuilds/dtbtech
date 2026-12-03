'use strict';
const {settings,authorised,drain}=require('../lib/enquiry-notifications');
module.exports=async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false});}
  const cfg=settings();
  if(!authorised(req.headers.authorization,cfg.token))return res.status(401).json({ok:false});
  if(!cfg.enabled)return res.status(503).json({ok:false,error:'not_configured'});
  try{
    const result=await drain(cfg,{limit:2});
    return res.status(result.unconfirmed?503:200).json({ok:!result.unconfirmed,...result});
  }catch{return res.status(503).json({ok:false,error:'worker_unavailable'});}
};
