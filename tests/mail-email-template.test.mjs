import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {readFileSync} from 'node:fs';
import {renderNotification,renderQuoteEmailCode,escapeHtml,createMimeMessage,asBase64Url} from '../supabase/functions/mail-worker/template.ts';

const example={
 tipo:'confirmacion',folio:'SEF-000005',nombre:'María Peñailillo',
 servicio:'Otro servicio',comuna:'Concepción',prioridad:'normal',urgente:false
};
const boundary='sefel_test_boundary_2026';
function decodedParts(mime){
 const parts=mime.split('--'+boundary);
 assert.equal(parts.length,4);
 const getBody=piece=>{
  const headersAndBody=piece.split('\r\n\r\n');
  assert.equal(headersAndBody.length,2);
  return Buffer.from(headersAndBody[1].replace(/\s/g,''),'base64').toString('utf8');
 };
 return {plain:getBody(parts[1]),html:getBody(parts[2])};
}

test('Confirmación: texto legible en español, logo, folio, prioridad y disclaimer',()=>{
 const {subject,text,html}=renderNotification(example);
 assert.equal(subject,'SEFEL: recibimos tu solicitud SEF-000005');
 assert.match(text,/Hola María Peñailillo,/);
 assert.match(text,/Folio: SEF-000005/);
 assert.match(text,/Prioridad: Normal/);
 assert.match(text,/no equivale a una cotización aprobada/);
 assert.match(html,/<html lang="es-CL">/);
 assert.match(html,/SEF-000005/);
 assert.match(html,/logo-sefel\.png/);
 assert.match(html,/Concepción/);
 assert.match(html,/No equivale a una cotización aprobada/i);
 assert.doesNotMatch(html,/href="[^"]+\/cotizar\?folio=/);
});

test('Urgencia: el asunto conserva aviso, el enlace lleva a intranet, muestra datos mínimos',()=>{
 const {subject,text,html}=renderNotification({...example,tipo:'urgente',prioridad:'urgente',urgente:true});
 assert.equal(subject,'[URGENTE] Nueva solicitud SEF-000005');
 assert.match(text,/Cliente: María Peñailillo/);
 assert.match(text,/Prioridad: Urgente/);
 assert.match(text,/https:\/\/bryan-pb\.github\.io\/SEFEL_Django_v9\/#admin/);
 assert.match(html,/ALERTA DE SOLICITUD URGENTE/);
 assert.match(html,/Revisar en la intranet SEFEL/);
 assert.match(html,/Cliente/);
 assert.match(html,/Urgente/);
 assert.doesNotMatch(html,/@gmail\.com/);
});

test('Los datos de formulario se escapan antes de insertarlos en HTML',()=>{
 const payload='<img src=x onerror=alert(1)>&"\'';
 const {html}=renderNotification({...example,nombre:payload,servicio:'<script>alert("x")</script>',comuna:'<Concepción>'});
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;&amp;&quot;&#39;/);
 assert.match(html,/&lt;script&gt;/);
 assert.match(html,/&lt;Concepción&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.doesNotMatch(html,/<img src=x onerror/);
 assert.equal(escapeHtml('Juan & Ana'), 'Juan &amp; Ana');
});

test('MIME multipart/alternative conserva texto, HTML y UTF-8 sin headers de destinatarios añadidos',()=>{
 const {subject,text,html}=renderNotification(example);
 const mime=createMimeMessage({from:'sefel@example.com',to:'cliente@example.com',subject,text,html},boundary);
 assert.match(mime,/^From: sefel@example\.com\r\nTo: cliente@example\.com\r\n/);
 assert.match(mime,/MIME-Version: 1\.0/);
 assert.match(mime,/Content-Language: es-CL/);
 assert.match(mime,/Content-Type: multipart\/alternative; boundary="sefel_test_boundary_2026"/);
 assert.match(mime,/Content-Type: text\/plain; charset=UTF-8/);
 assert.match(mime,/Content-Type: text\/html; charset=UTF-8/);
 const parsed=decodedParts(mime);
 assert.equal(parsed.plain,text);
 assert.equal(parsed.html,html);
 const raw=Buffer.from(asBase64Url(mime).replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8');
 assert.equal(raw,mime);
});

test('No permite inyectar cabeceras desde destinatario, remitente ni asunto',()=>{
 const email={from:'sefel@example.com',to:'cliente@example.com',subject:'SEFEL: folio',text:'texto',html:'<p>texto</p>'};
 assert.throws(()=>createMimeMessage({...email,to:'cliente@example.com\r\nBcc:other@example.com'},boundary));
 assert.throws(()=>createMimeMessage({...email,from:'sefel@example.com\nCc:other@example.com'},boundary));
 assert.throws(()=>createMimeMessage({...email,subject:'SEFEL\r\nBcc:other@example.com'},boundary));
 assert.throws(()=>createMimeMessage(email,'invalido\nX-Header'));
});

test('Prioridad flexible: se presenta sin prometer tiempos de respuesta',()=>{
 const m=renderNotification({...example,prioridad:'flexible'});
 assert.match(m.text,/Prioridad: Puede esperar/);
 assert.match(m.html,/Puede esperar/);
 assert.doesNotMatch(m.html,/Entrega garantizada/);
});

test('OTP comparte identidad corporativa, mantiene código de seis dígitos y no contiene enlace de acceso',()=>{
 const m=renderQuoteEmailCode('012345');
 assert.match(m.subject,/SEFEL: confirma tu correo/);
 assert.match(m.html,/logo-sefel\.png/);
 assert.match(m.html,/border-bottom:4px solid #c62828/);
 assert.match(m.html,/max-width:600px/);
 assert.match(m.html,/VERIFICACIÓN DE CORREO/);
 assert.match(m.html,/012345/);assert.match(m.text,/012345/);
 assert.match(m.html,/10 minutos/);assert.match(m.text,/10 minutos/);
 assert.doesNotMatch(m.html,/<a\s|#admin|Recibimos tu solicitud/);
 assert.throws(()=>renderQuoteEmailCode('<b>123'));assert.throws(()=>renderQuoteEmailCode('12345'));
});

test('Plantillas Auth en español mantienen el enlace original de Supabase',()=>{
 for(const name of ['confirmation','invite','recovery']){
  const h=readFileSync(new URL('../supabase/templates/'+name+'.html',import.meta.url),'utf8');
  assert.match(h,/lang="es-CL"/);assert.match(h,/logo-sefel\.png/);assert.match(h,/border-bottom:4px solid #c62828/);assert.match(h,/href="{{ \.ConfirmationURL }}"/);
  assert.equal((h.match(/{{ \.ConfirmationURL }}/g)||[]).length,1);
  assert.doesNotMatch(h,/Confirm your email address|<script/i);
 }
});
