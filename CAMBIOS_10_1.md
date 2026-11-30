# Cambios realizados en SEFEL 10.1

## Formularios
Se agregaron validaciones de nombres, correos, teléfonos, descripciones y archivos. El cliente confirma el correo y selecciona región, comuna y prioridad de la solicitud. Las mismas reglas básicas se comprueban desde Django y la función que recibe cotizaciones.

## Intranet
El administrador puede agregar servicios y desactivar servicios personalizados sin borrar solicitudes anteriores. También se comprueba si un proyecto ya fue registrado para evitar duplicados.

## Base de datos
Se preparó la columna de prioridad para solicitudes y una descripción para cada servicio. La función create_request_v5 conserva la compatibilidad con las solicitudes anteriores, y los permisos se controlan con políticas RLS.

## Publicación
Netlify sirve los archivos estáticos desde frontend_estatico. Django permanece como backend separado hasta desplegarlo en un servidor Python.

## Pendientes de configuración
Para habilitar cotizaciones públicas es necesario configurar Cloudflare Turnstile y los orígenes permitidos en Supabase. El envío real de correos requiere las credenciales y autorización correspondientes.
