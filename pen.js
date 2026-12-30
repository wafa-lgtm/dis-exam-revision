/* Pen: draw on any page. One file, no dependency. The same file is used on every revision site.
   <script src="pen.js" data-site="dss" data-routes="hash" data-home="home" data-z="8" defer></script>
   data-site    name used to keep the drawings of this site apart from the others
   data-routes  "hash" when #something is a page of its own; leave it out when # only jumps inside the page
   data-home    the page shown when there is no #
   data-hosts   css selector of boxes that scroll by themselves (windows); leave it out for normal pages
   data-z       height of the ink, just under the sticky header; data-bottom: space kept free at the bottom, in px */
(()=>{
if(window.__pen)return;window.__pen=1;
const me=document.currentScript,opt=me?me.dataset:{},root=document.documentElement,NS='http://www.w3.org/2000/svg';
const FR={Draw:'Dessiner',Pen:'Stylo',Eraser:'Gomme',Undo:'Annuler',Sheet:'Feuille',Clear:'Effacer',Close:'Fermer',page:'Effacer cette page',all:'Effacer toutes les pages',sure:'Sûr ? Appuyez encore',thin:'Fin',mid:'Moyen',thick:'Épais',touch:'Deux doigts pour faire défiler',done:'Effacé. Annuler pour revenir.',full:'Mémoire pleine : effacez des pages.',black:'Noir',white:'Blanc',blue:'Bleu',red:'Rouge',green:'Vert',orange:'Orange',purple:'Violet',tools:'Outils de dessin'};
const EN={page:'Clear this page',all:'Clear all pages',sure:'Sure? Press again',thin:'Thin',mid:'Medium',thick:'Thick',touch:'Two fingers move the page',done:'Cleared. Undo brings it back.',full:'Storage is full. Clear some pages.',tools:'Drawing tools'};
const T=k=>(root.lang||'').startsWith('fr')?FR[k]||k:EN[k]||k[0].toUpperCase()+k.slice(1);
const COLORS=[['black','#15151c'],['white','#ffffff'],['blue','#1f6bff'],['red','#e5242b'],['green','#0a9a52'],['orange','#ff8a00'],['purple','#9b3df0']],SIZES=[['thin',2.5],['mid',5],['thick',11]];
const PRE='ink|'+(opt.site||location.pathname.split('/')[1]||'site')+'|';
let mode='pen',color='#e5242b',size=2.5,on=false,sheetOn=false,hist=[],penSeen=false;
try{const p=JSON.parse(localStorage.getItem('ink-tool')||'{}');color=p.c||color;size=p.s||size}catch(e){}

/* ---------- where the ink lives ---------- */
const file=()=>{const f=location.pathname.split('/').pop();return/\.html?$/.test(f)&&f!=='index.html'?f:''};
const page=()=>PRE+file()+(opt.routes==='hash'?'#'+(decodeURIComponent(location.hash.slice(1))||opt.home||''):'');
const mem={};
const load=k=>{if(!mem[k]){let a=[];try{a=JSON.parse(localStorage.getItem(k)||'[]').map(([c,w,s])=>{let x=0,y=0;const n=s.split(' ').map(Number),p=[];for(let i=0;i<n.length;i+=2)p.push([x+=n[i],y+=n[i+1]]);return{c,w,p}})}catch(e){}mem[k]=a}return mem[k]};
const store=k=>{const a=mem[k];try{if(!a.length)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(a.map(({c,w,p})=>{let x=0,y=0;return[c,w,p.map(q=>{const X=Math.round(q[0]),Y=Math.round(q[1]),s=(X-x)+' '+(Y-y);x=X;y=Y;return s}).join(' ')]})))}catch(e){say(T('full'))}};
const keys=()=>{const s=new Set(Object.keys(mem).filter(k=>k.startsWith(PRE)&&mem[k].length));try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(PRE))s.add(k)}}catch(e){}return[...s]};
const pages=()=>new Set(keys().map(k=>k.replace(/\|sheet$/,''))).size;

