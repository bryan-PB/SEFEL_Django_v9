from django.test import SimpleTestCase
from .forms import CotizacionForm, validar_rut
from django.core.exceptions import ValidationError

class ValidacionesFormulario(SimpleTestCase):
    def test_rechaza_telefono_muy_corto(self):
        form=CotizacionForm(data={"nombre":"Cliente Demo","correo":"test@example.com","telefono":"12",
        "servicio":"estructuras","comuna":"Coelemu","descripcion":"Necesito una estructura para bodega.","acepta_datos":"on"})
        self.assertFalse(form.is_valid())
        self.assertIn("telefono",form.errors)

    def test_exige_consentimiento(self):
        form=CotizacionForm(data={"nombre":"Cliente Demo","correo":"test@example.com","telefono":"+56912345678",
        "servicio":"estructuras","comuna":"Coelemu","descripcion":"Necesito una estructura para bodega."})
        self.assertFalse(form.is_valid())
        self.assertIn("acepta_datos",form.errors)

    def test_rut_valido(self):
        self.assertEqual(validar_rut("12.345.678-5"),"12345678-5")

    def test_rut_invalido(self):
        with self.assertRaises(ValidationError): validar_rut("12.345.678-4")

class ReglasV101(SimpleTestCase):
    def setUp(self):
        self.datos={"nombre":"María José Peñailillo","correo":"cliente@empresa.cl",
          "correo_confirmacion":"cliente@empresa.cl","telefono":"+56 9 1234 5678",
          "servicio":"estructuras","region":"8","comuna":"Coelemu",
          "descripcion":"Construcción de una bodega industrial para almacenar materiales.",
          "prioridad":"normal","acepta_datos":"on"}

    def test_rechaza_nombre_numerico(self):
        form=CotizacionForm(data={**self.datos,"nombre":"4324242423424"})
        self.assertFalse(form.is_valid());self.assertIn("nombre",form.errors)

    def test_rechaza_email_mal_escrito(self):
        form=CotizacionForm(data={**self.datos,"correo":"cliente@gmail.cl","correo_confirmacion":"cliente@gmail.cl"})
        self.assertFalse(form.is_valid());self.assertIn("correo",form.errors)

    def test_rechaza_repeticion(self):
        form=CotizacionForm(data={**self.datos,"descripcion":"asdfghjk asdfghjk asdfghjk asdfghjk"})
        self.assertFalse(form.is_valid());self.assertIn("descripcion",form.errors)

    def test_rechaza_comuna_de_otra_region(self):
        form=CotizacionForm(data={**self.datos,"comuna":"Antofagasta"})
        self.assertFalse(form.is_valid());self.assertIn("comuna",form.errors)

    def test_permiso_cotizacion_valida(self):
        form=CotizacionForm(data=self.datos)
        self.assertTrue(form.is_valid(),form.errors)

    def test_correo_confirmacion_distinto(self):
        form=CotizacionForm(data={**self.datos,"correo_confirmacion":"otra@empresa.cl"})
        self.assertFalse(form.is_valid());self.assertIn("correo_confirmacion",form.errors)

    def test_prio_urgente_sincronizado(self):
        form=CotizacionForm(data={**self.datos,"prioridad":"urgente"})
        self.assertTrue(form.is_valid(),form.errors)
        self.assertTrue(form.cleaned_data["urgente"])
