# Panel de la web del Club Naira

Estado: **aprobado por Gloria el 30-12-2026** · 28-12-2026, revisado el 30-12-2026

## Para qué

Hoy la junta no puede tocar su web: cada cambio pasa por un informático de pago. El panel tiene que permitir que alguien sin conocimientos técnicos publique una noticia o cambie un horario sin ayuda.

**Prueba de que funciona:** una persona de la junta, con su móvil y sin explicación previa, publica una noticia con seis fotos en menos de cinco minutos.

**Sería un fracaso si:** hace falta llamar a alguien para el uso normal, se puede descuadrar el diseño, o una persona sin permiso puede entrar.

## Qué cubre este documento

Entra: panel, acceso, contenido que se guarda, fotos, traspaso de lo antiguo y paso del dominio.

No entra: el aspecto de la web pública. La junta está eligiendo entre las propuestas A, B y C. Hasta entonces la web se monta con una plantilla provisional sin diseño, suficiente para la vista previa; el diseño elegido tendrá su propio documento. Si ese diseño necesita algún hueco más en «Portada», se añade allí.

## Formas consideradas

| | A cambio | |
|---|---|---|
| **1. Fichas:** se rellenan huecos y el diseño se coloca solo | No se pueden inventar páginas con otra forma | **Elegida por Gloria** |
| 2. Bloques, como en Avada | Más libertad, más difícil y fácil de descuadrar | Descartada |
| 3. Solo noticias | Para cambiar un horario haría falta un técnico | Descartada |

El club publica sobre todo noticias cortas (mediana de 81 palabras y 6 fotos; 25 entre 2025 y 2026) y 21 de sus 25 páginas no se tocan desde 2023 o antes. No necesita un constructor de páginas.

## Decidido por Gloria

- Web nueva en Next.js + Payload, en un solo proyecto de Vercel del club, con Neon y Vercel Blob. Panel en `/panel`, en español.
- Entrada solo con cuentas de Google autorizadas.
- La cuenta del Naira existe siempre, no se puede eliminar y es la única que añade o quita personas. El resto solo publica.
- «Hazte socia» lleva formulario.
- Sin casilla de permiso de fotos: las familias ya firman la autorización de imagen al apuntar a su hija.
- Se usa el plan gratuito de Vercel: el club es una asociación sin ánimo de lucro.
- El repositorio es público: ni claves, ni correos, ni fotos dentro.

## Lo que verá la junta

```
PANEL DEL NAIRA
  Noticias        + Nueva noticia
  Actividades     campamentos, talleres, voluntariado, hora de estudio
  Horarios        una sola pantalla, una fila por grupo
  Portada         frase, foto y actividad destacada
  Páginas         las fijas de la web
  Datos del club  teléfono, dirección, correo, redes
  Fotos y documentos
  Solicitudes     altas de socias (solo las ve la cuenta del Naira)
  Personas        (solo lo ve la cuenta del Naira)
```

### Noticias

| Campo | Obligatorio | Notas |
|---|---|---|
| Título | Sí | La dirección se crea sola a partir de él y no cambia después de publicar |
| Fecha | Sí | Hoy por defecto |
| Texto | Sí | Solo párrafos, negrita, listas, enlaces y subtítulos |
| Fotos | No | Varias a la vez; la primera es la portada; se pueden reordenar |
| Vídeo | No | Enlace de YouTube |

```
Nueva noticia
  Título   [ Torrijas en el Naira                ]
  Fecha    [ 28/12/2026 ]
  Texto    [ B  •  enlace                        ]
           [ El viernes las de Primaria…         ]
  Fotos    [▣][▣][▣][▣]  + Añadir fotos
                      [Vista previa]  [Publicar]
```

Lo escrito se guarda solo como borrador. Publicar se ve en la web en menos de un minuto. Se puede despublicar, volver a una versión anterior y recuperar de la papelera.

### Actividades

Nombre, para quién es (grupos), cuándo (texto libre: «sábados de 12:00 a 14:00», «del 1 al 10 de julio»), resumen, texto, fotos, documento PDF y un interruptor «Se ofrece ahora». Al apagarlo deja de verse sin borrarse, para reutilizar el campamento del año siguiente. Se ordenan a mano. Tiene borrador, versiones y papelera, como Noticias.

