// Supabase SEFEL: proyecto creado 19-11-2026, región São Paulo.
// Versión v7: Supabase Auth y panel administrativo operativos en modo live.
// El formulario público exige Turnstile y secretos del servidor antes de admitir envíos.
// Nunca guardar service_role, credenciales Gmail ni claves privadas en este archivo.
window.SEFEL_CONFIG = {
  mode: 'live',
  supabaseUrl: 'https://jxnzolkwexymmtsypnix.supabase.co',
  publishableKey: 'sb_publishable_lsCahSTXoTwQoC3NlBPY1g_1-LTYQdo',
  turnstileSiteKey: '',
  // NO activar hasta instalar RPC privadas, desplegar Edge Functions y probar Gmail en staging.
  quoteEmailVerification: false,
  // SQL y Edge v13 instalados; configuración del servidor confirmada por el propietario.
  quoteReceiptRecovery: true,
  // Activar únicamente después de actualizar función SQL y bucket privado de Supabase.
  allowQuoteDocx: false
};
