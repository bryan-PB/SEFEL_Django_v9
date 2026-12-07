import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('frontend_estatico/app.js');
const django=read('static/sefel/js/app.js');

function controlledPromise(){
 let resolve;
 const promise=new Promise(res=>{resolve=res;});
 return {promise,resolve};
}

function harness({otp=false,expired=false}={}){
 const pending=controlledPromise(),calls={submit:0,show:0,clear:0,msg:[],reset:0};
 const nodes=new Map();
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{
   value:id==='req-email-otp'?'123456':'',disabled:false,textContent:'',
   hidden:false,innerHTML:'',files:[],reset(){calls.reset++;}
  });
  return nodes.get(id);
 };
 const input={correo:'cliente@ejemplo.test'};
 const context={
  $,
  cfg:{quoteEmailVerification:otp,quoteReceiptRecovery:false,allowQuoteDocx:false},
  demo:false,
  turnstileToken:'captcha-prueba',
  turnstileWidgetId:null,
  quoteSubmissionInFlight:false,
  quoteEmailChallenge:otp?{
   id:'aaaabbbb-cccc-4ddd-8eee-000000000001',
   email:input.correo,expiresAt:Date.now()+(expired?-10000:600000)
  }:null,
  window:{},
  Date,
  clearMessage(){calls.clear++},
  getFormValues(){return input},
  validateClient(){return {}},
  formErrors(){},
  message(...args){calls.msg.push(args)},
  V:{verifyFile:async()=>null},
  createRequest(){calls.submit++;return pending.promise},
  showConfirmation(){calls.show++},
  refreshTurnstileState(){},
  formatError:x=>String(x?.message||x)
 };
 const begin=app.indexOf(' async function handleSubmit(event){');
 const end=app.indexOf(' async function fetchPublicProjects(){',begin);
 assert.ok(begin>0&&end>begin);
 const fn=runInNewContext(app.slice(begin,end)+';handleSubmit',context);
 return {context,pending,calls,$,submit:()=>fn({preventDefault(){}})};
}

test('dos envíos simultáneos no crean dos cotizaciones',async()=>{
 const {context,pending,calls,submit}=harness();
 const first=submit();
 await submit();
 assert.equal(calls.submit,1);
 assert.equal(context.quoteSubmissionInFlight,true);
 pending.resolve({id:'solicitud-test',folio:101});
 await first;
 assert.equal(calls.submit,1);
 assert.equal(calls.show,1);
 assert.equal(context.quoteSubmissionInFlight,false);
 assert.equal(calls.reset,1);
});

test('un OTP vencido se invalida antes de enviar y conserva el formulario',async()=>{
 const {context,calls,$,submit}=harness({otp:true,expired:true});
 await submit();
 assert.equal(calls.submit,0);
 assert.equal(context.quoteEmailChallenge,null);
 assert.equal($('request-email-verification').hidden,true);
 assert.equal($('req-email-otp').value,'');
 assert.equal(calls.reset,0);
 assert.match(calls.msg[0][0],/El código venció/);
});

test('el OTP vigente permite el envío y se limpia tras confirmar folio',async()=>{
 const {context,pending,calls,submit}=harness({otp:true});
 const task=submit();
 assert.equal(calls.submit,1);
 pending.resolve({id:'solicitud-test',folio:102});
 await task;
 assert.equal(context.quoteEmailChallenge,null);
 assert.equal(calls.show,1);
 assert.equal(context.quoteSubmissionInFlight,false);
});

test('Django usa exactamente la misma protección de envíos y caducidad',()=>{
 assert.equal(app,django);
 assert.match(app,/if\(quoteSubmissionInFlight\)return/);
 assert.match(app,/quoteSubmissionInFlight=true/);
 assert.match(app,/quoteSubmissionInFlight=false/);
 assert.match(app,/quoteEmailChallenge\.expiresAt/);
 assert.match(app,/expiresAt:Date\.now\(\)/);
 assert.match(read('frontend_estatico/index.html'),/id="req-email-otp-restart"/);
});
