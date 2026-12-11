'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const site=path.join(root,'site');
function bytes(rel){return fs.readFileSync(path.join(site,rel))}
function pngSize(rel){
  const b=bytes(rel);assert.deepEqual([...b.subarray(0,8)],[137,80,78,71,13,10,26,10],rel+' PNG signature');
  return [b.readUInt32BE(16),b.readUInt32BE(20)];
}
test('all production icon formats use generated Split T artwork',()=>{
  for(const [file,expected] of [['favicon-16x16.png',16],['favicon-32x32.png',32],
    ['favicon-48x48.png',48],['favicon-96x96.png',96],['apple-touch-icon.png',180],
    ['assets/dtb-logo.png',192],['assets/brand/dtb-mark-192.png',192],
    ['assets/brand/dtb-mark-512.png',512],['assets/brand/dtb-mark-maskable-512.png',512]]){
    assert.deepEqual(pngSize(file),[expected,expected],file+' dimensions');
  }
  const ico=bytes('favicon.ico');
  assert.equal(ico.readUInt16LE(0),0);
  assert.equal(ico.readUInt16LE(2),1);
  assert.equal(ico.readUInt16LE(4),4,'ICO contains 16,32,48,256 sizes');
  assert.match(fs.readFileSync(path.join(site,'favicon.svg'),'utf8'),/DTB Technologies Split T monogram/);
  assert.ok(bytes('assets/dtb-logo.png').equals(bytes('assets/brand/dtb-mark-192.png')),'brand icon must match logo asset');
});
test('app manifest has square Android icons and a padded maskable icon',()=>{
  const json=JSON.parse(bytes('site.webmanifest').toString('utf8'));
  assert.equal(json.name,'DTB Technologies');
  assert.equal(json.start_url,'/');
  assert.equal(json.scope,'/');
  assert.equal(json.display,'standalone');
  for(const icon of json.icons){
    assert.ok(icon.src.startsWith('/assets/brand/dtb-mark-'),icon.src);
    assert.ok(fs.existsSync(path.join(site,icon.src.slice(1))),icon.src);
    assert.match(icon.type,/image\/png/);
  }
  assert.ok(json.icons.some(x=>x.sizes==='192x192'&&x.purpose==='any'));
  assert.ok(json.icons.some(x=>x.sizes==='512x512'&&x.purpose==='any'));
  assert.ok(json.icons.some(x=>x.sizes==='512x512'&&x.purpose==='maskable'));
});
test('every page declares consistent site favicon, iOS icon and manifest',()=>{
  function walk(directory){
    return fs.readdirSync(directory,{withFileTypes:true}).flatMap(x=>{
      const p=path.join(directory,x.name);
      return x.isDirectory()?walk(p):x.isFile()&&p.endsWith('.html')?[p]:[];
    });
  }
  let checked=0;
  for(const file of walk(site)){
    const html=fs.readFileSync(file,'utf8');
    if(!/<head\b[^>]*>/i.test(html))continue;
    assert.equal((html.match(/href="\/favicon.svg"/g)||[]).length,1,file+' favicon');
    assert.equal((html.match(/href="\/favicon-48x48.png"/g)||[]).length,1,file+' Google 48 favicon');
    assert.equal((html.match(/href="\/apple-touch-icon.png"/g)||[]).length,1,file+' iOS app icon');
    assert.equal((html.match(/href="\/site.webmanifest"/g)||[]).length,1,file+' manifest');
    checked++;
  }
  assert.ok(checked>=40,'unexpected public HTML count '+checked);
});
test('navigation, footer and Google search identity share Split T mark',()=>{
  const nav=fs.readFileSync(path.join(site,'components/nav-header.js'),'utf8');
  const footer=fs.readFileSync(path.join(site,'components/site-footer.js'),'utf8');
  const home=fs.readFileSync(path.join(site,'index.html'),'utf8');
  const about=fs.readFileSync(path.join(site,'about.html'),'utf8');
  assert.match(nav,/assets\/brand\/dtb-geometric-preview\.svg/);
  assert.ok(!nav.includes("tracking-tight hidden sm:block"));
  assert.match(nav,/text-sm sm:text-lg tracking-tight">DTB Technologies/);
  assert.match(footer,/assets\/brand\/dtb-geometric-preview\.svg/);
  assert.match(fs.readFileSync(path.join(site,"assets/brand/dtb-geometric-preview.svg"),"utf8"),/DTB Technologies Split T monogram/);
  assert.ok(!nav.includes('assets/dtb-logo.png'));
  assert.ok(!footer.includes('assets/dtb-logo.png'));
  assert.match(home,/https:\/\/www\.dtbtech\.org\/assets\/brand\/dtb-mark-512\.png/);
  assert.match(about,/https:\/\/www\.dtbtech\.org\/assets\/brand\/dtb-mark-512\.png/);
});

test('raster artwork has the verified monogram palette and legacy aliases match',()=>{
  const zlib=require('node:zlib');
  const png=bytes('assets/brand/dtb-mark-512.png');
  const idat=[];for(let off=8;off<png.length;){const len=png.readUInt32BE(off);if(png.toString('ascii',off+4,off+8)==='IDAT')idat.push(png.subarray(off+8,off+8+len));off+=12+len;}
  const data=zlib.inflateSync(Buffer.concat(idat));const rgb=(x,y)=>[...data.subarray(y*(512*3+1)+1+x*3,y*(512*3+1)+1+x*3+3)];
  assert.deepEqual(rgb(20,256),[3,30,59]);
  assert.deepEqual(rgb(60,280),[255,255,255]);
  assert.deepEqual(rgb(120,280),[3,30,59]);
  assert.deepEqual(rgb(235,192),[0,194,217]);
  const paths=file=>bytes(file).toString('utf8').match(/<path [^>]+>/g);
  assert.deepEqual(paths('favicon.svg'),paths('assets/brand/dtb-geometric-preview.svg'));
  for(const suffix of ['192','512','maskable-512'])assert.ok(bytes('assets/brand/spider-'+suffix+'.png').equals(bytes('assets/brand/dtb-mark-'+suffix+'.png')));
  const home=bytes('index.html').toString('utf8');assert.match(home,/href="\/favicon-96x96\.png"/);assert.doesNotMatch(home,/assets\/brand\/spider-/);
});

test('premium shared navigation is accessible and preserves routes at every depth',()=>{
  const vm=require('node:vm');
  const code=bytes('components/nav-header.js').toString('utf8');
  const makeNode=(hidden=false)=>{
    const classes=new Set(hidden?['hidden']:[]);
    const attrs=new Map(),listeners=new Map();
    return {attrs,listeners,focused:0,classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k)},setAttribute(k,v){attrs.set(k,v)},addEventListener(k,v){listeners.set(k,v)},removeEventListener(k,v){if(listeners.get(k)===v)listeners.delete(k)},focus(){this.focused++}};
  };
  function mount(pathname){
    const button=makeNode(),menu=makeNode(true),backdrop=makeNode(true),first=makeNode(),link={};
    menu.querySelector=()=>first;menu.contains=x=>x===link;
    const doc=makeNode(),win=makeNode(),media=makeNode();
    media.matches=false;win.location={pathname};win.matchMedia=()=>media;
    let Nav;
    class Element {
      constructor(){this.events=new Map();}
      querySelector(s){return s.startsWith('button')?button:s==='#mobile-menu'?menu:backdrop;}
      contains(x){return [button,menu,backdrop,first,link].includes(x);}
      addEventListener(k,v){this.events.set(k,v);}
      removeEventListener(k){this.events.delete(k);}
    }
    vm.runInNewContext(code,{HTMLElement:Element,window:win,document:doc,customElements:{define(n,c){Nav=c;}},sessionStorage:{removeItem(){}},localStorage:{removeItem(){}}});
    const nav=new Nav();nav.connectedCallback();
    return {nav,button,menu,backdrop,first,doc,win,media,link};
  }
  const home=mount('/');
  assert.match(home.nav.innerHTML,/href="\/"[^>]*aria-current="page"/);
  assert.match(home.nav.innerHTML,/href="\/services\/hardware-solutions"/);
  assert.match(home.nav.innerHTML,/href="\/services\/it-support"/);
  assert.match(home.nav.innerHTML,/Get a project estimate/);
  assert.match(home.nav.innerHTML,/aria-expanded="false" aria-label="Open navigation menu"/);
  assert.ok(!home.nav.isMenuOpen());
  home.button.listeners.get('click')();
  assert.ok(home.nav.isMenuOpen());assert.equal(home.first.focused,1);assert.equal(home.button.attrs.get('aria-expanded'),'true');
  assert.ok(!home.backdrop.classList.contains('hidden'));
  home.doc.listeners.get('keydown')({key:'Escape',preventDefault(){}});
  assert.ok(!home.nav.isMenuOpen());assert.equal(home.button.focused,1);assert.equal(home.doc.listeners.size,0);
  home.nav.toggleMobileMenu();home.backdrop.listeners.get('click')();
  assert.ok(!home.nav.isMenuOpen());assert.equal(home.button.focused,2);
  home.nav.toggleMobileMenu();home.nav.events.get('focusout')({relatedTarget:{}});
  assert.ok(!home.nav.isMenuOpen());
  home.nav.toggleMobileMenu();home.menu.listeners.get('click')({target:{closest:()=>home.link}});
  assert.ok(!home.nav.isMenuOpen());
  home.nav.toggleMobileMenu();home.media.matches=true;home.media.listeners.get('change')({matches:true});
  assert.ok(!home.nav.isMenuOpen());home.nav.toggleMobileMenu();assert.ok(!home.nav.isMenuOpen());
  home.nav.disconnectedCallback();assert.equal(home.win.listeners.size,0);assert.equal(home.media.listeners.size,0);
  const nested=mount('/services/it-support.html');
  assert.match(nested.nav.innerHTML,/href="\/services\/it-support"[^>]*aria-current="page"/);
  assert.doesNotMatch(nested.nav.innerHTML,/href="\/services"[^>]*aria-current="page"/);
  assert.doesNotMatch(nested.nav.innerHTML,/href="\.\.\//);
  const css=bytes('css/mobile-optimizations.css').toString('utf8');
  assert.doesNotMatch(css,/#mobile-menu::before/);assert.match(css,/prefers-reduced-motion: reduce/);
});
