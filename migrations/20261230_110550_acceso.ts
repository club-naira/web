import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "personas" ALTER COLUMN "nombre" SET NOT NULL;
  ALTER TABLE "personas" ALTER COLUMN "email" SET NOT NULL;
  ALTER TABLE "personas" ADD COLUMN "clave_correo" varchar;
  CREATE UNIQUE INDEX "personas_clave_correo_idx" ON "personas" USING btree ("clave_correo");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "personas_clave_correo_idx";
  ALTER TABLE "personas" ALTER COLUMN "nombre" DROP NOT NULL;
  ALTER TABLE "personas" ALTER COLUMN "email" DROP NOT NULL;
  ALTER TABLE "personas" DROP COLUMN "clave_correo";`)
}
