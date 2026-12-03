# Accesos de SEFEL: visitante, cliente, operador y administrador

## Objetivo
Incorporar registro público **solo como cliente** al botón «Iniciar sesión», sin conceder permisos de personal interno ni vincular automáticamente fichas históricas por coincidencia de correos.

## Matriz de acceso

| Acción | Visitante sin cuenta | Cliente registrado | Operador | Administrador |
|---|:---:|:---:|:---:|:---:|
| Consultar contenido público y servicios | Sí | Sí | Sí | Sí |
| Enviar una cotización pública con Turnstile | Sí | Sí | Sí | Sí |
| Abrir carpeta virtual con código privado | Sí | Sí | Sí | Sí |
| Crear cuenta de cliente y recuperar contraseña | Puede registrarse | Cuenta propia | Cuenta invitada | Cuenta interna |
| Consultar y cambiar su contraseña | No | Sí | Sí | Sí |
| Consultar su perfil de acceso | No | Solo propio | Personal | Personal |
| Consultar **todas** las solicitudes e historiales | No | **No** | Sí | Sí |
| Cambiar estado o vencimiento de solicitud | No | No | Sí | Sí |
| Borrar solicitudes | No | No | No | Sí, confirmación doble |
| Gestionar servicios, proyectos y archivos internos | No | No | No | Sí |
| Invitar y desactivar operadores | No | No | No | Sí |

> Las cuentas de cliente **no** pueden consultar las solicitudes anteriores ni los datos de otras personas. La relación entre cuentas y solicitudes deberá implementarse posteriormente con propiedad verificable, nunca comparando únicamente el correo. El acceso a la carpeta virtual sigue requiriendo el código privado aunque el cliente haya iniciado sesión.

## Separación de datos
- `public.administrador` permanece reservado para personal interno invitado, con sus roles actuales (`administrador`, `operador` y el rol de lectura `consulta` si hay usuarios antiguos).
- `public.cuenta_cliente` guarda solo `user_id`, `nombre` y fecha de creación. `user_id` referencia Supabase Auth.
- `public.cliente` contiene las fichas de **cotización** y NO se reutiliza como tabla de cuentas: no se vinculan solicitudes por email.
- `public.cuenta_cliente` usa RLS: solo puede leer y crear su propia fila un usuario `authenticated` que no pertenezca al personal activo. No hay políticas de modificación o borrado del perfil desde el navegador.
- Las políticas existentes de `solicitud`, `cliente`, `administrador`, `proyecto` y `storage.objects` continúan sin cambios. No se concede acceso interno a los clientes.

## Directorio de clientes registrados (solo administrador)

En **Intranet → Usuarios**, debajo de las tarjetas de personal e invitación, hay una tabla de **Clientes registrados** con nombre completo, correo electrónico y fecha de registro. Permite buscar por nombre o correo y mostrar 50 cuentas por página, sin invitaciones, activación ni edición de permisos desde este listado.

- La tabla usa `public.cuenta_cliente`, cuyos registros se crean al confirmar el correo y acceder con una cuenta de cliente. **No** utiliza `public.cliente`, que reúne antecedentes de personas que solicitaron cotizaciones sin necesariamente registrar una cuenta.
- El correo proviene de `auth.users` mediante la función `public.list_registered_clients(text, integer, integer)`.
- La función comprueba `public.is_admin()` en PostgreSQL antes de leer los correos. Las cuentas de cliente, los operadores y los visitantes no pueden invocarla con éxito. El permiso EXECUTE se retira de `PUBLIC` y `anon`.
- La nueva sección es solo lectura: no invita, promueve, elimina ni modifica cuentas. No concede acceso a solicitudes históricas.
- Tras iniciar sesión, el encabezado público «Iniciar sesión en SEFEL» desaparece para cualquier usuario autenticado y retorna cuando se cierra la sesión.

## Registro y recuperación
1. «Iniciar sesión» → «Registrarme como cliente».
2. Se solicita nombre completo, correo, contraseña mínima de 12 caracteres, confirmación y consentimiento de tratamiento de datos.
3. Supabase Auth gestiona `signUp` y la verificación de correo **si está habilitada en la configuración de Auth**. El retorno utiliza `location.origin + location.pathname` para funcionar en GitHub Pages.
4. Tras confirmar el correo y abrir sesión, la página crea una fila propia en `cuenta_cliente` bajo RLS, a partir del nombre validado del registro. El indicador de inscripción de Auth no concede privilegios: los permisos reales vienen de RLS.
5. El cliente accede a «Mi cuenta SEFEL», con su nombre y correo; puede iniciar cotizaciones públicas, abrir su carpeta con código, cambiar contraseña y cerrar sesión.
6. «¿Olvidaste tu contraseña?» utiliza la recuperación de Supabase Auth existente para clientes y personal.

## Despliegue
- Aplicar primero `supabase/migrations/20261203_cuentas_clientes_registro.sql` y verificar los permisos RLS y la cantidad de cuentas existentes sin crear usuarios de prueba.
- Publicar el HTML/CSS/JS de `frontend_estatico/` con GitHub Pages (y mantener sincronizadas las plantillas Django).
- Comprobar en Supabase Auth que el registro por correo esté habilitado y que la dirección de GitHub Pages esté admitida en **Redirect URLs**. **Nunca** desactivar las protecciones de autenticación o compartir claves privadas para hacer funcionar el registro.
- En la siguiente prueba funcional opcional, usar una cuenta de correo de cliente **distinta** de las cuentas de administrador/operador; confirmar el enlace y verificar que el cliente solo ve «Mi cuenta».

## Seguridad y límites
No se han creado cuentas de cliente ni cambiado contraseñas en producción durante la implementación. Un correo coincidente con una ficha de cotización no demuestra propiedad del registro; por esa razón no se exponen solicitudes anteriores ni se las enlaza automáticamente.
