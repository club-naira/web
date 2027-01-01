# Club Naira

Web y panel del Club Naira: Next.js, Payload y Postgres.

## Arrancar en un ordenador

Hace falta Node (la versión está en `package.json`), pnpm 12 y Docker.

1. Instala lo necesario y copia las variables:

   ```sh
   git clone https://github.com/club-naira/web.git && cd web
   pnpm install
   cp .env.example .env
   ```

2. Rellena en `.env` al menos estas; las demás pueden quedarse vacías:

   | Variable                                    | Valor en local                                                                                          |
   | ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`                              | `postgres://naira:naira@127.0.0.1:54329/naira`                                                          |
   | `PAYLOAD_SECRET`                            | el resultado de `openssl rand -hex 32`                                                                  |
   | `URL_WEB`                                   | `http://localhost:3000`                                                                                 |
   | `PANEL_OWNER_EMAIL`                         | la cuenta de Google con la que vas a entrar                                                             |
   | `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` | los de Google Cloud, con `http://localhost:3000/acceso/google/retorno` entre las direcciones de retorno |
   | `CLAVE_IBAN`                                | el resultado de `openssl rand -base64 32`                                                               |

   Sin `BLOB_READ_WRITE_TOKEN`, las fotos se guardan en la carpeta `media`. Sin `GMAIL_APP_PASSWORD`, no se envían correos.

3. Arranca la base y la web. El panel queda en <http://localhost:3000/panel>.

   ```sh
   docker compose up -d --wait
   pnpm migrate
   pnpm dev
   ```

Las pruebas usan otra base, `naira_test`, y la vacían: `pnpm test:int` y, después de `pnpm build`, `pnpm test:e2e`. El build de las pruebas tiene que llevar las variables de `tests/baseDePruebas.ts` y `URL_WEB=http://localhost:3100`.

Las letras y los dibujos del diseño van en `public/estatico/`.

## Publicar una versión

Cada push a `main` se despliega en Vercel. La orden está en `vercel.json`: comprueba las variables, cambia la base si hace falta y construye la web. Si falta una variable o está mal escrita, se para antes de tocar la base y dice cuál es. Las que hacen falta son las de `.env.example`. Ponlas solo en el entorno «Production» de Vercel: el build cambia la base, y una versión de prueba (Preview) con esas claves cambiaría la de verdad.

## Cerrar la sesión de todo el mundo

Cambia `PAYLOAD_SECRET` en Vercel por el resultado de `openssl rand -hex 32` y vuelve a desplegar. Todas las personas tendrán que entrar otra vez con Google; no se pierde nada más. Para quitar el acceso a una sola, basta con borrarla en «Personas»: deja de poder entrar en el momento.

Aunque no se haga nada, cada sesión acaba 30 días después de entrar.

## Recuperar la web desde una copia

Cada domingo se guarda una copia de los textos, las fichas y las personas en el almacén privado de copias (se conservan 8). Si falla, se vuelve a intentar cada día. No lleva las solicitudes de «Hazte socia» ni los archivos de fotos y PDF, solo sus fichas: los archivos siguen en su propio almacén.

Antes de empezar, ten en cuenta que la web vuelve a estar como el día de la copia:

- Quien se haya quitado de «Personas» desde entonces **vuelve a tener acceso**, y quien se haya añadido lo pierde. Repásalas lo primero.
- Las fotos y los PDF borrados desde entonces vuelven a tener ficha, pero no archivo: se ven rotos. Bórralos otra vez.
- Las fotos y los PDF subidos desde entonces siguen en el almacén, pero sin ficha: hay que subirlos de nuevo.
- Las solicitudes solo están en la base anterior. Si aún se puede leer, pásalas a mano.

Necesitas el código instalado (pasos 1 y 2 de «Arrancar en un ordenador») y una base de datos nueva y vacía. En `.env`, `PANEL_OWNER_EMAIL` y `PANEL_ADMIN_EMAIL` tienen que ser los mismos que en Vercel: son las dos cuentas que administran el panel. `PAYLOAD_SECRET` puede ser cualquiera. Si la copia es de antes de que existiera la cuenta de administración, se crea sola al terminar.

1. Busca la copia y descárgala fuera de la carpeta del código, con la clave del almacén de copias (`COPIAS_BLOB_TOKEN`). También se puede desde Vercel, en Storage.

   ```sh
   pnpm dlx vercel blob list --prefix copias/ --rw-token <clave>
   pnpm dlx vercel blob get copias/naira-AAAA-MM-DD.json --access private --output ../copia.json --rw-token <clave>
   ```

2. Crea las tablas en la base nueva. La recuperación solo admite una base sin contenido.

   ```sh
   export DATABASE_URL='<dirección de la base nueva>'
   pnpm migrate
   ```

3. Lanza la recuperación. La primera vez solo dice en qué base escribiría; repítela con lo que te indique.

   ```sh
   pnpm recuperar ../copia.json
   pnpm recuperar ../copia.json --confirmar <servidor/base>
   ```

4. Pon la dirección de la base nueva en Vercel, vuelve a desplegar y borra `../copia.json`: lleva nombres y correos.

### Si dice que las tablas o los campos no son los de esta versión

La copia es anterior a un cambio de la base. El mensaje dice cuál es su última migración; hay que recuperarla con el código de entonces y ponerla al día después.

1. Busca el código y vuelve a él:

   ```sh
   git log --diff-filter=A --format=%h -- migrations/<migración>.ts
   git checkout <lo que salga>
   pnpm install
   ```

2. Repite los pasos 2 y 3 de arriba con otra base vacía.

3. Vuelve al código de ahora y pon la base al día. Después, sigue con el paso 4.

   ```sh
   git checkout main
   pnpm install
   pnpm migrate
   ```
