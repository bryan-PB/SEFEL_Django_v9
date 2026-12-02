"""Valida Supabase Auth y rol interno sin pedir contraseñas ni duplicar usuarios."""
from dataclasses import dataclass
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from .supabase import supabase_request, SupabaseAPIError

@dataclass
class SupabaseUser:
    id: str
    email: str
    rol: str

    @property
    def is_authenticated(self): return True
    @property
    def is_staff(self): return self.rol == "administrador"
    @property
    def is_operator(self): return self.rol == "operador"
    @property
    def is_active(self): return True


class SupabaseAuthentication(BaseAuthentication):
    def authenticate(self, request):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return None
        token = header[len("Bearer "):].strip()
        if len(token) < 20:
            raise AuthenticationFailed("Token inválido")
        try:
            usuario = supabase_request("GET", "/auth/v1/user", token=token)
            if not usuario or not usuario.get("id"):
                raise AuthenticationFailed("Sesión inválida")
            profiles = supabase_request("GET", "/rest/v1/administrador", token=token,
                 params={"select":"id,rol,activo", "id":"eq." + usuario["id"],"limit":1})
        except SupabaseAPIError:
            raise AuthenticationFailed("No fue posible verificar tu sesión") from None
        if not profiles or not profiles[0]["activo"] or profiles[0]["rol"] not in ("administrador", "operador", "consulta"):
            raise AuthenticationFailed("No tienes permiso para acceder a la intranet")
        return (SupabaseUser(usuario["id"], usuario.get("email", ""), profiles[0]["rol"]), token)

    def authenticate_header(self, request):
        return "Bearer"
