// Plantillas transaccionales de SEFEL: sin dependencias de la base de datos ni credenciales.
// La vista HTML acompaña SIEMPRE al texto plano; ambas usan los mismos datos.
const LOGO_URL='https://bryan-pb.github.io/SEFEL_Django_v9/assets/logo-sefel.png';
const INTRANET_URL='https://bryan-pb.github.io/SEFEL_Django_v9/#admin';

export type MailDetails={
 tipo:string; folio:string; nombre:string; servicio:string; comuna:string;
 prioridad?:string|null; urgente?:boolean|null;
};
export type MailContent={subject:string;text:string;html:string};
export type MailEnvelope={from:string;to:string;subject:string;text:string;html:string};

const oneLine=(value:unknown)=>String(value??'').replace(/[\r\n\t]+/g,' ').trim();
const htmlEntities:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const escapeHtml=(value:unknown)=>oneLine(value).replace(/[&<>"']/g,c=>htmlEntities[c]||c);
const priorityLabel=(value:string|undefined|null,urgent:boolean|undefined|null)=>{
 if(value==='urgente'||urgent===true)return 'Urgente';
 if(value==='flexible')return 'Puede esperar';
 return 'Normal';
};
function detailRow(label:string,value:string){
 return '<tr><td style="border-bottom:1px solid #ededed;padding:12px 14px;color:#59616a;font-size:13px;vertical-align:top;width:38%;">'+escapeHtml(label)+'</td>'+
 '<td style="border-bottom:1px solid #ededed;padding:12px 14px;color:#141b22;font-size:14px;font-weight:700;vertical-align:top;word-break:break-word;">'+escapeHtml(value)+'</td></tr>';
}
function makeHtml(opts:{
 urgent:boolean; greeting:string; heading:string; intro:string;
 rows:Array<[string,string]>; postscript:string; kind?:string; code?:string;
}){
 const kind=opts.kind||(opts.urgent?'ALERTA DE SOLICITUD URGENTE':'CONFIRMACIÓN DE SOLICITUD');
 const accent=opts.urgent?'#b91c1c':'#c62828';
 const tableRows=opts.rows.map(([k,v])=>detailRow(k,v)).join('');
 const button=opts.urgent
  ? '<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 8px;"><tr><td bgcolor="#c62828" style="border-radius:6px;background:#c62828;padding:13px 20px;"><a href="'+INTRANET_URL+'" style="font-size:14px;font-weight:700;text-decoration:none;color:#ffffff;display:inline-block;">Revisar en la intranet SEFEL</a></td></tr></table>'
  : '';
 return [
  '<!doctype html><html lang="es-CL"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SEFEL - Notificación</title></head>',
  '<body style="margin:0;padding:0;background-color:#f3f4f6;color:#181b20;font-family:Arial,Helvetica,sans-serif;line-height:1.55;">',
  '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">'+escapeHtml(opts.intro)+'</div>',
  '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background:#f3f4f6;"><tr><td align="center" style="padding:28px 12px;">',
  '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;border-collapse:collapse;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;">',
  '<tr><td style="padding:22px 28px 18px;border-bottom:4px solid '+accent+';">',
  '<img src="'+LOGO_URL+'" width="132" alt="SEFEL Ingeniería y Construcción" style="width:132px;max-width:100%;height:auto;display:block;border:0;">',
  '<div style="margin-top:10px;color:#30363d;font-size:12px;font-weight:700;letter-spacing:.4px;">SEFEL · INGENIERÍA Y CONSTRUCCIÓN</div></td></tr>',
  '<tr><td style="padding:27px 28px 22px;">',
  '<p style="font-size:11px;letter-spacing:1.4px;font-weight:700;color:'+accent+';margin:0 0 10px;">'+kind+'</p>',
  '<h1 style="margin:0 0 15px;font-size:25px;line-height:1.25;color:#17191d;">'+escapeHtml(opts.heading)+'</h1>',
  '<p style="margin:0 0 8px;font-size:15px;color:#30363d;">'+escapeHtml(opts.greeting)+'</p>',
  '<p style="margin:0 0 20px;font-size:14px;color:#30363d;">'+escapeHtml(opts.intro)+'</p>',
  opts.code?'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:#fafafa;border:1px solid #e8e8e8;"><tr><td align="center" style="padding:20px 8px;"><p style="margin:0 0 8px;color:#59616a;font-size:12px;font-weight:700;">CÓDIGO DE VERIFICACIÓN</p><p style="margin:0;font-size:32px;font-weight:700;letter-spacing:5px;color:#17191d;">'+escapeHtml(opts.code)+'</p><p style="margin:10px 0 0;font-size:13px;color:#59616a;">Válido durante 10 minutos</p></td></tr></table>':opts.rows.length?'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:#fafafa;border:1px solid #e8e8e8;">'+tableRows+'</table>':'',
  button,
  '<p style="margin:24px 0 0;color:#404750;font-size:13px;">'+escapeHtml(opts.postscript)+'</p>',
  '</td></tr><tr><td style="background:#f9fafb;padding:16px 28px;color:#66717d;font-size:11px;border-top:1px solid #eceff1;">Mensaje automático de SEFEL Ingeniería &amp; Construcción · Ñuble y Biobío.</td></tr>',
  '</table></td></tr></table></body></html>'
 ].join('');
}

export function renderNotification(input:MailDetails):MailContent{
 const urgent=input.tipo==='urgente';
 const folio=oneLine(input.folio);
 const name=oneLine(input.nombre)||'cliente';
 const service=oneLine(input.servicio)||'Servicio';
 const commune=oneLine(input.comuna)||'No indicada';
 const priority=priorityLabel(input.prioridad,input.urgente);
 if(urgent){
  const subject='[URGENTE] Nueva solicitud '+folio;
  const text='Nueva solicitud URGENTE en SEFEL.\nFolio: '+folio+'\nCliente: '+name+'\nServicio: '+service+'\nComuna: '+commune+'\nPrioridad: '+priority+'\n\nRevisa la intranet para consultar antecedentes:\n'+INTRANET_URL;
  return {subject,text,html:makeHtml({
   urgent:true,greeting:'Equipo SEFEL:',heading:'Nueva solicitud urgente',
   intro:'Se registró una solicitud que necesita atención prioritaria.',
   rows:[['Folio',folio],['Cliente',name],['Servicio',service],['Comuna',commune],['Prioridad',priority]],
   postscript:'Accede a la intranet para consultar los antecedentes y gestionar la solicitud.'
  })};
 }
 const subject='SEFEL: recibimos tu solicitud '+folio;
 const text='Hola '+name+',\n\nRecibimos tu solicitud de cotización en SEFEL.\nFolio: '+folio+'\nServicio: '+service+'\nComuna: '+commune+'\nPrioridad: '+priority+'\n\nNuestro equipo evaluará los antecedentes y te contactará por correo.\nEsta recepción no equivale a una cotización aprobada.';
 return {subject,text,html:makeHtml({
  urgent:false,greeting:'Hola '+name+',',heading:'Recibimos tu solicitud',
  intro:'Tu solicitud de cotización quedó registrada correctamente. Conserva este folio para identificar tu requerimiento.',
  rows:[['Número de solicitud',folio],['Servicio',service],['Comuna',commune],['Prioridad',priority]],
  postscript:'Nuestro equipo revisará los antecedentes y te contactará por correo. Esta recepción no equivale a una cotización aprobada.'
 })};
}

export function renderClientRequestAccessCode(code:string,folio:number):MailContent{
 if(!/^\d{6}$/.test(code)||!Number.isSafeInteger(folio)||folio<1)throw Error('Datos de verificación inválidos');
 const folioLabel='SEF-'+String(folio).padStart(6,'0');
 return {
  subject:'SEFEL: código para vincular '+folioLabel,
  text:'Tu código para vincular la solicitud '+folioLabel+' en SEFEL es '+code+'.\n\nCaduca en 10 minutos. No lo compartas. Si no solicitaste este acceso, ignora el mensaje.',
  html:makeHtml({
   urgent:false,kind:'ACCESO A SOLICITUD',heading:'Confirma el acceso a '+folioLabel,
   greeting:'Hola,',
   intro:'Solicitaste vincular esta solicitud de cotización a tu cuenta SEFEL. Introduce el código en la página para confirmar que tienes acceso al correo de contacto registrado.',
   rows:[],code,
   postscript:'El código caduca en 10 minutos y solo puede utilizarse una vez. No lo compartas. Si no solicitaste este acceso, ignora este mensaje.'
  })
 };
}

export function renderQuoteEmailCode(code:string):MailContent{
 if(!/^\d{6}$/.test(code))throw Error('Código de verificación inválido');
 return {
  subject:'SEFEL: confirma tu correo para solicitar una cotización',
  text:'Tu código de verificación SEFEL es '+code+'.\n\nCaduca en 10 minutos. No lo compartas.\nSi no solicitaste una cotización, ignora este mensaje.',
  html:makeHtml({urgent:false,kind:'VERIFICACIÓN DE CORREO',heading:'Confirma tu correo',greeting:'Hola,',intro:'Introduce este código en el formulario de cotización para continuar con tu solicitud.',rows:[],code,postscript:'Caduca en 10 minutos. No compartas el código con nadie. Si no solicitaste una cotización, ignora este mensaje.'})
 };
}

const b64=(x:string)=>{
 const bytes=new TextEncoder().encode(x);
 let binary='';
 for(const byte of bytes)binary+=String.fromCharCode(byte);
 return btoa(binary);
};
const lines76=(value:string)=>b64(value).match(/.{1,76}/g)?.join('\r\n')||'';
export const asBase64Url=(value:string)=>b64(value).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function createMimeMessage(message:MailEnvelope,forcedBoundary?:string):string{
 const emailPattern=/^[^\s@\r\n]+@[^\s@\r\n]+\.[^\s@\r\n]+$/;
 if(!emailPattern.test(message.from)||!emailPattern.test(message.to))throw Error('Email address invalid');
 if(/[\r\n]/.test(message.subject))throw Error('Subject invalid');
 const boundary=forcedBoundary||('sefel_'+crypto.randomUUID().replace(/-/g,''));
 if(!/^[a-zA-Z0-9_-]{8,100}$/.test(boundary))throw Error('MIME boundary invalid');
 return [
  'From: '+message.from,
  'To: '+message.to,
  'Subject: =?UTF-8?B?'+b64(message.subject)+'?=',
  'MIME-Version: 1.0',
  'Content-Language: es-CL',
  'Auto-Submitted: auto-generated',
  'Content-Type: multipart/alternative; boundary="'+boundary+'"',
  '',
  '--'+boundary,
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  lines76(message.text),
  '--'+boundary,
  'Content-Type: text/html; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  lines76(message.html),
  '--'+boundary+'--',
  ''
 ].join('\r\n');
}
