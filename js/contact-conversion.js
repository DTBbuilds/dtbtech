/* DTB-CONVERSION-002: event-only dataLayer instrumentation.
   No form values, contact details, references, identifiers, or storage. */
(function(){
'use strict';
function init(){
 const form=document.getElementById('dtb-project-brief-form');
 if(!form)return;
 const track=event=>{window.dataLayer=window.dataLayer||[];window.dataLayer.push({event});};
 let started=false, completed=false, attempted=false;
 form.addEventListener('input',e=>{
   if(started||e.target.id==='dtb-contact-hp')return;
   started=true;track('dtb_contact_form_start');
 });
 const channels=new Set(['whatsapp_au','whatsapp_ke','phone_au','phone_ke','email']);
 document.querySelectorAll('[data-contact-channel]').forEach(el=>{
   const channel=el.getAttribute('data-contact-channel');
   if(channels.has(channel))el.addEventListener('click',()=>track('dtb_contact_click_'+channel));
 });
 for(const [id,channel] of [['dtb-brief-whatsapp','whatsapp'],['dtb-brief-email','email'],['dtb-brief-copy','copy']]){
   document.getElementById(id)?.addEventListener('click',()=>track('dtb_contact_brief_click_'+channel));
 }
 track('dtb_contact_page_view');
 // A local signal only; pagehide events are not guaranteed to reach analytics.
 window.addEventListener('pagehide',()=>{
   const events=window.dataLayer||[];
   completed=events.some(e=>e.event==='dtb_contact_submit_success');
   attempted=events.some(e=>e.event==='dtb_contact_submit_attempt');
   if(started&&!completed)track(attempted?'dtb_contact_exit_after_attempt':'dtb_contact_exit_before_attempt');
 });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
else init();
})();