### Horarios

Filas con grupo, día o días, hora de inicio, hora de fin y nota opcional. Los grupos son fijos: Primaria, 1.º–2.º ESO, 3.º ESO–Bachillerato y Universitarias. Un grupo sin horario muestra «Pregúntanos» con el teléfono, nunca un hueco vacío.

### Páginas

Se editan (título, texto, fotos y documentos PDF) pero no se crean ni se borran:

| Página nueva | Recoge de la web actual |
|---|---|
| Quiénes somos | quienes-somos, organizacion (sin la lista de nombres, que hay que actualizar) |
| Proyecto educativo | proyecto-educativo, formacion-de-pequenas-lideres |
| Familias | familias, actividades-de-madres, piensa-family |
| Formación cristiana | el-rincon-de-san-josemaria, conoces-a-don-alvaro-del-portillo |
| Hazte socia | hazte-socia: cuotas y cómo apuntarse, editables, más el formulario |
| Protección de menores | los documentos de 2023 enlazados en contacto |
| Aviso legal, Privacidad, Cookies | las mismas, revisadas |

Las páginas por edad, estudio, SUMMA, campamentos y voluntariado pasan a Horarios o a Actividades. Contacto sale de «Datos del club».

### Fotos y documentos

- Se suben las fotos tal como salen del móvil, también las de iPhone (HEIC), hasta 25 MB cada una y 40 por noticia. Nadie tiene que reducirlas antes.
- **Cada foto se convierte sola a WebP** en dos tamaños: grande (hasta 2.000 px) y pequeña (hasta 800 px), **sin ubicación ni otros datos ocultos**. El original no se conserva.
- El panel muestra el espacio usado y avisa al llegar al 80 %.
- El texto alternativo es opcional; si falta, se usa «Foto de» y el título.
- Borrar una foto la elimina de verdad, también del almacén: si una familia lo pide, no puede quedar en una papelera. La web no se rompe donde estuviera puesta, y el panel avisa de que es definitivo. El traspaso no vuelve a subir una foto borrada.
- Las fotos tienen una dirección pública imposible de adivinar. Quien tenga ese enlace exacto podría ver una foto de un borrador; el texto del borrador, no.
- Documentos: solo PDF, hasta 4 MB.

### Personas

Nombre y correo de Google. Añadir a alguien es escribir su correo; no se envía invitación. Quitarlo corta su acceso al momento, aunque tenga el panel abierto. Lo que publicó se queda.

## Acceso y permisos

| | Cuenta del Naira | Resto |
|---|---|---|
| Crear, editar, publicar y borrar contenido | Sí | Sí |
| Ver «Personas», añadir y quitar | Sí | No |
| Ser eliminada o cambiar de correo | **No** | Por la cuenta del Naira |

- **Cuenta de administración** (decidido el 01-01-2027): el correo de `PANEL_ADMIN_EMAIL` entra en el panel y tiene los mismos permisos que la cuenta del Naira, también para ver solicitudes e IBAN y gestionar personas. Donde este documento dice «solo la cuenta del Naira», se entiende también esta. Se crea sola al arrancar y tampoco se puede eliminar ni cambiar de correo desde el panel. Si cambia la variable, la cuenta anterior queda como una persona normal, que se puede quitar. Es opcional: sin la variable, todo funciona igual que antes.
- Si falla la copia semanal o la limpieza diaria, se avisa por correo a la cuenta de administración, sin datos personales. Los avisos de solicitudes nuevas siguen yendo solo a la cuenta del Naira.
- La cuenta del Naira se reconoce porque su correo coincide con `PANEL_OWNER_EMAIL`. No hay campo de rol que alguien pueda cambiarse. Si falta en la base de datos, se crea sola al arrancar.
- Todas las reglas se imponen en el servidor, no solo escondiendo botones.
- Sin contraseñas (`disableLocalStrategy`). Solo entran correos que Google da por verificados y que están en «Personas»; nadie se registra solo. Quien no esté ve: «Esta cuenta no tiene acceso. Pídelo al club».
- Los borradores no se ven sin entrar en el panel, tampoco por la API.
- Se hace con una **estrategia propia de Payload**: un inicio y un retorno de Google (con `state` y PKCE) que solo buscan personas y nunca las crean, y comprueban en cada petición que la persona sigue existiendo.
- Descartados: `payload-oauth2` 1.0.21, porque sin contraseñas desactiva las sesiones y, si se quita a alguien que tiene el panel abierto, intenta **volver a crear** su cuenta (`auth-strategy.ts`); y `payload-auth`, porque añade otro sistema completo de acceso.
- Si el club pierde su cuenta de Google, se cambia `PANEL_OWNER_EMAIL` en Vercel.

