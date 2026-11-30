"""Reglas de catálogo de servicios (GAIA: validaciones y modelos)."""
from contacto.validadores import titulo_valido,calidad_texto

def validar_servicio(data):
    return {'nombre':titulo_valido(data.get('nombre'),tipo='servicio'),
            'descripcion':calidad_texto(data.get('descripcion'),minimo=20,palabras=3,maximo=200)}
