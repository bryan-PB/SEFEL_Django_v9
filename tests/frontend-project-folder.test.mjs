import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js'),ctx={};runInNewContext(read('frontend_estatico/validaciones.js'),ctx);
const V=ctx.SEFEL_VALIDATORS;
test('Nombre único de proyecto sin distinguir comuna, mayúsculas, tildes ni espacios',()=>{
 const projects=[{id:'a',nombre:'Construcción  Norte',comuna:'Copiapó'}];
 assert.equal(V.projectDuplicate({nombre:' construccion norte ',comuna:'Freirina'},projects),true);
 assert.equal(V.projectDuplicate(projects[0],projects,'a'),false);
 assert.equal(V.projectDuplicate({nombre:'Construcción Sur'},projects),false);
 assert.equal(V.assetDuplicate(' AVANCE.JPG ',[{descripcion:'avance.jpg'}]),true);
 assert.equal(V.assetDuplicate('avance-2.jpg',[{nombre:'avance.jpg'}]),false);
});
test('Volver a ingresar código limpia enlaces privados y descarta respuestas tardías',async()=>{
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{hidden:false,innerHTML:'',value:'',textContent:'',focus(){},querySelector(){return {disabled:false}}});return elements.get(id);};
 let resolve;const pending=new Promise(r=>resolve=r);let renders=0;
 const context={$,folderRequestId:0,demo:false,currentView:'carpeta',window:{scrollTo(){}},invokeFunction:()=>pending,formatError:String,renderFolder:()=>renders++};
 const a=app.indexOf(' function resetFolder('),b=app.indexOf(' function renderFolder(',a),c=app.indexOf(' async function handleFolder('),d=app.indexOf(' // El rol cliente',c);
 const api=runInNewContext(app.slice(a,b)+app.slice(c,d)+';({resetFolder,handleFolder})',context);
 $('folder-code').value='ABCDEFGHJKLMNPQRSTUV';
 const attempt=api.handleFolder({preventDefault(){}});
 $('folder-result').innerHTML='enlace privado';
 api.resetFolder(false);resolve({ok:true});await attempt;
 assert.equal(renders,0);assert.equal($('folder-result').innerHTML,'');assert.equal($('folder-result').hidden,true);assert.equal($('folder-entry').hidden,false);assert.equal($('folder-code').value,'');
});
test('Interfaz distingue proyectos y revisa archivos antes de subir',()=>{
 assert.match(app,/p\.comuna\|\|'Sin comuna'/);
 assert.ok(app.indexOf('V.assetDuplicate(file.name,[...')<app.indexOf("sb.storage.from('proyectos').upload(path,file"));
 assert.match(app,/id="folder-back"/);assert.equal(app,read('static/sefel/js/app.js'));assert.equal(read('frontend_estatico/validaciones.js'),read('static/sefel/js/validaciones.js'));
});

test('Editar proyectos históricos utiliza UPDATE, no INSERT con conflicto',()=>{
 assert.match(app,/const operation=originalId\?sb\.from\('proyecto'\)\.update\(value\)\.eq\('id',originalId\):sb\.from\('proyecto'\)\.insert\(value\)/);
});