/* a surface is the whole page, a window that scrolls, or the blank sheet */
const surfaces=new Map();
const DOC={el:root,doc:1};
const sheet=document.createElement('div');sheet.hidden=true;
const hostKey=el=>{const w=el.closest('.win'),t=w&&w.querySelector('h2'),h=el.querySelector('h1,h2,h3');return page()+'@'+(el.id||(t?t.textContent.trim():''))+'/'+(el.id?'':(h?h.textContent.trim().slice(0,60):''))};
const keyOf=s=>s.el===sheet?page()+'|sheet':s.doc?page():hostKey(s.el);
const half=s=>(s.doc?root.clientWidth:s.el.clientWidth)/2;
function layer(s){if(!s.svg){s.svg=document.createElementNS(NS,'svg');s.svg.setAttribute('aria-hidden','true');s.svg.dataset.ink='1';s.svg.style.cssText=`position:absolute!important;top:0;width:1px!important;height:1px!important;overflow:visible!important;pointer-events:none!important;margin:0;max-width:none!important;z-index:${s.el===sheet?1:s.doc?opt.z||8:5}`}
 if(!s.svg.isConnected){if(!s.doc&&s.el!==sheet&&getComputedStyle(s.el).position==='static')s.el.style.position='relative';(s.el===sheet?sheet.firstChild:s.el).append(s.svg)}s.svg.style.left=half(s)+'px';return s.svg}
const path=p=>{if(p.length<3)return`M${p[0]}L${p[p.length-1][0]+.1} ${p[p.length-1][1]}`;let d='M'+p[0];for(let i=1;i<p.length-1;i++)d+=`Q${p[i]} ${(p[i][0]+p[i+1][0])/2} ${(p[i][1]+p[i+1][1])/2}`;return d+'L'+p[p.length-1]};
const line=(c,w)=>{const e=document.createElementNS(NS,'path');e.style.cssText=`fill:none!important;stroke:${c}!important;stroke-width:${w}px!important;stroke-linecap:round;stroke-linejoin:round;opacity:1`;return e};
function paint(s){s.key=keyOf(s);const v=layer(s);v.replaceChildren(...load(s.key).map(k=>{const e=line(k.c,k.w);e.setAttribute('d',path(k.p));return e}))}
function sync(force){const want=opt.hosts?[...document.querySelectorAll(opt.hosts)]:[root];
 for(const[el,s]of surfaces)if(el!==sheet&&!want.includes(el)){s.svg&&s.svg.remove();surfaces.delete(el)}
 want.forEach(el=>surfaces.has(el)||surfaces.set(el,el===root?DOC:{el}));if(!surfaces.has(sheet))surfaces.set(sheet,{el:sheet});
 for(const s of surfaces.values()){if(s.el===sheet&&!sheetOn)continue;if(force||s.key!==keyOf(s)||!s.svg||!s.svg.isConnected)paint(s);else s.svg.style.left=half(s)+'px'}}

