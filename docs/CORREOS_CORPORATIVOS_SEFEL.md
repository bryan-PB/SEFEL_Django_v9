# Identidad de correos SEFEL
El código OTP de cotización usa la misma función makeHtml del recibo y alerta urgente. Conserva seis dígitos, vigencia de diez minutos, MIME multipart y flujo actual. Los correos Auth se gestionan aparte en el Dashboard: Authentication > Email Templates. No se dispone de herramienta de actualización de configuración Auth en esta conexión. No cambiar SMTP, URLs, caducidad, confirmación ni permisos. En cada plantilla copiar el HTML completo (vista Raw), asignar el asunto y guardar. Mantener {{ .ConfirmationURL }} intacto.

- **confirmation**: SEFEL: confirma tu correo electrónico — [HTML](../supabase/templates/confirmation.html)
- **invite**: SEFEL: invitación a la intranet — [HTML](../supabase/templates/invite.html)
- **recovery**: SEFEL: restablece tu contraseña — [HTML](../supabase/templates/recovery.html)

Verificar con correo propio, sin reenviar códigos ni links. Las plantillas se preparan en repositorio, no se activan al publicar GitHub Pages. Los correos de recibo y alerta no necesitan nuevo despliegue porque conservan diseño previo. No se envían correos reales en pruebas.
