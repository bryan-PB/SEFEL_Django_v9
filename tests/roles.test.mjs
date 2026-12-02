import test from 'node:test';
import assert from 'node:assert/strict';
import {roleLabel,mayChangeStatus,mayManageStaff} from '../supabase/functions/_shared/roles.ts';
test('administrador gestiona roles y estados',()=>{assert.equal(mayManageStaff('administrador'),true);assert.equal(mayChangeStatus('administrador'),true);});
test('operador cambia estados pero no gestiona usuarios',()=>{assert.equal(roleLabel('operador'),'Operador');assert.equal(mayManageStaff('operador'),false);assert.equal(mayChangeStatus('operador'),true);});
test('consulta y visitantes no cambian datos',()=>{for(const role of ['consulta','cliente','',undefined]){assert.equal(mayChangeStatus(role),false);assert.equal(mayManageStaff(role),false);}});