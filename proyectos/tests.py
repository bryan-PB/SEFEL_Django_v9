from django.test import SimpleTestCase
from .validadores import proyecto_duplicado,validar_proyecto
from django.core.exceptions import ValidationError

class TestProyectosV101(SimpleTestCase):
    def test_duplicado_nombre_comuna_cliente(self):
        registro={'id':'1','nombre':'Bodega industrial ÁREA norte','comuna':'Coelemu','cliente_id':None}
        candidato={'nombre':'bodega industrial area norte','comuna':'Coelemu','cliente_id':None}
        self.assertTrue(proyecto_duplicado(candidato,[registro]))
        self.assertFalse(proyecto_duplicado(candidato,[registro],'1'))

    def test_proyecto_valido(self):
        data={'nombre':'Bodega industrial para empresa','comuna':'Coelemu',
            'descripcion':'Construcción de bodega industrial para almacenar insumos y repuestos de maquinaria.'}
        self.assertEqual(validar_proyecto(data)['comuna'],'Coelemu')

    def test_proyecto_basura(self):
        data={'nombre':'Bodega industrial para empresa','comuna':'Coelemu',
            'descripcion':'asdfghjk asdfghjk asdfghjk asdfghjk'}
        with self.assertRaises(ValidationError):validar_proyecto(data)
