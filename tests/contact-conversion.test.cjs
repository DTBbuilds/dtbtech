'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const html=read('contact.html');
const script=read('js/enquiry-submit.js');
test('consultation form comes before direct contacts; all existing hooks preserved',()=>{
 assert.ok(html.indexOf('id="project-brief"')<html.indexOf('id="direct-contact-heading"'));
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const id of ['project-service','project-contact-name','project-goal','project-region','project-business','project-budget','project-timeline','dtb-contact-email','dtb-contact-phone','dtb-contact-consent','dtb-contact-hp','dtb-contact-turnstile','dtb-contact-submit','dtb-contact-online-status','dtb-contact-online-fields','dtb-contact-fallback','dtb-brief-email','dtb-brief-whatsapp','dtb-brief-copy','dtb-brief-status'])assert.ok(ids.includes(id),id);
 assert.match(html,/<input[^>]*id="project-contact-name"[^>]*required/);
 assert.match(html,/<fieldset id="dtb-contact-online-fields" hidden disabled/);
 assert.match(html,/<button type="submit" id="dtb-contact-submit" disabled/);
 assert.match(html,/tel:\+61421532027/);
 assert.doesNotMatch(html,/tel:\+61450275013/);
 assert.match(html,/"telephone": "\+61-421-532-027"/);
 assert.match(html,/wa\.me\/61450275013/);
});
function harness({available=true,email='sample@example.invalid',phone='',consent=true,ok=true}={}){
 const elements=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,{id,value:'',checked:false,disabled:true,hidden:true,open:false,handlers:{},addEventListener(k,fn){this.handlers[k]=fn},focus(){},reportValidity(){return true}});return elements.get(id)};
 for(const [id,value] of Object.entries({'project-contact-name':'Synthetic Visitor','project-service':'Business website','project-goal':'Synthetic project description','project-region':'Australia','project-timeline':'Flexible / not sure','dtb-contact-email':email,'dtb-contact-phone':phone}))get(id).value=value;
 get('dtb-contact-consent').checked=consent;
 const requests=[];let challenge;
 const win={dataLayer:[],crypto:{randomUUID:()=> 'test-uuid'},turnstile:{render(_,o){challenge=o;return 1},reset(){}}};
 const document={readyState:'complete',getElementById:get};
 const fetch=async(url,o)=>{if(o.method==='POST'){requests.push(JSON.parse(o.body));return {ok,status:ok?200:503,json:async()=>ok?{ok:true,reference:'DTB-20261203-9999'}:{ok:false}}}return {ok:true,json:async()=>({enabled:available,siteKey:'test'})}};
 vm.runInNewContext(script,{window:win,document,fetch,AbortController,setTimeout,clearTimeout,Date});
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 return {get,win,requests,settle,async submit(){await settle();challenge?.callback('synthetic-token');get('dtb-contact-submit').handlers.click({preventDefault(){}});await settle()}};
}
test('email submission only reports success after confirmed storage, events contain no personal data',async()=>{
 const h=harness();await h.submit();
 assert.equal(h.requests.length,1);assert.equal(h.requests[0].preferredContact,'email');
 assert.equal(h.requests[0].consentGiven,true);assert.equal(h.requests[0].turnstileToken,'synthetic-token');
 assert.match(h.get('dtb-contact-online-status').textContent,/DTB-20261203-9999/);
 assert.deepEqual(Array.from(h.win.dataLayer,e=>e.event),['dtb_contact_online_ready','dtb_contact_submit_attempt','dtb_contact_submit_success']);
 assert.ok(h.win.dataLayer.every(e=>Object.keys(e).join()==='event'));
 await h.submit();assert.equal(h.requests.length,1);
});
test('phone-only enquiry requests a phone reply, not email or WhatsApp',async()=>{
 const h=harness({email:'',phone:'0400000000'});await h.submit();assert.equal(h.requests[0].preferredContact,'phone');
});
test('no consent means no post or success event',async()=>{
 const h=harness({consent:false});await h.submit();assert.equal(h.requests.length,0);assert.match(h.get('dtb-contact-online-status').textContent,/consent/);
});
test('unavailable intake opens fallback and remains disabled',async()=>{
 const h=harness({available:false});await h.settle();assert.equal(h.get('dtb-contact-fallback').open,true);assert.equal(h.get('dtb-contact-submit').disabled,true);assert.equal(h.requests.length,0);
});
test('failed request records error, never a successful enquiry',async()=>{
 const h=harness({ok:false});await h.submit();assert.equal(h.requests.length,1);assert.ok(h.win.dataLayer.some(e=>e.event==='dtb_contact_submit_error'));assert.ok(!h.win.dataLayer.some(e=>e.event==='dtb_contact_submit_success'));
});
test('conversion click and form-start events are local, allowlisted and payload-free',()=>{
 const handlers={}, links=['phone_au','email','untrusted'].map(channel=>({channel,handlers:{},getAttribute(){return channel},addEventListener(k,f){this.handlers[k]=f}}));
 const form={addEventListener(k,f){handlers[k]=f}};
 const window={dataLayer:[],addEventListener(k,f){handlers[k]=f}};
 vm.runInNewContext(read('js/contact-conversion.js'),{window,document:{readyState:'complete',getElementById:id=>id==='dtb-project-brief-form'?form:null,querySelectorAll:()=>links}});
 handlers.input({target:{id:'project-contact-name',value:'private fixture'}});handlers.input({target:{id:'project-goal'}});
 links[0].handlers.click();links[1].handlers.click();assert.equal(links[2].handlers.click,undefined);handlers.pagehide();
 assert.deepEqual(Array.from(window.dataLayer,e=>e.event),['dtb_contact_page_view','dtb_contact_form_start','dtb_contact_click_phone_au','dtb_contact_click_email','dtb_contact_exit_before_attempt']);
 assert.ok(window.dataLayer.every(e=>Object.keys(e).join()==='event'));
});

