"""Validación de servidor de SEFEL v10.1 (GAIA: funciones clean_*, Django Forms y DRF)."""
import re
import unicodedata
from django.core.exceptions import ValidationError

BASURA = re.compile(r"asdf|qwer|zxcv|sdfgh|hjkl|lorem ipsum|texto de prueba sin sentido", re.I)

def normalizar(s):
    return " ".join(str(s or "").strip().split())

def calidad_texto(text, *, minimo=20, palabras=4, maximo=4000):
    s = normalizar(text)
    words = re.findall(r"[^\W_]+", s.lower(), re.UNICODE)
    alpha_words=[w for w in words if any(c.isalpha() for c in w)]
    if not minimo <= len(s) <= maximo or len(alpha_words) < palabras or sum(c.isalpha() for c in s) < 8:
        raise ValidationError(f"Describe el trabajo en {minimo}–{maximo} caracteres y al menos {palabras} palabras.")
    if re.search(r"[<>\\{}]", s) or BASURA.search(s) or any(re.search(r"(.)\1{4,}", w) for w in alpha_words):
        raise ValidationError("No se admiten textos de relleno, repetidos o símbolos incompatibles.")
    if any(alpha_words[i]==alpha_words[i-1]==alpha_words[i-2] for i in range(2,len(alpha_words))):
        raise ValidationError("No se admiten tres palabras consecutivas repetidas.")
    if len(alpha_words)>=3 and len(set(alpha_words))<=1 or len(alpha_words)>=4 and len(set(alpha_words))<=2:
        raise ValidationError("Incluye una descripción concreta del trabajo, sin repetir palabras.")
    return s

def nombre_completo(s):
    s=normalizar(s)
    if len(s)<5 or len(s)>120 or len(s.split())<2 or not all(c.isalpha() or c in " -.'’" for c in s):
        raise ValidationError("Escribe nombre y apellido con letras, sin números.")
    return s

def correo_validado(s):
    s=normalizar(s).lower()
    if len(s)>200 or not re.fullmatch(r"[a-z0-9][a-z0-9._%+\-]{0,63}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+",s) or '..' in s:
        raise ValidationError("Ingresa un correo electrónico válido.")
    domain=s.partition('@')[2]
    if re.fullmatch(r"(?:gmail|gmai1|gmial|gmal)\.(?:cl|con|co|com\.cl)",domain) or re.fullmatch(r"(?:gmai1|gmial|gmal)\.com",domain):
        raise ValidationError("Verifica el dominio: normalmente es gmail.com.")
    return s

def telefono_validado(s):
    s=normalizar(s);digits=re.sub(r"\D","",s)
    if not re.fullmatch(r"\+?[0-9 ()-]+",s) or not 8<=len(digits)<=15 or len(set(digits))==1:
        raise ValidationError("Ingresa un número telefónico válido de 8 a 15 dígitos.")
    return s

def titulo_valido(s, *, tipo="proyecto"):
    s=normalizar(s)
    minimo,maximo=(4,70) if tipo=="servicio" else (5,160)
    letras=[c for c in s if c.isalpha()]
    if not minimo <=len(s)<=maximo or len(letras)<4 or len(set(c.lower() for c in letras))<3 or not all(c.isalnum() or c in " .,:'’()&-/º°+" for c in s):
        raise ValidationError(f"El nombre del {tipo} debe ser descriptivo y contener letras.")
    if BASURA.search(s) or re.search(r"(.)\1{4,}",s.lower()):
        raise ValidationError("No se permiten títulos de relleno.")
    return s

def comuna_valida(s, catalogo):
    s=normalizar(s)
    if s not in catalogo:
        raise ValidationError("Selecciona una comuna válida de Chile.")
    return s
