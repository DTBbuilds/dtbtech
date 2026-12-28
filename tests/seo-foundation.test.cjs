'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const site=path.join(root,'site');
const config=JSON.parse(fs.readFileSync(path.join(root,'vercel.json'),'utf8'));
test('Vercel serves only the allowlisted output rather than the repository root',()=>{
  assert.equal(config.outputDirectory,'site');
  const required=['index.html','404.html','estimate.html','tradies.html','sitemap.xml',
    'robots.txt','components/nav-header.js','js/smartquote.js','dist/output.css',
    'services/software-development.html','dashboard/enquiries.html',
    'assets/projects/keus-logistics-screen.jpg'];
  for(const file of required)assert.ok(fs.existsSync(path.join(site,file)),file+' absent');
  for(const forbidden of ['api','docs','supabase','lib','src','tests','reports','server.js',
    'vercel.json','package.json','.gitignore']){
    assert.equal(fs.existsSync(path.join(site,forbidden)),false,forbidden+' leaked');
  }
});
test('Vercel 404 fallback and internal noindex routing preserve public endpoints',()=>{
  const routes=config.rewrites;
  assert.deepEqual(routes.slice(-1),[{source:'/:path*',destination:'/api/not-found'}]);
  for(const section of ['/docs/:path*','/supabase/:path*']){
    assert.ok(routes.some(x=>x.source===section&&x.destination==='/api/not-found'));
  }
  for(const section of ['/dashboard','/dashboard/:path*']){
    assert.ok(config.headers.some(h=>h.source===section&&h.headers.some(x=>x.key==='X-Robots-Tag'&&x.value.includes('noindex'))));
  }
  const notFound=require('../api/not-found');
  const headers={};
  const res={statusCode:200,setHeader:(k,v)=>headers[k]=v,end(value){this.body=value}};
  notFound({},res);
  assert.equal(res.statusCode,404);
  assert.match(headers['X-Robots-Tag'],/noindex/);
  assert.match(res.body,/Page not found/);
});
test('sitemap contains canonical www URLs for public, existing, indexable pages',()=>{
  const xml=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
  assert.match(xml,/<urlset\s/);
  assert.ok(xml.includes('<loc>https://www.dtbtech.org/tradies</loc>'));
  assert.ok(xml.includes('<loc>https://www.dtbtech.org/locations/software-development-sydney</loc>'));
  assert.ok(!xml.includes('https://dtbtech.org/'));
  assert.ok(!xml.includes('/dashboard'));
  assert.ok(!xml.includes('/estimate</loc>'),'noindex estimator should not enter sitemap yet');
  const locations=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  assert.equal(new Set(locations).size,locations.length,'duplicate sitemap URL');
  for(const url of locations){
    const pathname=new URL(url).pathname;
    const file=pathname==='/'?'index.html':pathname.slice(1)+'.html';
    assert.ok(fs.existsSync(path.join(site,file)),'sitemap includes missing page '+pathname);
    const html=fs.readFileSync(path.join(site,file),'utf8');
    const canonicalTags=[...html.matchAll(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi)];
    assert.equal(canonicalTags.length,1,pathname+' must declare exactly one canonical');
    const canonical=canonicalTags[0][0].match(/\bhref=["']([^"']+)["']/i)?.[1];
    assert.equal(canonical,url,pathname+' sitemap and canonical differ');
    const robotsTags=[...html.matchAll(/<meta\b[^>]*\bname=["'](?:robots|googlebot)["'][^>]*>/gi)];
    for(const tag of robotsTags){
      const directives=tag[0].match(/\bcontent=["']([^"']+)["']/i)?.[1]||'';
      assert.doesNotMatch(directives,/(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i,pathname+' is in sitemap but excluded from indexing');
    }
  }
});
test('public pages declare consistent canonical host and do not leak apex SEO metadata',()=>{
  function walk(dir){
    return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
      const f=path.join(dir,e.name);
      return e.isDirectory()?walk(f):f.endsWith('.html')?[f]:[];
    });
  }
  for(const file of walk(site)){
    const rel=path.relative(site,file).replaceAll(path.sep,'/');
    if(rel.startsWith('dashboard/')||rel==='dashboard.html'||rel==='404.html')continue;
    const text=fs.readFileSync(file,'utf8');
    assert.ok(!text.includes('https://dtbtech.org/'),'apex URL in '+rel);
    if(rel==='estimate.html'){
      assert.match(text,/<meta name="robots" content="noindex, follow">/);
      continue;
    }
    assert.match(text,/<link rel="canonical" href="https:\/\/www\.dtbtech\.org\//,rel+' missing www canonical');
  }
});

test('every sitemap URL is reachable from homepage via static HTML links',()=>{
  const origin='https://www.dtbtech.org';
  const xml=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
  const routes=new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname));
  const visited=new Set(['/']);
  const queue=['/'];
  const depth=new Map([['/',0]]);
  while(queue.length){
    const route=queue.shift();
    const file=route==='/'?'index.html':route.slice(1)+'.html';
    const html=fs.readFileSync(path.join(site,file),'utf8');
    const body=html.slice(html.indexOf('<body'));
    for(const m of body.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)){
      let u;try{u=new URL(m[1],origin+route)}catch{continue}
      if(u.origin!==origin)continue;
      const target=u.pathname.replace(/\/index\.html$/,'/').replace(/\.html$/,'').replace(/\/$/,'')||'/';
      if(!routes.has(target)||visited.has(target))continue;
      visited.add(target);queue.push(target);depth.set(target,depth.get(route)+1);
    }
  }
  const missing=[...routes].filter(route=>!visited.has(route));
  assert.deepEqual(missing,[],'Sitemap pages lacking a static crawl path');
  for(const route of routes)assert.ok(depth.get(route)<=3,route+' exceeds 3 static clicks');
});

