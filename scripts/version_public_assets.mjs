// Crear nombres inmutables por contenido en la copia que se publica en Pages.
// Conserva los archivos originales para enlaces antiguos; index usa las versiones nuevas.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export function versionPublicAssets(dir,revision){
 if(!/^[0-9a-f]{7,40}$/.test(revision))throw Error('Revisión inválida');
 const index=join(dir,'index.html');
 let html=readFileSync(index,'utf8');
 const assets=['theme-init.js','styles.css','config.js','turnstile-config.js','comunas-chile.js','validaciones.js','app.js'];
 const manifest={};
 for(const name of assets){
  const source=join(dir,name);
  const data=readFileSync(source);
  const digest=createHash('sha256').update(data).digest('hex').slice(0,16);
  const versioned=name.replace(/(\.[^.]+)$/,'.'+digest+'$1');
  const needle='"./'+name+'"';
  if(!html.includes(needle))throw Error('No se encontró referencia a '+name);
  html=html.split(needle).join('"./'+versioned+'"');
  copyFileSync(source,join(dir,versioned));
  if(!existsSync(join(dir,versioned)))throw Error('Recurso versionado ausente');
  manifest[name]=versioned;
 }
 if(!html.includes('</head>'))throw Error('Falta head');
 html=html.replace('</head>','<meta name="sefel-build" content="'+revision+'">\n</head>');
 writeFileSync(index,html);
 writeFileSync(join(dir,'version.json'),JSON.stringify({revision,assets:manifest})+'\n');
 return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 versionPublicAssets(process.argv[2],process.argv[3]);
}
