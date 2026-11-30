"""Modelos espejo de las tablas EXISTENTES en Supabase.

Los modelos se declaran managed=False para evitar que Django cree tablas paralelas.
La API usa la Data API de Supabase con los permisos RLS existentes.
Este esquema enseña ForeignKey y modelos (GAIA / OrderService).
"""
import uuid
from django.db import models


class Empresa(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    rut_empresa = models.CharField(max_length=12, unique=True)
    razon_social = models.CharField(max_length=200)
    creado_en = models.DateTimeField()
    class Meta:
        managed = False
        db_table = "empresa"
    def __str__(self): return self.razon_social


class Cliente(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    nombre = models.CharField(max_length=120)
    correo = models.EmailField(max_length=200, unique=True)
    telefono = models.CharField(max_length=22)
    empresa = models.ForeignKey(Empresa, null=True, on_delete=models.SET_NULL, db_column="empresa_id")
    acepta_correo = models.BooleanField(default=False)
    acepta_datos = models.BooleanField(default=False)
    creado_en = models.DateTimeField()
    class Meta:
        managed = False
        db_table = "cliente"
    def __str__(self): return self.nombre


class Servicio(models.Model):
    id = models.CharField(max_length=30, primary_key=True)
    nombre = models.CharField(max_length=160)
    descripcion = models.TextField(default="")
    orden = models.IntegerField(default=0)
    activo = models.BooleanField(default=True)
    class Meta:
        managed = False
        db_table = "servicio"
    def __str__(self): return self.nombre


class Solicitud(models.Model):
    ESTADOS = [("nueva","Nueva"),("en_evaluacion","En evaluación"),
               ("cotizada","Cotizada"),("cerrada","Cerrada")]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    folio = models.BigIntegerField(unique=True)
    cliente = models.ForeignKey(Cliente, on_delete=models.PROTECT, db_column="cliente_id", related_name="solicitudes")
    servicio = models.ForeignKey(Servicio, on_delete=models.PROTECT, db_column="servicio_id")
    comuna = models.CharField(max_length=80)
    descripcion = models.TextField()
    urgente = models.BooleanField(default=False)
    prioridad = models.CharField(max_length=12,default="normal",choices=[("normal","Normal"),("urgente","Urgente"),("flexible","Puede esperar")])
    estado = models.CharField(max_length=20, choices=ESTADOS, default="nueva")
    emitida_en = models.DateField(null=True)
    vigencia_hasta = models.DateField(null=True)
    creado_en = models.DateTimeField()
    actualizado_en = models.DateTimeField()
    class Meta:
        managed = False
        db_table = "solicitud"
        ordering = ("-creado_en",)
    def __str__(self): return f"SEF-{self.folio:06d}"


class HistorialEstado(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    solicitud = models.ForeignKey(Solicitud, on_delete=models.CASCADE, db_column="solicitud_id",related_name="historial")
    estado_anterior = models.CharField(max_length=20)
    estado_nuevo = models.CharField(max_length=20)
    cambiado_en = models.DateTimeField()
    class Meta:
        managed = False
        db_table = "historial_estado"
