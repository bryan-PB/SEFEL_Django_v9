"""Vistas con render() como en GAIA; cada ruta abre una sección del sitio SEFEL."""
from django.shortcuts import render
from django.conf import settings


def _pagina(request, vista):
    return render(request, "core/index.html", {"initial_view": vista, "turnstile_site_key": settings.TURNSTILE_SITE_KEY})


def home(request): return _pagina(request, "inicio")
def nosotros(request): return _pagina(request, "nosotros")
def servicios(request): return _pagina(request, "servicios")
def portafolio(request): return _pagina(request, "portafolio")
def carpeta_virtual(request): return _pagina(request, "carpeta")
def intranet(request): return _pagina(request, "admin")
def cotizar_spa(request): return _pagina(request, "cotizar")

def error_404(request, exception):
    return render(request, "core/404.html", status=404)
