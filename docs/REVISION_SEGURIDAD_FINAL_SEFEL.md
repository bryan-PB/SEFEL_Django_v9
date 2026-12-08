# Revisión de seguridad previa a pruebas integrales
Fecha: 8 de diciembre de 2026. Revisión de SQL real sin escrituras persistentes; pruebas de identidad mediante roles y claims locales, no sesiones reales de navegador.

## Resultado
- Administrador activo: 8 solicitudes, 2 adjuntos, 5 cuentas en directorio V2.
- Operador activo: reconocido como personal, sin acceso al directorio V2 (42501).
- Cliente: no reconocido como personal, cero solicitudes y adjuntos; directorio, cambio de estado y vencimiento denegados (42501).
- Anónimo: cero solicitudes y adjuntos.
- Las siete funciones SECURITY DEFINER del asesor tienen EXECUTE de authenticated, no de anon; las tres comprobaciones de rol consultan auth.uid() y personal activo, las dos de gestión exigen administrador/operador, las dos de directorio exigen administrador. No revocar indiscriminadamente, pues RLS y frontend dependen de ellas. No se declara una auditoría exhaustiva.
- Protección nativa de contraseñas filtradas: según documentación Supabase disponible en Pro o superior. Se conserva plan sin coste adicional. No confundir con validación de fortaleza.
- Storage adjuntos privado. Política SELECT personal y DELETE administrador. Cero objetos sin referencia y cero referencias sin objeto. FK de adjuntos, historial, notificaciones y recibos con ON DELETE CASCADE.
- Ocho solicitudes, ocho usuarios Auth, dos adjuntos conservados. Cero desafíos OTP y recibos al consultar: sin evidencia de prueba real de esos flujos aún.
## Pendientes
El borrado de solicitud y eliminación de objetos de Storage son dos operaciones separadas; el frontend avisa si falla Storage, pero no garantiza limpieza automática. Recomendación: registrar pendientes de limpieza de forma transaccional y reintento autorizado antes de pruebas de eliminación. No eliminar objetos directamente mediante SQL. Pruebas reales del navegador, Gmail, DOCX, móviles, revocación de sesión y recuperación de folio pendientes. No se eliminaron datos ni se cambiaron secretos.
