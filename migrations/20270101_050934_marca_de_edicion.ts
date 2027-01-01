import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum__horarios_v_version_filas_grupo" AS ENUM('primaria', '1-2-eso', '3-eso-bachillerato', 'universitarias');
  CREATE TABLE "_horarios_v_version_filas" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"grupo" "enum__horarios_v_version_filas_grupo" NOT NULL,
  	"dias" varchar NOT NULL,
  	"inicio" varchar NOT NULL,
  	"fin" varchar NOT NULL,
  	"nota" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_horarios_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_edicion" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_portada_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_edicion" varchar,
  	"version_frase" varchar NOT NULL,
  	"version_foto_id" integer,
  	"version_actividad_destacada_id" integer,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_datos_club_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_edicion" varchar,
  	"version_telefono" varchar NOT NULL,
  	"version_direccion" varchar NOT NULL,
  	"version_correo" varchar NOT NULL,
  	"version_mapa" varchar,
  	"version_instagram" varchar,
  	"version_facebook" varchar,
  	"version_youtube" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "noticias" ADD COLUMN "edicion" varchar;
  ALTER TABLE "_noticias_v" ADD COLUMN "version_edicion" varchar;
  ALTER TABLE "actividades" ADD COLUMN "edicion" varchar;
  ALTER TABLE "_actividades_v" ADD COLUMN "version_edicion" varchar;
  ALTER TABLE "paginas" ADD COLUMN "edicion" varchar;
  ALTER TABLE "_paginas_v" ADD COLUMN "version_edicion" varchar;
  ALTER TABLE "horarios" ADD COLUMN "edicion" varchar;
  ALTER TABLE "portada" ADD COLUMN "edicion" varchar;
  ALTER TABLE "datos_club" ADD COLUMN "edicion" varchar;
  ALTER TABLE "_horarios_v_version_filas" ADD CONSTRAINT "_horarios_v_version_filas_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_horarios_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_portada_v" ADD CONSTRAINT "_portada_v_version_foto_id_fotos_id_fk" FOREIGN KEY ("version_foto_id") REFERENCES "public"."fotos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_portada_v" ADD CONSTRAINT "_portada_v_version_actividad_destacada_id_actividades_id_fk" FOREIGN KEY ("version_actividad_destacada_id") REFERENCES "public"."actividades"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "_horarios_v_version_filas_order_idx" ON "_horarios_v_version_filas" USING btree ("_order");
  CREATE INDEX "_horarios_v_version_filas_parent_id_idx" ON "_horarios_v_version_filas" USING btree ("_parent_id");
  CREATE INDEX "_horarios_v_created_at_idx" ON "_horarios_v" USING btree ("created_at");
  CREATE INDEX "_horarios_v_updated_at_idx" ON "_horarios_v" USING btree ("updated_at");
  CREATE INDEX "_portada_v_version_version_foto_idx" ON "_portada_v" USING btree ("version_foto_id");
  CREATE INDEX "_portada_v_version_version_actividad_destacada_idx" ON "_portada_v" USING btree ("version_actividad_destacada_id");
  CREATE INDEX "_portada_v_created_at_idx" ON "_portada_v" USING btree ("created_at");
  CREATE INDEX "_portada_v_updated_at_idx" ON "_portada_v" USING btree ("updated_at");
  CREATE INDEX "_datos_club_v_created_at_idx" ON "_datos_club_v" USING btree ("created_at");
  CREATE INDEX "_datos_club_v_updated_at_idx" ON "_datos_club_v" USING btree ("updated_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "_horarios_v_version_filas" CASCADE;
  DROP TABLE "_horarios_v" CASCADE;
  DROP TABLE "_portada_v" CASCADE;
  DROP TABLE "_datos_club_v" CASCADE;
  ALTER TABLE "noticias" DROP COLUMN "edicion";
  ALTER TABLE "_noticias_v" DROP COLUMN "version_edicion";
  ALTER TABLE "actividades" DROP COLUMN "edicion";
  ALTER TABLE "_actividades_v" DROP COLUMN "version_edicion";
  ALTER TABLE "paginas" DROP COLUMN "edicion";
  ALTER TABLE "_paginas_v" DROP COLUMN "version_edicion";
  ALTER TABLE "horarios" DROP COLUMN "edicion";
  ALTER TABLE "portada" DROP COLUMN "edicion";
  ALTER TABLE "datos_club" DROP COLUMN "edicion";
  DROP TYPE "public"."enum__horarios_v_version_filas_grupo";`)
}
