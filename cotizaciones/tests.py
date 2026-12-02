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

class PruebasRolOperador(SimpleTestCase):
    def test_operador_cambia_estado_sin_editar_fechas(self):
        from unittest.mock import patch
        from rest_framework.test import force_authenticate
        from .auth import SupabaseUser
        from .views import CotizacionDetalleAPIView
        uid="32cfbfb5-7a4e-4be6-a1cb-0badadf14a09"
        request=APIRequestFactory().patch("/api/cotizaciones/"+uid+"/",{"estado":"en_evaluacion"},format="json")
        force_authenticate(request,user=SupabaseUser(uid,"operador@example.com","operador"),token="test-token")
        with patch("cotizaciones.views.supabase_request",return_value=None) as remote:
            response=CotizacionDetalleAPIView.as_view()(request,id=uid)
        self.assertEqual(response.status_code,200)
        self.assertEqual(remote.call_count,1)
        self.assertIn("change_request_status",remote.call_args.args[1])

    def test_operador_no_edita_fechas(self):
        from rest_framework.test import force_authenticate
        from .auth import SupabaseUser
        from .views import CotizacionDetalleAPIView
        uid="32cfbfb5-7a4e-4be6-a1cb-0badadf14a09"
        request=APIRequestFactory().patch("/api/cotizaciones/"+uid+"/",{"estado":"cotizada","emitida_en":"2026-12-02"},format="json")
        force_authenticate(request,user=SupabaseUser(uid,"operador@example.com","operador"),token="test-token")
        self.assertEqual(CotizacionDetalleAPIView.as_view()(request,id=uid).status_code,403)

    def test_operador_no_crea_cotizaciones(self):
        from rest_framework.test import force_authenticate
        from .auth import SupabaseUser
        uid="32cfbfb5-7a4e-4be6-a1cb-0badadf14a09"
        request=APIRequestFactory().post("/api/cotizaciones/",{},format="json")
        force_authenticate(request,user=SupabaseUser(uid,"operador@example.com","operador"),token="test-token")
        self.assertEqual(CotizacionesAPIView.as_view()(request).status_code,403)