/* ---------- the toolbar, kept apart from the style of the site ---------- */
const ui=document.createElement('div');ui.id='pen-ui';ui.style.cssText='position:static';const sh=ui.attachShadow({mode:'open'}),B=+(opt.bottom||0);
const I={pen:'<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.500 19zM14 6.500l3.500 3.500"/>',eraser:'<path d="M8.500 19.500L3.500 14.500 13 5l7 7-7.500 7.500zM9 9l7 7M8.500 19.500H21"/>',undo:'<path d="M8 5L4 9l4 4M4 9h10a5.500 5.500 0 010 11H9"/>',sheet:'<path d="M5 3h14v18H5zM8.500 8h7M8.500 12h7M8.500 16h4"/>',clear:'<path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13M10 11v5M14 11v5"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>'};
const ic=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
sh.innerHTML=`<style>:host{all:initial}*{box-sizing:border-box}button{font:600 14px system-ui,sans-serif;color:#fff;background:none;border:0;border-radius:11px;min-width:44px;height:44px;padding:0 9px;display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;flex:none;touch-action:manipulation}button:hover{background:#ffffff1f}button[aria-pressed=true]{background:#fff;color:#17171f}:focus-visible{outline:3px solid #ffb400;outline-offset:1px}svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
[hidden]{display:none!important}.fab{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(${16+B}px + env(safe-area-inset-bottom));z-index:2147483002;width:56px;height:56px;border-radius:50%;background:#17171f;border:2px solid #fff;box-shadow:0 4px 16px #0006}.fab:hover{background:#34343f}
.pad{position:fixed;inset:0;z-index:2147483000;touch-action:none;cursor:crosshair;-webkit-user-select:none;user-select:none}.pad.er{cursor:none}.ring{position:fixed;z-index:2147483001;border:2px solid #15151c;box-shadow:0 0 0 2px #fff;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%)}
.bar{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(${12+B}px + env(safe-area-inset-bottom));z-index:2147483002;background:#17171f;border:1px solid #ffffff40;border-radius:18px;padding:6px;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:3px;width:max-content;max-width:calc(100vw - 16px);box-shadow:0 6px 24px #0007}.g{display:flex;gap:2px;align-items:center}.g+.g{border-left:1px solid #ffffff33;padding-left:4px;margin-left:2px}
.c{min-width:38px;width:38px;padding:0}.c i{width:24px;height:24px;border-radius:50%;border:2px solid #ffffff80}.c[aria-pressed=true]{background:none}.c[aria-pressed=true] i{outline:3px solid #fff;outline-offset:2px}.w{min-width:38px;padding:0}.w i{border-radius:50%;background:currentColor}
.menu{position:absolute;right:6px;bottom:calc(100% + 8px);background:#17171f;border:1px solid #ffffff40;border-radius:14px;padding:6px;display:grid}.menu button{justify-content:flex-start;padding:0 16px}.msg{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(100% + 8px);background:#17171f;color:#fff;font:600 14px system-ui,sans-serif;border-radius:12px;padding:10px 16px;margin:0;width:max-content;max-width:calc(100vw - 24px)}
@media(max-width:900px){.t span{display:none}}@media(max-width:640px){.g+.g{border:0;margin:0;padding:0}.c,.w{width:36px;min-width:36px}.bar{padding:5px 3px}}@media print{*{display:none!important}}</style>
<button class="fab" type="button">${ic('pen')}</button><div class="pad" hidden></div><div class="ring" hidden></div>
<div class="bar" role="toolbar" hidden><div class="g t"><button type="button" data-m="pen">${ic('pen')}<span></span></button><button type="button" data-m="eraser">${ic('eraser')}<span></span></button></div><div class="g">${COLORS.map(([n,c])=>`<button type="button" class="c" data-c="${c}" data-n="${n}"><i style="background:${c}"></i></button>`).join('')}</div><div class="g">${SIZES.map(([n,s])=>`<button type="button" class="w" data-s="${s}" data-n="${n}"><i style="width:${s+4}px;height:${s+4}px"></i></button>`).join('')}</div><div class="g t"><button type="button" data-a="undo">${ic('undo')}<span></span></button><button type="button" data-a="sheet">${ic('sheet')}<span></span></button><button type="button" data-a="clear" aria-expanded="false">${ic('clear')}<span></span></button><button type="button" data-a="close">${ic('close')}<span></span></button></div><div class="menu" hidden><button type="button" data-x="page"></button><button type="button" data-x="all"></button></div><p class="msg" role="status" hidden></p></div>`;
const q=s=>sh.querySelector(s),Q=s=>[...sh.querySelectorAll(s)],pad=q('.pad'),ring=q('.ring'),menu=q('.menu');
sheet.id='pen-sheet';sheet.style.cssText='position:fixed;inset:0;z-index:2147482990;overflow:auto;background:#fff';sheet.innerHTML='<div style="position:relative;height:300vh;background:repeating-linear-gradient(#0000 0 31px,#cfe0f5 31px 32px),repeating-linear-gradient(90deg,#0000 0 31px,#e3ecf8 31px 32px)"></div>';
let mt;function say(t){const m=q('.msg');m.textContent=t;m.hidden=false;clearTimeout(mt);mt=setTimeout(()=>m.hidden=true,2800)}
function tools(){Q('[data-m]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===mode));Q('[data-c]').forEach(b=>b.setAttribute('aria-pressed',mode==='pen'&&b.dataset.c===color));Q('[data-s]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===size));q('[data-a=sheet]').setAttribute('aria-pressed',sheetOn);pad.classList.toggle('er',mode==='eraser');ring.hidden=true;try{localStorage.setItem('ink-tool',JSON.stringify({c:color,s:size}))}catch(e){}}
function words(){const n=(b,t)=>{b.setAttribute('aria-label',t);b.title=t;const s=b.querySelector('span');if(s)s.textContent=t};n(q('.fab'),T('Draw'));q('.bar').setAttribute('aria-label',T('tools'));Q('[data-m]').forEach(b=>n(b,T(b.dataset.m==='pen'?'Pen':'Eraser')));Q('[data-a]').forEach(b=>n(b,T(b.dataset.a[0].toUpperCase()+b.dataset.a.slice(1))));Q('[data-n]').forEach(b=>n(b,T(b.dataset.n)))}
function shut(){menu.hidden=true;q('[data-a=clear]').setAttribute('aria-expanded',false);Q('[data-x]').forEach(b=>delete b.dataset.sure)}
function names(){q('[data-x=page]').textContent=T('page');q('[data-x=all]').textContent=T('all')+` (${pages()})`}
function toggle(v){on=v;words();tools();shut();q('.fab').hidden=on;q('.bar').hidden=pad.hidden=!on;if(!on&&sheetOn)paper(false);sync();if(on){(mode==='pen'?q('[data-m=pen]'):q('[data-m=eraser]')).focus({preventScroll:true});if(matchMedia('(pointer:coarse)').matches)say(T('touch'))}else q('.fab').focus({preventScroll:true})}
function paper(v){sheetOn=v;sheet.hidden=!v;sheet.style.display=v?'block':'none';if(v)sync(true);tools()}

