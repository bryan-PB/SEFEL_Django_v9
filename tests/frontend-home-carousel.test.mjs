import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
function fixture(reduced=false){
 const timers=new Map(),opened=[],messages=[];let counter=0;
 const make=(opts={})=>({hidden:false,style:{},attrs:{},events:{},dataset:{},textContent:'',setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){this.events[k]=fn},...opts});
 const slides=[make(),make(),make()].map(s=>{const fields=new Map();s.querySelector=key=>{if(!fields.has(key))fields.set(key,make());return fields.get(key)};return s;}),dots=slides.map(()=>make()),ctas=['estructuras','fabricacion','obra_civil'].map(x=>make({dataset:{homeService:x}}));
 const root=make({querySelectorAll:s=>s==='.home-slide'?slides:s==='[data-home-slide]'?dots:ctas,contains:()=>false});
 const elements={'home-carousel':root,'home-carousel-empty':make(),'home-carousel-stage':make(),'home-carousel-play':make(),'home-carousel-progress':make(),'home-carousel-prev':make(),'home-carousel-next':make(),'req-service':make({options:ctas.map(c=>({value:c.dataset.homeService})),value:''})};
 const doc=make(),motion=make({matches:reduced}),win=make({matchMedia:()=>motion});
 const context={refreshHomeCarouselServices:null,currentView:'inicio',document:doc,window:win,$:id=>elements[id],showView:n=>{opened.push(n);context.currentView=n;},message:m=>messages.push(m),setTimeout:(fn,delay)=>{assert.equal(delay,12000);timers.set(++counter,fn);return counter},clearTimeout:id=>timers.delete(id)};
 const start=app.indexOf(' function initHomeCarousel('),end=app.indexOf(' function setSefelTheme(',start);
 const sync=runInNewContext(app.slice(start,end)+';initHomeCarousel()',context);
 const active=()=>slides.findIndex(s=>!s.hidden);
 const tick=()=>{assert.equal(timers.size,1);const [id,fn]=[...timers.entries()][0];timers.delete(id);fn();};
 return {timers,opened,messages,slides,dots,ctas,root,elements,context,doc,win,motion,sync,active,tick};
}
test('tres diapositivas, avance automático cada 12 segundos y ciclo manual',()=>{
 const f=fixture();assert.equal(f.active(),0);f.tick();assert.equal(f.active(),1);f.tick();assert.equal(f.active(),2);f.tick();assert.equal(f.active(),0);
 f.elements['home-carousel-prev'].events.click();assert.equal(f.active(),2);f.dots[1].events.click();assert.equal(f.active(),1);assert.equal(f.dots[1].attrs['aria-pressed'],'true');assert.equal(f.timers.size,1);
});
test('pausa, foco, mouse, pestaña oculta, salida y movimiento reducido',()=>{
 const f=fixture();f.elements['home-carousel-play'].events.click();assert.equal(f.timers.size,0);f.elements['home-carousel-play'].events.click();assert.equal(f.timers.size,1);
 f.root.events.focusin();assert.equal(f.timers.size,0);f.root.events.focusout({relatedTarget:null});assert.equal(f.timers.size,1);
 f.root.events.pointerenter({pointerType:'mouse'});assert.equal(f.timers.size,0);f.root.events.pointerleave();assert.equal(f.timers.size,1);
 f.doc.hidden=true;f.doc.events.visibilitychange();assert.equal(f.timers.size,0);f.doc.hidden=false;f.doc.events.visibilitychange();assert.equal(f.timers.size,1);
 f.context.currentView='cotizar';f.sync();assert.equal(f.timers.size,0);f.context.currentView='inicio';f.sync();assert.equal(f.timers.size,1);
 f.win.events.pagehide();assert.equal(f.timers.size,0);f.win.events.pageshow();assert.equal(f.timers.size,1);
 assert.equal(fixture(true).timers.size,0);
});
test('CTA selecciona el servicio correcto y evita servicios desactivados',()=>{
 const f=fixture();f.ctas[1].events.click();assert.equal(f.elements['req-service'].value,'fabricacion');assert.deepEqual(f.opened,['cotizar']);
 f.elements['req-service'].options=[];f.ctas[2].events.click();assert.equal(f.opened.at(-1),'servicios');assert.equal(f.messages.length,1);
});
test('portada estática y Django idénticas, resto de secciones conservadas',()=>{
 const htmls=['frontend_estatico/index.html','core/templates/core/index.html'].map(read);
 const home=htmls.map(h=>h.slice(h.indexOf('id="view-inicio"'),h.indexOf('id="view-nosotros"')));
 assert.equal(home[0],home[1]);for(const h of htmls){assert.equal((h.match(/class="home-slide"/g)||[]).length,3);assert.match(h,/id="home-about-title"/);assert.match(h,/id="home-projects"/);assert.doesNotMatch(h,/<div class="hero">/);}
 assert.equal(app,read('static/sefel/js/app.js'));assert.equal(read('frontend_estatico/styles.css'),read('static/sefel/css/styles.css'));
});

test('El catálogo actualiza textos y omite servicios retirados',()=>{
 const f=fixture(),refresh=f.context.refreshHomeCarouselServices;
 refresh([{id:'fabricacion',nombre:'Fabricación industrial',descripcion:'Descripción actualizada'},{id:'obra_civil',nombre:'Obras civiles',descripcion:'Construcción y reparaciones'}]);
 assert.equal(f.active(),1);assert.equal(f.dots[0].hidden,true);assert.equal(f.slides[1].querySelector('.home-slide-service').textContent,'Fabricación industrial');f.tick();assert.equal(f.active(),2);f.tick();assert.equal(f.active(),1);
 refresh([{id:'obra_civil',nombre:'Obras civiles',descripcion:'Construcción y reparaciones'}]);assert.equal(f.active(),2);assert.equal(f.timers.size,0);assert.equal(f.elements['home-carousel-next'].hidden,true);
 refresh([]);assert.equal(f.root.hidden,true);assert.equal(f.elements['home-carousel-empty'].hidden,false);
});
