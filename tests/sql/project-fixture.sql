\set ON_ERROR_STOP on
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.proyecto(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),nombre text NOT NULL,comuna text);
CREATE TABLE public.foto_proyecto(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),proyecto_id uuid REFERENCES public.proyecto(id),descripcion text NOT NULL);
CREATE TABLE public.documento_proyecto(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),proyecto_id uuid REFERENCES public.proyecto(id),nombre text NOT NULL);
INSERT INTO public.proyecto(id,nombre,comuna) VALUES
('00000000-0000-4000-8000-000000000001','Proyecto histórico','Copiapó'),
('00000000-0000-4000-8000-000000000002','Proyecto histórico','Freirina');
INSERT INTO public.foto_proyecto(proyecto_id,descripcion) VALUES('00000000-0000-4000-8000-000000000001','Avance.JPG');
