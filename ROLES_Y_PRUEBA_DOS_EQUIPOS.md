# Gestión de roles en SEFEL y prueba desde dos computadores

La intranet de SEFEL usa Supabase Auth como sistema de acceso y una única base de datos PostgreSQL. El frontend de Netlify cambia lo que se ve según el rol, mientras que los permisos reales se aplican desde la base de datos y las Edge Functions.

## Usuarios

- Administrador: consulta y gestiona solicitudes, cotizaciones, proyectos, servicios, invitaciones y permisos de operadores.
- Operador: consulta las solicitudes y cambia su estado. No puede editar fechas, proyectos, servicios, usuarios ni eliminar cotizaciones.
- Consulta: visualiza solicitudes sin poder modificarlas. Se conserva por compatibilidad.
- Visitante: utiliza la página pública y envía cotizaciones con Turnstile sin registrarse.

## Invitaciones

1. El administrador ingresa a la web pública, luego Intranet > Usuarios.
2. Escribe el nombre completo y el correo real de la persona que será operador.
3. El servidor comprueba el JWT y el rol administrador antes de enviar la invitación.
4. El operador recibe un mensaje de Supabase Auth y lo abre desde su propio equipo.
5. Una vez autenticado en la intranet, el operador puede establecer su contraseña desde Seguridad de tu cuenta.
6. El administrador puede desactivar al operador sin eliminar su historial.

Importante: en Supabase Auth > URL Configuration autorizar `https://sefel-django-v9.netlify.app/#admin` dentro de Redirect URLs (y revisar Site URL). Si el correo de invitación no llega, revisar las restricciones SMTP de Supabase Auth antes de crear usuarios manualmente.

## Prueba en dos equipos

- Equipo A: iniciar sesión como administrador y abrir una cotización de prueba.
- Equipo B: iniciar sesión con el usuario operador y cambiar el estado de esa cotización a En evaluación.
- Equipo A: pulsar Actualizar y comprobar que el estado cambió y que el historial conserva la modificación.
- Equipo B: comprobar que no tenga pestañas de Usuarios, Proyectos, Servicios ni Notificaciones.

Las pruebas automáticas comprueban restricciones de Django y la lógica del rol. Para demostrar la integración real se necesitan dos cuentas de Supabase y dos sesiones independientes.

## Django

La aplicación Django forma parte del repositorio y utiliza Supabase Auth para la API. Netlify publica solamente los archivos HTML, CSS y JavaScript. Para mostrar la parte Django, iniciar `python manage.py runserver` localmente.

No se crean usuarios ficticios en la base de datos ni se modifican las cotizaciones existentes al incorporar los roles.