/* ---------- drawing ---------- */
const surfaceAt=(x,y)=>{if(sheetOn)return surfaces.get(sheet);if(!opt.hosts)return DOC;const e=document.elementsFromPoint(x,y).find(n=>n!==ui&&!n.dataset.ink&&!ui.contains(n));const h=e&&e.closest(opt.hosts);return h&&surfaces.get(h)};
const at=(s,e)=>{if(s.doc)return[e.clientX+scrollX-half(s),e.clientY+scrollY];const r=s.el.getBoundingClientRect();return[e.clientX-r.left-s.el.clientLeft+s.el.scrollLeft-half(s),e.clientY-r.top-s.el.clientTop+s.el.scrollTop]};
const snap=ks=>{hist.push(ks.map(k=>[k,[...load(k)]]));if(hist.length>60)hist.shift()};
const pull=(s,dx,dy)=>s&&!s.doc?s.el.scrollBy(dx,dy):window.scrollBy(dx,dy);
const ER=()=>size*2+7;
function rub(s,a){const r=ER(),L=load(s.key);let hit=false;const out=[];for(const k of L){const lim=(r+k.w/2)**2;let run=[],cut=false;for(const p of k.p){if((p[0]-a[0])**2+(p[1]-a[1])**2<=lim){cut=true;if(run.length)out.push({...k,p:run});run=[]}else run.push(p)}if(!cut)out.push(k);else{hit=true;if(run.length)out.push({...k,p:run})}}if(hit){mem[s.key]=out.filter(k=>k.p.length>1||L.includes(k));paint(s)}return hit}
const dense=(a,b)=>{const d=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(d/5)),o=[];for(let i=1;i<=n;i++)o.push([a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);return o};
let cur=null;const fing=new Map();let pan=null;
const drop=()=>{if(!cur)return;if(cur.el)cur.el.remove();if(cur.rub&&cur.did){mem[cur.s.key]=hist.pop()[0][1];paint(cur.s)}else if(cur.rub)hist.pop();cur=null};
pad.addEventListener('pointerdown',e=>{e.preventDefault();shut();if(e.pointerType==='pen')penSeen=true;
 if(e.pointerType==='touch'){fing.set(e.pointerId,[e.clientX,e.clientY]);if(fing.size>1||penSeen){drop();pan=pan||{s:surfaceAt(e.clientX,e.clientY)};return}}else if(e.button&&e.button!==0)return;
 const s=surfaceAt(e.clientX,e.clientY);if(!s)return;try{pad.setPointerCapture(e.pointerId)}catch(x){}if(s.key!==keyOf(s))paint(s);const p=at(s,e);
 if(mode==='eraser'||e.buttons===32){snap([s.key]);cur={id:e.pointerId,s,rub:1,last:p,did:rub(s,p)}}else{const el=line(color,size);layer(s).append(el);cur={id:e.pointerId,s,p:[p],el,c:color,w:size};el.setAttribute('d',path(cur.p))}});
