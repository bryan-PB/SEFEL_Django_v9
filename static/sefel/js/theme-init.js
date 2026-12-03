/* SEFEL: aplicar preferencia de apariencia antes de cargar los estilos.
   Solo afecta al navegador local: nunca lee ni cambia datos de Supabase. */
(function(){
 'use strict';
 var mode='light';
 try {
  if(window.localStorage.getItem('sefel-color-theme')==='dark')mode='dark';
 } catch (_) {
  // El sitio funciona también cuando el almacenamiento está bloqueado.
 }
 document.documentElement.setAttribute('data-theme',mode);
 var meta=document.querySelector('meta[name="theme-color"]');
 if(meta)meta.setAttribute('content',mode==='dark'?'#14181d':'#ffffff');
})();
