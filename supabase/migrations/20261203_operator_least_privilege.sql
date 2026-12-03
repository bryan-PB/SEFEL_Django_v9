-- SEFEL: mínimo privilegio para el operador (no modifica filas ni usuarios).
-- Migración para project sefel-web; valida acceso con usuarios reales antes y después.
-- RLS gobierna filas; TRUNCATE/TRIGGER/REFERENCES no forman parte de RLS.
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated, PUBLIC;

-- Notificaciones, documentos e información privada de proyectos son administrativos.
ALTER POLICY notificaciones_ver ON public.notificacion
  USING ((SELECT public.is_admin()));

ALTER POLICY proyecto_admin_ver ON public.proyecto
  USING ((SELECT public.is_admin()));

-- El portafolio publicado continúa visible a usuarios anónimos y autenticados.
ALTER POLICY portafolio_publico ON public.proyecto
  TO anon, authenticated;

ALTER POLICY docs_ver ON public.documento_proyecto
  USING ((SELECT public.is_admin()));

ALTER POLICY foto_ver ON public.foto_proyecto
  USING ((SELECT public.is_admin()));

-- Operador mantiene acceso a los adjuntos de solicitudes.
-- El bucket privado 'proyectos' queda limitado a administradores.
-- El bucket público 'portafolio' conserva su política independiente de lectura.
ALTER POLICY storage_intranet_lectura ON storage.objects
  USING (
    (bucket_id = 'adjuntos' AND (SELECT public.is_staff()))
    OR (bucket_id = 'proyectos' AND (SELECT public.is_admin()))
  );
