from django.test import TestCase
from django.test import SimpleTestCase
from django.urls import reverse

class NavegacionSEFEL(SimpleTestCase):
    def test_inicio_sirve_django(self):
        r=self.client.get(reverse("inicio"))
        self.assertEqual(r.status_code,200)
        self.assertContains(r,"SEFEL | Ingeniería &amp; Construcción")

    def test_intranet_usa_misma_pagina(self):
        r=self.client.get(reverse("intranet"))
        self.assertEqual(r.status_code,200)
        self.assertContains(r,'data-initial-view="admin"')


class PruebaIntranetDjango(TestCase):
    def test_intranet_incluye_panel_operador(self):
        respuesta=self.client.get("/intranet/")
        self.assertEqual(respuesta.status_code,200)
        self.assertContains(respuesta,'data-tab="usuarios"')
        self.assertContains(respuesta,'id="operator-password-panel"')


class RecuperacionDeAcceso(TestCase):
    def test_intranet_ofrece_restablecimiento_seguro(self):
        respuesta=self.client.get("/intranet/")
        self.assertEqual(respuesta.status_code,200)
        self.assertContains(respuesta,'id="login-recovery"')
        self.assertContains(respuesta,'id="operator-password-form"')
