// Supabase SEFEL: proyecto creado 19-11-2026, región São Paulo.
// Versión v7: Supabase Auth y panel administrativo operativos en modo live.
// El formulario público exige Turnstile y secretos del servidor antes de admitir envíos.
// Nunca guardar service_role, credenciales Gmail ni claves privadas en este archivo.
window.SEFEL_CONFIG = {
  mode: 'live',
  supabaseUrl: 'https://jxnzolkwexymmtsypnix.supabase.co',
  publishableKey: 'sb_publishable_lsCahSTXoTwQoC3NlBPY1g_1-LTYQdo',
  turnstileSiteKey: '',
  quoteEmailVerification: false,
  quoteReceiptRecovery: false,
  // Mantener Word deshabilitado hasta migrar SQL, Edge y Storage juntos.
  allowQuoteDocx: false
};
