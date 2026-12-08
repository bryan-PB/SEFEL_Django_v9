import {manageAccount} from '../staff-management/account-actions.ts';
const actor='00000000-0000-4000-8000-000000000001',target='00000000-0000-4000-8000-000000000002';
function equal(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify(a)+' != '+JSON.stringify(b));}
function fixture({prepare='',remote=false,finish=false}:{prepare?:string;remote?:boolean;finish?:boolean}={}){
 const calls:string[]=[],args:any[]=[];
 const sup={rpc:async(name:string,params:any)=>{calls.push(name);args.push(params);return {error:name==='sefel_begin_account_action'?(prepare?{code:prepare}:null):finish?{code:'55000'}:null};},auth:{admin:{deleteUser:async(id:string,soft:boolean)=>{calls.push('delete');args.push({id,soft});return {error:remote?{}:null};},updateUserById:async(id:string,attrs:any)=>{calls.push('update');args.push({id,attrs});return {error:remote?{}:null};}}}};
 return {calls,args,run:(changes:any={})=>manageAccount(sup,actor,{action:'manage_account',id:target,kind:'cliente',operation:'delete',confirmation:'cliente@example.test',...changes},{})};
}
Deno.test('Eliminación exige correo y prohíbe autoeliminación',async()=>{
 for(const change of [{confirmation:null},{confirmation:''},{id:actor},{kind:'administrador'}]){const x=fixture();equal((await x.run(change)).status,422);equal(x.calls,[]);}
});
Deno.test('SQL rechaza confirmación equivocada o permisos; no llama Auth',async()=>{
 for(const [code,status] of [['22023',422],['42501',403],['55000',409]] as const){const x=fixture({prepare:code});equal((await x.run()).status,status);equal(x.calls,['sefel_begin_account_action']);}
});
Deno.test('Eliminar solo después de preparar y confirmar resultado de Auth',async()=>{
 const x=fixture();equal((await x.run()).status,200);equal(x.calls,['sefel_begin_account_action','delete','sefel_finish_account_action']);equal(x.args[1],{id:target,soft:false});equal(x.args[0].p_confirmation,'cliente@example.test');equal(x.args[0].p_operation,x.args[2].p_operation);
});
Deno.test('Fallo remoto o de finalización no anuncia eliminación',async()=>{
 for(const opts of [{remote:true},{finish:true}]){const x=fixture(opts);const r=await x.run();equal(r.status,503);equal((await r.json()).requiere_revision,true);if(opts.remote)equal(x.calls,['sefel_begin_account_action','delete']);}
});
Deno.test('Activar y desactivar operador conservan contrato anterior y actualizan Auth',async()=>{
 for(const activo of [true,false]){const x=fixture();equal((await x.run({action:'set_active',activo})).status,200);equal(x.args[0].p_kind,'operador');equal(x.args[1].attrs.ban_duration,activo?'none':'876000h');}
});
