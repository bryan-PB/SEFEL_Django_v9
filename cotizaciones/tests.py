from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIRequestFactory
from .serializers import CotizacionPruebaSerializer, CambiarEstadoSerializer
from .views import CotizacionesAPIView

class PruebasCotizacion(SimpleTestCase):
    def test_cotizacion_normal_rechazada_como_prueba(self):
        s=CotizacionPruebaSerializer(data={"nombre":"Persona real","correo":"real@gmail.com",
          "telefono":"+56912345678","servicio":"estructuras","comuna":"Coelemu",
          "descripcion":"Cotización real sin etiqueta de prueba"})
        self.assertFalse(s.is_valid())

    def test_cotizacion_demo_correcta(self):
        s=CotizacionPruebaSerializer(data={"nombre":"PRUEBA SEFEL Cliente","correo":"qa@example.com",
          "telefono":"+56912345678","servicio":"estructuras","comuna":"Coelemu",
          "descripcion":"[PRUEBA SEFEL] Fabricación metálica demostración"})
        self.assertTrue(s.is_valid(),s.errors)

    def test_fechas_invalidas(self):
        s=CambiarEstadoSerializer(data={"estado":"cotizada","emitida_en":"2026-12-20","vigencia_hasta":"2026-12-01"})
        self.assertFalse(s.is_valid())

    def test_api_privada_sin_sesion(self):
        request=APIRequestFactory().get("/api/cotizaciones/")
        response=CotizacionesAPIView.as_view()(request)
        self.assertIn(response.status_code,(401,403))

class ValidacionesSerializadorV101(SimpleTestCase):
    def test_prueba_correo_mal_escrito(self):
        data={"nombre":"PRUEBA SEFEL Cliente","correo":"qa@gmail.cl","telefono":"+56912345678",
              "servicio":"estructuras","comuna":"Coelemu","descripcion":"[PRUEBA SEFEL] Fabricación metálica demostración"}
        self.assertFalse(CotizacionPruebaSerializer(data=data).is_valid())

    def test_prueba_descripcion_relleno(self):
        data={"nombre":"PRUEBA SEFEL Cliente","correo":"qa@example.com","telefono":"+56912345678",
              "servicio":"estructuras","comuna":"Coelemu","descripcion":"asdfghjk asdfghjk asdfghjk asdfghjk"}
        self.assertFalse(CotizacionPruebaSerializer(data=data).is_valid())
