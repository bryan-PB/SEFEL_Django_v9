// Punto de entrada de Supabase Edge Functions. Las pruebas importan handler.ts
// y usan un cliente falso, sin crear usuarios ni invocar el proyecto de producción.
import {handleStaffManagementRequest} from './handler.ts';
Deno.serve((request:Request)=>handleStaffManagementRequest(request));
