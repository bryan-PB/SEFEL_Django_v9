from django.test import SimpleTestCase
from django.core.exceptions import ValidationError
from .validadores import validar_servicio

class TestServiciosV101(SimpleTestCase):
    def test_servicio_descriptivo(self):
        v=validar_servicio({'nombre':'Montaje de pasarelas metálicas',
           'descripcion':'Instalación y mantenimiento de pasarelas metálicas industriales.'})
        self.assertEqual(v['nombre'],'Montaje de pasarelas metálicas')

    def test_servicio_inutil(self):
        with self.assertRaises(ValidationError):
            validar_servicio({'nombre':'111111111','descripcion':'asdfghjk asdfghjk asdfghjk asdfghjk'})
