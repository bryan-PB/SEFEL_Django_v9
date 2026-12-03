import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

const html=read('frontend_estatico/index.html');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');
const css=read('frontend_estatico/styles.css');
const djangoCss=read('static/sefel/css/styles.css');
const initializer=read('frontend_estatico/theme-init.js');
const djangoInitializer=read('static/sefel/js/theme-init.js');

function executeInitializer(initialSaved){
 let saved=initialSaved;
 const attrs={};
 const meta={content:'',setAttribute(_name,value){this.content=value;}};
 const document={documentElement:{setAttribute(name,value){attrs[name]=value;}},querySelector(selector){return selector==='meta[name="theme-color"]'?meta:null;}};
 const window={localStorage:{getItem(){if(saved instanceof Error)throw saved;return saved;}}};
 runInNewContext(initializer,{document,window});
 return {attrs,meta};
}

function executeThemePicker(initial='light'){
 const attrs={'data-theme':initial};
 const buttons=[];
 const storage=new Map();
 const meta={setAttribute(_name,value){this.content=value;}};
 const activeElement={setAttribute(name,value){attrs[name]=value;},getAttribute(name){return attrs[name]}};
 let insertedAfter='';
 const cta={insertAdjacentElement(position,el){insertedAfter=position;nav.switcher=el;}};
 const nav={switcher:null,querySelector(selector){
  if(selector==='.nav-cta')return cta;
  if(selector==='.theme-switch')return this.switcher;
  return null;
 }};
 const document={documentElement:activeElement,
  querySelector(sel){return sel==='meta[name="theme-color"]'?meta:null;},
  createElement(){return {className:'',setAttribute(){},set innerHTML(v){
   assert.match(v,/data-theme-choice="light"/);
   assert.match(v,/data-theme-choice="dark"/);
   for(const type of ['light','dark']){
    const state={};
    const item={dataset:{themeChoice:type},setAttribute(name,val){state[name]=val;},addEventListener(name,fn){if(name==='click')this.click=fn;},state};
    buttons.push(item);
   }
  }}}
 };
 const localStorage={getItem(key){return storage.get(key)||null;},setItem(key,value){storage.set(key,value);}};
 const all=selector=>selector==='[data-theme-choice]'?buttons:[];
 const $=id=>id==='navigation'?nav:null;
 const start=app.indexOf(' function setSefelTheme(');
 const end=app.indexOf(' function attachEvents(){',start);
 assert.ok(start>=0&&end>start,'Debe existir módulo de tema aislado');
 const api=runInNewContext(app.slice(start,end)+';({setSefelTheme,initThemePicker})',
  {document,localStorage,all,$});
 return {api,attrs,meta,buttons,storage,nav,get insertedAfter(){return insertedAfter;}};
}

test('HTML aplica la preferencia antes de cargar el CSS para evitar destellos',()=>{
 assert.ok(html.indexOf('src="./theme-init.js"')>=0);
 assert.ok(html.indexOf('src="./theme-init.js"')<html.indexOf('href="./styles.css"'));
 assert.equal(initializer,djangoInitializer);
});

test('Preferencia guardada: oscuro o claro; almacenamiento bloqueado usa claro',()=>{
 assert.equal(executeInitializer('dark').attrs['data-theme'],'dark');
 assert.equal(executeInitializer('dark').meta.content,'#14181d');
 assert.equal(executeInitializer('light').attrs['data-theme'],'light');
 assert.equal(executeInitializer(null).attrs['data-theme'],'light');
 assert.equal(executeInitializer(new Error('blocked')).attrs['data-theme'],'light');
});

test('Selector de sol y luna aparece justo después del botón de cotización',()=>{
 const t=executeThemePicker();
 t.api.initThemePicker();
 assert.equal(t.insertedAfter,'afterend');
 assert.equal(t.nav.switcher.className,'theme-switch');
 assert.equal(t.buttons.length,2);
 assert.equal(t.buttons[0].state['aria-pressed'],'true');
 assert.equal(t.buttons[1].state['aria-pressed'],'false');
});

test('Cambiar de claro a oscuro actualiza aria-pressed, color del navegador y guarda la preferencia',()=>{
 const t=executeThemePicker();
 t.api.initThemePicker();
 t.buttons[1].click();
 assert.equal(t.attrs['data-theme'],'dark');
 assert.equal(t.meta.content,'#14181d');
 assert.equal(t.buttons[0].state['aria-pressed'],'false');
 assert.equal(t.buttons[1].state['aria-pressed'],'true');
 assert.equal(t.storage.get('sefel-color-theme'),'dark');
 t.buttons[0].click();
 assert.equal(t.attrs['data-theme'],'light');
 assert.equal(t.storage.get('sefel-color-theme'),'light');
});

test('CSS cubre navegación, formularios, tablas, cotizaciones, intranet y diálogos en oscuro',()=>{
 assert.equal(css,djangoCss);
 assert.equal(app,django);
 for(const selector of ['.site-header','.field input', '.confirmation-wrap', '.stat', 'th', '.sefel-dialog', '.service-icon', '.home-about', '.about-approach']){
  assert.ok(css.includes(':root[data-theme="dark"] '+selector),'Falta '+selector);
 }
 assert.match(css,/\.theme-choice\[aria-pressed="true"\]/);
 assert.match(css,/@media\(max-width:1140px\)/);
 assert.match(css,/:root\[data-theme="dark"\]\{[\s\S]*color-scheme:dark/);
 assert.doesNotMatch(css,/filter:\s*invert\(1\)\s*;?\s*\}/);
});

test('El cambio de tema no toca formularios, roles, autenticación ni Supabase',()=>{
 const segment=app.slice(app.indexOf(' function setSefelTheme('),app.indexOf(' function attachEvents(){'));
 assert.doesNotMatch(segment,/\.from\(|\.rpc\(|sb\.auth|fetch\(|requests\.|projects\./);
 assert.match(app,/function init\(\)\{\s*initThemePicker\(\);\s*attachEvents\(\)/);
});
