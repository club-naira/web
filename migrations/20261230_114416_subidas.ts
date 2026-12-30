import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_fotos_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_documentos_fk";
  
  DROP INDEX "payload_locked_documents_rels_fotos_id_idx";
  DROP INDEX "payload_locked_documents_rels_documentos_id_idx";
  ALTER TABLE "fotos" ADD COLUMN "alt" varchar;
  ALTER TABLE "fotos" ADD COLUMN "prefix" varchar DEFAULT '';
  ALTER TABLE "fotos" ADD COLUMN "_objectkey" varchar;
  ALTER TABLE "fotos" ADD COLUMN "sizes_pequena_url" varchar;
  ALTER TABLE "fotos" ADD COLUMN "sizes_pequena_width" numeric;
  ALTER TABLE "fotos" ADD COLUMN "sizes_pequena_height" numeric;
  ALTER TABLE "fotos" ADD COLUMN "sizes_pequena_mime_type" varchar;
  ALTER TABLE "fotos" ADD COLUMN "sizes_pequena_filesize" numeric;
  ALTER TABLE "fotos" ADD COLUMN "sizes_pequena_filename" varchar;
  ALTER TABLE "documentos" ADD COLUMN "titulo" varchar NOT NULL;
  ALTER TABLE "documentos" ADD COLUMN "prefix" varchar DEFAULT '';
  ALTER TABLE "documentos" ADD COLUMN "_objectkey" varchar;
  CREATE INDEX "fotos_sizes_pequena_sizes_pequena_filename_idx" ON "fotos" USING btree ("sizes_pequena_filename");
  ALTER TABLE "documentos" DROP COLUMN "focal_x";
  ALTER TABLE "documentos" DROP COLUMN "focal_y";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "fotos_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "documentos_id";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "fotos_sizes_pequena_sizes_pequena_filename_idx";
  ALTER TABLE "documentos" ADD COLUMN "focal_x" numeric;
  ALTER TABLE "documentos" ADD COLUMN "focal_y" numeric;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "fotos_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "documentos_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_fotos_fk" FOREIGN KEY ("fotos_id") REFERENCES "public"."fotos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_fotos_id_idx" ON "payload_locked_documents_rels" USING btree ("fotos_id");
  CREATE INDEX "payload_locked_documents_rels_documentos_id_idx" ON "payload_locked_documents_rels" USING btree ("documentos_id");
  ALTER TABLE "fotos" DROP COLUMN "alt";
  ALTER TABLE "fotos" DROP COLUMN "prefix";
  ALTER TABLE "fotos" DROP COLUMN "_objectkey";
  ALTER TABLE "fotos" DROP COLUMN "sizes_pequena_url";
  ALTER TABLE "fotos" DROP COLUMN "sizes_pequena_width";
  ALTER TABLE "fotos" DROP COLUMN "sizes_pequena_height";
  ALTER TABLE "fotos" DROP COLUMN "sizes_pequena_mime_type";
  ALTER TABLE "fotos" DROP COLUMN "sizes_pequena_filesize";
  ALTER TABLE "fotos" DROP COLUMN "sizes_pequena_filename";
  ALTER TABLE "documentos" DROP COLUMN "titulo";
  ALTER TABLE "documentos" DROP COLUMN "prefix";
  ALTER TABLE "documentos" DROP COLUMN "_objectkey";`)
}
