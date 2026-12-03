# Revisión de permisos de operador — SEFEL

## Objetivo
Restringir acceso de `operador` a notificaciones administrativas, proyectos privados, fotos/documentos de proyectos y objetos del bucket privado `proyectos` sin interrumpir solicitudes, adjuntos de solicitudes o el portafolio público.

## Cambios de base de datos
Migración: `supabase/migrations/20261203_operator_least_privilege.sql`.

- Retira TRUNCATE, TRIGGER y REFERENCES a los roles SQL `anon` y `authenticated` en tablas `public`; no modifica datos ni permisos de `service_role`.
- Restringe políticas de SELECT de `notificacion`, `proyecto` (registros privados), `foto_proyecto`, `documento_proyecto` a `is_admin()`.
- Mantiene portafolio público publicado (con autorización) visible a `anon` y `authenticated`.
- El operador conserva solicitudes, clientes relacionados, historial, archivos de solicitud y lectura del bucket privado `adjuntos`, así como la RPC `change_request_status`.
- Las acciones administrativas en Edge Functions continúan exigiendo perfil de administrador activo.

## Verificación requerida
Sin realizar escrituras: mediante transacciones SQL READ ONLY con rol `authenticated` y JWT de operador/administrador, verificar el resultado de lectura de `solicitud`, `notificacion`, `proyecto`, `administrador`, además de `has_table_privilege('public.solicitud','TRUNCATE')`. Verificar que la función `change_request_status` siga ejecutable por `authenticated` y que la política de UPDATE de solicitud continúe solo para el administrador. No ejecutar RPC sobre datos de producción como parte del test.

## Despliegue frontend
`frontend_estatico/app.js` y `static/sefel/js/app.js` omiten consultas administrativas al cargar el panel de operador. La seguridad depende de RLS y no de esta optimización de interfaz. Si Netlify omite el deploy por falta de créditos, la política RLS sigue protegiendo los datos; la versión anterior recibirá listas vacías en consultas administrativas.

## Reversión de emergencia (no ejecutar salvo que las verificaciones fallen)
Revisar el estado actual antes de usar este SQL; devolvería acceso de lectura de personal a los datos que estamos protegiendo:

```sql
ALTER POLICY notificaciones_ver ON public.notificacion USING (public.is_staff());
ALTER POLICY proyecto_admin_ver ON public.proyecto USING (public.is_staff());
ALTER POLICY portafolio_publico ON public.proyecto TO anon;
ALTER POLICY docs_ver ON public.documento_proyecto USING (public.is_staff());
ALTER POLICY foto_ver ON public.foto_proyecto USING (public.is_staff());
ALTER POLICY storage_intranet_lectura ON storage.objects
USING (bucket_id = ANY (ARRAY['adjuntos'::text,'proyectos'::text,'portafolio'::text]) AND public.is_staff());
```

Los privilegios SQL inseguros `TRUNCATE`, `TRIGGER` y `REFERENCES` no se restauran automáticamente: no son necesarios para el funcionamiento normal de SEFEL.
