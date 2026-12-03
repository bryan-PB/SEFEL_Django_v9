/* SEFEL GitHub Pages: recupera direcciones inexistentes sin recargar recursos relativos.
   GitHub Pages responde con HTTP 404; este script redirige a una URL real de la aplicación.
   No convierte rutas inválidas en recursos existentes a nivel HTTP. */
(function(){
 'use strict';
 var root='/SEFEL_Django_v9/';
 var loc=window.location;
 // Si falta index.html en el despliegue, evitar un ciclo de redirección a la raíz.
 if(loc.pathname===root||loc.pathname===root+'index.html'){
  var notice=document.getElementById('redirect-status');
  if(notice)notice.textContent='SEFEL no pudo cargar el inicio. Utiliza el botón para volver o inténtalo más tarde.';
  return;
 }
 var suffix=loc.pathname.indexOf(root)===0?loc.pathname.slice(root.length):'';
 var segment=suffix.split('/').filter(Boolean).join('/').toLowerCase();
 var views={
  inicio:'inicio',nosotros:'nosotros',servicios:'servicios',
  portafolio:'portafolio',carpeta:'carpeta',cotizar:'cotizar',
  admin:'admin',intranet:'admin',login:'admin',registro:'admin',
  'iniciar-sesion':'admin','solicitar-cotizacion':'cotizar'
 };
 var target=new URL(root,loc.origin);
 if(Object.prototype.hasOwnProperty.call(views,segment))target.hash=views[segment];

 // Recuperar parámetros de Supabase Auth solo cuando están presentes.
 // Nunca conservar parámetros arbitrarios como ?redirect=https://externo.
 var search=new URLSearchParams(loc.search);
 var auth=new URLSearchParams();
 ['code','error','error_code','error_description'].forEach(function(key){
  if(search.has(key))auth.set(key,search.get(key));
 });
 if(auth.toString())target.search=auth.toString();

 // Los enlaces de invitación y recuperación pueden incluir tokens en el fragmento.
 // Estos se mantienen en el mismo origen; no se envían a ningún tercero.
 var hash=loc.hash||'';
 if(/^#(?:access_token|refresh_token|type|error|code)=/i.test(hash)||
    /^#(?:inicio|nosotros|servicios|portafolio|carpeta|cotizar|admin)$/i.test(hash)){
  target.hash=hash;
 }
 loc.replace(target.href);
})();
