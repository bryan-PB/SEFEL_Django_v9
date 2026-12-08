-- Reglas para registros nuevos; conserva los duplicados históricos.
BEGIN;
CREATE OR REPLACE FUNCTION public.sefel_unique_name_key(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path='' AS $fn$
 SELECT regexp_replace(normalize(lower(btrim(regexp_replace(p_value,'[[:space:]]+',' ','g'))),NFD),U&'[\0300-\036f]','','g')
$fn$;
REVOKE ALL ON FUNCTION public.sefel_unique_name_key(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sefel_unique_name_key(text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.sefel_no_duplicate_project()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k text;
BEGIN
 k:=public.sefel_unique_name_key(NEW.nombre);
 IF TG_OP='UPDATE' THEN
  IF k=public.sefel_unique_name_key(OLD.nombre) THEN RETURN NEW; END IF;
 END IF;
 IF k IS NULL OR k='' THEN RAISE EXCEPTION 'Nombre de proyecto obligatorio' USING ERRCODE='23514'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sefel:project:'||k,0));
 IF EXISTS(SELECT 1 FROM public.proyecto p WHERE p.id<>NEW.id AND public.sefel_unique_name_key(p.nombre)=k)
 THEN RAISE EXCEPTION 'Ya existe un proyecto con ese nombre' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END;
$fn$;
CREATE OR REPLACE FUNCTION public.sefel_no_duplicate_project_asset()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE k text; old_k text;
BEGIN
 IF TG_TABLE_NAME='foto_proyecto' THEN k:=public.sefel_unique_name_key(NEW.descripcion);
 ELSE k:=public.sefel_unique_name_key(NEW.nombre); END IF;
 IF TG_OP='UPDATE' THEN
  IF TG_TABLE_NAME='foto_proyecto' THEN old_k:=public.sefel_unique_name_key(OLD.descripcion);
  ELSE old_k:=public.sefel_unique_name_key(OLD.nombre); END IF;
  IF NEW.proyecto_id=OLD.proyecto_id AND k=old_k THEN RETURN NEW; END IF;
 END IF;
 IF k IS NULL OR k='' THEN RAISE EXCEPTION 'Nombre de archivo obligatorio' USING ERRCODE='23514'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sefel:asset:'||NEW.proyecto_id::text||':'||k,0));
 IF EXISTS(SELECT 1 FROM public.foto_proyecto f WHERE f.proyecto_id=NEW.proyecto_id
  AND (TG_TABLE_NAME<>'foto_proyecto' OR f.id<>NEW.id) AND public.sefel_unique_name_key(f.descripcion)=k)
 OR EXISTS(SELECT 1 FROM public.documento_proyecto d WHERE d.proyecto_id=NEW.proyecto_id
  AND (TG_TABLE_NAME<>'documento_proyecto' OR d.id<>NEW.id) AND public.sefel_unique_name_key(d.nombre)=k)
 THEN RAISE EXCEPTION 'Ya existe un archivo con ese nombre en el proyecto' USING ERRCODE='23505'; END IF;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.sefel_no_duplicate_project(),public.sefel_no_duplicate_project_asset() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS sefel_no_duplicate_project ON public.proyecto;
CREATE TRIGGER sefel_no_duplicate_project BEFORE INSERT OR UPDATE OF nombre ON public.proyecto FOR EACH ROW EXECUTE FUNCTION public.sefel_no_duplicate_project();
DROP TRIGGER IF EXISTS sefel_no_duplicate_photo ON public.foto_proyecto;
CREATE TRIGGER sefel_no_duplicate_photo BEFORE INSERT OR UPDATE OF proyecto_id,descripcion ON public.foto_proyecto FOR EACH ROW EXECUTE FUNCTION public.sefel_no_duplicate_project_asset();
DROP TRIGGER IF EXISTS sefel_no_duplicate_document ON public.documento_proyecto;
CREATE TRIGGER sefel_no_duplicate_document BEFORE INSERT OR UPDATE OF proyecto_id,nombre ON public.documento_proyecto FOR EACH ROW EXECUTE FUNCTION public.sefel_no_duplicate_project_asset();
COMMIT;
