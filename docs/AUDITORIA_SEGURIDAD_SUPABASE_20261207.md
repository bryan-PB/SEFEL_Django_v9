# Revisión inicial de seguridad Supabase — 7 de diciembre de 2026

**Alcance:** solo lectura. No se han modificado roles, permisos, Auth ni datos de producción.

## Hallazgos de Supabase Security Advisors

| Hallazgo | Nivel | Evaluación inicial |
| --- | --- | --- |
| 5 tablas con RLS habilitado sin políticas | Información | Sin políticas, el acceso anónimo/autenticado normalmente se deniega. Revisar si es intencional en proveedor, proyecto_proveedor, proyecto_trabajador, solicitud_rate y trabajador. |
| 6 funciones SECURITY DEFINER invocables por authenticated | Advertencia | No implica vulnerabilidad por sí sola. Requiere revisar autorización en cada función antes de revocar EXECUTE. |
| Comprobación de contraseñas filtradas deshabilitada | Advertencia | Recomendada para Supabase Auth, tras comprobar disponibilidad y posibles efectos en el registro. |

Se revisaron por SQL de solo lectura las funciones:
- change_request_expiry: comprueba is_admin() o is_operator(), restringe fecha mínima.
- change_request_status: comprueba is_admin() o is_operator() y conjunto permitido de estados.
- is_admin, is_operator e is_staff: usan auth.uid() y la tabla de personal activo.

**Importante:** las funciones de edición de solicitudes parecen incluir controles de rol en el servidor. Las advertencias deben contrastarse con pruebas de permisos como usuario cliente, operador, administrador y sesión desactivada antes de cambiar sus GRANT.

No se ha aplicado ninguna modificación SQL por esta revisión.

## Comprobaciones pendientes antes de publicar

1. Ejecutar pruebas de lectura y escritura con usuarios de prueba de cada rol, sin utilizar solicitudes reales.
2. Confirmar que un operador desactivado no puede invocar operaciones sensibles con una sesión antigua.
3. Evaluar exposición de la RPC de listado y su filtro de administrador.
4. Comprobar que los buckets de adjuntos son privados y solo generan URL firmada tras autorización.
5. Revisar si la protección de contraseñas filtradas puede habilitarse en Auth.
6. En las funciones OTP nuevas, comprobar GRANT solo a service_role, esquema privado y límites de tasa.

## Documentación oficial
- https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
- https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- https://supabase.com/docs/guides/auth/password-security
