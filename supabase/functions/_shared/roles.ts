export function roleLabel(rol:string){
 return rol==='administrador'?'Administrador':rol==='operador'?'Operador':rol==='consulta'?'Consulta (solo lectura)':'Sin acceso';
}
export function mayChangeStatus(rol:string){return rol==='administrador'||rol==='operador';}
export function mayManageStaff(rol:string){return rol==='administrador';}