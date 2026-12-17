/* SEFEL v10.1 - validación de formularios y gestión de servicios. */
(()=>{
 'use strict';
 const cfg=window.SEFEL_CONFIG||{};
 const V=window.SEFEL_VALIDATORS;
 if(!V)throw Error('Faltan validadores.js: no se permitirá registrar información.');
 const demo=cfg.mode!=='live';
 const $=id=>document.getElementById(id);
 const all=selector=>[...document.querySelectorAll(selector)];
 const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,match=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[match]));
 const fdate=value=>value?new Intl.DateTimeFormat('es-CL',{dateStyle:'medium'}).format(new Date(value)):'—';
 const isoDay=value=>value?new Date(value+'T12:00:00').toLocaleDateString('es-CL'):'—';
 const folio=n=>`SEF-${String(n).padStart(6,'0')}`;
 const serviceNames={estructuras:'Estructuras metálicas',fabricacion:'Fabricación a medida',obra_civil:'Obra civil',mantencion:'Mantención y reparación',otro:'Otro servicio'};
 const serviceDescriptions={estructuras:'Fabricación y montaje según antecedentes técnicos.',fabricacion:'Fabricación de piezas y componentes a medida.',obra_civil:'Soluciones constructivas y obra civil.',mantencion:'Mantenciones y reparaciones de infraestructura.',otro:'Describe tu requerimiento para evaluación.'};
 const baseServices=Object.entries(serviceNames).map(([id,nombre])=>({id,nombre,descripcion:serviceDescriptions[id],activo:true,custom:false}));
 const priorityLabels={normal:'Normal',urgente:'Urgente',flexible:'Puede esperar'};
 let regionCatalog=[];
 const stateLabels={nueva:'Recibida',en_evaluacion:'En evaluación',cotizada:'Cotizada',aceptada:'Aceptada por cliente',cerrada:'Cerrada',vencida:'Vencida'};
 const dbVersion='sefel-v4-demo-1';
 const baseData={
  requests:[],clients:[],companies:[],emails:[],assets:[],services:structuredClone(baseServices),
  projects:[{id:'b21840f1-9323-4d7b-a4b2-a2dc44c1b32b',nombre:'Ejemplo de demostración: estructura para bodega',descripcion:'Proyecto ficticio para probar el portafolio; no corresponde a una obra publicada por SEFEL.',ficha_tecnica:'Estructura metálica · Ejemplo académico',comuna:'Coelemu',estado:'planificado',publicado:true,autoriza_publicacion:true,portada_ruta:null,cliente_id:null,creado_en:new Date().toISOString()}],
  codes:{},folderTries:0,folderUntil:0,nextFolio:1
 };
 const data=loadDemo();
 let sb=null,logged=false,staffRole='administrador',staffEmail='',staffName='',requests=[],projects=[],clients=[],emails=[],selectedRequest=null,clientRequests=[],clientRequestClaim=null,clientRequestLoadId=0;
 let currentView='inicio',currentTab='solicitudes',currentFilter='todas',currentSearch='',turnstileToken='',turnstileWidgetId=null;
 let folderRequestId=0,assetUploadInFlight=false;
 let staffPage=0,staffSearch='',staffLoadId=0;
 let syncHomeCarousel=null,refreshHomeCarouselServices=null,serviceWriteInFlight=false,editingServiceEpoch=-1;
 let editingServiceId=null,liveServices=structuredClone(baseServices),staffRecords=[],passwordFlow=null,signupOpen=false,quoteEmailChallenge=null,quoteRequestId=crypto.randomUUID(),quoteRequestProof=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join(''),registeredClientsPage=0,registeredClientsSearch='',registeredClientsLoadId=0,staffAccessEpoch=0,staffRecheckInFlight=false,lastStaffRecheck=0,lastConfirmationResendAt=0,authViewCheckId=0,signInInFlight=false,quoteSubmissionInFlight=false; // Solo invitación, recuperación o cambio manual; no se guarda en localStorage;
 function loadDemo(){try{const v=JSON.parse(localStorage.getItem(dbVersion));if(v&&Array.isArray(v.requests)){if(!Array.isArray(v.services))v.services=structuredClone(baseServices);return v;}return structuredClone(baseData);}catch{return structuredClone(baseData);}}
 function persist(){if(demo)localStorage.setItem(dbVersion,JSON.stringify(data));}
 function currentServices(){return demo?data.services:liveServices;}
 function refreshServiceCatalog(){
  const items=currentServices().filter(x=>x.activo&&!Object.values(V.service(x)).some(Boolean));
  for(const item of currentServices())serviceNames[item.id]=item.nombre;
  if(typeof refreshHomeCarouselServices==='function')refreshHomeCarouselServices(items);
  const select=$('req-service'),prior=select.value;
  select.innerHTML='<option value="">'+(items.length?'Selecciona un servicio':'No hay servicios disponibles')+'</option>'+items.map(s=>`<option value="${escapeHtml(s.id)}">${escapeHtml(s.nombre)}</option>`).join('');
  if(items.some(s=>s.id===prior))select.value=prior;
  $('catalogo-servicios').innerHTML=items.map((x,i)=>`<article class="service-card"><span class="service-icon">${['▱','⚙','▤','⌁','◈'][i%5]}</span><h2>${escapeHtml(x.nombre)}</h2><p>${escapeHtml(x.descripcion||'Solicita una evaluación técnica.')}</p><button type="button" class="btn btn-secondary" data-service-catalog="${escapeHtml(x.id)}">Solicitar evaluación</button></article>`).join('');
  all('[data-service-catalog]').forEach(b=>b.addEventListener('click',()=>{$('req-service').value=b.dataset.serviceCatalog;showView('cotizar');}));
  renderServiceManager();
 }
 async function fetchLiveServices(){
  if(demo||!sb)return;
  const {data:items,error}=await sb.from('servicio').select('id,nombre,descripcion,activo').order('orden',{ascending:true});
  if(error){console.warn('Catálogo de servicios: no se pudo actualizar',error.message);return false;}
  liveServices=(items||[]).map(row=>({
   id:row.id,nombre:row.nombre,descripcion:row.descripcion||serviceDescriptions[row.id]||'',
   activo:row.activo!==false,custom:!baseServices.some(base=>base.id===row.id)
  }));
  refreshServiceCatalog();return true;
 }
 function setFeedbackErrors(scope, errors, selectors){
  for(const [key,selector] of Object.entries(selectors)){
   const field=$(selector);if(field)field.setAttribute('aria-invalid',String(!!errors[key]));
   const errorEl=document.querySelector(`[data-${scope}-error="${key}"]`);
   if(errorEl)errorEl.textContent=errors[key]||'';
  }
  const first=Object.keys(errors).find(k=>!!errors[k]);
  if(first && $(selectors[first]))$(selectors[first]).focus();
 }
 function projectErrors(v){
  const e={};
  e.nombre=V.title(v.nombre,'proyecto');
  const region=regionCatalog[Number(v.region)];
  if(v.region===''||!region)e.region='Debes elegir una región de Chile.';
  if(!region||!v.comuna||!region.comunas.includes(v.comuna))e.comuna='Selecciona una comuna válida de la región.';
  e.descripcion=V.description(v.descripcion,{minimum:20,words:4,maximum:2000,label:'descripción del proyecto'});
  if(v.ficha_tecnica)e.ficha=V.description(v.ficha_tecnica,{minimum:12,words:2,maximum:2000,label:'ficha técnica'});
  if(v.publicado&&!v.ficha_tecnica)e.ficha='Para publicar, completa la ficha técnica.';
  if(v.publicado&&!v.autoriza_publicacion)e.publicado='No se puede publicar sin autorización del cliente.';
  return Object.fromEntries(Object.entries(e).filter(([,m])=>!!m));
 }

 function renderServiceManager(){
  const box=$('service-admin-list');if(!box)return;
  if(!logged||staffRole!=='administrador'){box.textContent='';return;}
  if(editingServiceId&&editingServiceEpoch!==staffAccessEpoch)cancelServiceEdit();
  box.innerHTML=currentServices().map(s=>{
   const invalid=Object.values(V.service(s)).some(Boolean),id=escapeHtml(s.id);
   return '<div class="service-manager-item"><div><strong>'+escapeHtml(s.nombre)+'</strong> '+(s.activo?'<span class="badge green">Activo</span>':'<span class="tag-preview">Retirado</span>')+(invalid?'<span class="tag-invalid">Necesita revisión</span>':'')+'<small>'+escapeHtml(s.descripcion)+'</small></div><div class="service-actions"><button class="btn btn-secondary small" type="button" data-edit-service="'+id+'">Editar</button>'+(s.activo?'<button class="btn btn-secondary small" type="button" data-delete-service="'+id+'">Eliminar</button>':'<button class="btn btn-secondary small" type="button" data-restore-service="'+id+'">Reactivar</button>')+'</div></div>';
  }).join('')||'<p class="muted">No hay servicios registrados.</p>';
  all('[data-delete-service]').forEach(btn=>btn.addEventListener('click',()=>changeServiceStatus(btn.dataset.deleteService,false)));
  all('[data-restore-service]').forEach(btn=>btn.addEventListener('click',()=>changeServiceStatus(btn.dataset.restoreService,true)));
  all('[data-edit-service]').forEach(btn=>btn.addEventListener('click',()=>{
   if(!logged||staffRole!=='administrador'||serviceWriteInFlight)return;
   const x=currentServices().find(x=>x.id===btn.dataset.editService);if(!x)return;
   editingServiceId=x.id;editingServiceEpoch=staffAccessEpoch;
   $('service-new-name').value=x.nombre;$('service-new-desc').value=x.descripcion;
   $('service-form-title').textContent='Editar servicio';$('service-save-button').textContent='Guardar cambios';$('service-cancel-edit').hidden=false;
   $('service-feedback').textContent='Editando: '+x.nombre+'. El identificador y las cotizaciones se conservan.';
   setFeedbackErrors('service',{}, {nombre:'service-new-name',descripcion:'service-new-desc'});
   $('service-new-name').focus();
  }));
 }
 function canManageService(epoch){return logged&&staffRole==='administrador'&&epoch===staffAccessEpoch;}
 function serviceNameExists(name,ignoreId){
  return currentServices().some(x=>x.id!==ignoreId&&x.activo&&V.uniqueNameKey(x.nombre)===V.uniqueNameKey(name));
 }
 async function changeServiceStatus(id,active){
  if(!logged||staffRole!=='administrador'||serviceWriteInFlight)return;
  const x=currentServices().find(s=>s.id===id);if(!x||x.activo===active)return;
  const epoch=staffAccessEpoch;serviceWriteInFlight=true;
  try{
   if(active){
    if(Object.values(V.service(x)).some(Boolean)){ $('service-feedback').textContent='Corrige el nombre y descripción antes de reactivar.';return;}
    if(serviceNameExists(x.nombre,x.id)){ $('service-feedback').textContent='Ya existe un servicio activo con ese nombre. Edítalo antes de reactivar.';return;}
    if(!await showSefelDialog({title:'¿Reactivar «'+x.nombre+'»?',message:'Volverá a estar disponible para nuevas cotizaciones.',actionLabel:'Reactivar',kind:'info'}))return;
   }else if(!await confirmDestructiveAction('el servicio',x.nombre,x.nombre,'Se retirará del catálogo público, formulario de cotización y portada cuando corresponda. Las cotizaciones existentes conservarán su referencia. Podrás reactivarlo.','Eliminar del catálogo'))return;
   if(!canManageService(epoch))return;
   await saveServiceRecord(x.id,{activo:active},epoch);
   if(!canManageService(epoch))return;
   cancelServiceEdit();
   $('service-feedback').textContent=active?'Servicio reactivado.':'Servicio eliminado del catálogo. Las cotizaciones se conservan.';
  }catch(e){if(canManageService(epoch))$('service-feedback').textContent=formatError(e);}
  finally{serviceWriteInFlight=false;}
 }
 function cancelServiceEdit(){
  editingServiceId=null;editingServiceEpoch=-1;$('service-add-form').reset();
  $('service-form-title').textContent='Agregar servicio';$('service-save-button').textContent='Agregar al catálogo';$('service-cancel-edit').hidden=true;
  setFeedbackErrors('service',{}, {nombre:'service-new-name',descripcion:'service-new-desc'});
 }
 async function saveServiceRecord(id,changes,epoch){
  if(!canManageService(epoch))throw new Error('Sesión administrativa no autorizada.');
  if(demo){
   if(id){const existing=data.services.find(x=>x.id===id);if(!existing)throw new Error('Servicio no encontrado.');Object.assign(existing,changes);}
   else data.services.push({id:'servicio_'+crypto.randomUUID().slice(0,8),...changes,activo:true,custom:true});
   persist();refreshServiceCatalog();return;
  }
  const target=id||'servicio_'+crypto.randomUUID().replace(/-/g,'').slice(0,16);
  const op=id?sb.from('servicio').update(changes).eq('id',id):sb.from('servicio').insert({id:target,...changes,orden:100,activo:true});
  const {data:saved,error}=await op.select('id').single();
  if(error||saved?.id!==target)throw new Error(error?.code==='23505'?'Ya existe un servicio con ese nombre.':'No se pudo confirmar el cambio. Comprueba tus permisos y actualiza la lista.');
  if(!canManageService(epoch))return;
  if(id){const existing=liveServices.find(x=>x.id===id);if(existing)Object.assign(existing,changes);}
  else liveServices.push({id:target,...changes,activo:true,custom:true});
  refreshServiceCatalog();
  if(!await fetchLiveServices())throw new Error('El cambio se guardó, pero no se pudo recargar el catálogo completo. Actualiza la página antes de repetirlo.');
 }
 async function addService(event){
  event.preventDefault();
  if(!logged||staffRole!=='administrador'||serviceWriteInFlight)return;
  $('service-feedback').textContent='';
  const epoch=staffAccessEpoch,id=editingServiceId;
  if(id&&editingServiceEpoch!==epoch){cancelServiceEdit();$('service-feedback').textContent='La sesión cambió. Selecciona nuevamente el servicio.';return;}
  const name=V.t($('service-new-name').value),description=V.t($('service-new-desc').value);
  const errors=Object.fromEntries(Object.entries(V.service({nombre:name,descripcion:description})).filter(([,m])=>!!m));
  if(serviceNameExists(name,id))errors.nombre='Ya existe otro servicio activo con ese nombre.';
  setFeedbackErrors('service',errors,{nombre:'service-new-name',descripcion:'service-new-desc'});
  if(Object.keys(errors).length){$('service-feedback').textContent='No se guardó el servicio: corrige los campos marcados.';return;}
  const button=$('service-save-button');serviceWriteInFlight=true;button.disabled=true;
  try{
   await saveServiceRecord(id,{nombre:name,descripcion:description},epoch);
   if(!canManageService(epoch))return;
   cancelServiceEdit();$('service-feedback').textContent=id?'Servicio actualizado correctamente.':'Servicio agregado al catálogo.';
  }catch(e){if(canManageService(epoch))$('service-feedback').textContent=formatError(e);}
  finally{serviceWriteInFlight=false;button.disabled=!logged||staffRole!=='administrador';}
 }
 function setRoleControls(){
  const admin=staffRole==='administrador';
  all('#tab-proyectos input,#tab-proyectos textarea,#tab-proyectos select,#tab-proyectos button,#tab-servicios input,#tab-servicios textarea,#tab-servicios select,#tab-servicios button').forEach(x=>x.disabled=!admin);
  all('[data-tab]').forEach(x=>{x.hidden=!admin&&x.dataset.tab!=='solicitudes';});
  const hasPasswordFlow=!demo&&logged&&['invite','recovery','change'].includes(passwordFlow);
  $('operator-password-panel').hidden=!hasPasswordFlow;
  if(hasPasswordFlow){
   $('account-password-title').textContent=passwordFlow==='invite'?'Activa tu cuenta':passwordFlow==='recovery'?'Restablecer contraseña':'Cambiar contraseña';
   $('account-password-description').textContent=passwordFlow==='invite'
    ?'Establece una contraseña personal para entrar a SEFEL en tus próximos accesos.'
    :passwordFlow==='recovery'?'Introduce tu nueva contraseña para recuperar el acceso a la intranet.'
    :'Puedes actualizar tu contraseña cuando quieras desde tu cuenta.';
   $('account-password-submit').textContent=passwordFlow==='invite'?'Activar contraseña':passwordFlow==='recovery'?'Restablecer contraseña':'Guardar nueva contraseña';
   $('account-password-cancel').hidden=passwordFlow!=='change';
  }
  if(!admin&&currentTab!=='solicitudes')showAdminTab('solicitudes');
 }
 let toastTimer=null;
 function showToast(text,type='error'){
  let box=$('sefel-toast');
  if(!box){
   box=document.createElement('div');box.id='sefel-toast';box.className='sefel-toast';
   box.setAttribute('role','status');box.setAttribute('aria-live','polite');
   const content=document.createElement('span');content.className='sefel-toast-content';
   const close=document.createElement('button');close.type='button';close.className='sefel-toast-close';
   close.textContent='×';close.setAttribute('aria-label','Cerrar notificación');
   close.addEventListener('click',()=>{box.hidden=true;clearTimeout(toastTimer);});
   box.append(content,close);document.body.appendChild(box);
  }
  box.querySelector('.sefel-toast-content').textContent=text;
  box.className='sefel-toast '+type;
  box.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{box.hidden=true;},6500);
 }
 function message(text,type='error',id='global-alert'){
  const x=$(id);
  if(id==='global-alert'||id==='form-result'){
   if(x){x.hidden=true;x.textContent='';}
   showToast(text,type);
   return;
  }
  if(x){x.textContent=text;x.hidden=false;x.className='alert '+type;}
 }
 function clearMessage(id='global-alert'){$(id).hidden=true;$(id).textContent='';}
 const dateNow=()=>new Date().toISOString();
 // Día de recepción conforme a la zona horaria de la empresa (Chile).
 function fechaIngresoChile(iso){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(iso));
  const get=key=>parts.find(p=>p.type===key)?.value;
  return [get('year'),get('month'),get('day')].join('-');
 }
 function fechaHoyChile(){return fechaIngresoChile(dateNow());}
 function sumarDiasFecha(fecha,dias){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha||'')))return null;
  const [year,month,day]=fecha.split('-').map(Number);
  const date=new Date(Date.UTC(year,month-1,day));
  date.setUTCDate(date.getUTCDate()+dias);
  return date.toISOString().slice(0,10);
 }
 function diasHastaFechaChile(fecha){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha||'')))return null;
  const [year,month,day]=fecha.split('-').map(Number);
  const [todayYear,todayMonth,todayDay]=fechaHoyChile().split('-').map(Number);
  return Math.round((Date.UTC(year,month-1,day)-Date.UTC(todayYear,todayMonth-1,todayDay))/86400000);
 }
 function fdateOnly(fecha){
  if(!fecha)return '—';
  return new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'}).format(new Date(fecha+'T12:00:00Z'));
 }
 const showEmpty=(text)=>`<div class="empty">${escapeHtml(text)}</div>`;
 function formatError(error){return error instanceof Error?error.message:String(error||'Ocurrió un error.');}
 function safeUrl(url){return typeof url==='string'&&(url.startsWith('https://')||(demo&&url.startsWith('data:image/')))?url:'#';}
 function readableBadge(key){
  const labels={nueva:'● Recibida',en_evaluacion:'◷ En evaluación',cotizada:'✓ Cotizada',aceptada:'✓ Aceptada por cliente',cerrada:'✓ Cerrada',vencida:'⚠ Vencida',pendiente:'◷ Pendiente',procesando:'◷ Procesando',enviada:'✓ Enviada',fallida:'✕ Fallida',simulada:'Demo · no enviado'};
  return `<span class="badge ${['fallida','vencida'].includes(key)?'red':['pendiente','nueva','procesando','simulada'].includes(key)?'amber':['cotizada','aceptada','cerrada','enviada'].includes(key)?'green':''}">${escapeHtml(labels[key]||key)}</span>`;
 }
 function showView(name){
  if(!$("view-"+name))return;
  if(currentView==='carpeta')resetFolder(false);
  currentView=name;all('.view').forEach(e=>e.classList.toggle('shown',e.id==='view-'+name));
  all('.nav-link').forEach(e=>e.classList.toggle('active',e.dataset.view===name));
  $('header-account').classList.toggle('active',name==='admin');
  $('navigation').classList.remove('open');$('mobile-menu').setAttribute('aria-expanded','false');
  clearMessage();window.scrollTo({top:0,behavior:'auto'});
  if(typeof syncHomeCarousel==='function')syncHomeCarousel();
  if(name==='portafolio'||name==='inicio')refreshPublic().catch(e=>message(formatError(e)));
  if(name==='admin'&&!signInInFlight)displayAuth().catch(e=>message(formatError(e)));
 }
 function rutOk(raw){
  const normalized=String(raw||'').replace(/[.\s]/g,'').toUpperCase();
  if(!/^\d{7,8}-[0-9K]$/.test(normalized))return false;
  const [digits,check]=normalized.split('-');if(/^(\d)\1+$/.test(digits))return false;let sum=0,mult=2;
  for(let i=digits.length-1;i>=0;i--){sum+=Number(digits[i])*mult;mult=mult===7?2:mult+1;}
  const n=11-sum%11;return (n===11?'0':n===10?'K':String(n))===check;
 }
 function validateClient(v,files){
  const e={};
  e.nombre=V.clientName(v.nombre);
  e.correo=V.quoteEmail(v.correo);
  e.correo_confirmacion=V.confirmEmail(v.correo,v.correo_confirmacion);
  if(!v.correo_confirmacion)e.correo_confirmacion='Repite tu correo para evitar errores.';
  e.telefono=V.phone(v.telefono);
  if(!currentServices().some(s=>s.activo&&s.id===v.servicio&&!Object.values(V.service(s)).some(Boolean)))e.servicio='Selecciona un servicio disponible y validado.';
  const region=regionCatalog[Number(v.region)];if(!v.region||!region)e.region='Selecciona una región.';
  if(region&&!region.comunas.includes(v.comuna))e.comuna='Selecciona una comuna perteneciente a la región.';
  if(!Object.keys(priorityLabels).includes(v.prioridad))e.prioridad='Elige una prioridad válida.';
  if(v.comuna.trim().length<2||v.comuna.length>80)e.comuna='Indica la comuna del proyecto.';
  e.descripcion=V.description(v.descripcion,{minimum:30,words:4,maximum:4000,label:'descripción del trabajo'});
  if(v.corporativo&&!rutOk(v.rut_empresa))e.rut_empresa='Revisa el RUT: dígito verificador o patrón repetitivo no admitido.';
  if(v.corporativo)e.razon_social=V.company(v.razon_social);
  if(!v.acepta_datos)e.acepta_datos='Debes aceptar el tratamiento de datos.';
  const allowDocx=cfg.allowQuoteDocx===true;
  const docxMime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const validTypes=['image/jpeg','image/png','application/pdf',...(allowDocx?[docxMime]:[])];
  const validExtension=allowDocx?/\.(png|jpe?g|pdf|docx)$/i:/\.(png|jpe?g|pdf)$/i;
  const supportedMessage=allowDocx?'Solo JPG, PNG, PDF o Word (.docx).':'Solo JPG, PNG o PDF.';
  if(files.length>3)e.archivos='Se permiten hasta 3 archivos.';
  if(files.reduce((total,f)=>total+f.size,0)>18*1048576)e.archivos='Máximo 18 MB de archivos en total.';
  for(const file of files){
   if(file.size===0||file.size>10*1048576)e.archivos='Cada archivo debe tener un máximo de 10 MB.';
   if(!validTypes.includes(file.type) && !(allowDocx&&/\.docx$/i.test(file.name)
      && ['','application/zip','application/octet-stream'].includes(file.type)))
    e.archivos=supportedMessage;
   if(!validExtension.test(file.name))e.archivos=supportedMessage;
  }
  return Object.fromEntries(Object.entries(e).filter(([,m])=>!!m));
 }
 async function initCommunes(){
  // Vista previa puede abrirse con doble clic, sin servidor; se conserva la vía API como respaldo.
  let loaded=window.SEFEL_COMMUNES?.regiones?.length ? window.SEFEL_COMMUNES : null;
  if(!loaded){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1300);
   try{
    const r=await fetch('https://juanbrujo.github.io/chile-regiones-comunas/data/original-simple.json',{signal:controller.signal});
    if(!r.ok)throw Error('API no responde');loaded=await r.json();
    if((loaded.regiones||[]).reduce((n,x)=>n+(x.comunas?.length||0),0)<346)throw Error('La API ofrece un catálogo incompleto');
   }catch{
    const r=await fetch('./comunas-chile.json');if(!r.ok)throw Error('No se pudo cargar el catálogo de comunas');loaded=await r.json();
   }finally{clearTimeout(timer);}
  }
  if(!Array.isArray(loaded.regiones)||loaded.regiones.length<10)throw Error('Catálogo de comunas incompleto');
  regionCatalog=loaded.regiones;
  const region=$('req-region');region.innerHTML='<option value="">Selecciona una región</option>'+regionCatalog.map((r,i)=>`<option value="${i}">${escapeHtml(r.region)}</option>`).join('');
  if(regionCatalog.findIndex(r=>r.region.includes('Ñuble'))>=0)region.value=String(regionCatalog.findIndex(r=>r.region.includes('Ñuble')));
  populateComunas();
  const projectRegion=$('project-region');
  projectRegion.innerHTML='<option value="">Selecciona una región</option>'+regionCatalog.map((r,i)=>`<option value="${i}">${escapeHtml(r.region)}</option>`).join('');
  populateProjectComunas();
 }
 function populateProjectComunas(){
  const raw=$('project-region').value;const r=raw!==''?regionCatalog[Number(raw)]:null;
  const select=$('project-comuna');select.disabled=!r;
  select.innerHTML='<option value="">'+(r?'Selecciona una comuna':'Primero selecciona una región')+'</option>'+(r?r.comunas.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join(''):'');
 }
 function populateComunas(){
  const idx=Number($('req-region').value),valid=$('req-region').value!==''&&regionCatalog[idx];
  const select=$('req-comuna');select.disabled=!valid;
  select.innerHTML='<option value="">Selecciona una comuna</option>'+(valid?regionCatalog[idx].comunas.map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join(''):'');
 }
 function getFormValues(){const f=$('request-form');return {
  nombre:f.elements.nombre.value.trim(),correo:f.elements.correo.value.trim().toLowerCase(),correo_confirmacion:f.elements.correo_confirmacion.value.trim().toLowerCase(),
  telefono:V.normalizePhone(f.elements.telefono.value)||f.elements.telefono.value.trim(),servicio:f.elements.servicio.value,
  region:f.elements.region.value,comuna:f.elements.comuna.value.trim(),descripcion:f.elements.descripcion.value.trim(),
  prioridad:$('req-priority').value,
  corporativo:$('req-corporate').checked,rut_empresa:$('req-rut').value.trim(),razon_social:$('req-company').value.trim(),
  orden_compra:$('req-order').value.trim(),centro_costo:$('req-cost').value.trim(),
  urgente:$('req-priority').value==='urgente',acepta_datos:$('req-consent').checked,acepta_correo:$('req-email-ok').checked
 };}
 function formErrors(e){
  all('[data-error]').forEach(x=>{x.textContent=e[x.dataset.error]||'';});
  for(const id of ['nombre','correo','correo_confirmacion','telefono','servicio','region','comuna','prioridad','descripcion','rut_empresa','razon_social','email_otp_code']){
   const field=$('request-form').elements[id];if(field)field.setAttribute('aria-invalid',String(!!e[id]));
  }
  const first=Object.keys(e)[0];
  const focus=$('request-form').elements[first]||(first==='acepta_datos'?$('req-consent'):first==='archivos'?$('req-files'):null);
  if(focus)focus.focus();
 }
 async function invokeFunction(name,body){
  const {data:result,error}=await sb.functions.invoke(name,{body});
  if(error){let desc=null;try{desc=await error.context?.json();}catch{}const failure=new Error(desc?.error||error.message);failure.fields=desc?.fields||null;failure.reviewRequired=desc?.requiere_revision===true;throw failure;}
  if(result?.error)throw new Error(result.error);
  return result;
 }
 async function createRequest(v,files){
  if(demo){
   const id=crypto.randomUUID(),number=data.nextFolio++;
   let company=null;
   if(v.corporativo){company={id:crypto.randomUUID(),rut_empresa:v.rut_empresa,razon_social:v.razon_social};data.companies.push(company);}
   const client={id:crypto.randomUUID(),nombre:v.nombre,correo:v.correo,telefono:v.telefono,empresa:company};data.clients.push(client);
   const createdAt=dateNow();
   const req={id,folio:number,cliente_id:client.id,cliente:client,servicio_id:v.servicio,region:regionCatalog[Number(v.region)]?.region||'',prioridad:v.prioridad,comuna:v.comuna,descripcion:v.descripcion,urgente:v.urgente,
    estado:'nueva',orden_compra:v.corporativo?v.orden_compra:null,centro_costo:v.corporativo?v.centro_costo:null,
    emitida_en:fechaIngresoChile(createdAt),analisis_vence_en:new Date(Date.parse(createdAt)+30*86400000).toISOString(),cotizada_en:null,vencida_por:null,
    vigencia_hasta:null,creado_en:createdAt,archivos:files.map(f=>({nombre_original:f.name,tamano_bytes:f.size,ruta_storage:null})),historial:[]};
   data.requests.unshift(req);
   if(v.acepta_correo)data.emails.unshift({id:crypto.randomUUID(),solicitud_id:id,tipo:'confirmacion',destinatario:v.correo,estado:'simulada',intentos:0,creada_en:dateNow()});
   if(v.urgente)data.emails.unshift({id:crypto.randomUUID(),solicitud_id:id,tipo:'urgente',destinatario:'administración (sin correo real)',estado:'simulada',intentos:0,creada_en:dateNow()});
   persist();return {ok:true,folio:number,id,correo_pendiente:false};
  }
  const body=new FormData();
  // Mismo UUID en los reintentos de esta cotización; PostgreSQL tiene clave primaria id.
  body.set('submission_id',quoteRequestId);
  body.set('submission_proof',quoteRequestProof);
  for(const [key,value] of Object.entries(v))if(key!=='correo_confirmacion')body.set(key,String(value));
  body.set('turnstile_token',turnstileToken);
  if(cfg.quoteEmailVerification===true){
   if(!quoteEmailChallenge||quoteEmailChallenge.email!==v.correo)
    throw new Error('Primero verifica tu dirección de correo.');
   body.set('email_challenge_id',quoteEmailChallenge.id);
   body.set('email_otp_code',$('req-email-otp').value.trim());
  }
  for(const file of files)body.append('archivos',file,file.name);
  return invokeFunction('submit-request',body);
 }
 function showConfirmation(result,v){
  $('confirmation-folio').textContent=folio(result.folio);
  $('confirmation-service').textContent=serviceNames[v.servicio]||v.servicio;
  $('confirmation-place').textContent=(regionCatalog[Number(v.region)]?.region||'Chile')+' · '+v.comuna;
  $('confirmation-priority').textContent=priorityLabels[v.prioridad]||'Normal';
  $('confirmation-email').textContent=v.correo;
  $('confirmation-notice').textContent=demo?
   (v.acepta_correo?'VISTA PREVIA: la notificación al cliente aparece simulada en la intranet, pero NO se envió ningún correo.':'VISTA PREVIA: el registro es local y no se envió correo.'):
   (v.acepta_correo?'Si el servicio de correos está configurado, se programará una confirmación. Esto no garantiza su entrega.':'No solicitaste correo de confirmación.');
  showView('confirmacion');
 }
 function renderSelectedFiles(){
  const files=[...$('req-files').files];
  $('file-list').innerHTML=files.map(f=>`<li>${escapeHtml(f.name)} — ${(f.size/1048576).toFixed(2)} MB</li>`).join('');
 }
 async function handleSubmit(event){
  event.preventDefault();
  // Evitar dos envíos simultáneos, incluso si una pulsación llega antes
  // de que el navegador aplique el estado disabled al botón.
  if(quoteSubmissionInFlight)return;
  clearMessage('form-result');
  const values=getFormValues(),files=[...$('req-files').files],errors=validateClient(values,files);
  const needsEmailOtp=!demo&&cfg.quoteEmailVerification===true;
  if(needsEmailOtp&&quoteEmailChallenge?.email===values.correo&&
     (!Number.isFinite(quoteEmailChallenge.expiresAt)||Date.now()>=quoteEmailChallenge.expiresAt)){
   quoteEmailChallenge=null;
   $('request-email-verification').hidden=true;
   $('req-email-otp').value='';
   $('request-submit').textContent='Solicitar código';
   formErrors({});
   message('El código venció. Completa otra vez la verificación anti-bots y solicita uno nuevo. Tus datos se conservaron.','error','form-result');
   return;
  }
  if(needsEmailOtp&&quoteEmailChallenge?.email===values.correo &&
     !/^\d{6}$/.test($('req-email-otp').value.trim())){
    errors.email_otp_code='Introduce los seis dígitos recibidos por correo.';
  }
  formErrors(errors);
  if(Object.keys(errors).length){
   message('Revisa los campos marcados. Se conservaron los datos que ingresaste.','error','form-result');
   return;
  }
  if(!demo&&!turnstileToken){
   message('Completa primero la verificación anti-bots para enviar la solicitud.','error','form-result');
   return;
  }
  const button=$('request-submit');
  quoteSubmissionInFlight=true;
  const requestForm=$('request-form');
  requestForm.inert=true;
  button.disabled=true;
  button.textContent=needsEmailOtp&&!quoteEmailChallenge?'Solicitando código...':'Guardando solicitud...';
  try{
   for(const file of files){
    const fileError=await V.verifyFile(file,{allowDocx:cfg.allowQuoteDocx===true});
    if(fileError)throw new Error(file.name+': '+fileError);
   }
   // Paso 1: solicitar un código real; todavía no se guarda la cotización.
   if(needsEmailOtp&&(!quoteEmailChallenge||quoteEmailChallenge.email!==values.correo)){
    const result=await invokeFunction('quote-email-challenge',{
     correo:values.correo,turnstile_token:turnstileToken
    });
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(result?.challenge_id||''))
     throw new Error('No se pudo iniciar la verificación de correo.');
    if(getFormValues().correo!==values.correo)throw new Error('Cambió el correo. Solicita un código para la dirección actual.');
    const seconds=Number(result.expires_in);
    if(!Number.isFinite(seconds)||seconds<=0||seconds>600)throw new Error('Vigencia de código no válida. Solicita otro código.');
    quoteEmailChallenge={
     id:result.challenge_id,email:values.correo,
     expiresAt:Date.now()+seconds*1000
    };
    $('request-email-verification').hidden=false;
    $('req-email-otp').value='';
    message('Solicitamos un código para tu correo. Escríbelo y completa otra vez la verificación anti-bots para registrar la solicitud.','info','form-result');
    return;
   }
   const result=await createRequest(values,files);
   requestForm.inert=false;
   showConfirmation(result,values);
   quoteEmailChallenge=null;
   $('request-email-verification').hidden=true;
   $('request-form').reset();
   $('corporate-fields').hidden=true;$('file-list').innerHTML='';
   formErrors({});
  }catch(e){
   requestForm.inert=false;
   if(e?.fields&&typeof e.fields==='object')formErrors(e.fields);
   if(!demo&&e?.fields?.email_otp_code&&cfg.quoteEmailVerification!==true){
    cfg.quoteEmailVerification=true;
    quoteEmailChallenge=null;
    $('request-email-verification').hidden=true;
    $('req-email-otp').value='';
    formErrors({});
    message('Ahora es necesario verificar tu correo. Completa la verificación anti-bots y pulsa Solicitar código. Conservamos tus datos y adjuntos.','info','form-result');
    return;
   }
   if(needsEmailOtp&&e?.fields?.email_otp_code){
    message('No se confirmó el código. Revisa los seis dígitos o solicita otro. Conservamos tus datos y adjuntos.','error','form-result');
    return;
   }
   const recoveryHelp=!demo&&cfg.quoteReceiptRecovery===true
    ? ' Conservamos tus datos; reintenta sin modificarlos para recuperar el folio si ya se registró.'
    : ' Conservamos tus datos. Si la conexión falló, confirma con SEFEL si existe un folio antes de repetir el envío.';
   message('No pudimos confirmar el resultado: '+formatError(e)+'.'+recoveryHelp,'error','form-result');
  }finally{
   requestForm.inert=false;
   quoteSubmissionInFlight=false;
   turnstileToken='';
   button.textContent=!demo&&cfg.quoteEmailVerification===true?(quoteEmailChallenge?'Confirmar correo y enviar solicitud':'Solicitar código'):'Enviar solicitud';
   let captchaResetFailed=false;
   try{
    if(!demo&&turnstileWidgetId!==null&&window.turnstile?.reset)
     window.turnstile.reset(turnstileWidgetId);
   }catch{
    turnstileToken='';
    captchaResetFailed=true;
   }finally{
    refreshTurnstileState();
    if(captchaResetFailed){
     const notice=$('turnstile-notice');
     notice.hidden=false;
     notice.textContent='No fue posible reiniciar la verificación anti-bots. Antes de recargar, guarda una copia de los datos y confirma con SEFEL si la solicitud llegó.';
    }
   }
  }
 }
 async function fetchPublicProjects(){
  if(demo)return data.projects.filter(p=>p.publicado&&p.autoriza_publicacion&&!V.title(p.nombre,'proyecto')&&!V.description(p.descripcion,{minimum:20,words:4,maximum:2000}));
  const {data:items,error}=await sb.from('proyecto').select('id,nombre,descripcion,ficha_tecnica,comuna,portada_ruta').eq('publicado',true).eq('autoriza_publicacion',true).order('creado_en',{ascending:false});
  if(error)throw error;return items||[];
 }
 function imageUrl(path){
  if(!path)return null;
  if(demo)return path;
  return sb.storage.from('portafolio').getPublicUrl(path).data.publicUrl;
 }
 function renderPortfolio(items){
  const html=items.map(p=>{
   const image=imageUrl(p.portada_ruta);
   const src=image?safeUrl(image):null;
   return `<article class="project-card"><div class="project-photo">${src&&src!=='#'?`<img src="${escapeHtml(src)}" alt="${escapeHtml(p.nombre)}">`:'▰'}</div><div class="project-content"><h3>${escapeHtml(p.nombre)}</h3><p>${escapeHtml(p.comuna||'Ñuble y Biobío')}</p><p>${escapeHtml(p.ficha_tecnica||p.descripcion||'Proyecto de ingeniería y construcción')}</p>${demo?'<span class="badge amber">Contenido demostrativo</span>':''}</div></article>`;
  }).join('');
  $('public-projects').innerHTML=html||showEmpty('No hay proyectos públicos aún. Cuando SEFEL publique proyectos autorizados aparecerán aquí.');
  $('home-projects').innerHTML=items.slice(0,3).map(p=>{
   const src=imageUrl(p.portada_ruta);return `<article class="project-card"><div class="project-photo">${src&&safeUrl(src)!=='#'?`<img src="${escapeHtml(src)}" alt="${escapeHtml(p.nombre)}">`:'▰'}</div><div class="project-content"><h3>${escapeHtml(p.nombre)}</h3><p>${escapeHtml(p.ficha_tecnica||p.descripcion)}</p>${demo?'<span class="badge amber">Ejemplo ficticio</span>':''}</div></article>`;
  }).join('')||showEmpty('Pronto podrás conocer los proyectos publicados y autorizados de SEFEL.');
 }
 async function refreshPublic(){const items=await fetchPublicProjects();renderPortfolio(items);}
 async function getDemoFolder(code){
  if(Date.now()<data.folderUntil)return {error:'Acceso bloqueado durante 15 minutos.',bloqueado:true};
  const item=data.codes[code];
  if(!item||Date.now()>item.expires){data.folderTries++;if(data.folderTries>=3)data.folderUntil=Date.now()+15*60000;persist();return {error:data.folderUntil>Date.now()?'Acceso bloqueado durante 15 minutos.':`Código incorrecto. Intentos restantes: ${Math.max(0,3-data.folderTries)}.`};}
  const project=data.projects.find(p=>p.id===item.projectId);
  if(!project)return {error:'Proyecto no encontrado.'};
  data.folderTries=0;persist();
  return {ok:true,proyecto:project,fotos:data.assets.filter(a=>a.proyecto_id===project.id&&a.kind==='foto').map(a=>({id:a.id,descripcion:a.descripcion,semana:a.semana,url:a.url||null})),documentos:data.assets.filter(a=>a.proyecto_id===project.id&&a.kind==='documento'&&a.visible_cliente).map(a=>({id:a.id,nombre:a.nombre,tipo:'Documento',url:a.url||null}))};
 }
 function resetFolder(focus=true){
  folderRequestId++;
  $('folder-result').hidden=true;$('folder-result').innerHTML='';
  $('folder-entry').hidden=false;
  $('folder-code').value='';$('folder-error').textContent='';
  const submit=$('folder-form').querySelector('button[type="submit"]');if(submit)submit.disabled=false;
  if(focus){$('folder-code').focus();window.scrollTo({top:0,behavior:'auto'});}
 }
 function renderFolder(res){
  const p=res.proyecto,photos=res.fotos||[],docs=res.documentos||[];
  $('folder-result').innerHTML=`<div class="card"><div class="admin-toolbar"><span class="badge green">✓ Acceso de solo lectura</span><button class="btn btn-secondary small" type="button" id="folder-back">← Volver a ingresar código</button></div><h2 style="margin-top:16px">${escapeHtml(p.nombre)}</h2><p class="muted">${escapeHtml(p.comuna||'')} · ${escapeHtml(p.estado||'')}</p><p>${escapeHtml(p.descripcion||'')}</p></div><div class="card"><h3>Fotografías de avance</h3><div class="folder-image-grid">${photos.map(x=>`<div class="folder-image">${x.url&&safeUrl(x.url)!=='#'?`<img src="${escapeHtml(safeUrl(x.url))}" alt="${escapeHtml(x.descripcion||'Avance de obra')}">`:'<div class="project-photo">▰</div>'}<p>Semana ${escapeHtml(x.semana??'—')} · ${escapeHtml(x.descripcion||'Fotografía de avance')}</p></div>`).join('')||'<p class="muted">Aún no hay fotos disponibles.</p>'}</div></div><div class="card"><h3>Documentos autorizados</h3>${docs.map(x=>`<div class="folder-document"><span>📄 ${escapeHtml(x.nombre)}</span>${x.url&&safeUrl(x.url)!=='#'?`<a href="${escapeHtml(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">Abrir documento</a>`:'<span class="muted">Vista demo, sin archivo real</span>'}</div>`).join('')||'<p class="muted">Aún no hay documentos visibles para este proyecto.</p>'}<p class="field-help">${demo?'Demostración local: no usa Storage.':'Los enlaces privados caducan 5 minutos después de la consulta.'}</p></div>`;
  $('folder-entry').hidden=true;$('folder-result').hidden=false;$('folder-code').value='';
  $('folder-back').addEventListener('click',()=>resetFolder());$('folder-back').focus();
 }
 async function handleFolder(event){
  event.preventDefault();$('folder-error').textContent='';
  const code=$('folder-code').value.trim().toUpperCase();
  if(!/^[A-HJ-NP-Z2-9]{20}$/.test(code)){$('folder-error').textContent='Ingresa un código válido de 20 caracteres (sin I, O, 0 ni 1).';return;}
  const seq=++folderRequestId;
  const submit=$('folder-form').querySelector('button[type="submit"]');if(submit)submit.disabled=true;
  try{
   const result=demo?await getDemoFolder(code):await invokeFunction('project-access',{codigo:code});
   if(seq!==folderRequestId||currentView!=='carpeta')return;
   if(result.error)throw new Error(result.error);
   renderFolder(result);
  }catch(e){if(seq===folderRequestId&&currentView==='carpeta')$('folder-error').textContent=formatError(e);}
  finally{if(seq===folderRequestId&&submit)submit.disabled=false;}
 }
 // El rol cliente depende de una fila propia protegida por RLS, NO de metadata.
 async function loadClientProfile(user){
  const lookup=await sb.from('cuenta_cliente').select('nombre').eq('user_id',user.id).maybeSingle();
  if(lookup.error)throw lookup.error;
  if(lookup.data)return lookup.data;
  const name=V.t(user.user_metadata?.nombre_cliente||'');
  if(user.email_confirmed_at&&user.user_metadata?.registro_cliente===true&&!V.clientName(name)){
   const inserted=await sb.from('cuenta_cliente').insert({user_id:user.id,nombre:name}).select('nombre').single();
   if(!inserted.error)return inserted.data;
   if(inserted.error.code==='23505'){
    const retry=await sb.from('cuenta_cliente').select('nombre').eq('user_id',user.id).maybeSingle();
    if(retry.error)throw retry.error;
    return retry.data;
   }
   throw inserted.error;
  }
  return null;
 }
 // Validación de registro en línea; no confundir foco del navegador con datos aceptados.
 const clientRegisterFields={
  nombre:['client-register-name','client-register-name-error'],
  rut:['client-register-rut','client-register-rut-error'],
  correo:['client-register-email','client-register-email-error'],
  contrasena:['client-register-password','client-register-password-error'],
  confirmacion:['client-register-confirm','client-register-confirm-error']
 };
 function validateClientRegisterField(kind){
  const ids=clientRegisterFields[kind],field=$(ids[0]),value=field.value;
  let error=null;
  if(kind==='nombre')error=V.clientName(value);
  else if(kind==='rut')error=rutOk(value)?null:'Ingresa un RUT chileno válido, con dígito verificador.';
  else if(kind==='correo')error=V.email(value);
  else if(kind==='contrasena')error=value.length<12?'Escribe una contraseña de al menos 12 caracteres.':null;
  else if(kind==='confirmacion')error=!value?'Confirma tu nueva contraseña.':value!==$('client-register-password').value?'Las contraseñas no coinciden.':null;
  field.setAttribute('aria-invalid',String(Boolean(error)));
  $(ids[1]).textContent=error||'';
  return error;
 }
 function clearClientRegisterErrors(){
  for(const ids of Object.values(clientRegisterFields)){
   $(ids[0]).removeAttribute('aria-invalid');
   $(ids[1]).textContent='';
  }
  $('client-register-feedback').textContent='';
 }
 function showClientRegistration(open){
  signupOpen=Boolean(open&&!demo&&!logged);
  $('login-block').hidden=signupOpen||logged;
  $('client-register-block').hidden=!signupOpen;
  if(signupOpen){clearClientRegisterErrors();$('client-register-name').focus();}
 }
 async function registerClient(event){
  event.preventDefault();
  if(demo||!sb)return;
  const feedback=$('client-register-feedback'),name=V.t($('client-register-name').value),
   rut=V.t($('client-register-rut').value),
   email=V.t($('client-register-email').value).toLowerCase(),
   password=$('client-register-password').value,confirmation=$('client-register-confirm').value;
  const issues=Object.fromEntries(Object.keys(clientRegisterFields).map(kind=>[kind,validateClientRegisterField(kind)]));
  const firstError=Object.keys(issues).find(kind=>Boolean(issues[kind]));
  if(firstError){
   feedback.textContent='Corrige los campos marcados antes de crear tu cuenta.';
   $(clientRegisterFields[firstError][0]).focus();
   return;
  }
  if(!$('client-register-consent').checked){feedback.textContent='Debes aceptar el tratamiento de datos para crear la cuenta.';return;}
  const button=$('client-register-submit');button.disabled=true;feedback.textContent='';
  try{
   const {data:result,error}=await sb.auth.signUp({
    email,password,options:{emailRedirectTo:location.origin+location.pathname,
     data:{nombre_cliente:name,registro_cliente:true,rut_persona:rut,sefel_tipo_cuenta:'cliente'}}
   });
   if(error)throw error;
   if(Array.isArray(result?.user?.identities)&&result.user.identities.length===0)
    throw new Error('Este correo ya está asociado a una cuenta SEFEL. Inicia sesión o recupera tu contraseña.');
   signupOpen=false;$('client-register-form').reset();clearClientRegisterErrors();
   $('login-email').value=email;
   $('client-register-block').hidden=true;$('login-block').hidden=false;
   const registeredNotice=result?.session
    ? 'Tu cuenta de SEFEL está activa. Ya puedes acceder.'
    : 'Registro recibido. Confirma tu correo antes de iniciar sesión. Si no llega el mensaje, puedes reenviar la confirmación desde esta pantalla.';
   $('login-registration-feedback').textContent=registeredNotice;
   showToast(registeredNotice,result?.session?'success':'info');
   if(result?.session)await displayAuth();
  }catch(error){
   const detail=String(error?.message||'').toLowerCase();
   feedback.textContent=/already registered|email_exists|correo ya está asociado|identidad_persona|database error saving new user|23505/.test(detail)
    ?'No se pudo crear la cuenta. El correo o el RUT puede estar asociado a otra cuenta, o el administrador debe completar primero el RUT de las cuentas activas anteriores.'
    :'No fue posible completar el registro. '+formatError(error);
  }
  finally{button.disabled=false;}
 }
 function initSupabase(){
  const ok=typeof window.supabase?.createClient==='function'&&cfg.supabaseUrl&&cfg.publishableKey;
  if(!ok){message('Para usar el modo live configura la URL y la clave pública de Supabase, y sirve el sitio con conexión a Internet.','error');return false;}
  // Supabase agrega sus tokens al fragmento de redirectTo; si termina en
  // #admin#access_token=..., el fragmento no es válido para supabase-js.
  // Normalizamos antes de crear el cliente, sin registrar ni exponer tokens.
  if(/^#admin#(?:access_token|refresh_token|type|error|error_code)=/.test(location.hash)){
   history.replaceState(history.state,'',location.pathname+location.search+'#'+location.hash.slice('#admin#'.length));
  }
  // Capturamos el enlace antes de que Supabase limpie los tokens de la URL.
  const authParams=new URLSearchParams(location.hash.slice(1));
  const fromEmailLink=authParams.has('access_token')||authParams.has('refresh_token')||['invite','recovery','signup','email'].includes(authParams.get('type'));
  // Solo los enlaces especiales permiten mostrar el formulario de activación.
  const linkType=authParams.get('type');
  if(['invite','recovery'].includes(linkType))passwordFlow=linkType;
  sb=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  sb.auth.onAuthStateChange((event,session)=>{
   // El inicio manual tiene su propia comprobación de usuario y permisos.
   // SIGNED_IN/INITIAL_SESSION pueden duplicar esa comprobación y anularla.
   if(signInInFlight&&['SIGNED_IN','INITIAL_SESSION'].includes(event))return;
   // Los eventos que cambian la identidad invalidan respuestas de verificaciones
   // iniciadas con una sesión anterior, incluso antes del siguiente setTimeout.
   if(['SIGNED_IN','SIGNED_OUT','PASSWORD_RECOVERY'].includes(event))authViewCheckId++;
   if(event==='PASSWORD_RECOVERY')passwordFlow='recovery';
   if(event==='SIGNED_OUT')passwordFlow=null;
   if(!['INITIAL_SESSION','SIGNED_IN','SIGNED_OUT','PASSWORD_RECOVERY'].includes(event))return;
   // Las llamadas de Auth deben ejecutarse fuera del callback para evitar bloqueos.
   setTimeout(()=>{
    if(signInInFlight&&['SIGNED_IN','INITIAL_SESSION'].includes(event))return;
    if(session&&(fromEmailLink||event==='PASSWORD_RECOVERY'))showView('admin');
    displayAuth().catch(e=>message('No se pudo cargar la sesión de la intranet: '+formatError(e)));
   },0);
  });
  return true;
 }
 // El nombre se obtiene del perfil autorizado de Supabase, nunca del correo ni de datos del formulario.
 function updateHeaderAccount(){
  const button=$('header-account');
  const greeting=logged?('Hola, '+(staffName||'Usuario SEFEL')):'Iniciar sesión';
  const shortGreeting=logged?('Hola, '+((staffName||'Usuario').split(/\s+/)[0])):'Iniciar sesión';
  $('header-account-label').textContent=greeting;
  $('header-account-mobile').textContent=shortGreeting;
  button.setAttribute('aria-label',logged?(staffRole==='cliente'?'Abrir mi cuenta de cliente en SEFEL':'Abrir panel de gestión de '+(staffName||'SEFEL')):'Iniciar sesión en SEFEL');
  button.title=logged?greeting+' · Ir a mi panel':'Acceso del personal';
  button.classList.toggle('signed-in',logged);
 }
 // Evita que una sesión revocada siga mostrando información privada en memoria.
 function clearStaffPrivateState(){
  staffAccessEpoch++;
  registeredClientsLoadId++;staffLoadId++;staffPage=0;staffSearch='';
  requests=[];projects=[];clients=[];emails=[];staffRecords=[];selectedRequest=null;clientRequests=[];clientRequestClaim=null;clientRequestLoadId++;
  registeredClientsPage=0;registeredClientsSearch='';
  clearClientPrivateState();
  for(const id of [
   'requests-body','stats','project-list','email-body','staff-list',
   'registered-clients-body','request-detail','registered-clients-feedback','client-requests-list','client-requests-feedback','client-request-link-feedback','client-request-code-help',
   'staff-feedback','staff-directory-feedback','staff-page-label','assets-list','project-feedback','service-feedback',
   'service-admin-list','project-client','assets-project','registered-clients-page-label'
  ]){
   const el=$(id);
   if(el)el.textContent='';
  }
  // Los select contienen nombres y correos de clientes obtenidos de Supabase;
  // borrar las opciones, no solo el valor seleccionado.
  $('project-client').innerHTML='<option value="">Sin cliente asociado</option>';
  $('assets-project').innerHTML='<option value="">Selecciona un proyecto</option>';
  for(const id of ['project-form','service-add-form','staff-invite-form']){
   const form=$(id);
   if(typeof form?.reset==='function')form.reset();
  }
  $('assets-file').value='';
  $('registered-clients-search').value='';
  $('staff-search').value='';$('staff-prev').disabled=true;$('staff-next').disabled=true;
  $('request-detail').hidden=true;
 }
 // Solo revalidar al volver a la intranet, no con cada pulsación de tecla.
 async function recheckStaffOnResume(){
  if(demo||!sb||currentView!=='admin'||staffRecheckInFlight||signInInFlight)return;
  if(Date.now()-lastStaffRecheck<15000)return;
  staffRecheckInFlight=true;lastStaffRecheck=Date.now();
  try{
   await displayAuth();
  }catch(error){
   clearStaffPrivateState();
   logged=false;staffRole='consulta';staffName='';staffEmail='';
   updateHeaderAccount();
   $('admin-block').hidden=true;$('client-block').hidden=true;
   $('operator-password-panel').hidden=true;
   $('account-page-intro').hidden=false;
   $('login-block').hidden=false;
   message('No se pudo verificar tu autorización. Por seguridad se ocultó la información privada. Comprueba la conexión y vuelve a ingresar.','error');
  }finally{staffRecheckInFlight=false;}
 }
 async function refreshClientRequests(){
  if(!logged||staffRole!=='cliente'||demo||!sb)return;
  const requestId=++clientRequestLoadId;
  $('client-requests-feedback').textContent='Actualizando tus solicitudes…';
  const {data,error}=await sb.rpc('sefel_cliente_mis_solicitudes');
  if(error)throw error;
  if(requestId!==clientRequestLoadId||!logged||staffRole!=='cliente')return;
  clientRequests=Array.isArray(data)?data:[];
  $('client-requests-feedback').textContent='';
  renderClientRequests();
 }
 function renderClientRequests(){
  const target=$('client-requests-list');
  if(!target)return;
  if(!clientRequests.length){
   target.innerHTML=showEmpty('Todavía no tienes solicitudes vinculadas. Si ya recibiste una cotización, ingresa su folio y verifica el correo de contacto para agregarla.');
   return;
  }
  target.innerHTML=clientRequests.map(req=>{
   const dueDays=req.vigencia_hasta?diasHastaFechaChile(req.vigencia_hasta):null;
   let quoteAction='';
   if(req.estado==='cotizada'){
    quoteAction=dueDays!==null&&dueDays<0
     ?'<p class="client-request-note">El plazo de vigencia terminó. SEFEL actualizará el estado automáticamente.</p>'
     :'<div class="client-request-quote"><p>Revisa la cotización que recibiste en tu correo. Vigencia hasta <strong>'+escapeHtml(fdateOnly(req.vigencia_hasta))+'</strong>.</p><button type="button" class="btn btn-primary" data-client-accept="'+escapeHtml(req.id)+'">Aceptar cotización</button></div>';
   }else if(req.estado==='aceptada'){
    quoteAction='<p class="client-request-note success">Cotización aceptada el '+escapeHtml(fdate(req.aceptada_en))+'. El equipo SEFEL ya puede continuar con la gestión.</p>';
   }else if(req.estado==='vencida'){
    quoteAction='<p class="client-request-note">'+(req.vencida_por==='cotizacion'?'La vigencia de la cotización terminó.':'El plazo de análisis terminó.')+'</p>';
   }else if(req.estado==='cerrada'){
    quoteAction='<p class="client-request-note">Esta solicitud se encuentra cerrada.</p>';
   }else{
    quoteAction='<p class="client-request-note">El equipo SEFEL está revisando los antecedentes de tu solicitud.</p>';
   }
   return '<article class="client-request-card"><div class="client-request-head"><div><strong>'+escapeHtml(folio(req.folio))+'</strong><span class="client-request-date">Recibida el '+escapeHtml(fdate(req.creado_en))+'</span></div>'+readableBadge(req.estado)+'</div><p class="client-request-service"><strong>'+escapeHtml(req.servicio_nombre||req.servicio_id||'Servicio')+'</strong> · '+escapeHtml(req.comuna||'')+'</p><p class="client-request-description">'+escapeHtml(req.descripcion||'')+'</p>'+quoteAction+'</article>';
  }).join('');
  all('[data-client-accept]').forEach(button=>button.addEventListener('click',()=>acceptClientQuote(button.dataset.clientAccept).catch(error=>message(formatError(error)))));
 }
 async function beginClientRequestLink(event){
  event.preventDefault();
  if(!logged||staffRole!=='cliente'||demo||!sb)return;
  const raw=$('client-request-folio').value.trim().toUpperCase(),normalizedFolio=raw.replace(/^SEF-?/,'').replace(/^0+(?=\d)/,''),folioValue=Number(normalizedFolio);
  if(!raw||!/^\d{1,9}$/.test(normalizedFolio)||!Number.isSafeInteger(folioValue)||folioValue<1){$('client-request-link-feedback').textContent='Ingresa un folio válido.';return;}
  const button=$('client-request-link-submit');button.disabled=true;
  $('client-request-link-feedback').textContent='Solicitando código…';
  try{
   const {data,error}=await sb.functions.invoke('client-request-access',{body:{action:'start',folio:folioValue}});
   if(error)throw error;
   if(data?.already_linked){
    $('client-request-link-feedback').textContent='Esta solicitud ya estaba vinculada a tu cuenta.';
    await refreshClientRequests();return;
   }
   if(!data?.challenge_id)throw new Error('No se pudo iniciar la verificación.');
   clientRequestClaim={challengeId:data.challenge_id,folio:folioValue};
   $('client-request-code-panel').hidden=false;
   $('client-request-code-help').textContent=data.message||'Si el folio corresponde a una solicitud disponible, enviaremos un código al correo de contacto registrado.';
   $('client-request-code').value='';
   $('client-request-link-feedback').textContent='Revisa el correo de contacto de la solicitud. El código dura 10 minutos.';
   $('client-request-code').focus();
  }catch(error){
   $('client-request-link-feedback').textContent=formatError(error);
  }finally{button.disabled=false;}
 }
 async function confirmClientRequestLink(event){
  event.preventDefault();
  if(!logged||staffRole!=='cliente'||demo||!sb||!clientRequestClaim)return;
  const code=$('client-request-code').value.trim();
  if(!/^\\d{6}$/.test(code)){$('client-request-link-feedback').textContent='El código debe tener seis dígitos.';return;}
  const button=$('client-request-code-submit');button.disabled=true;
  $('client-request-link-feedback').textContent='Verificando código y comparando los nombres…';
  try{
   const {data:check,error:checkError}=await sb.functions.invoke('client-request-access',{
    body:{action:'check_name',challenge_id:clientRequestClaim.challengeId,code}
   });
   if(checkError)throw checkError;
   if(!check?.ok)throw new Error('No pudimos comprobar los datos. Inténtalo nuevamente.');
   if(check.name_mismatch){
    const approved=await showSefelDialog({
     title:'Los nombres no coinciden',
     message:'El nombre guardado en la solicitud es distinto del nombre de tu cuenta de cliente. SEFEL conservará el nombre original de la solicitud como antecedente histórico. Si confirmas que ambos registros te pertenecen, puedes continuar con la vinculación.',
     actionLabel:'Vincular igualmente',kind:'warning'
    });
    if(!approved){
     $('client-request-link-feedback').textContent='No se realizó ningún cambio. Puedes revisar los datos y volver a intentarlo.';
     return;
    }
   }
   $('client-request-link-feedback').textContent='Código verificado. Vinculando solicitud…';
   const {data,error}=await sb.functions.invoke('client-request-access',{
    body:{action:'confirm',challenge_id:clientRequestClaim.challengeId,code}
   });
   if(error)throw error;
   if(!data?.ok)throw new Error('No se pudo vincular la solicitud.');
   clientRequestClaim=null;
   $('client-request-code-panel').hidden=true;
   $('client-request-link-form').reset();$('client-request-code-form').reset();
   await refreshClientRequests();
   $('client-request-link-feedback').textContent='Solicitud vinculada correctamente. El nombre original de la solicitud se conserva como registro histórico.';
  }catch(error){
   $('client-request-link-feedback').textContent=formatError(error);
  }finally{button.disabled=false;}
 }
 function cancelClientRequestLink(){
  clientRequestClaim=null;
  $('client-request-code-panel').hidden=true;
  $('client-request-code-form').reset();
  $('client-request-link-feedback').textContent='Verificación cancelada. Puedes solicitar otro código cuando lo necesites.';
 }
 async function acceptClientQuote(id){
  if(!logged||staffRole!=='cliente'||demo||!sb)return;
  const request=clientRequests.find(item=>item.id===id);
  if(!request||request.estado!=='cotizada')return;
  const approved=await showSefelDialog({
   title:'¿Aceptar esta cotización?',
   message:'Vas a confirmar la cotización de '+folio(request.folio)+'. Al aceptarla, SEFEL registrará la fecha y hora y el equipo podrá continuar con la gestión.',
   actionLabel:'Aceptar cotización',kind:'info'
  });
  if(!approved)return;
  const button=all('[data-client-accept]').find(item=>item.dataset.clientAccept===id);
  if(button)button.disabled=true;
  try{
   const {data,error}=await sb.rpc('sefel_cliente_aceptar_cotizacion',{p_solicitud_id:id});
   if(error)throw error;
   await refreshClientRequests();
   if(data?.accepted){
    await showSefelDialog({title:'Cotización aceptada',message:'Tu aceptación quedó registrada correctamente. El equipo SEFEL podrá continuar con la solicitud.',actionLabel:'Aceptar',kind:'success',notice:true});
   }else if(data?.estado==='vencida'){
    await showSefelDialog({title:'La cotización venció',message:'El plazo de vigencia terminó antes de tu confirmación. La solicitud quedó registrada como Vencida.',actionLabel:'Aceptar',kind:'warning',notice:true});
   }
  }catch(error){
   message(formatError(error));
   if(button)button.disabled=false;
  }
 }
 async function displayAuth(){
  const checkId=++authViewCheckId;
  const previousAuthorizedStaff=logged&&staffRole!=='cliente';
  const previousClientEmail=logged&&staffRole==='cliente'?staffEmail:'';
  const previousStaffRole=staffRole,previousStaffEmail=staffEmail;
  if(demo){
   $('demo-login').hidden=false;$('demo-roles').hidden=false;
   logged=logged===true;staffName=logged?(staffRole==='operador'?'Operador':'Administrador'):'';
  }else if(!sb)return null;
  else{
   // Calcular el resultado sin tocar el estado global hasta completar las consultas.
   // Si hay cierre o cambio de sesión durante un await, descartar su respuesta.
   let nextLogged=false,nextRole='consulta',nextName='',nextEmail='';
   const {data:{user},error}=await sb.auth.getUser();
   if(checkId!==authViewCheckId)return null;
   if(error){
    // Un error de red o de verificación no demuestra que la cuenta esté inactiva.
    if(signInInFlight)throw error;
   }
   if(!error&&user){
    const {data:profile,error:staffError}=await sb.from('administrador')
     .select('nombre,rol,activo').eq('id',user.id).maybeSingle();
    if(checkId!==authViewCheckId)return null;
    if(staffError)throw staffError;
    nextEmail=user.email||'';
    if(profile){
     // El personal inactivo no puede registrarse como cliente para evadir restricciones.
     nextLogged=!!profile.activo;nextRole=profile.rol||'consulta';
     nextName=nextLogged?String(profile.nombre||'').replace(/\s+/g,' ').trim():'';
    }else{
     const customer=await loadClientProfile(user);
     if(checkId!==authViewCheckId)return null;
     nextLogged=!!customer;nextRole=customer?'cliente':'consulta';
     nextName=customer?String(customer.nombre||'').replace(/\s+/g,' ').trim():'';
    }
   }
   if(checkId!==authViewCheckId)return null;
   logged=nextLogged;staffRole=nextRole;staffName=nextName;staffEmail=nextEmail;
   if(previousClientEmail&&(!logged||staffRole!=='cliente'||previousClientEmail!==staffEmail))clearClientPrivateState();
  }
  if(previousAuthorizedStaff&&(!logged||staffRole==='cliente'||
      previousStaffRole!==staffRole||previousStaffEmail!==staffEmail)){
   clearStaffPrivateState();
  }
  updateHeaderAccount();
  $('account-page-intro').hidden=logged;
  if(!logged||staffRole!=='administrador')registeredClientsLoadId++;
  const isClient=logged&&staffRole==='cliente',isStaff=logged&&!isClient;
  $('login-block').hidden=logged||signupOpen;
  $('client-register-block').hidden=logged||!signupOpen;
  $('client-block').hidden=!isClient;
  $('admin-block').hidden=!isStaff;
  if(!logged)$('operator-password-panel').hidden=true;
  if(isClient){
   $('client-user-line').textContent=staffName+' · '+staffEmail+' · Cliente';
   setRoleControls();
   refreshClientRequests().catch(error=>{$('client-requests-feedback').textContent='No pudimos cargar tus solicitudes. Intenta actualizar.';console.warn('Solicitudes del cliente',formatError(error));});
  }else if(isStaff){
   $('admin-user-line').textContent=demo?'Modo demostración local · sin autenticar':
    `${staffEmail} · ${staffRole==='consulta'?'Consulta (solo lectura)':staffRole==='operador'?'Operador':'Administrador'}`;
   setRoleControls();
   await refreshDashboard();
   if(checkId!==authViewCheckId)return null;
   if(staffRole==='administrador')fetchStaff().catch(e=>{$('staff-feedback').textContent=formatError(e);});
  }
  return checkId===authViewCheckId?logged:null;
 }
 async function signIn(event){
  event.preventDefault();
  if(signInInFlight)return;
  $('login-error').textContent='';
  if(demo){$('login-error').textContent='Usa el botón “Entrar en la demostración local”.';return;}
  if(!sb){$('login-error').textContent='Supabase aún no está configurado.';return;}
  signInInFlight=true;
  authViewCheckId++;
  const form=$('login-form');
  const button=form?.querySelector('button[type="submit"]');
  if(button)button.disabled=true;
  // Una sesión normal no debe abrir el formulario de invitación.
  passwordFlow=null;
  try{
   const e=$('login-email').value.trim(),p=$('login-pass').value;
   const {error}=await sb.auth.signInWithPassword({email:e,password:p});
   if(error){$('login-error').textContent='Correo o contraseña incorrectos, o no se pudo conectar.';return;}
   const result=await displayAuth();
   if(result===false){
    await sb.auth.signOut();
    $('login-error').textContent='No se encontró una cuenta de SEFEL activa para este correo.';
   }else if(result===null){
    $('login-error').textContent='La sesión cambió durante la verificación. Vuelve a iniciar sesión.';
   }
  }catch(error){
   $('login-error').textContent='No se pudo verificar tu sesión o cargar el panel. Comprueba la conexión y vuelve a intentar.';
  }finally{
   signInInFlight=false;
   if(button)button.disabled=false;
  }
 }
 async function requestPasswordRecovery(){
  if(demo||!sb)return;
  const email=V.t($('login-email').value).toLowerCase();
  const validation=V.email(email);
  const feedback=$('login-recovery-feedback');
  if(validation){feedback.textContent=validation;$('login-email').focus();return;}
  const button=$('login-recovery');button.disabled=true;feedback.textContent='Enviando enlace de acceso…';
  try{
   const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
   if(error)throw error;
   feedback.textContent='Si el correo corresponde a una cuenta, recibirás un enlace para establecer tu contraseña. Revisa también Spam.';
  }catch(e){console.warn('Restablecimiento de contraseña:',formatError(e));feedback.textContent='No se pudo solicitar el enlace. Revisa la configuración de correos de Supabase.';}
  finally{button.disabled=false;}
 }
 async function resendSignupConfirmation(){
  // Supabase Auth envía el correo y aplica límites del servidor.
  // El límite local evita pulsaciones repetidas y no revela cuentas existentes.
  if(demo||!sb)return;
  const email=V.t($('login-email').value).toLowerCase();
  const validation=V.email(email);
  const feedback=$('login-recovery-feedback');
  if(validation){feedback.textContent=validation;$('login-email').focus();return;}
  if(Date.now()-lastConfirmationResendAt<60000){
   feedback.textContent='Ya solicitaste un envío. Comprueba tu correo y espera un minuto antes de intentarlo otra vez.';
   return;
  }
  const button=$('login-resend-confirmation');
  button.disabled=true;lastConfirmationResendAt=Date.now();
  feedback.textContent='Solicitando correo de confirmación…';
  try{
   const {error}=await sb.auth.resend({
    type:'signup',email,options:{emailRedirectTo:location.origin+location.pathname}
   });
   if(error)throw error;
   feedback.textContent='Si existe una cuenta pendiente de confirmación para ese correo, recibirás un enlace. Revisa también Spam.';
  }catch(_error){
   feedback.textContent='No fue posible tramitar el envío. Revisa tu conexión o inténtalo más tarde.';
  }finally{button.disabled=false;}
 }
 async function signOut(){
  authViewCheckId++;
  // Ocultar inmediatamente cualquier contenido privado, aun si Auth tarda
  // en responder al cierre de sesión.
  clearStaffPrivateState();
  if(!demo&&sb)await sb.auth.signOut();
  logged=false;passwordFlow=null;signupOpen=false;staffName='';staffEmail='';selectedRequest=null;
  registeredClientsLoadId++;registeredClientsPage=0;registeredClientsSearch='';
  $('account-page-intro').hidden=false;
  $('registered-clients-search').value='';
  $('registered-clients-body').innerHTML='<tr><td colspan="5">Inicia sesión como administrador para consultar clientes registrados.</td></tr>';
  updateHeaderAccount();
  $('operator-password-panel').hidden=true;
  $('operator-password-form').reset();
  $('operator-password-feedback').textContent='';
  $('request-detail').hidden=true;
  $('admin-block').hidden=true;$('client-block').hidden=true;$('client-register-block').hidden=true;$('login-block').hidden=false;$('login-pass').value='';
 }
 // Los datos originales de cada solicitud prevalecen sobre el contacto compartido.
 // Solicitudes previas a la migración siguen usando su relación cliente.
 function renderContactPhone(raw){
  if(!raw)return '—';
  const formatted=V.formatPhone(raw);
  return escapeHtml(formatted||raw)+(formatted?'':' <span class="tag-invalid">Teléfono inválido · revisar</span>');
 }
 function renderContactRut(raw){
  if(!raw)return '—';
  if(!rutOk(raw))return escapeHtml(raw)+' <span class="tag-invalid">RUT inválido · revisar</span>';
  const [digits,dv]=String(raw).replace(/[.\s]/g,'').toUpperCase().split('-');
  return escapeHtml(digits.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+'-'+dv);
 }
 function withRequestContactSnapshot(request){
  const client=request.cliente;
  if(!request.contacto_origen&&!request.contacto_nombre)return request;
  const company=request.empresa_rut_enviada
   ? {
       rut_empresa:request.empresa_rut_enviada,
       razon_social:request.empresa_razon_social_enviada??'' }
   : null;
  return {
   ...request,
   cliente:{...client,
    nombre:request.contacto_nombre??'',
    correo:request.contacto_correo??'',
    telefono:request.contacto_telefono??'',
    empresa:company
   }
  };
 }
 async function refreshDashboard(){
  if(!logged||staffRole==='cliente')return;
  const currentEpoch=staffAccessEpoch;
  if(demo){applyDemoDeadlines();requests=[...data.requests];projects=[...data.projects];clients=[...data.clients];emails=[...data.emails];}
  else{
   const canReadAdminData=staffRole==='administrador';
   const [r,p,c,n]=await Promise.all([
    sb.from('solicitud').select('*,cliente:cliente_id(id,nombre,correo,telefono,empresa:empresa_id(rut_empresa,razon_social)),servicio:servicio_id(nombre)').order('creado_en',{ascending:false}).limit(300),
    canReadAdminData?sb.from('proyecto').select('*').order('creado_en',{ascending:false}).limit(150):Promise.resolve({data:[],error:null}),
    sb.from('cliente').select('id,nombre,correo,empresa:empresa_id(rut_empresa,razon_social)').order('nombre').limit(500),
    canReadAdminData?sb.from('notificacion').select('*').order('creada_en',{ascending:false}).limit(300):Promise.resolve({data:[],error:null})
   ]);
   for(const response of [r,p,c,n])if(response.error)throw response.error;
   if(currentEpoch!==staffAccessEpoch||!logged||staffRole==='cliente')return;
   requests=(r.data||[]).map(withRequestContactSnapshot);projects=p.data||[];clients=c.data||[];emails=n.data||[];
  }
  renderStats();renderRequests();renderProjects();renderEmails();renderClientChoices();renderAssetProjectChoices();
  if(!demo)await fetchLiveServices();renderServiceManager();
  if(selectedRequest){const req=requests.find(r=>r.id===selectedRequest);if(req)await viewRequest(req.id);else $('request-detail').hidden=true;}
 }
 function clearClientPrivateState(){
  clientRequests=[];clientRequestClaim=null;clientRequestLoadId++;
  const list=$('client-requests-list');if(list)list.innerHTML='';
  for(const id of ['client-requests-feedback','client-request-link-feedback','client-request-code-help']){const el=$(id);if(el)el.textContent='';}
  const panel=$('client-request-code-panel');if(panel)panel.hidden=true;
  for(const id of ['client-request-link-form','client-request-code-form']){const form=$(id);if(form&&typeof form.reset==='function')form.reset();}
 }
 function requestDeadlineInfo(req){
  if(req.estado==='cerrada')return null;
  if(req.estado==='vencida'){
   const kind=req.vencida_por==='cotizacion'?'cotizacion':'analisis';
   const dueAt=kind==='cotizacion'&&req.vigencia_hasta?Date.parse(req.vigencia_hasta+'T23:59:59Z'):Date.parse(req.analisis_vence_en||req.creado_en);
   return {kind,days:-1,dueAt:Number.isFinite(dueAt)?dueAt:0};
  }
  if(['nueva','en_evaluacion'].includes(req.estado)&&req.analisis_vence_en){
   const dueAt=Date.parse(req.analisis_vence_en);
   return {kind:'analisis',days:Math.ceil((dueAt-Date.now())/86400000),dueAt};
  }
  if(req.estado==='cotizada'&&req.vigencia_hasta){
   const days=diasHastaFechaChile(req.vigencia_hasta);
   return {kind:'cotizacion',days,dueAt:Date.parse(req.vigencia_hasta+'T23:59:59Z')};
  }
  return null;
 }
 function deadlineState(req){
  const info=requestDeadlineInfo(req);
  if(!info)return '';
  const label=info.kind==='cotizacion'?'Cotización':'Análisis';
  if(req.estado==='vencida')return `<span class="badge red">⚠ Venció ${label.toLowerCase()}</span>`;
  if(info.days===null)return '';
  if(info.days<0)return `<span class="badge red">⚠ Plazo de ${label.toLowerCase()} vencido</span>`;
  if(info.days<=3)return `<span class="badge red">⚠ ${label} vence ${info.days===0?'hoy':`en ${info.days} día(s)`}</span>`;
  if(info.days<=7)return `<span class="badge amber">◷ ${label} vence en ${info.days} día(s)</span>`;
  return '';
 }
 function requestQueueRank(req){
  const pending=['nueva','en_evaluacion'].includes(req.estado);
  if(req.estado!=='cerrada'&&(req.prioridad==='urgente'||req.urgente))return 0;
  if(req.estado==='vencida')return 1;
  if(pending&&req.prioridad==='flexible')return 3;
  if(pending)return 2;
  if(req.estado==='aceptada')return 4;
  if(req.estado==='cotizada')return 5;
  return 6;
 }
 function requestDeadlineTimestamp(req){
  const info=requestDeadlineInfo(req);
  return info&&Number.isFinite(info.dueAt)?info.dueAt:Number.MAX_SAFE_INTEGER;
 }
 function applyDemoDeadlines(){
  const now=Date.now(),today=fechaHoyChile();
  for(const req of data.requests){
   if(!req.analisis_vence_en&&req.creado_en)req.analisis_vence_en=new Date(Date.parse(req.creado_en)+30*86400000).toISOString();
   let reason=null;
   if(['nueva','en_evaluacion'].includes(req.estado)&&req.analisis_vence_en&&now>=Date.parse(req.analisis_vence_en))reason='analisis';
   else if(req.estado==='cotizada'&&req.vigencia_hasta&&diasHastaFechaChile(req.vigencia_hasta)<0)reason='cotizacion';
   if(reason){
    const previous=req.estado;
    req.estado='vencida';req.vencida_por=reason;
    req.historial=req.historial||[];
    req.historial.unshift({estado_anterior:previous,estado_nuevo:'vencida',cambiado_en:dateNow()});
   }
  }
  persist();
 }
 function renderStats(){
  const metrics=[['Solicitudes',requests.length],['Recibidas',requests.filter(r=>r.estado==='nueva').length],['En evaluación',requests.filter(r=>r.estado==='en_evaluacion').length],['Aceptadas',requests.filter(r=>r.estado==='aceptada').length],['Vencidas',requests.filter(r=>r.estado==='vencida').length],['Urgentes',requests.filter(r=>r.urgente&&r.estado!=='cerrada').length]];
  $('stats').innerHTML=metrics.map(([label,n])=>`<div class="stat"><strong>${n}</strong><span>${label}</span></div>`).join('');
 }
 function renderRequests(){
  const entries=requests.filter(r=>(currentFilter==='todas'||r.estado===currentFilter)&&(`${folio(r.folio)} ${r.cliente?.nombre||''} ${r.cliente?.correo||''}`).toLowerCase().includes(currentSearch))
   .sort((a,b)=>requestQueueRank(a)-requestQueueRank(b)||requestDeadlineTimestamp(a)-requestDeadlineTimestamp(b)||Date.parse(a.creado_en)-Date.parse(b.creado_en));
  $('requests-body').innerHTML=entries.map(r=>`<tr><td><strong>${folio(r.folio)}</strong></td><td>${fdate(r.creado_en)}</td><td>${escapeHtml(r.cliente?.nombre||'—')}</td><td>${escapeHtml(serviceNames[r.servicio_id]||r.servicio?.nombre||r.servicio_id)}<br><span class="muted">${escapeHtml(r.comuna||'')}</span></td><td>${r.urgente?'<span class="badge red">⚠ Urgente</span> ':r.prioridad==='flexible'?'<span class="badge green">Puede esperar</span> ':''}${deadlineState(r)}</td><td>${readableBadge(r.estado)}</td><td><button class="btn btn-secondary small" type="button" data-request="${escapeHtml(r.id)}">Detalle</button></td></tr>`).join('')||'<tr><td colspan="7">No se encontraron solicitudes.</td></tr>';
  all('[data-request]').forEach(b=>b.addEventListener('click',()=>viewRequest(b.dataset.request).catch(e=>message(formatError(e)))));
 }
 async function viewRequest(id){
  if(!logged||staffRole==='cliente')return;
  const currentEpoch=staffAccessEpoch;
  const r=requests.find(x=>x.id===id);if(!r)return;selectedRequest=id;
  const canWrite=['administrador','operador'].includes(staffRole),canDates=staffRole==='administrador',canEditExpiry=canWrite&&r.estado==='cotizada';const canDeleteRequest=canDates;let attachments=[],history=[];
  if(demo){attachments=r.archivos||[];history=r.historial||[];}
  else{
   const [a,h]=await Promise.all([
    sb.from('archivo_solicitud').select('*').eq('solicitud_id',id),
    sb.from('historial_estado').select('id,estado_anterior,estado_nuevo,cambiado_en,actor_cliente_nombre').eq('solicitud_id',id).order('cambiado_en',{ascending:false})
   ]);
   if(a.error||h.error)throw (a.error||h.error);
   // No emitir enlaces firmados persistentes: cada descarga revisa RLS con la sesión actual.
   attachments=a.data||[];history=h.data||[];
  }
  if(currentEpoch!==staffAccessEpoch||!logged||staffRole==='cliente')return;
  const html=`<div class="admin-toolbar"><div><h3>Detalle ${folio(r.folio)}</h3><p class="muted">Registrada el ${fdate(r.creado_en)}.</p></div><button class="btn btn-secondary small" type="button" id="detail-close">Cerrar detalle</button></div>
   ${r.contacto_origen==='historico'?'<p class="field-help">Contacto histórico: copia de los datos disponibles al migrar; puede no coincidir con el formulario original.</p>':''}<div class="request-details-grid"><p><strong>Cliente</strong>${escapeHtml(r.cliente?.nombre||'—')}</p><p><strong>Correo</strong>${escapeHtml(r.cliente?.correo||'—')}</p><p><strong>Teléfono</strong>${renderContactPhone(r.cliente?.telefono)}</p><p><strong>Empresa</strong>${escapeHtml(r.cliente?.empresa?.razon_social||'Particular')}</p><p><strong>RUT de empresa</strong>${renderContactRut(r.cliente?.empresa?.rut_empresa)}</p><p><strong>Servicio</strong>${escapeHtml(serviceNames[r.servicio_id]||r.servicio?.nombre||'—')}</p><p><strong>Comuna</strong>${escapeHtml(r.comuna)}</p><p><strong>Prioridad</strong>${escapeHtml(priorityLabels[r.prioridad]||(r.urgente?'Urgente':'Normal'))}</p><p><strong>Estado actual</strong>${stateLabels[r.estado]}</p>${r.aceptada_en?`<p><strong>Aceptada por cliente</strong>${fdate(r.aceptada_en)}${history.find(item=>item.estado_nuevo==='aceptada'&&item.actor_cliente_nombre)?` · ${escapeHtml(history.find(item=>item.estado_nuevo==='aceptada').actor_cliente_nombre)}`:''}</p>`:''}<p><strong>Orden de compra</strong>${escapeHtml(r.orden_compra||'—')}</p><p><strong>Centro de costo</strong>${escapeHtml(r.centro_costo||'—')}</p></div>
   <div class="detail-section"><h4>Plazos automáticos</h4><p>${r.cotizada_en?`Cotización enviada el ${fdate(r.cotizada_en)}. Vigencia hasta ${fdateOnly(r.vigencia_hasta)}.`:`Plazo de análisis: vence el ${fdate(r.analisis_vence_en)}.`}</p>${r.estado==='vencida'?`<p><strong>Motivo:</strong> ${r.vencida_por==='cotizacion'?'La cotización superó su vigencia.':'No se completó el análisis dentro de 30 días.'}</p>`:''}<p class="field-help">SEFEL revisa ambos plazos automáticamente cada 15 minutos.</p></div>
   <div class="detail-section"><h4>Descripción</h4><p>${escapeHtml(r.descripcion)}</p></div>
   <div class="detail-section"><h4>Adjuntos (${attachments.length})</h4>${attachments.map((a,index)=>`<div class="folder-document"><span>📎 ${escapeHtml(a.nombre_original||'Documento')}</span>${demo?'<span class="muted">Archivo de demostración</span>':`<button type="button" class="btn btn-secondary small" data-download-attachment="${index}">Descargar</button>`}</div>`).join('')||'<p class="muted">Sin adjuntos.</p>'}</div>
   <div class="detail-section"><h4>Gestionar solicitud</h4><div class="field-grid narrow"><div class="field"><label for="detail-status">Estado</label><select id="detail-status" ${canWrite?'':'disabled'}>${Object.keys(stateLabels).map(k=>`<option value="${k}" ${r.estado===k?'selected':''} ${k==='vencida'&&r.estado!=='vencida'?'disabled':''} ${k==='aceptada'&&r.estado!=='aceptada'?'disabled':''} ${k==='cotizada'&&r.estado==='aceptada'?'disabled':''}>${stateLabels[k]}</option>`).join('')}</select></div><div class="field"><label for="detail-issued">Fecha de recepción (automática)</label><input id="detail-issued" type="date" value="${escapeHtml(r.emitida_en||fechaIngresoChile(r.creado_en))}" disabled aria-describedby="detail-issued-help"><span id="detail-issued-help" class="field-help">Se fija al recibir la solicitud y no puede modificarse.</span></div><div class="field"><label for="detail-expiry">Vigencia de cotización</label><input id="detail-expiry" type="date" value="${escapeHtml(r.vigencia_hasta||'')}" min="${escapeHtml(fechaHoyChile())}" ${canEditExpiry?'':'disabled'}><span class="field-help">Se establece automáticamente por 30 días al marcar la solicitud como Cotizada. Después puedes ajustarla, pero no fijar fechas anteriores a hoy.</span></div></div>${canWrite?'<button id="detail-save" type="button" class="btn btn-primary">Guardar cambios</button>':'<p class="muted">Tu perfil solo puede consultar.</p>'}${canDeleteRequest?'<button id="detail-delete-request" type="button" class="btn btn-secondary" style="margin-left:12px">Eliminar solicitud</button>':''}</div>
   <div class="detail-section"><h4>Historial de estados</h4>${history.map(h=>`<p>${fdate(h.cambiado_en)} · ${escapeHtml(stateLabels[h.estado_anterior]||h.estado_anterior)} → <strong>${escapeHtml(stateLabels[h.estado_nuevo]||h.estado_nuevo)}</strong>${h.actor_cliente_nombre?` · Cliente: ${escapeHtml(h.actor_cliente_nombre)}`:''}</p>`).join('')||'<p class="muted">Todavía no hay cambios.</p>'}</div>`;
  $('request-detail').innerHTML=html;$('request-detail').hidden=false;
  if(!demo){
   all('[data-download-attachment]').forEach(button=>button.addEventListener('click',async()=>{
    if(!logged||staffRole==='cliente'||currentEpoch!==staffAccessEpoch)return;
    const index=Number(button.dataset.downloadAttachment);
    if(!Number.isInteger(index)||index<0||index>=attachments.length)return;
    const file=attachments[index];
    button.disabled=true;
    try{
     // El endpoint autenticado de Storage reevalúa RLS en cada descarga.
     const {data:blob,error}=await sb.storage.from('adjuntos').download(file.ruta_storage);
     if(error)throw error;
     if(!blob||!logged||staffRole==='cliente'||currentEpoch!==staffAccessEpoch)return;
     const objectUrl=URL.createObjectURL(blob);
     const link=document.createElement('a');
     link.href=objectUrl;
     link.download=(String(file.nombre_original||'adjunto').split(/[\/\\]/).pop()||'adjunto').slice(0,160);
     link.rel='noopener noreferrer';
     document.body.appendChild(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
    }catch(error){
     message('No pudimos descargar el adjunto: '+formatError(error),'error');
    }finally{button.disabled=false;}
   }));
  }
  $('detail-close').addEventListener('click',()=>{$('request-detail').hidden=true;selectedRequest=null;});
  if(canWrite)$('detail-save').addEventListener('click',()=>saveRequestChanges(id).catch(e=>message(formatError(e))));
  if(canDeleteRequest)$('detail-delete-request').addEventListener('click',()=>deleteRequest(id).catch(e=>message(formatError(e))));
  $('request-detail').scrollIntoView({behavior:'smooth',block:'start'});
 }
 async function saveRequestChanges(id){
  const r=requests.find(x=>x.id===id);if(!r)return;
  if(!['administrador','operador'].includes(staffRole))throw Error('No tienes permiso para modificar solicitudes.');
  const status=$('detail-status').value;
  const issued=r.emitida_en||fechaIngresoChile(r.creado_en);
  const expiry=$('detail-expiry').value||null;
  const expiryChanged=expiry!==(r.vigencia_hasta||null);
  if(expiryChanged&&status!=='cotizada'){message('La vigencia solo se puede ajustar cuando la solicitud está Cotizada. Guarda primero el estado Cotizada.');return;}
  if(expiryChanged&&status==='cotizada'&&!expiry){message('Una cotización enviada debe conservar una fecha de vencimiento.');return;}
  if(expiryChanged&&expiry&&expiry<fechaHoyChile()){message('No puedes establecer una fecha de vencimiento anterior a hoy.');return;}
  if(expiryChanged&&expiry&&expiry<issued){message('El vencimiento no puede ser anterior a la fecha de recepción.');return;}
  if(!expiryChanged&&status===r.estado){message('No hay cambios para guardar.','success');return;}
  const btn=$('detail-save');btn.disabled=true;
  try{
   if(demo){
    const item=data.requests.find(x=>x.id===id);
    if(expiryChanged)item.vigencia_hasta=expiry;
    if(item.estado!==status){
     const previous=item.estado;
     const analysisAlreadyExpired=status==='cotizada'&&['nueva','en_evaluacion'].includes(previous)&&item.analisis_vence_en&&Date.now()>=Date.parse(item.analisis_vence_en);
     const actualStatus=analysisAlreadyExpired?'vencida':status;
     item.historial.unshift({estado_anterior:previous,estado_nuevo:actualStatus,cambiado_en:dateNow()});
     if(analysisAlreadyExpired){
      item.vencida_por='analisis';
     }else if(status==='cotizada'){
      item.cotizada_en=dateNow();
      item.vigencia_hasta=sumarDiasFecha(fechaHoyChile(),30);
      item.vencida_por=null;
     }else if(status==='vencida'){
      item.vencida_por=previous==='cotizada'?'cotizacion':'analisis';
     }else{
      item.vencida_por=null;
      if(['vencida','cotizada','cerrada'].includes(previous)&&['nueva','en_evaluacion'].includes(status)){
       item.analisis_vence_en=new Date(Date.now()+30*86400000).toISOString();
       item.cotizada_en=null;item.vigencia_hasta=null;
      }
     }
     item.estado=actualStatus;
    }
    // La recepción y el plazo interno son automáticos; solo la vigencia de cotización es editable.
    persist();
   }else{
    if(expiryChanged){
     const result=await sb.rpc('change_request_expiry',{request_id:id,new_expiry:expiry});
     if(result.error)throw result.error;
    }
    if(status!==r.estado){
     const result=await sb.rpc('change_request_status',{request_id:id,new_status:status});
     if(result.error)throw result.error;
    }
   }
   await refreshDashboard();
   const updated=requests.find(item=>item.id===id);
   if(status==='cotizada'&&updated?.estado==='vencida'&&updated.vencida_por==='analisis'){
    message('El plazo interno de 30 días ya había vencido. SEFEL dejó la solicitud en estado Vencida. Revisa si corresponde reabrirla antes de emitir una cotización.','error');
    return;
   }
   message(demo?'Cambio guardado en la demostración local.':'Cambios guardados en Supabase. La fecha de recepción permanece fija.','success');
  }finally{btn.disabled=false;}
 }
 // Primera confirmación: advertencia; segunda: escritura del identificador exacto.
 // Estas preguntas protegen de clics accidentales. Supabase RLS protege el permiso real.
 // Ventanas propias del sitio: ningún dato del formulario se interpreta como HTML.
 function ensureSefelDialog(){
  let dialog=document.getElementById('sefel-action-dialog');
  if(dialog)return dialog;
  dialog=document.createElement('dialog');
  dialog.id='sefel-action-dialog';
  dialog.className='sefel-dialog';
  dialog.setAttribute('aria-labelledby','sefel-dialog-title');
  dialog.setAttribute('aria-describedby','sefel-dialog-message');
  dialog.innerHTML='<form class="sefel-dialog-form"><div class="sefel-dialog-header"><span class="sefel-dialog-mark" aria-hidden="true">!</span><div><p id="sefel-dialog-step" class="sefel-dialog-step"></p><h2 id="sefel-dialog-title"></h2></div></div><p id="sefel-dialog-message" class="sefel-dialog-message"></p><div id="sefel-dialog-verify" class="sefel-dialog-verify" hidden><label for="sefel-dialog-input">Escribe exactamente el texto indicado para confirmar:</label><strong id="sefel-dialog-expected"></strong><input id="sefel-dialog-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="sefel-dialog-expected sefel-dialog-error"><p id="sefel-dialog-error" role="status" aria-live="polite"></p></div><div class="sefel-dialog-actions"><button class="btn btn-secondary" id="sefel-dialog-cancel" type="button">Cancelar</button><button class="btn btn-primary" id="sefel-dialog-confirm" type="submit">Continuar</button></div></form>';
  document.body.appendChild(dialog);
  return dialog;
 }
 function showSefelDialog({title,message:body,expected=null,actionLabel='Confirmar',kind='danger',notice=false,returnVerification=false}){
  const dialog=ensureSefelDialog();
  if(dialog.open)return Promise.resolve(false);
  const form=dialog.querySelector('form');
  const heading=dialog.querySelector('#sefel-dialog-title');
  const messageNode=dialog.querySelector('#sefel-dialog-message');
  const step=dialog.querySelector('#sefel-dialog-step');
  const verify=dialog.querySelector('#sefel-dialog-verify');
  const expectedText=dialog.querySelector('#sefel-dialog-expected');
  const input=dialog.querySelector('#sefel-dialog-input');
  const error=dialog.querySelector('#sefel-dialog-error');
  const cancel=dialog.querySelector('#sefel-dialog-cancel');
  const confirm=dialog.querySelector('#sefel-dialog-confirm');
  const previous=document.activeElement;
  let stage=1,settled=false;
  const double=typeof expected==='string'&&expected.length>0;
  dialog.dataset.kind=kind;
  heading.textContent=title;
  messageNode.textContent=body;
  step.textContent=notice?'AVISO DE SEFEL':double?'PASO 1 DE 2 · CONFIRMACIÓN':'CONFIRMACIÓN DE SEGURIDAD';
  verify.hidden=true;
  expectedText.textContent=expected||'';
  input.value='';
  error.textContent='';
  cancel.hidden=notice;
  confirm.textContent=notice?'Aceptar':double?'Continuar':actionLabel;
  confirm.disabled=false;
  return new Promise(resolve=>{
   function finish(accepted){
    if(settled)return;
    settled=true;
    form.removeEventListener('submit',onSubmit);
    cancel.removeEventListener('click',onCancel);
    input.removeEventListener('input',onInput);
    dialog.removeEventListener('close',onClose);
    if(dialog.open)dialog.close();
    if(previous&&previous.isConnected&&typeof previous.focus==='function')previous.focus();
    resolve(accepted);
   }
   function onCancel(){finish(false);}
   function onClose(){finish(false);}
   function onInput(){
    confirm.disabled=input.value!==expected;
    error.textContent=input.value&&input.value!==expected?'El texto todavía no coincide.':'';
   }
   function onSubmit(event){
    event.preventDefault();
    if(double&&stage===1){
     stage=2;
     step.textContent='PASO 2 DE 2 · VERIFICACIÓN FINAL';
     heading.textContent='Confirma esta acción';
     messageNode.textContent='Por seguridad, verifica el dato antes de ejecutar la acción. Puedes cancelar sin modificar nada.';
     verify.hidden=false;
     confirm.textContent=actionLabel;
     confirm.disabled=true;
     input.focus();
     return;
    }
    if(double&&input.value!==expected)return;
    finish(returnVerification&&double?input.value:true);
   }
   form.addEventListener('submit',onSubmit);
   cancel.addEventListener('click',onCancel);
   input.addEventListener('input',onInput);
   dialog.addEventListener('close',onClose);
   dialog.showModal();
   (notice?confirm:cancel).focus();
  });
 }
 async function confirmDestructiveAction(kind,label,expected,warning,verb='Eliminar'){
  return showSefelDialog({
   title:'¿'+verb+' '+kind+' «'+label+'»?',
   message:warning+(verb==='Eliminar'?' La eliminación es definitiva y no se puede deshacer.':''),
   expected,actionLabel:verb==='Eliminar'?'Eliminar definitivamente':'Desactivar',
   kind:'danger'
  });
 }
 async function deleteRequest(id){
  const r=requests.find(x=>x.id===id);
  if(!logged||staffRole!=='administrador'||!r)throw Error('Solo el administrador puede eliminar solicitudes.');
  const code=folio(r.folio);
  if(!await confirmDestructiveAction('la solicitud',code,code,'Se eliminarán sus adjuntos, historial y registros de notificaciones vinculados.'))return;
  const btn=$('detail-delete-request');if(btn)btn.disabled=true;
  try{
   let warning='';
   if(demo){data.requests=data.requests.filter(x=>x.id!==id);persist();}
   else{
    const {data:files,error:readError}=await sb.from('archivo_solicitud').select('ruta_storage').eq('solicitud_id',id);
    if(readError)throw readError;
    const {data:deleted,error}=await sb.from('solicitud').delete().eq('id',id).eq('folio',r.folio).select('id,folio');
    if(error)throw error;
    if(!deleted?.length)throw Error('Supabase no autorizó la eliminación. Comprueba tu sesión y el rol administrador.');
    const paths=[...new Set((files||[]).map(x=>x.ruta_storage).filter(Boolean))];
    if(paths.length){
     try{
      const {error:storageError}=await sb.storage.from('adjuntos').remove(paths);
      if(storageError)throw storageError;
     }catch{warning=' La solicitud fue eliminada, pero algunos archivos de Storage requieren limpieza administrativa.';}
    }
   }
   selectedRequest=null;$('request-detail').hidden=true;
   await refreshDashboard();
   message(code+' eliminada de '+(demo?'la demostración local':'Supabase')+'.'+warning,warning?'error':'success');
  }finally{if(btn)btn.disabled=false;}
 }
 function renderClientChoices(){
  const old=$('project-client').value;
  $('project-client').innerHTML='<option value="">Sin cliente asociado</option>'+clients.map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.nombre)} · ${escapeHtml(c.correo)}</option>`).join('');
  if(old)$('project-client').value=old;
 }
 function renderProjects(){
  $('project-list').innerHTML=projects.map(p=>`<div class="project-list-item"><div><h4>${escapeHtml(p.nombre)}</h4><p>${escapeHtml(p.comuna||'—')} · ${p.publicado?'Publicado':'Privado'} ${p.autoriza_publicacion?'· autorizado':''} ${projects.some(other=>other.id!==p.id&&V.uniqueNameKey(other.nombre)===V.uniqueNameKey(p.nombre))?'<span class="tag-invalid">Nombre duplicado · revisar</span>':''} ${V.title(p.nombre,'proyecto')||V.description(p.descripcion,{minimum:20,words:4,maximum:2000})?'<span class="tag-invalid">Revisar información</span>':''}</p></div>${staffRole==='administrador'?`<div class="button-row"><button class="btn btn-secondary small" data-edit-project="${escapeHtml(p.id)}" type="button">Editar</button><button class="btn btn-secondary small" data-delete-project="${escapeHtml(p.id)}" type="button">Eliminar</button></div>`:''}</div>`).join('')||showEmpty('No hay proyectos todavía.');
  all('[data-edit-project]').forEach(b=>b.addEventListener('click',()=>editProject(b.dataset.editProject)));
  all('[data-delete-project]').forEach(b=>b.addEventListener('click',()=>deleteProject(b.dataset.deleteProject).catch(e=>message(formatError(e)))));
 }
 async function deleteProject(id){
  if(staffRole!=='administrador')return;
  const p=projects.find(p=>p.id===id);if(!p)return;
  if(!await confirmDestructiveAction('el proyecto',p.nombre,p.nombre,'Se perderán fotografías, documentos y códigos de acceso de este proyecto.'))return;
  if(demo){
   data.projects=data.projects.filter(x=>x.id!==id);
   data.assets=data.assets.filter(x=>x.proyecto_id!==id);
   for(const key of Object.keys(data.codes))if(data.codes[key].projectId===id)delete data.codes[key];
   persist();
  }else{
   const [photos,docs]=await Promise.all([
    sb.from('foto_proyecto').select('ruta_storage').eq('proyecto_id',id),
    sb.from('documento_proyecto').select('ruta_storage').eq('proyecto_id',id)
   ]);
   if(photos.error||docs.error)throw photos.error||docs.error;
   const privatePaths=[...(photos.data||[]),...(docs.data||[])].map(x=>x.ruta_storage);
   const {error}=await sb.from('proyecto').delete().eq('id',id);
   if(error)throw error;
   if(privatePaths.length)await sb.storage.from('proyectos').remove(privatePaths);
   if(p.portada_ruta)await sb.storage.from('portafolio').remove([p.portada_ruta]);
  }
  resetProjectForm();await refreshDashboard();await refreshPublic();
  message('Proyecto eliminado. Ya no aparece en el portafolio.','success');
 }
 function editProject(id){
  const p=projects.find(p=>p.id===id);if(!p)return;
  $('project-id').value=p.id;$('project-name').value=p.nombre;
  const regionIndex=regionCatalog.findIndex(r=>r.comunas.includes(p.comuna||''));
  $('project-region').value=regionIndex>=0?String(regionIndex):'';populateProjectComunas();$('project-comuna').value=regionIndex>=0?(p.comuna||''):'';
  $('project-description').value=p.descripcion||'';$('project-spec').value=p.ficha_tecnica||'';
  $('project-client').value=p.cliente_id||'';$('project-authorized').checked=!!p.autoriza_publicacion;$('project-public').checked=!!p.publicado;
  $('project-feedback').textContent='Editando el proyecto seleccionado.';$('project-form').scrollIntoView({behavior:'smooth'});
 }
 function resetProjectForm(){$('project-form').reset();$('project-id').value='';populateProjectComunas();$('project-feedback').textContent='';setFeedbackErrors('project',{}, {nombre:'project-name',region:'project-region',comuna:'project-comuna',descripcion:'project-description',ficha:'project-spec'});}
 async function saveProject(event){
  event.preventDefault();$('project-feedback').textContent='';
  if(staffRole!=='administrador')return;
  const originalId=$('project-id').value||null;
  const value={nombre:V.t($('project-name').value),region:$('project-region').value,comuna:$('project-comuna').value,descripcion:V.t($('project-description').value),ficha_tecnica:V.t($('project-spec').value),cliente_id:$('project-client').value||null,autoriza_publicacion:$('project-authorized').checked,publicado:$('project-public').checked,actualizado_en:dateNow()};
  const file=$('project-cover').files[0];
  const errors=projectErrors(value);
  if(V.projectDuplicate(value,projects,originalId))errors.nombre='Ya existe un proyecto con ese nombre. Usa un nombre descriptivo distinto o edita el existente.';
  setFeedbackErrors('project',errors,{nombre:'project-name',region:'project-region',comuna:'project-comuna',descripcion:'project-description',ficha:'project-spec'});
  if(Object.keys(errors).length){$('project-feedback').textContent=errors.publicado||'No se guardó el proyecto: revisa los campos marcados.';return;}
  delete value.region;
  if(file){const fileError=await V.verifyFile(file,{imageOnly:true,allowWebp:true});
    if(fileError){$('project-feedback').textContent='Portada: '+fileError;return;}}
  try{
   let savedId=originalId;
   if(demo){
    if(!savedId)savedId=crypto.randomUUID();
    const index=data.projects.findIndex(x=>x.id===savedId);
    const record={...value,id:savedId,creado_en:index>=0?data.projects[index].creado_en:dateNow(),portada_ruta:index>=0?data.projects[index].portada_ruta:null};
    if(file){if(file.size>800000)throw new Error('Para mantener la demo ligera, la portada debe ser inferior a 800 KB. En Supabase admite 10 MB.');record.portada_ruta=await fileToDataUrl(file);}
    if(index>=0)data.projects[index]=record;else data.projects.push(record);persist();
   }else{
    // UPDATE explícito: permite editar datos de un proyecto histórico sin intentar insertarlo otra vez.
    const operation=originalId?sb.from('proyecto').update(value).eq('id',originalId):sb.from('proyecto').insert(value);
    const {data:saved,error}=await operation.select('id').single();
    if(error)throw error;savedId=saved.id;
    if(file){
     const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
     const path=`portadas/${savedId}/${crypto.randomUUID()}.${ext}`;
     const {error:uploadError}=await sb.storage.from('portafolio').upload(path,file,{upsert:false,contentType:file.type});
     if(uploadError)throw uploadError;
     const {error:updateError}=await sb.from('proyecto').update({portada_ruta:path}).eq('id',savedId);
     if(updateError)throw updateError;
    }
   }
   resetProjectForm();await refreshDashboard();await refreshPublic();message(demo?'Proyecto guardado y actualizado en el prototipo local.':'Proyecto guardado en Supabase; el portafolio público se actualizó.','success');
  }catch(e){$('project-feedback').textContent=e?.code==='23505'?'Ya existe un proyecto con ese nombre. Elige otro.':formatError(e);}
 }
 function fileToDataUrl(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('No se pudo leer el archivo.'));reader.readAsDataURL(file);});}
 function renderAssetProjectChoices(){
  const prior=$('assets-project').value;
  $('assets-project').innerHTML='<option value="">Selecciona un proyecto</option>'+projects.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)} · ${escapeHtml(p.comuna||'Sin comuna')} · ${escapeHtml(String(p.id).slice(0,8))}</option>`).join('');
  if(prior&&projects.some(p=>p.id===prior))$('assets-project').value=prior;
  renderAssets();
 }
 async function renderAssets(){
  const currentEpoch=staffAccessEpoch;
  if(!demo&&(!logged||staffRole!=='administrador'))return;
  const id=$('assets-project').value;
  if(!id){$('assets-list').innerHTML='<p class="muted">Selecciona un proyecto para consultar sus archivos.</p>';return;}
  if(demo){const records=data.assets.filter(a=>a.proyecto_id===id);$('assets-list').innerHTML=records.map(a=>`<div class="asset-item">📎 ${escapeHtml(a.nombre||a.descripcion||'Archivo')} · ${a.kind==='foto'?'Foto':'Documento'} ${a.visible_cliente?'· visible al cliente':''}</div>`).join('')||'<p class="muted">Sin archivos.</p>';return;}
  const [p,d]=await Promise.all([sb.from('foto_proyecto').select('*').eq('proyecto_id',id),sb.from('documento_proyecto').select('*').eq('proyecto_id',id)]);
  // Una respuesta de red que llega después de cerrar sesión o revocar el rol
  // nunca debe volver a mostrar nombres de archivos privados.
  if(currentEpoch!==staffAccessEpoch||!logged||staffRole!=='administrador'||$('assets-project').value!==id)return;
  if(p.error||d.error){$('assets-list').textContent='No se pudo consultar los archivos.';return;}
  const items=[...(p.data||[]).map(a=>({name:a.descripcion||'Foto de avance',type:'Foto'})),...(d.data||[]).map(a=>({name:a.nombre,type:a.visible_cliente?'Documento visible':'Documento privado'}))];
  $('assets-list').innerHTML=items.map(a=>`<div class="asset-item">📎 ${escapeHtml(a.name)} · ${a.type}</div>`).join('')||'<p class="muted">Sin archivos.</p>';
 }
 async function uploadAsset(){
  if(staffRole!=='administrador'||assetUploadInFlight)return;
  const id=$('assets-project').value,kind=$('assets-kind').value,file=$('assets-file').files[0];
  if(!id||!file){message('Selecciona un proyecto y un archivo.');return;}
  if(file.size>10485760||file.size===0||!['image/jpeg','image/png','application/pdf'].includes(file.type)){message('El archivo debe ser JPG, PNG o PDF y pesar como máximo 10 MB.');return;}
  if(kind==='foto'&&file.type==='application/pdf'){message('Una fotografía de avance debe ser JPG o PNG.');return;}
  const visible=$('assets-visible').checked,week=Number($('assets-week').value)||1,epoch=staffAccessEpoch;
  const button=$('upload-asset');assetUploadInFlight=true;button.disabled=true;
  const duplicateError='Ya existe un archivo con ese nombre en este proyecto. Renómbralo antes de subirlo; no se reemplazará el archivo existente.';
  try{
   const fileError=await V.verifyFile(file,{imageOnly:kind==='foto'});
   if(fileError)throw new Error('Archivo privado: '+fileError);
   if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
   if(demo){
    if(V.assetDuplicate(file.name,data.assets.filter(a=>a.proyecto_id===id)))throw new Error(duplicateError);
    if(file.size>800000)throw new Error('Para la demo local el archivo debe pesar menos de 800 KB; Supabase admite 10 MB.');
    const url=await fileToDataUrl(file);
    if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
    data.assets.push({id:crypto.randomUUID(),proyecto_id:id,kind,nombre:file.name,descripcion:file.name,semana:week,visible_cliente:visible,url});persist();
   }else{
    const [photos,docs]=await Promise.all([sb.from('foto_proyecto').select('descripcion').eq('proyecto_id',id),sb.from('documento_proyecto').select('nombre').eq('proyecto_id',id)]);
    if(photos.error||docs.error)throw photos.error||docs.error;
    if(V.assetDuplicate(file.name,[...(photos.data||[]),...(docs.data||[])]))throw new Error(duplicateError);
    if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
    const ext=file.type==='image/png'?'png':file.type==='image/jpeg'?'jpg':'pdf';
    const path=`carpetas/${id}/${crypto.randomUUID()}.${ext}`;
    const {error:uploadError}=await sb.storage.from('proyectos').upload(path,file,{upsert:false,contentType:file.type});
    if(uploadError)throw uploadError;
    const tbl=kind==='foto'?'foto_proyecto':'documento_proyecto';
    const row=kind==='foto'?{proyecto_id:id,ruta_storage:path,descripcion:file.name,semana:week,es_avance:true}:{proyecto_id:id,ruta_storage:path,nombre:file.name,tipo:'documento',visible_cliente:visible};
    const {error:saveError}=await sb.from(tbl).insert(row);
    if(saveError){
     // Solo limpiar el objeto recién subido, nunca el archivo previo.
     let cleanupFailed=false;try{const {error}=await sb.storage.from('proyectos').remove([path]);cleanupFailed=!!error;}catch{cleanupFailed=true;}
     throw new Error((saveError.code==='23505'?duplicateError:formatError(saveError))+(cleanupFailed?' El archivo temporal requiere revisión administrativa.':''));
    }
   }
   if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
   if($('assets-project').value===id)$('assets-file').value='';
   await renderAssets();message(demo?'Archivo registrado solo en la demostración local.':'Archivo guardado en Storage privado, con permisos por proyecto.','success');
  }catch(e){if(epoch===staffAccessEpoch&&logged&&staffRole==='administrador')message(formatError(e));}
  finally{assetUploadInFlight=false;button.disabled=false;}
 }
 async function generateCode(){
  if(staffRole!=='administrador')return;
  const id=$('assets-project').value;
  if(!id){message('Selecciona un proyecto antes de generar un código.');return;}
  try{
   let res;
   if(demo){
    const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',bytes=new Uint8Array(20);crypto.getRandomValues(bytes);
    const code=[...bytes].map(n=>alphabet[n&31]).join('');
    for(const key of Object.keys(data.codes))if(data.codes[key].projectId===id)delete data.codes[key];
    const expires=Date.now()+90*86400000;data.codes[code]={projectId:id,expires};persist();res={codigo:code,expira_en:new Date(expires).toISOString()};
   }else{res=await invokeFunction('admin-project-code',{proyecto_id:id});}
   $('generated-code').hidden=false;
   $('generated-code').innerHTML=`<p><strong>${escapeHtml(res.codigo)}</strong></p><p>Vigente hasta el ${fdate(res.expira_en)}. Copia y comparte este código con el cliente por un canal privado. El código anterior deja de servir.</p><button class="btn btn-secondary small" type="button" id="copy-code">Copiar código</button>${demo?'<p class="muted">Demostración: el código se guarda en el navegador. Producción: solo se almacena su hash.</p>':''}`;
   $('copy-code').addEventListener('click',()=>navigator.clipboard?.writeText(res.codigo).catch(()=>{}));
  }catch(e){message(formatError(e));}
 }
 function renderEmails(){
  $('email-body').innerHTML=emails.map(n=>{
   const req=requests.find(r=>r.id===n.solicitud_id);
   return `<tr><td>${req?folio(req.folio):'—'}</td><td>${n.tipo==='urgente'?'Alerta urgente':'Confirmación'}</td><td>${escapeHtml(n.destinatario)}</td><td>${readableBadge(n.estado)}</td><td>${n.intentos||0}</td><td>${fdate(n.creada_en)}</td></tr>`;
  }).join('')||'<tr><td colspan="6">Sin notificaciones registradas.</td></tr>';
 }
 function showAdminTab(tab){
  if(!logged)return;
  if(staffRole!=='administrador'&&tab!=='solicitudes')return;
  currentTab=tab;all('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  for(const item of ['solicitudes','proyectos','correos','servicios','usuarios'])$('tab-'+item).hidden=item!==tab;
  if(tab==='usuarios'){
   fetchStaff().catch(e=>{$('staff-feedback').textContent=formatError(e);});
   fetchRegisteredClients().catch(e=>{$('registered-clients-feedback').textContent=formatError(e);});
  }
 }
 // Solo perfiles de acceso creados como cuenta_cliente; no fichas de cotización.
 async function fetchRegisteredClients(){
  const seq=++registeredClientsLoadId;
  if(!logged||staffRole!=='administrador')return;
  const body=$('registered-clients-body'),feedback=$('registered-clients-feedback');
  const prev=$('registered-clients-prev'),next=$('registered-clients-next');
  prev.disabled=true;next.disabled=true;
  if(demo){
   body.innerHTML='<tr><td colspan="5">El listado de cuentas requiere Supabase.</td></tr>';
   feedback.textContent='';
   return;
  }
  feedback.textContent='Buscando cuentas de clientes…';
  const pageSize=50;
  const params={p_search:registeredClientsSearch,p_limit:pageSize+1,p_offset:registeredClientsPage*pageSize};
  let {data,error}=await sb.rpc('list_registered_clients_v4',params);
  let managementReady=!error;
  if(error?.code==='PGRST202'){
   ({data,error}=await sb.rpc('list_registered_clients_v3',params));
   managementReady=!error;
  }
  if(error?.code==='PGRST202'){
   ({data,error}=await sb.rpc('list_registered_clients_v2',params));
   managementReady=!error;
  }
  let hasConfirmationStatus=!error;
  let legacyDirectory=false;
  if(error?.code==='PGRST202'){
   ({data,error}=await sb.rpc('list_registered_clients',params));
   managementReady=false;
   hasConfirmationStatus=false;
   legacyDirectory=true;
  }
  if(seq!==registeredClientsLoadId||!logged||staffRole!=='administrador')return;
  if(error){
   feedback.textContent='No se pudieron consultar los clientes registrados: '+error.message;
   body.innerHTML='<tr><td colspan="6">No se pudo cargar la lista.</td></tr>';
   return;
  }
  const records=Array.isArray(data)?data:[];
  const visible=records.slice(0,pageSize);
  const hasMore=records.length>pageSize;
  body.innerHTML=visible.map(record=>
   `<tr><td>${escapeHtml(record.nombre||'—')}</td><td>${escapeHtml(record.correo||'—')}</td><td>${escapeHtml(fdate(record.registrado_en))}</td><td>${hasConfirmationStatus?(record.confirmado?'Confirmada':'Pendiente de confirmación'):'No disponible'} ${managementReady?' · '+accountState(record):''}</td><td>${managementReady?identityRutEditor(record,'cliente'):'No disponible'}</td><td>${managementReady?accountButtons(record,'cliente'):'No disponible'}</td></tr>`
  ).join('')||(legacyDirectory
   ?'<tr><td colspan="6">El listado antiguo no muestra las cuentas pendientes de confirmar. Habilita el directorio completo para verlas.</td></tr>'
   :'<tr><td colspan="6">No hay cuentas de clientes registradas que coincidan con la búsqueda.</td></tr>');
  if(managementReady){bindAccountButtons(body,visible,'cliente');bindIdentityRutForms(body);}
  prev.disabled=registeredClientsPage===0;
  next.disabled=!hasMore;
  $('registered-clients-page-label').textContent=visible.length
   ?'Mostrando '+(registeredClientsPage*pageSize+1)+'–'+(registeredClientsPage*pageSize+visible.length)
   :'Sin resultados';
  feedback.textContent=legacyDirectory
   ?'Directorio parcial: la consulta actual solo muestra perfiles creados tras confirmar el correo. Los registros pendientes estarán visibles al activar la versión completa.'
   :'Solo cuentas registradas. Las fichas de cotizaciones no aparecen aquí.';
 }

 function accountState(record){
  return record.revision?'Revisión pendiente':record.activo?'Activa':'Inactiva';
 }
 function identityRutEditor(record,kind){
  if(record.rut_registrado===true)return '<span class="field-help identity-rut-ok">RUT registrado</span>';
  if(!record.id||record.revision)return '<span class="field-help">RUT pendiente de revisión</span>';
  return '<form class="identity-rut-form" data-identity-rut-form data-identity-id="'+escapeHtml(record.id)+'" data-identity-kind="'+kind+'"><input type="text" inputmode="text" autocomplete="off" maxlength="12" placeholder="12.345.678-5" aria-label="RUT personal de '+escapeHtml(record.nombre||'la cuenta')+'" required><button type="submit" class="btn btn-secondary small">Guardar RUT</button><span class="field-help identity-rut-feedback" role="status"></span></form>';
 }
 function bindIdentityRutForms(root){
  root.querySelectorAll('[data-identity-rut-form]').forEach(form=>form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(demo||!logged||staffRole!=='administrador')return;
   const input=form.querySelector('input'),note=form.querySelector('.identity-rut-feedback'),button=form.querySelector('button');
   const rut=V.t(input.value);
   if(!rutOk(rut)){note.textContent='Ingresa un RUT chileno válido, con dígito verificador.';input.focus();return;}
   button.disabled=true;note.textContent='Guardando RUT de forma privada…';
   try{
    const result=await invokeFunction('staff-management',{action:'assign_rut',id:form.dataset.identityId,kind:form.dataset.identityKind,rut});
    if(form.dataset.identityKind==='personal')await fetchStaff();else await fetchRegisteredClients();
    const feedback=$(form.dataset.identityKind==='personal'?'staff-feedback':'registered-clients-feedback');
    feedback.textContent=result.mensaje||'RUT registrado correctamente.';
   }catch(error){note.textContent=formatError(error);}
   finally{button.disabled=false;}
  }));
 }
 function accountButtons(record,kind){
  if(record.revision)return '<span class="field-help">Requiere revisión</span>';
  if(!record.id||!record.correo||(kind==='operador'&&record.rol!=='operador'))return '<span class="field-help">Cuenta protegida</span>';
  return '<div class="button-row"><button type="button" class="btn btn-secondary small" data-account-action="'+(record.activo?'disable':'enable')+'" data-account-id="'+escapeHtml(record.id)+'">'+(record.activo?'Desactivar':'Activar')+'</button><button type="button" class="btn btn-secondary small" data-account-action="delete" data-account-id="'+escapeHtml(record.id)+'">Eliminar</button></div>';
 }
 function bindAccountButtons(root,records,kind){
  root.querySelectorAll('[data-account-action]').forEach(button=>button.addEventListener('click',()=>{
   const record=records.find(x=>x.id===button.dataset.accountId);
   if(record)manageAccountFromPanel(record,kind,button.dataset.accountAction,button).catch(e=>message(formatError(e)));
  }));
 }
 async function manageAccountFromPanel(record,kind,operation,button){
  if(demo||!logged||staffRole!=='administrador'||record.revision||!record.correo||
   !['operador','cliente'].includes(kind)||!['enable','disable','delete'].includes(operation)||
   (kind==='operador'&&record.rol!=='operador'))return;
  const epoch=staffAccessEpoch;
  let confirmation=null;
  const name=record.nombre+' · '+record.correo;
  if(operation==='delete'){
   confirmation=await showSefelDialog({title:'¿Eliminar cuenta de '+kind+' «'+name+'»?',message:'Se eliminará definitivamente el acceso a SEFEL. Las cotizaciones, adjuntos e historial se conservarán. Esta acción no se puede deshacer.',expected:record.correo,actionLabel:'Eliminar definitivamente',kind:'danger',returnVerification:true});
   if(confirmation!==record.correo)return;
  }else if(operation==='disable'){
   if(!await confirmDestructiveAction('la cuenta de '+kind,name,record.correo,'Se bloqueará el acceso hasta que la reactives.','Desactivar'))return;
  }else if(!await showSefelDialog({title:'¿Activar cuenta «'+name+'»?',message:'El usuario podrá volver a iniciar sesión.',actionLabel:'Activar acceso',kind:'info'}))return;
  if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
  const feedback=$(kind==='operador'?'staff-feedback':'registered-clients-feedback');
  button.disabled=true;
  try{
   const result=await invokeFunction('staff-management',{action:'manage_account',id:record.id,kind,operation,confirmation});
   if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
   if(kind==='operador')await fetchStaff();else await fetchRegisteredClients();
   if(epoch===staffAccessEpoch&&logged&&staffRole==='administrador')feedback.textContent=result.mensaje||'Operación completada.';
  }catch(e){
   if(epoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
   if(e.reviewRequired){try{if(kind==='operador')await fetchStaff();else await fetchRegisteredClients();}catch{}}
   feedback.textContent=formatError(e);
  }finally{button.disabled=false;}
 }

 async function fetchStaff(){
  if(!logged||staffRole!=='administrador')return;
  const currentEpoch=staffAccessEpoch,seq=++staffLoadId,pageSize=10;
  const root=$('staff-list'),feedback=$('staff-directory-feedback'),prev=$('staff-prev'),next=$('staff-next'),label=$('staff-page-label');
  prev.disabled=true;next.disabled=true;
  staffRecords=[];root.textContent='';label.textContent='';
  if(demo){root.innerHTML='<p class="muted">Las invitaciones requieren conexión a Supabase.</p>';feedback.textContent='';return;}
  feedback.textContent='Buscando personal autorizado…';
  const params={p_search:staffSearch,p_limit:pageSize+1,p_offset:staffPage*pageSize};
  let result;
  try{
   result=await sb.rpc('list_staff_management_v4',params);
   if(result.error?.code==='PGRST202')result=await sb.rpc('list_staff_management_v3',params);
  }catch{result={error:{message:'Comprueba tu conexión.'}};}
  if(seq!==staffLoadId||currentEpoch!==staffAccessEpoch||!logged||staffRole!=='administrador')return;
  if(result.error){feedback.textContent='No se pudo consultar el personal autorizado. '+(result.error.code==='PGRST202'?'El directorio paginado aún no está instalado.':result.error.message||'Intenta actualizar.');return;}
  const records=Array.isArray(result.data)?result.data:[];
  if(!records.length&&staffPage>0){staffPage=0;return fetchStaff();}
  staffRecords=records.slice(0,pageSize);
  root.innerHTML=staffRecords.map(user=>'<div class="service-manager-item staff-directory-item"><div><strong>'+escapeHtml(user.nombre)+'</strong><small>'+escapeHtml(user.correo)+' · '+escapeHtml(user.rol)+' · '+accountState(user)+'</small></div>'+identityRutEditor(user,'personal')+accountButtons(user,'operador')+'</div>').join('')||'<p class="muted">No se encontró personal con ese nombre o correo.</p>';
  bindAccountButtons(root,staffRecords,'operador');
  bindIdentityRutForms(root);
  prev.disabled=staffPage===0;next.disabled=records.length<=pageSize;
  label.textContent=staffRecords.length?'Mostrando '+(staffPage*pageSize+1)+'–'+(staffPage*pageSize+staffRecords.length):'Sin resultados';
  feedback.textContent='Personal autorizado · máximo 10 cuentas por página.';
 }
 function validateStaffField(field){
  const input=$(field==='nombre'?'staff-name':field==='correo'?'staff-email':'staff-rut');
  const error=field==='nombre'?V.name(input.value):field==='correo'?V.email(input.value):rutOk(input.value)?null:'Ingresa un RUT chileno válido, con dígito verificador.';
  input.setAttribute('aria-invalid',String(Boolean(error)));
  const target=document.querySelector(`[data-staff-error="${field}"]`);
  if(target)target.textContent=error||'';
  return error;
 }
 async function inviteStaff(event){
  event.preventDefault();
  if(!logged||staffRole!=='administrador'||demo)return;
  // La validación del navegador informa por campo; la función de Supabase comprueba de nuevo.
  const nameError=validateStaffField('nombre');
  const emailError=validateStaffField('correo');
  const rutError=validateStaffField('rut');
  if(nameError||emailError||rutError){
   $('staff-feedback').textContent='Revisa los campos marcados antes de enviar la invitación.';
   $(nameError?'staff-name':emailError?'staff-email':'staff-rut').focus();
   return;
  }
  const button=$('staff-invite-submit');button.disabled=true;
  $('staff-feedback').textContent='';
  try{
   const result=await invokeFunction('staff-management',{
    action:'invite',nombre:V.t($('staff-name').value),correo:V.t($('staff-email').value).toLowerCase(),rut:V.t($('staff-rut').value)
   });
   $('staff-feedback').textContent=result.mensaje||'Invitación enviada.';
   $('staff-invite-form').reset();
   $('staff-name').removeAttribute('aria-invalid');
   $('staff-email').removeAttribute('aria-invalid');
   $('staff-rut').removeAttribute('aria-invalid');
   await fetchStaff();
  }catch(e){
   const detail=formatError(e);
   $('staff-feedback').textContent=e?.reviewRequired
    ? detail+' No vuelvas a invitar ese correo hasta comprobar su estado en Supabase Auth y Personal autorizado.'
    : detail;
  }finally{button.disabled=false;}
 }
 function openPasswordChange(){
  if(demo||!logged)return;
  passwordFlow='change';
  $('operator-password-form').reset();
  $('operator-password-feedback').textContent='';
  setRoleControls();
  $('operator-password-panel').scrollIntoView({behavior:'smooth',block:'start'});
  $('operator-new-password').focus();
 }
 function cancelPasswordChange(){
  if(passwordFlow!=='change')return;
  passwordFlow=null;
  $('operator-password-form').reset();
  $('operator-password-feedback').textContent='';
  setRoleControls();
 }
 async function updateOperatorPassword(event){
  event.preventDefault();
  if(demo||!logged||!sb||!passwordFlow)return;
  const password=$('operator-new-password').value;
  const confirmation=$('operator-confirm-password').value;
  const feedback=$('operator-password-feedback');
  if(password.length<12){feedback.textContent='Usa al menos 12 caracteres.';return;}
  if(password!==confirmation){feedback.textContent='Las contraseñas no coinciden. Revisa ambos campos.';return;}
  const button=$('account-password-submit');button.disabled=true;feedback.textContent='';
  try{
   const {error}=await sb.auth.updateUser({password});
   if(error){feedback.textContent='No se pudo guardar: '+error.message;return;}
   passwordFlow=null;
   $('operator-password-form').reset();
   setRoleControls();
   message('Tu contraseña se actualizó correctamente. En tus próximos accesos podrás iniciar sesión normalmente.','success');
  }catch(e){feedback.textContent='No se pudo actualizar la contraseña. '+formatError(e);}
  finally{button.disabled=false;}
 }
 function refreshTurnstileState(){
  const submit=$('request-submit');
  if(demo){submit.disabled=quoteSubmissionInFlight;return;}
  const notice=$('turnstile-notice');
  if(!cfg.turnstileSiteKey){
   notice.hidden=false;
   notice.textContent='Las cotizaciones en línea aún no están habilitadas: falta activar la verificación anti-bots.';
  }else if(!turnstileToken){
   notice.hidden=false;
   notice.textContent='Completa la verificación anti-bots antes de enviar.';
  }else{
   notice.hidden=true;
   notice.textContent='';
  }
  submit.disabled=quoteSubmissionInFlight||!Boolean(cfg.turnstileSiteKey&&turnstileToken);
  if(!quoteSubmissionInFlight&&cfg.quoteEmailVerification===true)
   submit.textContent=quoteEmailChallenge?'Confirmar correo y enviar solicitud':'Solicitar código';
 }
 function setupTurnstile(){
  if(demo)return;
  refreshTurnstileState();
  if(!cfg.turnstileSiteKey)return;
  const el=$('turnstile-container');el.hidden=false;
  window.onSefelTurnstile=()=>{
   try{
    turnstileWidgetId=window.turnstile.render(el,{
     sitekey:cfg.turnstileSiteKey,action:'sefel_cotizacion',
     callback:token=>{turnstileToken=token;refreshTurnstileState();},
     'expired-callback':()=>{turnstileToken='';refreshTurnstileState();},
     'error-callback':()=>{turnstileToken='';refreshTurnstileState();}
    });
   }catch(e){turnstileToken='';refreshTurnstileState();}
  };
  const s=document.createElement('script');s.async=true;s.defer=true;
  s.onerror=()=>{turnstileToken='';refreshTurnstileState();};
  s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onSefelTurnstile&render=explicit';
  document.head.appendChild(s);
 }
 // Apariencia personal: sin modificar cuenta, solicitudes ni datos en Supabase.
 function initHomeCarousel(){
  const root=$('home-carousel');
  if(!root)return ()=>{};
  const slides=[...root.querySelectorAll('.home-slide')],dots=[...root.querySelectorAll('[data-home-slide]')],ctas=[...root.querySelectorAll('[data-home-service]')];
  let available=slides.map((_,i)=>i);
  const stage=$('home-carousel-stage'),play=$('home-carousel-play'),progress=$('home-carousel-progress');
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)'),delay=12000;
  let index=0,timer=null,playing=!motion.matches,hover=false,focused=false,pageActive=true;
  function sync(){
   if(timer!==null){clearTimeout(timer);timer=null;}
   const running=playing&&!hover&&!focused&&pageActive&&!document.hidden&&currentView==='inicio'&&available.length>1;
   play.textContent=playing?'Ⅱ Pausar':'▶ Reproducir';
   play.setAttribute('aria-label',playing?'Pausar rotación automática':'Reproducir rotación automática');
   stage.setAttribute('aria-live',running?'off':'polite');
   progress.style.animation='none';
   if(running){void progress.offsetWidth;progress.style.animation='sefelHomeCountdown 12s linear forwards';timer=setTimeout(()=>step(1),delay);}
  }
  function show(next){
   if(!available.includes(next))return;
   index=next;
   slides.forEach((slide,i)=>{slide.hidden=i!==index;});
   dots.forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===index)));
   sync();
  }
  function step(direction){if(available.length)show(available[(available.indexOf(index)+direction+available.length)%available.length]);}
  $('home-carousel-prev').addEventListener('click',()=>step(-1));
  $('home-carousel-next').addEventListener('click',()=>step(1));
  dots.forEach((dot,i)=>dot.addEventListener('click',()=>show(i)));
  play.addEventListener('click',()=>{playing=!playing;sync();});
  root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;sync();}});
  root.addEventListener('pointerleave',()=>{hover=false;sync();});
  root.addEventListener('focusin',()=>{focused=true;sync();});
  root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget)){focused=false;sync();}});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',()=>{pageActive=false;sync();});
  window.addEventListener('pageshow',()=>{pageActive=true;sync();});
  motion.addEventListener?.('change',event=>{if(event.matches)playing=false;sync();});
  ctas.forEach(button=>button.addEventListener('click',()=>{
   const select=$('req-service'),service=button.dataset.homeService;
   if(!Array.from(select.options).some(option=>option.value===service&&!option.disabled)){
    showView('servicios');message('Este servicio ya no está disponible. Selecciona otro del catálogo.');return;
   }
   select.value=service;showView('cotizar');
  }));
  refreshHomeCarouselServices=items=>{
   available=[];
   slides.forEach((slide,i)=>{
    const service=items.find(s=>s.id===ctas[i]?.dataset.homeService);
    if(service){available.push(i);slide.querySelector('.home-slide-service').textContent=service.nombre;slide.querySelector('.home-slide-description').textContent=service.descripcion;dots[i].setAttribute('aria-label','Mostrar '+service.nombre);}
    dots[i].hidden=!service;
   });
   root.hidden=!available.length;
   $('home-carousel-empty').hidden=!!available.length;
   for(const id of ['home-carousel-prev','home-carousel-next','home-carousel-play'])$(id).hidden=available.length<2;
   available.forEach((i,n)=>{slides[i].setAttribute('aria-label',(n+1)+' de '+available.length+': '+slides[i].querySelector('.home-slide-service').textContent);slides[i].querySelector('.home-slide-number').textContent=String(n+1).padStart(2,'0')+' / '+String(available.length).padStart(2,'0');});
   if(available.length)show(available.includes(index)?index:available[0]);else {slides.forEach(s=>s.hidden=true);sync();}
  };
  show(0);
  return sync;
 }
 function setSefelTheme(requested,save=false){
  const theme=requested==='dark'?'dark':'light';
  document.documentElement.setAttribute('data-theme',theme);
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content',theme==='dark'?'#14181d':'#ffffff');
  all('[data-theme-choice]').forEach(button=>{
   const pressed=button.dataset.themeChoice===theme;
   button.setAttribute('aria-pressed',String(pressed));
   button.setAttribute('title',pressed?'Modo '+(theme==='dark'?'oscuro':'claro')+' activado':'Activar modo '+(button.dataset.themeChoice==='dark'?'oscuro':'claro'));
  });
  if(save){
   try{localStorage.setItem('sefel-color-theme',theme);}
   catch(_){/* El modo elegido funciona aunque localStorage esté bloqueado. */}
  }
 }
 function initThemePicker(){
  const navigation=$('navigation');
  const cta=navigation?.querySelector('.nav-cta');
  if(!cta)return;
  if(!navigation.querySelector('.theme-switch')){
   const switcher=document.createElement('div');
   switcher.className='theme-switch';
   switcher.setAttribute('role','group');
   switcher.setAttribute('aria-label','Apariencia de SEFEL');
   switcher.innerHTML=
    '<button type="button" class="theme-choice" data-theme-choice="light" aria-label="Activar modo claro" aria-pressed="true">'+
     '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.414 1.414m11.312 11.312 1.414 1.414M2 12h2m16 0h2M4.93 19.07l1.414-1.414M17.656 6.344l1.414-1.414"/></svg>'+
    '</button>'+
    '<button type="button" class="theme-choice" data-theme-choice="dark" aria-label="Activar modo oscuro" aria-pressed="false">'+
     '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.985 12.486A9 9 0 0 1 11.514 3.015a9 9 0 1 0 9.47 9.47Z"/></svg>'+
    '</button>';
   cta.insertAdjacentElement('afterend',switcher);
  }
  const current=document.documentElement.getAttribute('data-theme');
  let saved=current==='light'||current==='dark'?current:'light';
  if(current!=='light'&&current!=='dark'){
   try{saved=localStorage.getItem('sefel-color-theme')==='dark'?'dark':'light';}
   catch(_){saved='light';}
  }
  setSefelTheme(saved);
  all('[data-theme-choice]').forEach(button=>
   button.addEventListener('click',()=>setSefelTheme(button.dataset.themeChoice,true))
  );
 }
 function attachEvents(){
  syncHomeCarousel=initHomeCarousel();
  window.addEventListener('pagehide',()=>resetFolder(false));
  window.addEventListener('focus',()=>{recheckStaffOnResume().catch(error=>console.warn('Autorización',error));});
  document.addEventListener('visibilitychange',()=>{
   if(!document.hidden)recheckStaffOnResume().catch(error=>console.warn('Autorización',error));
  });
  all('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
  all('[data-service]').forEach(b=>b.addEventListener('click',()=>{$('req-service').value=b.dataset.service;showView('cotizar');}));
  $('mobile-menu').addEventListener('click',()=>{const o=$('navigation').classList.toggle('open');$('mobile-menu').setAttribute('aria-expanded',String(o));});
  $('req-corporate').addEventListener('change',e=>{$('corporate-fields').hidden=!e.target.checked;});
  const phoneInput=$('req-phone');
  const checkPhoneField=(format=false)=>{
   const error=V.phone(phoneInput.value);
   phoneInput.setAttribute('aria-invalid',String(Boolean(error)));
   const target=document.querySelector('[data-error="telefono"]');
   if(target)target.textContent=error||'';
   if(format&&!error)phoneInput.value=V.formatPhone(phoneInput.value,false);
  };
  phoneInput.addEventListener('blur',()=>checkPhoneField(true));
  phoneInput.addEventListener('input',()=>{if(phoneInput.getAttribute('aria-invalid')==='true')checkPhoneField();});
  $('req-files').addEventListener('change',renderSelectedFiles);
  $('request-form').addEventListener('submit',handleSubmit);
  $('req-email').addEventListener('input',()=>{
    if(quoteSubmissionInFlight)return;
   if(quoteEmailChallenge&&quoteEmailChallenge.email!==$('req-email').value.trim().toLowerCase()){
    quoteEmailChallenge=null;
    $('request-email-verification').hidden=true;
    $('req-email-otp').value='';
    $('request-submit').textContent='Solicitar código';
   }
  });
  $('req-email-otp-restart').addEventListener('click',()=>{
    if(quoteSubmissionInFlight)return;
   quoteEmailChallenge=null;
   $('request-email-verification').hidden=true;
   $('req-email-otp').value='';
   $('request-submit').textContent='Solicitar código';
   message('Para solicitar otro código, completa la verificación anti-bots y pulsa Solicitar código.','info','form-result');
  });

  $('request-form').addEventListener('reset',event=>{
    if($('request-form').inert){event.preventDefault();return;}
   quoteRequestId=crypto.randomUUID();
   quoteRequestProof=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
   quoteEmailChallenge=null;$('request-email-verification').hidden=true;$('req-email-otp').value='';
   try{if(!demo&&turnstileWidgetId!==null&&window.turnstile?.reset)window.turnstile.reset(turnstileWidgetId);}catch{turnstileToken='';}
   turnstileToken='';refreshTurnstileState();
  });
  $('req-region').addEventListener('change',populateComunas);
  $('project-region').addEventListener('change',populateProjectComunas);
  $('service-cancel-edit').addEventListener('click',()=>{cancelServiceEdit();$('service-feedback').textContent='Edición cancelada.';});
  $('reset-demo-data').addEventListener('click',async()=>{if(!demo||staffRole!=='administrador')return;if(!await confirmDestructiveAction('los datos de demostración','local','BORRAR DEMO','Se perderán las solicitudes, proyectos y servicios de la demostración LOCAL. Supabase no se modificará.'))return;localStorage.removeItem(dbVersion);location.reload();});
  $('service-add-form').addEventListener('submit',addService);
  $('copy-folio').addEventListener('click',()=>navigator.clipboard?.writeText($('confirmation-folio').textContent).catch(()=>{}));
  $('request-form').addEventListener('reset',()=>setTimeout(()=>{formErrors({});$('file-list').innerHTML='';$('corporate-fields').hidden=true;populateComunas();},0));
  $('folder-form').addEventListener('submit',handleFolder);
  $('login-form').addEventListener('submit',signIn);
  $('login-register-toggle').addEventListener('click',()=>showClientRegistration(true));
  $('client-register-back').addEventListener('click',()=>showClientRegistration(false));
  $('client-register-form').addEventListener('submit',registerClient);
  for(const [kind,ids] of Object.entries(clientRegisterFields)){
   const field=$(ids[0]);
   field.addEventListener('blur',()=>validateClientRegisterField(kind));
   field.addEventListener('input',()=>{
    const shouldRecheck=field.getAttribute('aria-invalid')==='true'
     ||(kind==='nombre'&&V.t(field.value).length>=5)
     ||(kind==='rut'&&V.t(field.value).length>=9)
     ||(kind==='contrasena'&&field.value.length>0)
     ||(kind==='confirmacion'&&field.value.length>0);
    if(shouldRecheck)validateClientRegisterField(kind);
    $('client-register-feedback').textContent='';
    // Cambiar la contraseña invalida la confirmación anterior.
    if(kind==='contrasena'&&$('client-register-confirm').value)
     validateClientRegisterField('confirmacion');
   });
  }
  $('client-register-consent').addEventListener('change',()=>{
   if($('client-register-consent').checked)$('client-register-feedback').textContent='';
  });
  $('login-recovery').addEventListener('click',()=>requestPasswordRecovery());
  $('login-resend-confirmation').addEventListener('click',()=>resendSignupConfirmation());
  $('demo-login').addEventListener('click',()=>{logged=true;staffRole=$('demo-role-select').value;displayAuth().catch(e=>message(formatError(e)));});
  for(const id of ['logout','client-logout'])$(id).addEventListener('click',async()=>{const approved=await showSefelDialog({title:'¿Cerrar sesión?',message:'Vas a salir de tu cuenta SEFEL. Para volver a ingresar necesitarás tu correo y contraseña.',actionLabel:'Cerrar sesión',kind:'info'});if(!approved)return;try{await signOut();await showSefelDialog({title:'Sesión cerrada',message:'Tu sesión en SEFEL se cerró correctamente.',actionLabel:'Aceptar',kind:'success',notice:true});}catch(e){message(formatError(e));}});
  $('staff-invite-form').addEventListener('submit',inviteStaff);
  for(const [id,field] of [['staff-name','nombre'],['staff-email','correo'],['staff-rut','rut']]){
   $(id).addEventListener('blur',()=>validateStaffField(field));
   $(id).addEventListener('input',()=>{
    if($(id).getAttribute('aria-invalid')==='true')validateStaffField(field);
   });
  }
  function searchStaff(){
   if(!logged||staffRole!=='administrador')return;
   staffSearch=V.t($('staff-search').value).slice(0,200);staffPage=0;
   fetchStaff().catch(e=>{if(logged&&staffRole==='administrador')$('staff-directory-feedback').textContent=formatError(e);});
  }
  $('staff-search-form').addEventListener('submit',event=>{event.preventDefault();searchStaff();});
  $('staff-refresh').addEventListener('click',searchStaff);
  for(const [id,delta] of [['staff-prev',-1],['staff-next',1]]){
   $(id).addEventListener('click',()=>{
    if(!logged||staffRole!=='administrador'||$(id).disabled)return;
    staffPage=Math.max(0,staffPage+delta);
    fetchStaff().catch(e=>{if(logged&&staffRole==='administrador')$('staff-directory-feedback').textContent=formatError(e);});
   });
  }
  $('registered-clients-search-form').addEventListener('submit',event=>{
   event.preventDefault();
   if(!logged||staffRole!=='administrador')return;
   registeredClientsSearch=V.t($('registered-clients-search').value).slice(0,100);
   registeredClientsPage=0;
   fetchRegisteredClients().catch(e=>{$('registered-clients-feedback').textContent=formatError(e);});
  });
  $('registered-clients-refresh').addEventListener('click',()=>{
   if(!logged||staffRole!=='administrador')return;
   registeredClientsSearch=V.t($('registered-clients-search').value).slice(0,100);
   registeredClientsPage=0;
   fetchRegisteredClients().catch(e=>{$('registered-clients-feedback').textContent=formatError(e);});
  });
  for(const [id,delta] of [['registered-clients-prev',-1],['registered-clients-next',1]]){
   $(id).addEventListener('click',()=>{
    if(!logged||staffRole!=='administrador')return;
    registeredClientsPage=Math.max(0,registeredClientsPage+delta);
    fetchRegisteredClients().catch(e=>{$('registered-clients-feedback').textContent=formatError(e);});
   });
  }
  $('operator-password-form').addEventListener('submit',updateOperatorPassword);
  $('account-change-password').addEventListener('click',openPasswordChange);
  $('client-change-password').addEventListener('click',openPasswordChange);
  $('client-requests-refresh').addEventListener('click',()=>refreshClientRequests().catch(error=>message(formatError(error))));
  $('client-request-link-form').addEventListener('submit',beginClientRequestLink);
  $('client-request-code-form').addEventListener('submit',confirmClientRequestLink);
  $('client-request-code-cancel').addEventListener('click',cancelClientRequestLink);
  $('account-password-cancel').addEventListener('click',cancelPasswordChange);
  $('status-filter').addEventListener('change',e=>{currentFilter=e.target.value;renderRequests();});
  $('request-search').addEventListener('input',e=>{currentSearch=e.target.value.trim().toLowerCase();renderRequests();});
  $('refresh-requests').addEventListener('click',()=>refreshDashboard().catch(e=>message(formatError(e))));
  all('[data-tab]').forEach(b=>b.addEventListener('click',()=>showAdminTab(b.dataset.tab)));
  $('project-form').addEventListener('submit',saveProject);
  $('project-reset').addEventListener('click',resetProjectForm);
  $('assets-project').addEventListener('change',()=>{$('generated-code').hidden=true;renderAssets();});
  $('upload-asset').addEventListener('click',uploadAsset);
  $('generate-code').addEventListener('click',generateCode);
 }
 function configureQuoteFileTypes(){
  // No ofrecer Word antes de que Storage, Edge y PostgreSQL estén preparados.
  const quoteDocxEnabled=cfg.allowQuoteDocx===true;
  $('req-files').accept=quoteDocxEnabled
   ? '.jpg,.jpeg,.png,.pdf,.docx,image/jpeg,image/png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
   : '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
  $('req-file-types').textContent=(quoteDocxEnabled?'JPG, PNG, PDF o Word (.docx)':'JPG, PNG o PDF')
   +' · máximo 10 MB por archivo · 3 archivos · 18 MB en total.';
 }
 function init(){
  initThemePicker();
  attachEvents();
  configureQuoteFileTypes();
  document.querySelector('.demo-cleanup').hidden=!demo;
  $('login-recovery-panel').hidden=demo;
  $('login-register-toggle').hidden=demo;
  if(demo){$('environment-banner').textContent='VISTA PREVIA V10.1 · Duplicados y archivos comprobados · Sin Supabase ni correos reales.';$('demo-login').hidden=false;$('demo-roles').hidden=false;}
  else{const connected=initSupabase();$('environment-banner').textContent=connected?'':'CONFIGURACIÓN INCOMPLETA — Supabase no está conectado';if(connected){setupTurnstile();fetchLiveServices().catch(e=>console.warn('Servicios',e));}}
  refreshServiceCatalog();
  initCommunes().catch(e=>message('Catálogo de comunas: '+formatError(e)));
  refreshPublic().catch(e=>message(formatError(e)));
  const viewFromDjango=document.body.dataset.initialView;
  if(viewFromDjango&&$('view-'+viewFromDjango))showView(viewFromDjango);
  if(location.hash.startsWith('#')){const desired=location.hash.slice(1);if($('view-'+desired))showView(desired);}
  if(passwordFlow)showView('admin');
  // Refresca el tablero mientras el personal lo tiene visible; el cron de PostgreSQL
  // sigue siendo quien cambia los estados aunque nadie tenga abierta la página.
  setInterval(()=>{
   if(demo||document.visibilityState!=='visible'||!logged||staffRole==='cliente'||currentView!=='admin'||currentTab!=='solicitudes'||!$('request-detail').hidden)return;
   refreshDashboard().catch(e=>console.warn('Actualización automática de solicitudes',e));
  },5*60*1000);
  setInterval(()=>{
   if(demo||document.visibilityState!=='visible'||!logged||staffRole!=='cliente')return;
   refreshClientRequests().catch(e=>console.warn('Actualización automática de solicitudes del cliente',e));
  },5*60*1000);
 }
 init();
})();
