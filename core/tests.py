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
