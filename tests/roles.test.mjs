import test from 'node:test';
import assert from 'node:assert/strict';
import {roleLabel,mayChangeStatus,mayManageStaff} from '../supabase/functions/_shared/roles.ts';
test('administrador gestiona roles y estados',()=>{assert.equal(mayManageStaff('administrador'),true);assert.equal(mayChangeStatus('administrador'),true);});
test('operador cambia estados pero no gestiona usuarios',()=>{assert.equal(roleLabel('operador'),'Operador');assert.equal(mayManageStaff('operador'),false);assert.equal(mayChangeStatus('operador'),true);});
test('consulta y visitantes no cambian datos',()=>{for(const role of ['consulta','cliente','',undefined]){assert.equal(mayChangeStatus(role),false);assert.equal(mayManageStaff(role),false);}});
import {validStaffName,validStaffEmail} from '../supabase/functions/_shared/staff-validation.ts';
test('invitaciones: nombre y apellido reales, sin números',()=>{
 assert.equal(validStaffName('9999999999999'),false);
 assert.equal(validStaffName('Juan'),false);
 assert.equal(validStaffName('Juan 123456'),false);
 assert.equal(validStaffName('María José'),true);
 assert.equal(validStaffName('José O\'Higgins'),true);
});
test('invitaciones: correo con formato y dominio correcto',()=>{
 assert.equal(validStaffEmail('"@aaaaaaaaaaa.com'),false);
 assert.equal(validStaffEmail('operador@gmail.cl'),false);
 assert.equal(validStaffEmail('operador@example.com'),true);
});
