"""APIViews GET/POST/PATCH/DELETE, siguiendo OrderService.

Todas exigen un JWT válido de Supabase y perfil interno activo.
"""
from uuid import uuid4, UUID
from django.conf import settings
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import permissions, status
from .auth import SupabaseAuthentication
from .serializers import SolicitudSerializer, CotizacionPruebaSerializer, CambiarEstadoSerializer
from .supabase import supabase_request, SupabaseAPIError

class SefelAPIView(APIView):
    authentication_classes = [SupabaseAuthentication]
    permission_classes = [permissions.IsAuthenticated]

    @staticmethod
    def bad_supabase(e):
        return Response({"error":str(e)},status=e.status)


class CotizacionesAPIView(SefelAPIView):
    def get(self, request):
        params = {"select":"id,folio,comuna,descripcion,urgente,estado,emitida_en,vigencia_hasta,creado_en,actualizado_en",
                  "order":"creado_en.desc", "limit":"100"}
        if request.query_params.get("estado") in ("nueva", "en_evaluacion", "cotizada", "cerrada"):
            params["estado"] = "eq." + request.query_params["estado"]
        try:
            filas = supabase_request("GET","/rest/v1/solicitud",token=request.auth,params=params)
        except SupabaseAPIError as e: return self.bad_supabase(e)
        return Response(SolicitudSerializer(filas, many=True).data)

    def post(self,request):
        # Demostración autenticada de OrderService POST: solo perfiles administradores.
        if not request.user.is_staff:
            return Response({"error":"Solo administrador"}, status=status.HTTP_403_FORBIDDEN)
        form = CotizacionPruebaSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        if not settings.SUPABASE_SECRET_KEY:
            return Response({"error":"Configura SUPABASE_SECRET_KEY únicamente en el servidor para habilitar esta prueba"},status=503)
        data=form.validated_data
        try:
            record=supabase_request("POST","/rest/v1/rpc/create_request_v5",elevated=True,payload={
                "p_id":str(uuid4()),"p_nombre":data["nombre"],"p_correo":data["correo"],
                "p_telefono":data["telefono"],"p_empresa_rut":None,"p_razon_social":None,
                "p_acepta_correo":False,"p_servicio":data["servicio"],"p_comuna":data["comuna"],
                "p_descripcion":data["descripcion"],"p_urgente":data["prioridad"]=="urgente", "p_prioridad":data["prioridad"],
                "p_orden_compra":None,"p_centro_costo":None,"p_archivos":[],"p_admin_email":None,
            })
        except SupabaseAPIError as e: return self.bad_supabase(e)
        return Response(record, status=status.HTTP_201_CREATED)


class CotizacionDetalleAPIView(SefelAPIView):
    @staticmethod
    def validar_id(id):
        try: return str(UUID(str(id)))
        except (ValueError,TypeError): return None

    def patch(self, request, id):
        # El operador modifica solamente el estado; las fechas quedan en manos del administrador.
        if request.user.rol not in ("administrador","operador"):
            return Response({"error":"Sin permiso"},status=403)
        if request.user.rol == "operador" and any(k in request.data for k in ("emitida_en","vigencia_hasta")):
            return Response({"error":"Un operador solo puede cambiar el estado"},status=403)
        registro=self.validar_id(id)
        if not registro: return Response({"error":"ID inválido"}, status=400)
        serializer=CambiarEstadoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            # RPC verifica permisos, y el trigger guarda el historial automáticamente.
            supabase_request("POST","/rest/v1/rpc/change_request_status",token=request.auth,
                             payload={"request_id":registro,"new_status":serializer.validated_data["estado"]})
            fields={}
            for key in ("emitida_en","vigencia_hasta"):
                if request.user.is_staff and key in serializer.validated_data:
                    val=serializer.validated_data[key]
                    fields[key]=val.isoformat() if val else None
            if fields:
                supabase_request("PATCH","/rest/v1/solicitud",token=request.auth,
                                  params={"id":"eq."+registro},payload=fields)
        except SupabaseAPIError as e: return self.bad_supabase(e)
        return Response({"ok":True,"id":registro,"estado":serializer.validated_data["estado"]})

    def delete(self,request,id):
        if not request.user.is_staff:
            return Response({"error":"Solo administrador"},status=403)
        registro=self.validar_id(id)
        if not registro: return Response({"error":"ID inválido"},status=400)
        try:
            # Solo elimina una solicitud permitida por política RLS de QA.
            eliminadas=supabase_request("DELETE","/rest/v1/solicitud",token=request.auth,
                                        params={"id":"eq."+registro,"descripcion":"like.[PRUEBA SEFEL]*"})
        except SupabaseAPIError as e: return self.bad_supabase(e)
        if not eliminadas:
            return Response({"error":"Esta solicitud no se puede borrar desde la API"},status=403)
        return Response(status=status.HTTP_204_NO_CONTENT)
