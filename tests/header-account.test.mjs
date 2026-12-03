import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('frontend_estatico/index.html');
const djangoHtml=read('core/templates/core/index.html');
const app=read('frontend_estatico/app.js');
const djangoApp=read('static/sefel/js/app.js');
const css=read('frontend_estatico/styles.css');
const djangoCss=read('static/sefel/css/styles.css');

function headerHarness({logged,staffName=''}){
 const buttons=new Map();
 const node=id=>{
  if(!buttons.has(id)){
   const classes={};
   const attrs={};
   buttons.set(id,{textContent:'',title:'',classes,attrs,setAttribute(n,v){attrs[n]=v;},
    classList:{toggle(n,v){classes[n]=v;}}});
  }
  return buttons.get(id);
 };
 const context={logged,staffName,$:node};
 const begin=app.indexOf(' function updateHeaderAccount(){');
 const end=app.indexOf(' async function displayAuth(){',begin);
 assert.ok(begin>=0&&end>begin,'función de saludo debe existir');
 runInNewContext(app.slice(begin,end)+';updateHeaderAccount();',context);
 return {button:node('header-account'),label:node('header-account-label'),mobile:node('header-account-mobile')};
}

test('Acceso de personal independiente, a la derecha de cotizar y fuera del menú público',()=>{
 assert.match(html,/class="btn btn-primary nav-cta" data-view="cotizar"[^>]*>Solicitar cotización<\/button><\/nav>\s*<button class="header-account"/);
 assert.doesNotMatch(html,/<button class="nav-link" data-view="admin"/);
 assert.match(html,/id="header-account-label">Iniciar sesión/);
 assert.match(html,/id="header-account-mobile">Iniciar sesión/);
 assert.match(html,/class="theme-switch"/m ? /<nav aria-label="Navegación principal"/: /header-account/);
 assert.match(djangoHtml,/<\/nav>\s*<button class="header-account"/);
 assert.doesNotMatch(djangoHtml,/<button class="nav-link" data-view="admin"/);
});

test('Sin sesión: botón Iniciar sesión, sin datos anteriores de cuenta',()=>{
 const h=headerHarness({logged:false,staffName:''});
 assert.equal(h.label.textContent,'Iniciar sesión');
 assert.equal(h.mobile.textContent,'Iniciar sesión');
 assert.equal(h.button.attrs['aria-label'],'Iniciar sesión en SEFEL');
 assert.equal(h.button.classes['signed-in'],false);
});

test('Administrador o operador conectado: saludo con nombre completo y texto corto en móvil',()=>{
 const h=headerHarness({logged:true,staffName:'Bryan Peñailillo'});
 assert.equal(h.label.textContent,'Hola, Bryan Peñailillo');
 assert.equal(h.mobile.textContent,'Hola, Bryan');
 assert.equal(h.button.attrs['aria-label'],'Abrir panel de gestión de Bryan Peñailillo');
 assert.equal(h.button.classes['signed-in'],true);
});

test('Nombres de perfiles se insertan como texto y nunca se interpretan como HTML',()=>{
 const h=headerHarness({logged:true,staffName:'<img src=x onerror=alert(1)>'});
 assert.equal(h.label.textContent,'Hola, <img src=x onerror=alert(1)>');
 assert.match(app,/\\$\\('header-account-label'\\)\\.textContent=greeting/);
 assert.doesNotMatch(app,/header-account-label['"]\\)\\.innerHTML/);
});

test('Al restaurar la sesión, lee el nombre del perfil autorizado de Supabase',()=>{
 assert.match(app,/sb\\.from\\('administrador'\\)\\.select\\('nombre,rol,activo'\\)\\.eq\\('id',user\\.id\\)/);
 assert.match(app,/staffName=logged\\?String\\(profile\\?\\.nombre\\|\\|''\\)/);
 assert.match(app,/updateHeaderAccount\\(\\);\\s*\\$\\('login-block'\\)\\.hidden=logged/);
 assert.doesNotMatch(app,/user\\.user_metadata\\.(?:nombre|name)/);
});

test('Al cerrar sesión borra el nombre y actualiza el botón inmediatamente',()=>{
 assert.match(app,/logged=false;passwordFlow=null;staffName='';staffEmail='';selectedRequest=null;\\s*updateHeaderAccount\\(\\)/);
 assert.match(app,/\\$\\('header-account'\\)\\.classList\\.toggle\\('active',name==='admin'\\)/);
});

test('Móvil accesible y contraste en modo oscuro, sin tocar autenticación',()=>{
 assert.equal(app,djangoApp);
 assert.equal(css,djangoCss);
 assert.match(css,/\\.header-account\\{/);
 assert.match(css,/:root\\[data-theme="dark"\\] \\.header-account\\{/);
 assert.match(css,/@media\\(max-width:1140px\\)\\{[\\s\\S]*?\\.header-account\\{order:2/);
 assert.match(css,/\\.header-account-mobile\\{display:inline-block\\}/);
 assert.match(html,/id="header-account" data-view="admin"/);
 assert.match(app,/all\\('\\[data-view\\]'\\)\\.forEach\\(b=>b\\.addEventListener\\('click',\\(\\)=>showView\\(b\\.dataset\\.view\\)\\)\\)/);
});
