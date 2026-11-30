"""Lógica de negocio para proyecto (fuente de datos real: Supabase)."""
import unicodedata
from contacto.validadores import titulo_valido, calidad_texto, comuna_valida
from contacto.forms import COMUNAS

def validar_proyecto(data):
    result=dict(data)
    result['nombre']=titulo_valido(result.get('nombre'),tipo='proyecto')
    result['comuna']=comuna_valida(result.get('comuna'),COMUNAS)
    result['descripcion']=calidad_texto(result.get('descripcion'),minimo=20,palabras=4,maximo=2000)
    if result.get('ficha_tecnica'):
        result['ficha_tecnica']=calidad_texto(result['ficha_tecnica'],minimo=12,palabras=2,maximo=2000)
    if result.get('publicado') and not result.get('autoriza_publicacion'):
        raise ValueError('No puedes publicar sin permiso del cliente.')
    return result

def clave_proyecto(data):
    def norm(value):
        return ''.join(c for c in unicodedata.normalize('NFD',str(value or '').casefold().strip()) if not unicodedata.combining(c))
    return norm(data.get('nombre')),norm(data.get('comuna')),str(data.get('cliente_id') or '')

def proyecto_duplicado(candidate,records,exclude_id=None):
    return any(str(x.get('id'))!=str(exclude_id) and clave_proyecto(x)==clave_proyecto(candidate) for x in records)
