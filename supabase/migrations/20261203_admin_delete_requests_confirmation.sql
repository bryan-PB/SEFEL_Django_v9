-- SEFEL: solo personal administrador activo puede eliminar solicitudes.
-- La eliminación física y en cascada de datos relacionados es explícita e irreversible.
-- NO se ejecuta ninguna eliminación de datos con esta migración.
-- El frontend exige confirmación y escritura del folio; la seguridad real la aplica RLS.

DROP POLICY IF EXISTS solicitud_borrar_solo_prueba_qa ON public.solicitud;
DROP POLICY IF EXISTS solicitud_borrar_admin ON public.solicitud;
CREATE POLICY solicitud_borrar_admin ON public.solicitud
 FOR DELETE TO authenticated
 USING ((SELECT public.is_admin()));

-- Los visitantes no necesitan privilegios de DELETE sobre solicitudes.
REVOKE DELETE ON public.solicitud FROM anon, PUBLIC;

-- Permitir al administrador eliminar después de la solicitud sus adjuntos de Storage.
-- El operador mantiene solo permiso de lectura de adjuntos.
ALTER POLICY storage_admin_borrar ON storage.objects
 USING (
  bucket_id IN ('portafolio', 'proyectos', 'adjuntos')
  AND (SELECT public.is_admin())
 );