test('Artemis portfolio is discoverable and explicitly research-only',()=>{
 const listing=fs.readFileSync(path.join(site,'projects.html'),'utf8');
 const explorer=fs.readFileSync(path.join(site,'dashboard/welcome.html'),'utf8');
 const artemis=fs.readFileSync(path.join(site,'projects/artemis.html'),'utf8');
 const xml=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
 assert.match(listing,/href="projects\/artemis"/);
 assert.match(explorer,/href="\.\.\/projects\/artemis"/);
 assert.match(listing,/In Development/);
 assert.match(artemis,/Research in Progress/);
 assert.match(artemis,/Not a live trading service, investment product or public release/);
 assert.match(artemis,/source code and detailed research records remain private/);
 assert.match(artemis,/<link rel="canonical" href="https:\/\/www\.dtbtech\.org\/projects\/artemis">/);
 assert.match(xml,/<loc>https:\/\/www\.dtbtech\.org\/projects\/artemis<\/loc>/);
 assert.doesNotMatch(artemis,/github\.com\/DTBbuilds\/Artemis1/i);
});

test('project galleries retain Jack of All Trades and eight unified media panels',()=>{
 for(const page of ['projects.html','dashboard/welcome.html']){
   const html=fs.readFileSync(path.join(site,page),'utf8');
   assert.equal((html.match(/class="portfolio-media aspect-video/g)||[]).length,8);
   assert.match(html,/src="\/assets\/projects\/keus-mark-512\.png"/);
   assert.match(html,/src="\/assets\/projects\/smartduka-mark\.svg"/);
   assert.ok(html.includes('projects/geofix"') && html.includes('/assets/projects/geofix-mark.png'));
   const jat=html.match(/<!-- Jack of All Trades -->\s*<a\b[\s\S]*?<\/a>/)?.[0];
   assert.ok(jat,"original Jack of All Trades card exists");
   assert.match(jat,/<source media="\(min-width: 640px\)" srcset="(?:\.\.\/)?assets\/projects\/jat-wordmark\.png">/);
   assert.match(jat,/<img src="(?:\.\.\/)?assets\/projects\/jat-icon\.png"/);
   assert.match(jat,/w-\[80%\] h-\[68%\] bg-slate-50/);
   assert.match(jat,/Private Beta/);
   assert.doesNotMatch(jat,/portfolio-media/);
   assert.doesNotMatch(html,/<img[^>]+(?:keus-logistics-screen\.jpg|smartduka-screen\.png)/);
 }
 for(const asset of ['keus-mark-512.png','smartduka-mark.svg','jat-wordmark.png','keus-logistics-screen.jpg','smartduka-screen.png']){
   assert.ok(fs.existsSync(path.join(site,'assets/projects',asset)),asset+' missing');
 }
});


test('customer-first services retain all service routes and distinct repair/support search pages',()=>{
 const service=fs.readFileSync(path.join(site,'services.html'),'utf8');
 for(const id of [1,2,3,4,5,6])assert.match(service,new RegExp('id="service-'+id+'"'));
 for(const heading of ['Websites &amp; Online Stores','Mobile &amp; Desktop Apps','Business Software','Computer &amp; Laptop Repairs','IT Support','Internet, Hosting &amp; Security'])assert.ok(service.includes(heading),heading);
 const xml=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
 for(const [url] of xml.matchAll(/https:\/\/www\.dtbtech\.org\/services\/[a-z-]+/g))assert.ok(service.includes('href="'+new URL(url).pathname+'"'),url);
 const repairs=fs.readFileSync(path.join(site,'services/hardware-solutions.html'),'utf8');
 const support=fs.readFileSync(path.join(site,'services/it-support.html'),'utf8');
 assert.match(repairs,/<title>Computer Repairs Sydney/);assert.match(repairs,/>Computer Repairs Sydney<\/h1>/);
 assert.match(support,/<title>IT Support Sydney/);assert.match(support,/>IT Support Sydney<\/h1>/);assert.match(support,/id="support-services"/);
 assert.doesNotMatch(repairs.slice(0,repairs.indexOf('</head>')),/Kenya/);
 const home=fs.readFileSync(path.join(site,'index.html'),'utf8');assert.match(home,/href="\/services\/hardware-solutions"/);assert.match(home,/href="\/services\/it-support"/);
 assert.ok(service.includes('Hosting%2C%20maintenance%20or%20IT%20support'));
});

test('IT support experience answers practical problems and preserves canonical enquiry routes',()=>{
 const support=fs.readFileSync(path.join(site,'services/it-support.html'),'utf8');
 const overview=fs.readFileSync(path.join(site,'services.html'),'utf8');
 const contact=fs.readFileSync(path.join(site,'contact.html'),'utf8');
 assert.equal((support.match(/<h1\b/g)||[]).length,1);
 assert.match(support,/<link rel="canonical" href="https:\/\/www\.dtbtech\.org\/services\/it-support">/);
 assert.doesNotMatch(support,/images\.unsplash\.com|cart-sidebar|checkout-btn|user-scalable=no|maximum-scale=1|h-\[60vh\]/);
 assert.doesNotMatch(support,/Dedicated Support Team|Priority Response|Extended Hours Coverage/);
 assert.match(support,/href="tel:\+61421532027"/);
 assert.match(support,/href="\/contact\?service=Hosting%2C%20maintenance%20or%20IT%20support#project-brief"/);
 assert.match(contact,/<option value="Hosting, maintenance or IT support">/);
 assert.match(contact,/Tell us what you need help with/);
 assert.match(support,/On-site IT support/);assert.match(support,/Remote IT support/);
 assert.match(support,/Sydney region/);assert.match(support,/Australia-wide/);
 assert.match(support,/<site-footer hide-project-cta>/);
 const ids=[...support.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const [,id] of support.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(id),id);
 for(const [,id] of overview.matchAll(/href="\/services\/it-support#([^"]+)"/g))assert.ok(ids.includes(id),id);
 for(let i=1;i<=6;i++)assert.ok(ids.includes('issue-'+i));
 assert.ok(ids.includes('business-it'));assert.ok(ids.includes('pricing-section'));assert.ok(ids.includes('support-services'));
 for(const [,data] of support.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>JSON.parse(data));
 assert.equal((support.match(/<details\b/g)||[]).length,5);
 assert.equal((support.match(/<\/details>/g)||[]).length,5);
});

test('hosting describes independent infrastructure, provider fees, ownership and scoped support',()=>{
 const hosting=fs.readFileSync(path.join(site,'services/hosting-domains.html'),'utf8');
 const cloud=fs.readFileSync(path.join(site,'services/cloud-solutions.html'),'utf8');
 assert.match(hosting,/<link rel="canonical" href="https:\/\/www\.dtbtech\.org\/services\/hosting-domains">/);
 assert.equal((hosting.match(/<h1\b/g)||[]).length,1);
 for(const platform of ['Vercel','Cloudflare','Render','Railway','Amazon Web Services (AWS)','Microsoft Azure','Google Cloud','Supabase','Microsoft 365','Google Workspace'])assert.ok(hosting.includes(platform),platform);
 assert.match(hosting,/DTB does not own or operate the underlying hosting servers/);
 assert.match(hosting,/Provider charges/);assert.match(hosting,/DTB service fees/);assert.match(hosting,/customer-owned accounts/i);
 assert.doesNotMatch(hosting,/our servers|one team, one bill|zero stress|zero downtime|never goes to spam|never lost|restore in minutes|fast SSD hosting|\.co\.ke|Kenya/i);
 assert.match(cloud,/the provider operates the underlying infrastructure/);
 assert.doesNotMatch(cloud,/zero downtime|zero or minimal downtime|ISO, SOC2|Full management included/i);
 assert.match(hosting,/href="\/contact\?service=Hosting%2C%20maintenance%20or%20IT%20support#project-brief"/);
 assert.match(hosting,/<site-footer hide-project-cta>/);
 const ids=[...hosting.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const [,id] of hosting.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(id),id);
 for(const html of [hosting,cloud])for(const [,data] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>JSON.parse(data));
});

test('public company identity includes software development, computer repairs and IT services',()=>{
 const paths=['index.html','about.html','contact.html','services.html','locations/software-development-sydney.html','components/site-footer.js'];
 for(const rel of paths){
  const html=fs.readFileSync(path.join(site,rel),'utf8');
  assert.doesNotMatch(html,/software studio/i,rel);
  for(const [,data] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>JSON.parse(data),rel);
 }
 const home=fs.readFileSync(path.join(site,'index.html'),'utf8');
 assert.match(home,/<title>Software Development &amp; IT Services Sydney/);
 assert.match(home,/computer repairs, IT support and cloud setup/i);
 const org=[...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1])).find(x=>x['@type']==='Organization');
 assert.equal(org['@id'],'https://www.dtbtech.org/#organization');
 assert.ok(org.hasOfferCatalog.itemListElement.some(x=>x.itemOffered.url.endsWith('/hardware-solutions')));
 assert.ok(org.hasOfferCatalog.itemListElement.some(x=>x.itemOffered.url.endsWith('/it-support')));
 assert.ok(org.hasOfferCatalog.itemListElement.some(x=>x.itemOffered.url.endsWith('/desktop-apps')));
 assert.equal(org.contactPoint[0].telephone,'+61-421-532-027');
 const about=fs.readFileSync(path.join(site,'about.html'),'utf8');
 assert.doesNotMatch(about,/"streetAddress"/);
});

test('brand aliases share one canonical WebSite identity',()=>{
 const home=fs.readFileSync(path.join(site,'index.html'),'utf8');
 const nodes=[...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
 const body=home.split(/<body[^>]*>/i)[1].replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ');
 assert.match(body,/\bDTBTech\b/);
 assert.match(body,/\bDTB Technologies\b/);
 const websites=nodes.filter(x=>x['@type']==='WebSite');
 assert.equal(websites.length,1);
 for(const node of [websites[0],nodes.find(x=>x['@type']==='Organization')]){
  assert.equal(node.name,'DTB Technologies');
  assert.equal(node.url,'https://www.dtbtech.org/');
  assert.deepEqual(node.alternateName,['DTB Tech','DTBTech','dtbtech.org']);
 }
 assert.match(home,/property="og:site_name" content="DTB Technologies"/);
 const sitemap=fs.readFileSync(path.join(site,'sitemap.xml'),'utf8');
 const homeDate=sitemap.match(/<loc>https:\/\/www\.dtbtech\.org\/<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1];
 assert.ok(homeDate,'homepage needs a lastmod date');
 assert.equal(new Date(homeDate).toISOString().slice(0,10),homeDate);
});

test('contact metadata is quoted and company descriptions are distinct',()=>{
 const descriptions=['index','about','contact'].map(page=>{
  const html=fs.readFileSync(path.join(site,page+'.html'),'utf8');
  const description=html.match(/<meta name="description" content="([^"<>]+)">/);
  assert.ok(description,page);
  if(page==='contact'){
   for(const tag of ['title','description','og:title','og:description','twitter:title','twitter:description']){
    assert.ok(html.split('\n').some(line=>line.includes('"'+tag+'" content="') && /content="[^"<>]+">$/.test(line.trim())),tag);
   }
  }
  return description[1];
 });
 assert.equal(new Set(descriptions).size,3);
});

test('Sydney on-site services and worldwide software use consistent targeting',()=>{
 const read=n=>fs.readFileSync(path.join(site,'services',n+'.html'),'utf8');
 for(const file of fs.readdirSync(path.join(site,'services')).filter(x=>x.endsWith('.html'))){
  const head=read(file.slice(0,-5)).split('</head>')[0];
  assert.doesNotMatch(head,/\b(Kenya|Nairobi)\b/i,file);
  for(const m of head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))JSON.parse(m[1]);
 }
 for(const name of ['network-solutions','network-infrastructure','wifi-starlink','data-recovery','hardware-solutions','it-support']){
  assert.match(read(name),/<title>[^<]*Sydney/);
  assert.match(read(name).split('<main')[1],/Sydney/);
 }
 for(const name of ['desktop-apps','e-commerce','websites','mobile-apps','web-app-dev'])assert.match(read(name),/Worldwide/);
 for(const [from,to] of [['websites','website-repairs'],['data-recovery','hardware-solutions'],['wifi-starlink','it-support'],['network-solutions','network-infrastructure']])assert.ok(read(from).includes('href="/services/'+to+'"'));
});

test('public service calls use the office phone and project examples link to real pages',()=>{
 const read=n=>fs.readFileSync(path.join(site,n+'.html'),'utf8');
 for(const file of fs.readdirSync(path.join(site,'services')).filter(x=>x.endsWith('.html'))){
  for(const [,phone] of read('services/'+file.slice(0,-5)).matchAll(/href="tel:([^"]+)"/g))assert.equal(phone,'+61421532027',file);
 }
 for(const [service,project] of [['software-development','smartduka'],['websites','keus-logistics']]){
  assert.ok(read('services/'+service).includes('href="/projects/'+project+'"'));
  assert.ok(read('projects/'+project).includes('<h1'));
 }
 assert.ok(read('services/website-repairs').includes('id="enquiry-check"'));
});

test('cybersecurity offers scoped reviews with valid enquiry routes and no checkout',()=>{
 const html=fs.readFileSync(path.join(site,'services/cybersecurity.html'),'utf8');
 assert.doesNotMatch(html,/cart-sidebar|checkout-btn|pricing-section|user-scalable=no|onclick=/);
 assert.equal((html.match(/<h1>/g)||[]).length,1);
 const topics=new Set();
 for(const [,href] of html.matchAll(/href="(\/contact\?[^"]+)"/g)){
  const url=new URL(href.replaceAll('&amp;','&'),'https://www.dtbtech.org');
  assert.equal(url.searchParams.get('service'),'Hosting, maintenance or IT support');
  assert.equal(url.hash,'#project-brief');
  topics.add(url.searchParams.get('security'));
 }
 assert.deepEqual(topics,new Set(['review','access','devices','backup']));
 assert.ok(fs.existsSync(path.join(site,'css/security-service.css')));
 assert.match(html,/href="#review-options"/);
 assert.match(html,/id="review-options"/);
 assert.match(html,/href="tel:\+61421532027"/);
});

test('Geofix case study offers the live website and both enquiry routes',()=>{
 const page=fs.readFileSync(path.join(site,'projects/geofix.html'),'utf8');
 for(const end of ['', '#enquire', 'materials-supply.html#request'])assert.ok(page.includes('href="https://www.geofixltd.com/'+end+'"'));
 assert.ok(fs.existsSync(path.join(site,'assets/projects/geofix-mark.png')));
});
