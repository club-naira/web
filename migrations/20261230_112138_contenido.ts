import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_noticias_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__noticias_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_actividades_grupos" AS ENUM('primaria', '1-2-eso', '3-eso-bachillerato', 'universitarias');
  CREATE TYPE "public"."enum_actividades_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__actividades_v_version_grupos" AS ENUM('primaria', '1-2-eso', '3-eso-bachillerato', 'universitarias');
  CREATE TYPE "public"."enum__actividades_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_paginas_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__paginas_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_horarios_filas_grupo" AS ENUM('primaria', '1-2-eso', '3-eso-bachillerato', 'universitarias');
  CREATE TABLE "noticias" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"titulo" varchar,
  	"slug" varchar,
  	"publicada" boolean,
  	"fecha" timestamp(3) with time zone,
  	"texto" jsonb,
  	"video" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"deleted_at" timestamp(3) with time zone,
  	"_status" "enum_noticias_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "noticias_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"fotos_id" integer
  );
  
  CREATE TABLE "_noticias_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_titulo" varchar,
  	"version_slug" varchar,
  	"version_publicada" boolean,
  	"version_fecha" timestamp(3) with time zone,
  	"version_texto" jsonb,
  	"version_video" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version_deleted_at" timestamp(3) with time zone,
  	"version__status" "enum__noticias_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean,
  	"autosave" boolean
  );
  
  CREATE TABLE "_noticias_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"fotos_id" integer
  );
  
  CREATE TABLE "actividades_grupos" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_actividades_grupos",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "actividades" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"_order" varchar,
  	"nombre" varchar,
  	"slug" varchar,
  	"publicada" boolean,
  	"cuando" varchar,
  	"resumen" varchar,
  	"texto" jsonb,
  	"documento_id" integer,
  	"se_ofrece" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"deleted_at" timestamp(3) with time zone,
  	"_status" "enum_actividades_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "actividades_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"fotos_id" integer
  );
  
  CREATE TABLE "_actividades_v_version_grupos" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum__actividades_v_version_grupos",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "_actividades_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version__order" varchar,
  	"version_nombre" varchar,
  	"version_slug" varchar,
  	"version_publicada" boolean,
  	"version_cuando" varchar,
  	"version_resumen" varchar,
  	"version_texto" jsonb,
  	"version_documento_id" integer,
  	"version_se_ofrece" boolean DEFAULT true,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version_deleted_at" timestamp(3) with time zone,
  	"version__status" "enum__actividades_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean,
  	"autosave" boolean
  );
  
  CREATE TABLE "_actividades_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"fotos_id" integer
  );
  
  CREATE TABLE "paginas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"titulo" varchar,
  	"slug" varchar,
  	"texto" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "enum_paginas_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "paginas_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"fotos_id" integer,
  	"documentos_id" integer
  );
  
  CREATE TABLE "_paginas_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_titulo" varchar,
  	"version_slug" varchar,
  	"version_texto" jsonb,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__paginas_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean,
  	"autosave" boolean
  );
  
  CREATE TABLE "_paginas_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"fotos_id" integer,
  	"documentos_id" integer
  );
  
  CREATE TABLE "fotos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "documentos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "horarios_filas" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"grupo" "enum_horarios_filas_grupo" NOT NULL,
  	"dias" varchar NOT NULL,
  	"inicio" varchar NOT NULL,
  	"fin" varchar NOT NULL,
  	"nota" varchar
  );
  
  CREATE TABLE "horarios" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "portada" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"frase" varchar NOT NULL,
  	"foto_id" integer,
  	"actividad_destacada_id" integer,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "datos_club" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"telefono" varchar NOT NULL,
  	"direccion" varchar NOT NULL,
  	"correo" varchar NOT NULL,
  	"mapa" varchar,
  	"instagram" varchar,
  	"facebook" varchar,
  	"youtube" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "noticias_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "actividades_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "paginas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "fotos_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "documentos_id" integer;
  ALTER TABLE "noticias_rels" ADD CONSTRAINT "noticias_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."noticias"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "noticias_rels" ADD CONSTRAINT "noticias_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_noticias_v" ADD CONSTRAINT "_noticias_v_parent_id_noticias_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."noticias"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_noticias_v_rels" ADD CONSTRAINT "_noticias_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_noticias_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_noticias_v_rels" ADD CONSTRAINT "_noticias_v_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "actividades_grupos" ADD CONSTRAINT "actividades_grupos_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."actividades"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "actividades" ADD CONSTRAINT "actividades_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "actividades_rels" ADD CONSTRAINT "actividades_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."actividades"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "actividades_rels" ADD CONSTRAINT "actividades_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_actividades_v_version_grupos" ADD CONSTRAINT "_actividades_v_version_grupos_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_actividades_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_actividades_v" ADD CONSTRAINT "_actividades_v_parent_id_actividades_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."actividades"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_actividades_v" ADD CONSTRAINT "_actividades_v_version_documento_id_documentos_id_fk" FOREIGN KEY ("version_documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_actividades_v_rels" ADD CONSTRAINT "_actividades_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_actividades_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_actividades_v_rels" ADD CONSTRAINT "_actividades_v_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "paginas_rels" ADD CONSTRAINT "paginas_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."paginas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "paginas_rels" ADD CONSTRAINT "paginas_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "paginas_rels" ADD CONSTRAINT "paginas_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_paginas_v" ADD CONSTRAINT "_paginas_v_parent_id_paginas_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."paginas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_paginas_v_rels" ADD CONSTRAINT "_paginas_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_paginas_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_paginas_v_rels" ADD CONSTRAINT "_paginas_v_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_paginas_v_rels" ADD CONSTRAINT "_paginas_v_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "horarios_filas" ADD CONSTRAINT "horarios_filas_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."horarios"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "portada" ADD CONSTRAINT "portada_foto_id_fotos_id_fk" FOREIGN KEY ("foto_id") REFERENCES "public"."fotos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "portada" ADD CONSTRAINT "portada_actividad_destacada_id_actividades_id_fk" FOREIGN KEY ("actividad_destacada_id") REFERENCES "public"."actividades"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "noticias_slug_idx" ON "noticias" USING btree ("slug");
  CREATE INDEX "noticias_updated_at_idx" ON "noticias" USING btree ("updated_at");
  CREATE INDEX "noticias_created_at_idx" ON "noticias" USING btree ("created_at");
  CREATE INDEX "noticias_deleted_at_idx" ON "noticias" USING btree ("deleted_at");
  CREATE INDEX "noticias__status_idx" ON "noticias" USING btree ("_status");
  CREATE INDEX "noticias_rels_order_idx" ON "noticias_rels" USING btree ("order");
  CREATE INDEX "noticias_rels_parent_idx" ON "noticias_rels" USING btree ("parent_id");
  CREATE INDEX "noticias_rels_path_idx" ON "noticias_rels" USING btree ("path");
  CREATE INDEX "noticias_rels_fotos_id_idx" ON "noticias_rels" USING btree ("fotos_id");
  CREATE INDEX "_noticias_v_parent_idx" ON "_noticias_v" USING btree ("parent_id");
  CREATE INDEX "_noticias_v_version_version_slug_idx" ON "_noticias_v" USING btree ("version_slug");
  CREATE INDEX "_noticias_v_version_version_updated_at_idx" ON "_noticias_v" USING btree ("version_updated_at");
  CREATE INDEX "_noticias_v_version_version_created_at_idx" ON "_noticias_v" USING btree ("version_created_at");
  CREATE INDEX "_noticias_v_version_version_deleted_at_idx" ON "_noticias_v" USING btree ("version_deleted_at");
  CREATE INDEX "_noticias_v_version_version__status_idx" ON "_noticias_v" USING btree ("version__status");
  CREATE INDEX "_noticias_v_created_at_idx" ON "_noticias_v" USING btree ("created_at");
  CREATE INDEX "_noticias_v_updated_at_idx" ON "_noticias_v" USING btree ("updated_at");
  CREATE INDEX "_noticias_v_latest_idx" ON "_noticias_v" USING btree ("latest");
  CREATE INDEX "_noticias_v_autosave_idx" ON "_noticias_v" USING btree ("autosave");
  CREATE INDEX "_noticias_v_rels_order_idx" ON "_noticias_v_rels" USING btree ("order");
  CREATE INDEX "_noticias_v_rels_parent_idx" ON "_noticias_v_rels" USING btree ("parent_id");
  CREATE INDEX "_noticias_v_rels_path_idx" ON "_noticias_v_rels" USING btree ("path");
  CREATE INDEX "_noticias_v_rels_fotos_id_idx" ON "_noticias_v_rels" USING btree ("fotos_id");
  CREATE INDEX "actividades_grupos_order_idx" ON "actividades_grupos" USING btree ("order");
  CREATE INDEX "actividades_grupos_parent_idx" ON "actividades_grupos" USING btree ("parent_id");
  CREATE INDEX "actividades__order_idx" ON "actividades" USING btree ("_order");
  CREATE UNIQUE INDEX "actividades_slug_idx" ON "actividades" USING btree ("slug");
  CREATE INDEX "actividades_documento_idx" ON "actividades" USING btree ("documento_id");
  CREATE INDEX "actividades_updated_at_idx" ON "actividades" USING btree ("updated_at");
  CREATE INDEX "actividades_created_at_idx" ON "actividades" USING btree ("created_at");
  CREATE INDEX "actividades_deleted_at_idx" ON "actividades" USING btree ("deleted_at");
  CREATE INDEX "actividades__status_idx" ON "actividades" USING btree ("_status");
  CREATE INDEX "actividades_rels_order_idx" ON "actividades_rels" USING btree ("order");
  CREATE INDEX "actividades_rels_parent_idx" ON "actividades_rels" USING btree ("parent_id");
  CREATE INDEX "actividades_rels_path_idx" ON "actividades_rels" USING btree ("path");
  CREATE INDEX "actividades_rels_fotos_id_idx" ON "actividades_rels" USING btree ("fotos_id");
  CREATE INDEX "_actividades_v_version_grupos_order_idx" ON "_actividades_v_version_grupos" USING btree ("order");
  CREATE INDEX "_actividades_v_version_grupos_parent_idx" ON "_actividades_v_version_grupos" USING btree ("parent_id");
  CREATE INDEX "_actividades_v_parent_idx" ON "_actividades_v" USING btree ("parent_id");
  CREATE INDEX "_actividades_v_version_version__order_idx" ON "_actividades_v" USING btree ("version__order");
  CREATE INDEX "_actividades_v_version_version_slug_idx" ON "_actividades_v" USING btree ("version_slug");
  CREATE INDEX "_actividades_v_version_version_documento_idx" ON "_actividades_v" USING btree ("version_documento_id");
  CREATE INDEX "_actividades_v_version_version_updated_at_idx" ON "_actividades_v" USING btree ("version_updated_at");
  CREATE INDEX "_actividades_v_version_version_created_at_idx" ON "_actividades_v" USING btree ("version_created_at");
  CREATE INDEX "_actividades_v_version_version_deleted_at_idx" ON "_actividades_v" USING btree ("version_deleted_at");
  CREATE INDEX "_actividades_v_version_version__status_idx" ON "_actividades_v" USING btree ("version__status");
  CREATE INDEX "_actividades_v_created_at_idx" ON "_actividades_v" USING btree ("created_at");
  CREATE INDEX "_actividades_v_updated_at_idx" ON "_actividades_v" USING btree ("updated_at");
  CREATE INDEX "_actividades_v_latest_idx" ON "_actividades_v" USING btree ("latest");
  CREATE INDEX "_actividades_v_autosave_idx" ON "_actividades_v" USING btree ("autosave");
  CREATE INDEX "_actividades_v_rels_order_idx" ON "_actividades_v_rels" USING btree ("order");
  CREATE INDEX "_actividades_v_rels_parent_idx" ON "_actividades_v_rels" USING btree ("parent_id");
  CREATE INDEX "_actividades_v_rels_path_idx" ON "_actividades_v_rels" USING btree ("path");
  CREATE INDEX "_actividades_v_rels_fotos_id_idx" ON "_actividades_v_rels" USING btree ("fotos_id");
  CREATE UNIQUE INDEX "paginas_slug_idx" ON "paginas" USING btree ("slug");
  CREATE INDEX "paginas_updated_at_idx" ON "paginas" USING btree ("updated_at");
  CREATE INDEX "paginas_created_at_idx" ON "paginas" USING btree ("created_at");
  CREATE INDEX "paginas__status_idx" ON "paginas" USING btree ("_status");
  CREATE INDEX "paginas_rels_order_idx" ON "paginas_rels" USING btree ("order");
  CREATE INDEX "paginas_rels_parent_idx" ON "paginas_rels" USING btree ("parent_id");
  CREATE INDEX "paginas_rels_path_idx" ON "paginas_rels" USING btree ("path");
  CREATE INDEX "paginas_rels_fotos_id_idx" ON "paginas_rels" USING btree ("fotos_id");
  CREATE INDEX "paginas_rels_documentos_id_idx" ON "paginas_rels" USING btree ("documentos_id");
  CREATE INDEX "_paginas_v_parent_idx" ON "_paginas_v" USING btree ("parent_id");
  CREATE INDEX "_paginas_v_version_version_slug_idx" ON "_paginas_v" USING btree ("version_slug");
  CREATE INDEX "_paginas_v_version_version_updated_at_idx" ON "_paginas_v" USING btree ("version_updated_at");
  CREATE INDEX "_paginas_v_version_version_created_at_idx" ON "_paginas_v" USING btree ("version_created_at");
  CREATE INDEX "_paginas_v_version_version__status_idx" ON "_paginas_v" USING btree ("version__status");
  CREATE INDEX "_paginas_v_created_at_idx" ON "_paginas_v" USING btree ("created_at");
  CREATE INDEX "_paginas_v_updated_at_idx" ON "_paginas_v" USING btree ("updated_at");
  CREATE INDEX "_paginas_v_latest_idx" ON "_paginas_v" USING btree ("latest");
  CREATE INDEX "_paginas_v_autosave_idx" ON "_paginas_v" USING btree ("autosave");
  CREATE INDEX "_paginas_v_rels_order_idx" ON "_paginas_v_rels" USING btree ("order");
  CREATE INDEX "_paginas_v_rels_parent_idx" ON "_paginas_v_rels" USING btree ("parent_id");
  CREATE INDEX "_paginas_v_rels_path_idx" ON "_paginas_v_rels" USING btree ("path");
  CREATE INDEX "_paginas_v_rels_fotos_id_idx" ON "_paginas_v_rels" USING btree ("fotos_id");
  CREATE INDEX "_paginas_v_rels_documentos_id_idx" ON "_paginas_v_rels" USING btree ("documentos_id");
  CREATE INDEX "fotos_updated_at_idx" ON "fotos" USING btree ("updated_at");
  CREATE INDEX "fotos_created_at_idx" ON "fotos" USING btree ("created_at");
  CREATE UNIQUE INDEX "fotos_filename_idx" ON "fotos" USING btree ("filename");
  CREATE INDEX "documentos_updated_at_idx" ON "documentos" USING btree ("updated_at");
  CREATE INDEX "documentos_created_at_idx" ON "documentos" USING btree ("created_at");
  CREATE UNIQUE INDEX "documentos_filename_idx" ON "documentos" USING btree ("filename");
  CREATE INDEX "horarios_filas_order_idx" ON "horarios_filas" USING btree ("_order");
  CREATE INDEX "horarios_filas_parent_id_idx" ON "horarios_filas" USING btree ("_parent_id");
  CREATE INDEX "portada_foto_idx" ON "portada" USING btree ("foto_id");
  CREATE INDEX "portada_actividad_destacada_idx" ON "portada" USING btree ("actividad_destacada_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_noticias_fk" FOREIGN KEY ("noticias_id") REFERENCES "public"."noticias"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_actividades_fk" FOREIGN KEY ("actividades_id") REFERENCES "public"."actividades"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_paginas_fk" FOREIGN KEY ("paginas_id") REFERENCES "public"."paginas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_noticias_id_idx" ON "payload_locked_documents_rels" USING btree ("noticias_id");
  CREATE INDEX "payload_locked_documents_rels_actividades_id_idx" ON "payload_locked_documents_rels" USING btree ("actividades_id");
  CREATE INDEX "payload_locked_documents_rels_paginas_id_idx" ON "payload_locked_documents_rels" USING btree ("paginas_id");
  CREATE INDEX "payload_locked_documents_rels_fotos_id_idx" ON "payload_locked_documents_rels" USING btree ("fotos_id");
  CREATE INDEX "payload_locked_documents_rels_documentos_id_idx" ON "payload_locked_documents_rels" USING btree ("documentos_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "noticias" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "noticias_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_noticias_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_noticias_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "actividades_grupos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "actividades" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "actividades_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_actividades_v_version_grupos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_actividades_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_actividades_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "paginas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "paginas_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_paginas_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_paginas_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "fotos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "documentos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "horarios_filas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "horarios" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "portada" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "datos_club" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "noticias" CASCADE;
  DROP TABLE "noticias_rels" CASCADE;
  DROP TABLE "_noticias_v" CASCADE;
  DROP TABLE "_noticias_v_rels" CASCADE;
  DROP TABLE "actividades_grupos" CASCADE;
  DROP TABLE "actividades" CASCADE;
  DROP TABLE "actividades_rels" CASCADE;
  DROP TABLE "_actividades_v_version_grupos" CASCADE;
  DROP TABLE "_actividades_v" CASCADE;
  DROP TABLE "_actividades_v_rels" CASCADE;
  DROP TABLE "paginas" CASCADE;
  DROP TABLE "paginas_rels" CASCADE;
  DROP TABLE "_paginas_v" CASCADE;
  DROP TABLE "_paginas_v_rels" CASCADE;
  DROP TABLE "fotos" CASCADE;
  DROP TABLE "documentos" CASCADE;
  DROP TABLE "horarios_filas" CASCADE;
  DROP TABLE "horarios" CASCADE;
  DROP TABLE "portada" CASCADE;
  DROP TABLE "datos_club" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_noticias_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_actividades_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_paginas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_fotos_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_documentos_fk";
  
  DROP INDEX "payload_locked_documents_rels_noticias_id_idx";
  DROP INDEX "payload_locked_documents_rels_actividades_id_idx";
  DROP INDEX "payload_locked_documents_rels_paginas_id_idx";
  DROP INDEX "payload_locked_documents_rels_fotos_id_idx";
  DROP INDEX "payload_locked_documents_rels_documentos_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "noticias_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "actividades_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "paginas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "fotos_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "documentos_id";
  DROP TYPE "public"."enum_noticias_status";
  DROP TYPE "public"."enum__noticias_v_version_status";
  DROP TYPE "public"."enum_actividades_grupos";
  DROP TYPE "public"."enum_actividades_status";
  DROP TYPE "public"."enum__actividades_v_version_grupos";
  DROP TYPE "public"."enum__actividades_v_version_status";
  DROP TYPE "public"."enum_paginas_status";
  DROP TYPE "public"."enum__paginas_v_version_status";
  DROP TYPE "public"."enum_horarios_filas_grupo";`)
}
