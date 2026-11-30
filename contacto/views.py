"""Django Forms + render + validación por POST siguiendo GAIA."""
import requests
from django.conf import settings
from django.shortcuts import render
from .forms import CotizacionForm, REGIONES


def cotizar(request):
    form = CotizacionForm(request.POST or None, request.FILES or None)
    ok, folio, aviso = False, None, ""
    if request.method == "POST" and form.is_valid():
        # Datos enviados a la función real de Supabase, nunca a una base de cotizaciones paralela.
        payload = {key: ("true" if val else "false") if isinstance(val,bool) else str(val or "")
                   for key,val in form.cleaned_data.items() if key not in ("archivos","correo_confirmacion")}
        payload["urgente"] = "true" if form.cleaned_data.get("prioridad")=="urgente" else "false"
        files = []
        archivo = form.cleaned_data.get("archivos")
        if archivo:
            files=[("archivos", (archivo.name, archivo, archivo.content_type))]
        try:
            response = requests.post(
                settings.SUPABASE_URL+"/functions/v1/submit-request",
                data=payload, files=files,
                headers={"apikey": settings.SUPABASE_PUBLISHABLE_KEY},
                timeout=25,
            )
            result = response.json()
            if response.status_code == 201 and result.get("ok"):
                folio = "SEF-" + str(result["folio"]).zfill(6)
                ok = True
                form = CotizacionForm()
            else:
                aviso = result.get("error", "No se pudo registrar la solicitud")
        except (requests.RequestException, ValueError):
            aviso = "No pudimos conectar con el servidor. Intenta más tarde."
    return render(request,"contacto/cotizar.html",{"formulario":form,"valido":ok,"folio":folio,"aviso":aviso,"turnstile_site_key":settings.TURNSTILE_SITE_KEY,"regiones_json":REGIONES})
