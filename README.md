# Club Naira

Web y panel del Club Naira: Next.js, Payload y Postgres.

## Recuperar la web desde una copia

Cada domingo se guarda una copia de los textos, las fichas y las personas en el almacén privado de copias (se conservan 8). No lleva las solicitudes de «Hazte socia» ni los archivos de fotos y PDF, solo sus fichas: los archivos siguen en su propio almacén.

Necesitas una base de datos nueva y, en `.env`, los mismos `PANEL_OWNER_EMAIL` y `PANEL_ADMIN_EMAIL` que en Vercel: son las dos cuentas que administran el panel. Si la copia es de antes de que existiera la de administración, se crea sola al terminar.

1. Busca la copia y descárgala, con la clave del almacén de copias (`COPIAS_BLOB_TOKEN`). También se puede desde Vercel, en Storage.

   ```sh
   pnpm dlx vercel blob list --prefix copias/ --rw-token <clave>
   pnpm dlx vercel blob get copias/naira-AAAA-MM-DD.json --access private --output copia.json --rw-token <clave>
   ```

2. Crea las tablas en la base nueva. La recuperación solo admite una base sin contenido.

   ```sh
   export DATABASE_URL='<dirección de la base nueva>'
   pnpm migrate
   ```

3. Lanza la recuperación. La primera vez solo dice en qué base escribiría; repítela con lo que te indique.

   ```sh
   pnpm recuperar copia.json
   pnpm recuperar copia.json --confirmar <servidor/base>
   ```

4. Pon la dirección de la base nueva en Vercel, vuelve a desplegar y borra `copia.json`: lleva nombres y correos.

Si dice que las tablas o los campos no son los de esta versión, la copia es anterior a un cambio de la base. Vuelve al código de aquel día (`git checkout <commit>`), repite los pasos 2 y 3 con otra base vacía, y después `git checkout main` y `pnpm migrate`.