## Formulario «Hazte socia»

Pide lo mismo que el actual, con dos cambios: el correo de la niña pasa a ser opcional y «Localidad» y «Ciudad», que se repiten, quedan en una.

| Bloque | Campos |
|---|---|
| Socia | nombre y apellidos, fecha de nacimiento, correo (opcional), dirección, código postal, localidad |
| Padre, madre o tutor | nombre y apellidos, correo, teléfono |
| Cuota | IBAN |
| Autorizaciones | política de privacidad (obligatoria), actividades y desplazamientos (obligatoria), uso de imágenes (sí o no), recibir información (opcional) |

- **Uso de imágenes es una pregunta de sí o no**, sin respuesta marcada. Hoy es obligatorio aceptarlo para apuntarse, y un consentimiento que no se puede negar puede no ser válido. En la solicitud, un «no» se ve destacado. *La junta debe confirmarlo con quien les lleve la protección de datos.*
- Al enviarlo, la familia ve una confirmación y el club recibe un correo que solo dice «Hay una solicitud nueva», con el enlace al panel. **Ningún dato personal viaja por correo.** Si el correo falla, la solicitud queda guardada igual.
- El correo sale de la propia cuenta de Gmail del club con una contraseña de aplicación.
- **Solo la cuenta del Naira** ve las solicitudes. Desde fuera solo se pueden enviar, nunca leer.
- El IBAN se comprueba al enviarlo y se guarda cifrado, con una clave que no está en la base de datos. En la lista solo se ven las cuatro últimas cifras.
- La cuenta del Naira marca la solicitud como «Tramitada» y **se borra sola 30 días después**. Las no tramitadas se borran a los 6 meses, con aviso en el panel un mes antes. Los datos definitivos se llevan donde el club gestione a sus socias, no en la web.
- Las solicitudes no entran en la copia semanal, ni en versiones, ni en papelera, ni en los registros de errores.
- Se guarda la fecha y el texto exacto de las autorizaciones aceptadas.
- Protección contra envíos automáticos sin pedir a nadie que resuelva acertijos.
- La base de datos, las fotos y el servidor se alojan en la Unión Europea.
- Antes de abrirlo al público, la junta revisa la política de privacidad: correo de contacto que alguien lea, plazos de borrado y proveedores (Vercel, Neon y Google).

El formulario de contacto actual no se traslada: teléfono, correo y mapa.

## Traspaso

- **Noticias:** las 25 de 2025 y 2026, con sus fotos (238, unos 60 MB como mucho tras convertirlas), conservando fecha y dirección. Entran publicadas porque ya son públicas hoy. El resto queda en la copia local.
- **Páginas y actividades:** entran como borrador, para que la junta las revise antes de publicar.
- **Direcciones antiguas:** las páginas llevan a su equivalente, o a la portada mientras esté sin publicar. Las noticias traspasadas, a la nueva. Las demás, a la lista de noticias. Los archivos sueltos (`/wp-content/uploads/…`), al documento nuevo si existe y si no a la portada. Ningún enlace compartido por WhatsApp debe acabar en error.
- El script lee la copia local por ruta y se puede ejecutar dos veces sin duplicar. Ni la copia ni las fotos entran en el repositorio.

## Límites y riesgos

