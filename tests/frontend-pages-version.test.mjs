import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {versionPublicAssets} from '../scripts/version_public_assets.mjs';
test('Pages referencia archivos versionados por contenido, no la caché antigua',()=>{
 const dir=mkdtempSync(join(tmpdir(),'sefel-pages-'));
 try{
  cpSync(new URL('../frontend_estatico/',import.meta.url),dir,{recursive:true});
  const original=readFileSync(join(dir,'index.html'),'utf8');
  const first=versionPublicAssets(dir,'8597dfc');
  const html=readFileSync(join(dir,'index.html'),'utf8');
  for(const [name,version] of Object.entries(first)){
   assert.ok(html.includes('"./'+version+'"'));
   assert.ok(!html.includes('"./'+name+'"'));
   assert.deepEqual(readFileSync(join(dir,name)),readFileSync(join(dir,version)));
  }
  assert.match(html,/name="sefel-build" content="8597dfc"/);
  assert.equal(JSON.parse(readFileSync(join(dir,'version.json'),'utf8')).revision,'8597dfc');
  writeFileSync(join(dir,'index.html'),original);
  writeFileSync(join(dir,'app.js'),readFileSync(join(dir,'app.js'),'utf8')+'\n// actualización');
  const second=versionPublicAssets(dir,'1234567');
  assert.notEqual(first['app.js'],second['app.js']);
  assert.equal(first['config.js'],second['config.js']);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