pad.addEventListener('pointermove',e=>{if(mode==='eraser'&&e.pointerType!=='touch'||cur&&cur.rub){ring.hidden=false;ring.style.cssText=`left:${e.clientX}px;top:${e.clientY}px;width:${ER()*2}px;height:${ER()*2}px`}
 if(fing.has(e.pointerId)){const o=fing.get(e.pointerId);fing.set(e.pointerId,[e.clientX,e.clientY]);if(pan){pull(pan.s,(o[0]-e.clientX)/fing.size,(o[1]-e.clientY)/fing.size);return}}
 if(!cur||cur.id!==e.pointerId)return;for(const v of(e.getCoalescedEvents&&e.getCoalescedEvents().length?e.getCoalescedEvents():[e])){const p=at(cur.s,v);if(cur.rub){for(const a of dense(cur.last,p))cur.did=rub(cur.s,a)||cur.did;cur.last=p}else{const l=cur.p[cur.p.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])>=1.5)cur.p.push(...dense(l,p))}}
 if(cur.el)cur.el.setAttribute('d',path(cur.p))});
const up=e=>{fing.delete(e.pointerId);if(!fing.size)pan=null;if(e.pointerType==='touch')ring.hidden=true;if(!cur||cur.id!==e.pointerId)return;const c=cur;if(e.type==='pointercancel'){drop();return}cur=null;const k=c.s.key;if(c.rub){if(!c.did)hist.pop();else store(k)}else{snap([k]);mem[k]=[...load(k),{c:c.c,w:c.w,p:c.p}];store(k)}};
pad.addEventListener('pointerup',up);pad.addEventListener('pointercancel',up);pad.addEventListener('pointerleave',()=>ring.hidden=true);pad.addEventListener('contextmenu',e=>e.preventDefault());
pad.addEventListener('wheel',e=>{const s=surfaceAt(e.clientX,e.clientY);if(e.ctrlKey||!s||s.doc)return;e.preventDefault();s.el.scrollBy(e.deltaX,e.deltaY*(e.deltaMode?30:1))},{passive:false});
function undo(){const h=hist.pop();if(!h)return;h.forEach(([k,a])=>{mem[k]=a;store(k)});sync(true)}
function wipe(ks){ks=ks.filter(k=>load(k).length);if(ks.length){snap(ks);ks.forEach(k=>{mem[k]=[];store(k)})}sync(true);shut();say(T('done'))}

/* ---------- buttons ---------- */
q('.fab').onclick=()=>toggle(true);
q('.bar').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.m){mode=d.m;tools()}else if(d.c){color=d.c;mode='pen';tools()}else if(d.s){size=+d.s;tools()}
 else if(d.a==='undo')undo();else if(d.a==='sheet')paper(!sheetOn);else if(d.a==='close')toggle(false);else if(d.a==='clear'){if(menu.hidden){names();q('.msg').hidden=true;menu.hidden=false;b.setAttribute('aria-expanded',true)}else shut();return}
 else if(d.x){if(d.x==='all'&&!d.sure){d.sure=1;b.textContent=T('sure');return}if(d.x==='all')wipe(keys());else{const vis=[...surfaces.values()].filter(s=>sheetOn?s.el===sheet:s.el!==sheet);wipe(vis.map(s=>s.key||keyOf(s)))}return}
 if(!d.x&&d.a!=='clear')shut()});
addEventListener('keydown',e=>{if(!on)return;if(e.key==='Escape'){if(!menu.hidden)shut();else toggle(false)}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!/^(INPUT|TEXTAREA)$/.test((document.activeElement||{}).tagName)){e.preventDefault();undo()}});
root.append(sheet,ui);paper(false);words();sync();
let t;const later=()=>{clearTimeout(t);t=setTimeout(sync,60)};
addEventListener('hashchange',()=>{drop();later()});addEventListener('popstate',later);addEventListener('resize',later);addEventListener('load',later);
addEventListener('storage',e=>{if(e.key&&e.key.startsWith(PRE)){delete mem[e.key];sync(true)}});
if(opt.hosts)new MutationObserver(l=>{if(!cur&&l.some(m=>[...m.addedNodes,...m.removedNodes].some(n=>!(n.dataset&&n.dataset.ink))))later()}).observe(document.body,{childList:true,subtree:true});
})();
