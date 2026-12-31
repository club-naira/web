import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_solicitudes_estado" AS ENUM('nueva', 'tramitada');
  CREATE TYPE "public"."enum_solicitudes_uso_imagenes" AS ENUM('si', 'no');
  CREATE TABLE "solicitudes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"estado" "enum_solicitudes_estado" DEFAULT 'nueva' NOT NULL,
  	"tramitada_en" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"nombre" varchar NOT NULL,
  	"fecha_nacimiento" timestamp(3) with time zone NOT NULL,
  	"correo" varchar,
  	"direccion" varchar NOT NULL,
  	"codigo_postal" varchar NOT NULL,
  	"localidad" varchar NOT NULL,
  	"tutor_nombre" varchar NOT NULL,
  	"tutor_correo" varchar NOT NULL,
  	"tutor_telefono" varchar NOT NULL,
  	"iban_final" varchar NOT NULL,
  	"uso_imagenes" "enum_solicitudes_uso_imagenes" NOT NULL,
  	"informacion" boolean,
  	"autorizaciones_texto" varchar NOT NULL,
  	"autorizaciones_fecha" timestamp(3) with time zone NOT NULL,
  	"iban_cifrado" varchar NOT NULL,
  	"id_envio" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE INDEX "solicitudes_tramitada_en_idx" ON "solicitudes" USING btree ("tramitada_en");
  CREATE INDEX "solicitudes_created_at_idx" ON "solicitudes" USING btree ("created_at");
  CREATE UNIQUE INDEX "solicitudes_id_envio_idx" ON "solicitudes" USING btree ("id_envio");
  CREATE INDEX "solicitudes_updated_at_idx" ON "solicitudes" USING btree ("updated_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "solicitudes" CASCADE;
  DROP TYPE "public"."enum_solicitudes_estado";
  DROP TYPE "public"."enum_solicitudes_uso_imagenes";`)
}