test('public contact UI uses Australian contact and retains international projects',()=>{
 const body=html.slice(html.indexOf('<body'));
 assert.match(body,/Sydney, Australia · Available worldwide/);
 assert.match(body,/<option value="Other \/ remote">International \/ remote<\/option>/);
 assert.doesNotMatch(body,/<option value="Kenya">|tel:\+254|wa\.me\/254|KES 150/);
 assert.match(body,/tel:\+61421532027/);
 assert.doesNotMatch(read('components/site-footer.js'),/tel:\+254|Kenya/);
 const estimate=read('estimate.html');
 assert.match(estimate,/<option value="Other">International — personalised quote<\/option>/);
 assert.match(read('sitemap.xml'),/locations\/software-development-nairobi/);
 assert.match(read('locations/software-development-nairobi.html'),/tel:\+61421532027/);
});

test('shared footer suppresses redundant promotions but retains navigation and contact links',()=>{
 function render(route,links=[],optOut=false){
  let Footer,removed=false;
  const location=new URL('https://www.dtbtech.org'+route);
  const anchors=links.map(([href,label])=>({textContent:label,getAttribute:name=>name==='href'?href:null}));
  class Element{
   hasAttribute(name){return name==='hide-project-cta'&&optOut}
   querySelector(selector){assert.equal(selector,'[data-footer-project-cta]');return {remove(){removed=true}}}
  }
  vm.runInNewContext(read('components/site-footer.js'),{HTMLElement:Element,URL,window:{location},document:{querySelectorAll(selector){assert.equal(selector,'main a[href]');return anchors}},customElements:{define(name,cls){Footer=cls}}});
  const footer=new Footer();footer.connectedCallback();
  assert.match(footer.innerHTML,/SmartQuote Estimator/);
  assert.match(footer.innerHTML,/tel:\+61421532027/);
  assert.match(footer.innerHTML,/mailto:dtbbuildsoffice@gmail.com/);
  assert.match(footer.innerHTML,/All rights reserved/);
  if(removed)assert.match(footer.innerHTML,/gap-7 lg:gap-8 py-8 sm:py-10/);
  return removed;
 }
 for(const route of ['/projects','/projects.html','/projects/keus-logistics','/projects/jack-of-all-trades.html','/projects/artemis/','/contact','/estimate.html'])assert.equal(render(route),true,route);
 assert.equal(render('/services/websites',[['../contact?service=Business%20website','Start your website']]),true);
 assert.equal(render('/tradies',[['/estimate','Get an estimate']]),true);
 assert.equal(render('/',[],true),true);
 assert.equal(render('/help'),false);
 assert.equal(render('/help',[['https://example.org/contact','External contact']]),false);
 assert.equal(render('/help',[['/contact','']]),false);
});

test('repair links preselect the option and the server stores the same category',async()=>{
 const repairLink='/contact?service=Computer%20repair#project-brief';
 const repairPage=read('services/hardware-solutions.html');
 assert.ok(repairPage.includes(repairLink));
 assert.doesNotMatch(repairPage,/contact\?service=Hosting/);
 assert.ok(read('services.html').includes(repairLink));
 assert.match(html,/<option value="Computer repair">Computer repair<\/option>/);
 const h=harness();
 h.get('project-service').value='Computer repair';
 h.get('project-goal').value='Greystanes; Dell Latitude 5420; no power.';
 await h.submit();
 assert.equal(h.requests.length,1);
 const {_test:{validate}}=require('../api/enquiry');
 const {fields,data}=validate({...h.requests[0],turnstileToken:'test',elapsedMs:2000,idempotencyKey:'00000000-0000-4000-8000-000000000001'});
 assert.deepEqual(fields,{});
 assert.equal(data.service_required,'Computer repair');
 assert.equal(data.project_description,'Greystanes; Dell Latitude 5420; no power.');
});