| Límite | Qué significa | Qué hacemos |
|---|---|---|
| Blob gratuito: 1 GB, 2.000 operaciones de escritura y 10 GB de descarga al mes. **Si se supera, Vercel corta el acceso 30 días** | La web se quedaría sin fotos | Conversión automática, espacio visible en el panel y otro almacén para las pruebas. Ver «Espacio» |
| Vercel Hobby es para uso «personal o no comercial» | Encaja con una asociación sin ánimo de lucro | No vender ni cobrar en la web |
| Neon gratuito se duerme a los 5 minutos | El panel tarda algo más la primera vez | La web pública se sirve ya generada y no espera a la base de datos |
| Neon gratuito solo permite volver 6 horas atrás | Un borrado serio podría no tener vuelta | Papelera, 20 versiones por ficha y una copia semanal automática de los textos y fichas en un almacén privado (se guardan las 8 últimas), con un script de recuperación probado. Las fotos no van en ella: una foto borrada desde el panel no se puede recuperar |

### Espacio

Medido el 30-12-2026 con las fotos reales del club:

| | Espacio |
|---|---|
| Una foto grande de móvil, ya convertida (media de 73) | 0,26 MB los dos tamaños |
| Traspaso previsto: 238 fotos | unos 60 MB |
| Un año como 2025: 152 fotos | unos 40 MB |
| Un año como 2022, el de más fotos: 557 | unos 150 MB |
| **Todas las imágenes de la web antigua: 3.068** (estimado con 360) | **unos 500 MB** |

Con 1 GB hay sitio para unos 6 años al ritmo del año con más fotos. Traspasar todo lo antiguo cabría, pero no de una vez: solo las fotos de noticias (2.223, a dos ficheros cada una) ya pasan de las 2.000 escrituras mensuales.

## Paso a clubnaira.es

**No se cambia el dominio hasta que** el diseño elegido esté montado, todas las páginas fijas estén publicadas y la junta haya dado el visto bueno a los textos legales (el aviso legal actual da un correo personal y la privacidad uno del dominio que quizá nadie lee). Este plan termina en una dirección de prueba de Vercel, no visible en buscadores.

Entonces, y con permiso expreso: se cambian solo los registros de la web en OVH. **No se tocan los de correo (MX y SPF).** La web antigua no se da de baja hasta que la nueva lleve un tiempo funcionando. El retorno de Google se da de alta para `localhost:3000`, la dirección de Vercel y el dominio final.

## Qué hay que probar

1. Un correo no autorizado, o no verificado, no entra.
2. Una persona normal no puede ver, crear, cambiar ni borrar «Personas» llamando directamente a la API.
3. Nadie, ni ella misma, puede borrar la cuenta del Naira ni cambiarle el correo.
4. Una persona quitada pierde el acceso con la sesión abierta.
5. Un borrador no es visible desde fuera.
6. Una solicitud enviada solo la puede leer la cuenta del Naira; el IBAN está cifrado en la base de datos y no aparece en correos, copias ni registros. El borrado automático funciona.
7. Una foto con ubicación sale sin ella; una HEIC (`sharp` no las lee de serie) y una de 12 MB se suben bien.
8. Borrar una foto la quita del almacén y no rompe la noticia.
9. Todas las direcciones antiguas llevan a una página que existe.
10. La copia semanal se puede recuperar en una base de datos vacía.
11. El recorrido completo de publicar funciona en un móvil, y al menos una vez en un iPhone real.

## Se deja a quien lo construya

Estructura de carpetas y nombres internos, editor de texto concreto, los detalles de cómo se reducen las fotos (en el navegador, antes de subirlas) y las librerías de prueba. Con estas condiciones: TypeScript, pnpm, Payload 3 estable (la 4 está en beta), pocas dependencias, base de datos de desarrollo separada de la real y cambios de base de datos con migraciones.

## Fuera, salvo que la junta lo pida

Boletín, comentarios, inscripción en actividades, pagos, calendario, idiomas, estadísticas, programar publicaciones y buscador.

## Falta por saber (no impide empezar)

Horario de 1.º–2.º ESO y Universitarias, correos de quienes publicarán, vigencia de los documentos de protección de menores, y quién tiene la cuenta de OVH.
