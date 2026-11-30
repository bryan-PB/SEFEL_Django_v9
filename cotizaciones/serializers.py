"""Django REST Framework: serializers usados como en OrderService."""
from rest_framework import serializers
from .models import Solicitud
from django.core.exceptions import ValidationError as DjangoValidationError
from contacto.validadores import nombre_completo,correo_validado,telefono_validado,calidad_texto,comuna_valida
from contacto.forms import COMUNAS


class SolicitudSerializer(serializers.ModelSerializer):
    class Meta:
        model = Solicitud
        fields = ["id", "folio", "comuna", "descripcion", "urgente", "estado",
                  "emitida_en", "vigencia_hasta", "creado_en", "actualizado_en"]
        read_only_fields = fields


class CambiarEstadoSerializer(serializers.Serializer):
    estado = serializers.ChoiceField(choices=["nueva", "en_evaluacion", "cotizada", "cerrada"])
    emitida_en = serializers.DateField(required=False, allow_null=True)
    vigencia_hasta = serializers.DateField(required=False, allow_null=True)

    def validate(self, data):
        inicio, fin = data.get("emitida_en"), data.get("vigencia_hasta")
        if inicio and fin and fin < inicio:
            raise serializers.ValidationError("La vigencia no puede ser anterior a la emisión.")
        return data


class CotizacionPruebaSerializer(serializers.Serializer):
    nombre = serializers.CharField(min_length=5, max_length=100)
    correo = serializers.EmailField()
    telefono = serializers.CharField(min_length=8, max_length=22)
    servicio = serializers.ChoiceField(choices=["estructuras", "fabricacion", "obra_civil", "mantencion", "otro"])
    comuna = serializers.CharField(min_length=2, max_length=80)
    descripcion = serializers.CharField(min_length=30, max_length=4000)
    prioridad = serializers.ChoiceField(choices=["normal","urgente","flexible"],default="normal")

    def validate(self, attrs):
        for field,checker in [("nombre",nombre_completo),("correo",correo_validado),("telefono",telefono_validado)]:
            try:attrs[field]=checker(attrs[field])
            except DjangoValidationError as err: raise serializers.ValidationError({field:err.messages})
        try:
            attrs["comuna"]=comuna_valida(attrs["comuna"],COMUNAS)
            attrs["descripcion"]=calidad_texto(attrs["descripcion"],minimo=30,palabras=4)
        except DjangoValidationError as err:
            raise serializers.ValidationError({"datos":err.messages})
        if not attrs["nombre"].startswith("PRUEBA SEFEL") or not attrs["descripcion"].startswith("[PRUEBA SEFEL]"):
            raise serializers.ValidationError("Solo se admiten registros ficticios identificados como PRUEBA SEFEL.")
        if not attrs["correo"].endswith("@example.com"):
            raise serializers.ValidationError("Para pruebas utiliza exclusivamente @example.com.")
        return attrs
