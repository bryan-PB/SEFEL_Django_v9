# SEFEL — Pruebas de invitación y permisos de operadores

**Estado:** plan de pruebas de integración. Ningún caso de este documento se ha ejecutado contra usuarios reales.

## Precondiciones

- Proyecto Supabase de **staging separado**; no usar los usuarios ni correos productivos.
- Al menos dos buzones de prueba bajo control de SEFEL y un usuario administrador de pruebas.
- URL de redirección de staging autorizada en Supabase Auth y en `ALLOWED_ORIGINS`.
- Edge Function `staff-management` desplegada solo en staging, con `service_role` reservado al servidor.
- Mantener el Pull Request #25 como borrador hasta aprobar estas pruebas.
- Guardar evidencia de los resultados (fecha, acción, estado esperado/obtenido) sin almacenar tokens, contraseñas ni enlaces de invitación.

## Casos de prueba

| ID | Escenario | Resultado esperado |
| --- | --- | --- |
| OP-01 | Administrador invita un correo nuevo | Se crea Auth y perfil `administrador` con rol `operador`; se solicita envío de email |
| OP-02 | Invitado acepta enlace y establece contraseña | Puede iniciar sesión como operador, sin permisos de administrador |
| OP-03 | Correo que ya pertenece a un operador | Se rechaza el duplicado; no se cambia el operador existente |
| OP-04 | Correo que ya pertenece a un cliente registrado | No se convierte automáticamente en operador |
| OP-05 | Falla Auth antes de confirmar el envío | No se crea perfil y se muestra error |
| OP-06 | Auth crea usuario, falla inserción de perfil | Se solicita revisión manual; **nunca se borra automáticamente la cuenta** |
| OP-07 | PostgreSQL inserta perfil, pero se pierde la respuesta | Se consulta el perfil y se reconoce la invitación únicamente si coincide la identidad y el rol |
| OP-08 | No se puede inspeccionar `administrador` o `cuenta_cliente` | No se otorga un rol en estado incierto |
| OP-09 | Dos invitaciones simultáneas al mismo correo | Como máximo un usuario y un perfil de operador; resultados no contradictorios |
| OP-10 | Operador activo se desactiva manteniendo sesión | RLS deniega nuevas lecturas de solicitudes y adjuntos, y nuevas modificaciones |
| OP-11 | El usuario pierde permisos con el panel abierto | El frontend oculta datos al revalidar; los datos descargados previamente siguen fuera del control de SEFEL |
| OP-12 | Rehabilitar operador | Recupera únicamente los permisos asignados a `operador` |
| OP-13 | Intentar administrar operadores como cliente u operador | Error 403 sin cambios en Auth ni en la tabla de personal |
| OP-14 | Redirección a origen no autorizado | Error 403; nunca redirige a un dominio arbitrario |
| OP-15 | Código de activación vencido o utilizado | Se rechaza y muestra recuperación de acceso sin elevar permisos |

## Fallas parciales: intervención administrativa

Si una invitación presenta un estado incierto, evitar enviarla otra vez inmediatamente. Comparar el usuario de Auth con la fila correspondiente de `administrador` y `cuenta_cliente` (por **ID**, no solamente por correo), así como fecha de invitación y confirmación. Comprobar que el usuario no está vinculado a otro rol. Documentar el caso antes de corregirlo. No borrar cuentas ni conceder permisos mediante un procedimiento automático de compensación.

## Estado y limitaciones

Se han completado simulaciones unitarias con errores de Auth, PostgreSQL y respuestas perdidas, y contratos SQL sintéticos de revocación. **Las pruebas OP-01 a OP-15 siguen pendientes como integración real.**

Consulta de lectura realizada el 7 de diciembre de 2026: el acceso Supabase conectado contiene únicamente el proyecto `sefel-web`; no hay ramas de desarrollo existentes. No se ha creado ninguna rama, proyecto ni recurso con coste para estas pruebas.


## Nuevas pruebas HTTP automatizadas, sin credenciales de producción

El controlador de \`staff-management\` está separado en dos archivos:
- \`supabase/functions/staff-management/index.ts\`: punto de entrada que recibe las solicitudes de Supabase Edge.
- \`supabase/functions/staff-management/handler.ts\`: procesa la petición con el cliente Supabase suministrado por el servidor; las pruebas pueden inyectar uno simulado sin llamadas externas.

Se añadieron **14 pruebas de peticiones HTTP** en \`supabase/functions/tests/staff-management-http.test.ts\`. Cubren sesiones ausentes o inválidas, origen externo, rol no autorizado, lectura del directorio, JSON inválido, invitación duplicada, invitación nueva y redirección a staging, respuesta de PostgreSQL perdida, fallo de Auth o de registro, validación de activación, protección de administradores y colisión con cuentas de clientes.

Para repetirlas localmente desde la raíz del repositorio, con Deno 2 instalado:

\`\`\`bash
ALLOWED_ORIGINS=https://staging.sefel.test \
deno test --allow-env supabase/functions/tests/staff-management-http.test.ts
\`\`\`

El flujo se ejecuta en GitHub Actions **SEFEL Edge Typecheck** y supera también \`deno check\`. Las pruebas son del controlador HTTP con respuestas simuladas de Supabase: **no ponen a prueba la API remota de Auth, el envío de correos, las políticas RLS reales ni los secretos de staging**. Tampoco requieren crear un proyecto nuevo de Supabase.

## Herramientas de desarrollo

La documentación consultada de Supabase en diciembre de 2026 indica que la CLI v3 utiliza el entorno local por defecto, y que \`supabase init\` crea \`config.jsonc\` para proyectos nuevos. Los repositorios existentes con \`supabase/config.toml\` pueden seguir conservándolo. Confirmar los comandos exactos con \`supabase --help\` antes de iniciar un entorno de integración, y no vincular ni modificar el proyecto de producción durante estas pruebas.

Referencias:
- https://supabase.com/docs/guides/functions/unit-test
- https://supabase.com/docs/guides/local-development
- https://supabase.com/changelog/supabase-cli-v3
- https://supabase.com/changelog/supabase-cli-config-jsonc-default
