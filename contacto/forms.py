"""Formularios y clean_* de GAIA adaptados a cotizaciones reales de SEFEL."""
import re
import json
from pathlib import Path
from PIL import Image, UnidentifiedImageError
from .validadores import nombre_completo, correo_validado, telefono_validado, calidad_texto, comuna_valida
from django import forms
from django.core.exceptions import ValidationError

REGIONES=json.loads((Path(__file__).parent/'comunas-chile.json').read_text(encoding='utf-8'))['regiones']
COMUNAS=sorted({comuna for region in REGIONES for comuna in region['comunas']})
SERVICIOS = [
    ("estructuras", "Estructuras metálicas"), ("fabricacion", "Fabricación a medida"),
    ("obra_civil", "Obra civil"), ("mantencion", "Mantención y reparación"),
    ("otro", "Otro servicio"),
]


def validar_rut(valor):
    valor = re.sub(r"[.\s]", "", (valor or "")).upper()
    if not re.fullmatch(r"\d{7,8}-[\dK]", valor):
        raise ValidationError("Ingresa un RUT válido (con dígito verificador).")
    n, digito = valor.split("-")
    total, factor = 0, 2
    for x in reversed(n):
        total += int(x) * factor
        factor = 2 if factor == 7 else factor + 1
    resto = 11 - total % 11
    esperado = "0" if resto == 11 else "K" if resto == 10 else str(resto)
    if esperado != digito:
        raise ValidationError("El dígito verificador del RUT no coincide.")
    return valor


class CotizacionForm(forms.Form):
    nombre = forms.CharField(label="Nombre completo", min_length=5, max_length=120)
    correo = forms.EmailField(label="Correo electrónico", max_length=200)
    correo_confirmacion = forms.EmailField(label="Confirmar correo electrónico",max_length=200)
    telefono = forms.CharField(label="Teléfono", min_length=8, max_length=22)
    servicio = forms.ChoiceField(label="Servicio solicitado", choices=SERVICIOS)
    region = forms.ChoiceField(label="Región del proyecto",choices=[(str(i),x["region"]) for i,x in enumerate(REGIONES)])
    comuna = forms.ChoiceField(label="Comuna del proyecto", choices=[(x,x) for x in COMUNAS])
    descripcion = forms.CharField(label="Descripción del requerimiento", min_length=30, max_length=4000, widget=forms.Textarea(attrs={"rows":5}))
    prioridad = forms.ChoiceField(label="Prioridad de atención", choices=[("normal","Normal"),("urgente","Urgente"),("flexible","Puede esperar")], initial="normal")
    corporativo = forms.BooleanField(label="Represento una empresa", required=False)
    rut_empresa = forms.CharField(label="RUT de empresa", required=False, max_length=15)
    razon_social = forms.CharField(label="Razón social", required=False, max_length=200)
    orden_compra = forms.CharField(label="Orden de compra (opcional)", required=False, max_length=100)
    centro_costo = forms.CharField(label="Centro de costo (opcional)", required=False, max_length=100)
    # Mantenido como dato de salida para compatibilidad con la función de Supabase.
    urgente = forms.BooleanField(label="Requerimiento urgente", required=False, widget=forms.HiddenInput)
    acepta_datos = forms.BooleanField(label="Acepto el tratamiento de mis datos", required=True)
    acepta_correo = forms.BooleanField(label="Deseo confirmación por correo", required=False)
    turnstile_token = forms.CharField(required=False, widget=forms.HiddenInput)
    archivos = forms.FileField(required=False, label="Archivo (opcional; JPG, PNG o PDF)")

    def clean_nombre(self):
        return nombre_completo(self.cleaned_data["nombre"])

    def clean_correo(self):
        return correo_validado(self.cleaned_data["correo"])

    def clean_correo_confirmacion(self):
        return correo_validado(self.cleaned_data["correo_confirmacion"])

    def clean_telefono(self):
        return telefono_validado(self.cleaned_data["telefono"])

    def clean_comuna(self):
        return comuna_valida(self.cleaned_data["comuna"], COMUNAS)

    def clean_descripcion(self):
        return calidad_texto(self.cleaned_data["descripcion"], minimo=30, palabras=4)

    def clean_archivos(self):
        file = self.cleaned_data.get("archivos")
        if not file: return file
        if file.size <= 0 or file.size > 10 * 1024 * 1024:
            raise ValidationError("Cada archivo debe pesar menos de 10 MB.")
        mime=getattr(file,"content_type","")
        if mime not in ("image/jpeg", "image/png", "application/pdf"):
            raise ValidationError("Solo se admiten JPG, PNG o PDF.")
        ext=Path(file.name).suffix.lower()
        if (mime=="image/jpeg" and ext not in (".jpg",".jpeg")) or (mime=="image/png" and ext!=".png") or (mime=="application/pdf" and ext!=".pdf"):
            raise ValidationError("La extensión no coincide con el tipo del archivo.")
        try:
            file.seek(0)
            head=file.read(16)
            if mime.startswith('image/'):
                file.seek(0)
                with Image.open(file) as picture:
                    if picture.format not in ("JPEG","PNG") or (mime=="image/jpeg") != (picture.format=="JPEG"):
                        raise ValidationError("La imagen no corresponde a su formato.")
                    picture.verify()
            else:
                file.seek(max(0,file.size-1024))
                if not head.startswith(b'%PDF-') or b'%%EOF' not in file.read():
                    raise ValidationError("El archivo PDF parece estar incompleto.")
        except (OSError,UnidentifiedImageError,ValueError,SyntaxError):
            raise ValidationError("El archivo está dañado o no se puede abrir.")
        finally:
            file.seek(0)
        return file

    def clean(self):
        c = super().clean()
        if c.get("correo") and c.get("correo_confirmacion") and c["correo"] != c["correo_confirmacion"]:
            self.add_error("correo_confirmacion","Los correos electrónicos deben coincidir.")
        try:
            index=int(c.get("region", "-1"))
            if not (0 <= index < len(REGIONES)) or c.get("comuna") not in REGIONES[index]["comunas"]:
                self.add_error("comuna","La comuna no corresponde a la región elegida.")
        except (ValueError,TypeError):
            pass
        c["urgente"] = c.get("prioridad") == "urgente"
        if c.get("corporativo"):
            try: c["rut_empresa"] = validar_rut(c.get("rut_empresa"))
            except ValidationError as err: self.add_error("rut_empresa", err)
            if len((c.get("razon_social") or "").strip()) < 2:
                self.add_error("razon_social", "Ingresa la razón social.")
        return c
