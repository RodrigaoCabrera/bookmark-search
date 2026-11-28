# bookmark-search: buscador local de guardados de Instagram

*   **Autor:** Rodrigo Cabrera
*   **Estado:** Proposed
*   **Fecha:** 2026-11-15

--------------------------------------------------------------------------------

## Overview

Una web app local, para una sola persona, que importa los posts guardados de Instagram a una base SQLite en la propia máquina y permite buscarlos por significado, no solo por palabra exacta. Un script (`npm run sync`) abre el navegador con tu sesión, recorre la página de guardados y almacena cada post con su texto, su autor, su miniatura y su URL. La app web muestra un buscador con filtros y una grilla de resultados que enlazan al post original. LinkedIn queda como segunda fuente para más adelante. El modelo de datos ya prevé una fuente por nombre.

## The Problem

Guardar un post en Instagram es fácil. Encontrarlo meses después no lo es: la sección de guardados es una grilla de miniaturas, sin buscador, ordenada por fecha de guardado. Con cientos o miles de posts, un recurso guardado (una librería, un tutorial, un ejemplo de dashboard) se pierde, y para encontrarlo hay que scrollear a ciegas o recordar quién lo publicó.

Dos cosas complican la búsqueda incluso con los datos a mano:

1. **La búsqueda es por idea, no por palabra.** Querés escribir "librería para crear un calendario" y encontrar un post que dice "React date picker component". Muchas veces la query está en español y el post en inglés, y comparten pocas o ninguna palabra. Una búsqueda por palabras clave no resuelve eso.
2. **El texto útil a veces no está en el caption.** Muchos posts de recursos tienen captions como "Guardalo 🔥 #webdev", y el nombre de la librería aparece solo en la imagen o en el audio del video.

**La solución propuesta:**

- Un sync que captura las respuestas JSON que la propia página de guardados ya pide y las guarda tal cual. No hace llamadas propias a la API interna.
- Una búsqueda híbrida que combina dos listas de resultados:
  - **Palabras clave (FTS5 de SQLite):** sirve para nombres exactos de librerías y autores.
  - **Embeddings locales con Ollama:** encuentran posts parecidos en significado, incluso entre idiomas.
- El texto de las imágenes (OCR) y la transcripción de videos quedan para una fase 2. El MVP aprovecha el texto alternativo que Instagram genera para las imágenes, si el JSON lo trae.

## Goals

*   **Encontrar un post guardado en menos tiempo.** Hoy la única forma es hacer scroll en la grilla de guardados de Instagram. Este objetivo se mide con dos cosas: la calidad de búsqueda (el post esperado aparece entre los primeros 10) y la latencia (los dos objetivos que siguen).
*   **Calidad de búsqueda medida antes de construir la UI.** Las queries de prueba se arman después del primer sync real e incluyen:
    *   queries en español sobre contenido en inglés;
    *   queries solo en inglés;
    *   queries de una palabra, como "dashboard".

    Cada query lleva los posts que se espera encontrar.
    *   Objetivo inicial: el post esperado aparece entre los primeros 10 resultados en al menos el 80% de las queries. Se puede ajustar después de la primera medición.
*   **Búsqueda mientras escribís.**
    *   Los resultados se actualizan en cada pausa de tecleo.
    *   Si el embedding de la query es lento (lo decide el paso 0), primero llegan los de palabra clave y los semánticos se suman después.
    *   Objetivo inicial, con 2.000 posts y el modelo cargado:
        *   menos de 1 s en el percentil 95 de punta a punta, que es lo que espera el usuario;
        *   menos de 300 ms en el percentil 95 para la parte sin embedding (FTS, vectores y fusión).
    *   La latencia del embedding en la CPU local se mide en el paso 0, y decide si la búsqueda usa una o dos velocidades.
*   **Importación completa y sin huecos.**
    *   La primera corrida (o varias, con `--limit`) importa todo el historial de guardados.
    *   Las corridas siguientes traen solo lo nuevo.
    *   Si un sync se corta a la mitad, la siguiente corrida termina con la misma cantidad de posts que una corrida limpia.
*   **Datos reprocesables sin volver a Instagram.**
    *   Se guarda la respuesta original de cada post, así un cambio en el adapter o en el modelo de embeddings se aplica sobre los datos locales.
*   **Borrado local persistente.**
    *   Un post borrado en la app no vuelve a aparecer en los syncs siguientes.
    *   En Instagram sigue guardado.
*   **Sin credenciales guardadas.**
    *   La app nunca pide ni guarda tu usuario o contraseña.
    *   El login se hace a mano en una ventana del navegador, y la sesión queda en un perfil local.

## Non-Goals

*   **Uso por más de una persona, acceso remoto o deploy.** La app corre solo en `127.0.0.1`.
*   **Transcripción de videos y OCR de imágenes.** Quedan para la fase 2.
*   **Tags.** Los tags manuales se descartan del todo. Los automáticos (con Jev sobre una lista fija de tags) quedan para la fase 2.
*   **LinkedIn.** El modelo lo prevé, pero no se implementa en el MVP. Los tipos `article` y `document` esperan hasta entonces.
*   **Detectar posts que sacaste de guardados en Instagram.** El sync solo agrega posts. Para quitar uno de la app, se borra a mano.
*   **Modificar algo en Instagram.** La app nunca guarda, quita ni toca nada en tu cuenta.
*   **Descargar videos o todas las imágenes de un carrusel.** Se guarda solo la miniatura o la primera imagen. Un recorrido completo del feed vuelve a traer URLs vigentes si la fase 2 las necesita.
*   **Esquivar la detección anti-bot de Instagram.** El sync usa tu sesión real y pausas de 2 a 5 segundos entre páginas. No usa técnicas de evasión. Automatizar Instagram va contra sus términos, y el autor acepta ese riesgo sobre su propia cuenta.

## Open Questions

*   **Forma del JSON de guardados:** ¿dónde vienen el shortcode, el caption, el autor, `taken_at`, la media y `accessibility_caption`? Se responde en el paso 0, con un HAR del tráfico real.
*   **Volver a guardar un post viejo:** ¿lo sube al primer lugar del feed? Si lo sube, pasan dos cosas. El sync lo saltea por conocido, así que conserva su orden viejo. Y si ese post es el watermark, la corrida se detiene en él antes de ver los guardados nuevos que quedaron debajo. En ese caso se cambia la regla de corte: parar al final de la página del watermark, solo si todos los ítems que vienen después de él en esa página ya son conocidos. Se prueba en el paso 0, sacando un post de guardados y guardándolo de nuevo.
*   **Modelo de embeddings:** ¿`bge-m3` está disponible en Ollama? ¿Qué latencia tiene en tu CPU? ¿Funciona bien con captions cortos y llenos de hashtags? Se responde en el paso 0.
*   **Tiempo de recorrer páginas ya conocidas:** depende de cuántos posts trae cada página. Se mide en el paso 0.

### Resultado del paso 0

Medido el 2026-11-21 con la cuenta real.

| Ítem | Valor | Fuente |
|---|---|---|
| Patrón de URL | `https://www.instagram.com/api/v1/feed/saved/posts/`, y las páginas siguientes con `?max_id=<cursor>` | captura con ventana: 128 páginas |
| Formato del cuerpo | JSON puro, `application/json; charset=utf-8`, sin prefijo | captura |
| Primera página | llega como request propia (sin `max_id`) y el listener la captura. **No** viene dentro del HTML. | captura |
| Items por página | 21 | captura |
| Señal de fin | `more_available` (booleano) + `next_max_id` en el objeto raíz | captura |
| Rutas de los campos | `items[].media.code` (shortcode), `.caption.text` (puede faltar), `.user.username`, `.user.full_name`, `.taken_at` (epoch en segundos), `.media_type` (1 imagen, 2 video, 8 carrusel), `.product_type` (`clips`, `feed`, `carousel_container`, `igtv`, `ad`), `.image_versions2.candidates[]` (`width`, `height`, `url`), `.carousel_media[].accessibility_caption`, `.accessibility_caption` | captura |
| Texto alternativo | 624 de 632 carruseles lo traen en sus imágenes; en el nivel del post, solo 30 de 2.687 | captura |
| Captions | 129 vacíos y 258 de menos de 30 caracteres (sobre 2.687) | captura |
| Posts sin `user` | 13 de 2.687, todos `product_type: 'ad'` | captura |
| Colecciones | cada item trae `saved_collection_ids`. La pertenencia viene en el feed; los nombres no | captura |
| Cantidad de guardados | más de 2.687. La captura se detuvo después de 4 scrolls sin respuestas nuevas, pero la última respuesta decía `more_available: true` | captura |
| Sin ventana | funciona con `headless: true` y `channel: 'chromium'`: 4 páginas, incluida la primera | captura sin ventana, 3 scrolls |
| Re-guardado | **pendiente**: requiere que el autor saque un post de guardados y lo vuelva a guardar | — |
| Modelo | `bge-m3`: 1024 dimensiones, vectores ya normalizados | spike de embeddings |
| Latencia | carga en frío 1,9 s; con el modelo cargado, p50 71 ms y p95 82 ms (20 queries); lote de 32 captions reales con texto alternativo ≈ 10,5 s (2.687 posts en 887 s) | spike de embeddings |
| Precalentamiento | si se aborta la request durante la carga en frío, Ollama **cancela** la carga, y la llamada siguiente vuelve a tardar 1,9 s. `embed([''])` responde 200 | spike de embeddings |
| Calidad | queries específicas, como "herramientas OSINT", "componentes de UI para React" o "convertir una web en una API": 10 de 10 resultados relevantes, con coseno de 0,57 a 0,71. Queries vagas: "dashboard" da 2 o 3 relevantes en el top 10, con coseno ≈ 0,49–0,54. "Librería para crear un calendario" mezcla librerías de código con librerías de libros, con coseno ≈ 0,50–0,56, y un post de React con "calendarios" aparece en otra query pero no en esta | spike de calidad, 2.687 posts |

**Decisiones que salen de esto:**

*   **`SEARCH_MODE = 'single'`:** el p95 de 82 ms queda muy debajo del umbral de 200 ms.
*   **`HEADLESS = true` y `BROWSER_CHANNEL = 'chromium'`.**
*   **`MIN_COSINE`:** arranca en 0,52 y se ajusta con `npm run eval`. Es una hipótesis: en la muestra, lo relevante dio 0,57 o más y el ruido quedó cerca de 0,50.
*   **FTS5 se mantiene** (no se adopta la Alternativa H). Las queries vagas fallan solo con embeddings, y la palabra exacta ("calendario") aparece en posts que la parte semántica no rankea arriba.
*   **Posts sin `user`:** el adapter usa `author.handle = 'desconocido'` en lugar de lanzar `AdaptError`. Así esos 13 anuncios no cuentan como fallo en cada corrida.
*   **Embeddings del primer sync:** el sync completo tarda unos 15 minutos con 2.700 posts. Por eso conviene correr `embedPending` al final del sync, como ya dice el diseño, y no por página.
*   **Tope de la grilla web (medido en el paso 2, 2026-11-21):** la grilla pide exactamente 128 páginas (2.687 posts) y deja de pedir, con `more_available: true`, sin requests fallidas ni errores de JS; End y scroll arriba/abajo no la destraban. Una request con el último cursor devolvió la página 129 (21 posts, `more_available: true`). Que el tope sea de 128 páginas del cliente es a validar (visto dos veces, sin aislar). **Decisión del autor: sync híbrido** (ver ítem 22b): captura pasiva mientras la grilla pida, y cuando se traba con `more_available: true`, la corrida pide cada página siguiente desde la misma página con `fetch` y los headers de la última request de la grilla. Reabre la Alternativa A solo para la cola del historial; si Instagram cambia esos headers, esa parte termina con error y no se pierde nada.
*   **La parada temprana confirma la regla de fin del feed:** con la regla vieja de "N scrolls sin respuesta", el historial se habría marcado completo con posts faltantes. La causa de la parada queda a validar (límite de Instagram, la grilla o el tiempo de espera). En el sync, un timeout termina la corrida con error y la siguiente sigue desde donde quedó.

**Fixtures:** los cuerpos de las respuestas capturadas están en el scratchpad de la sesión, sin cookies. Al hacer el scaffold, de ahí se recortan `image.json`, `carousel.json`, `reel.json`, `page.json` y `last-page.json`. `last-page.json` todavía no se capturó, porque la captura no llegó al final: se arma recortando una página y poniendo `more_available: false`. El HAR, que tenía cookies, ya se borró.

### Resultado del spike de LinkedIn

Medido el 2026-11-23 con la cuenta real: una captura con ventana (4 páginas, con "Mostrar más resultados" a mano) y un recorrido sin ventana hasta el final.

| Ítem | Valor | Fuente |
|---|---|---|
| Página de guardados | `https://www.linkedin.com/my-items/saved-posts/` (no necesita usuario) | captura |
| Patrón de URL | `/voyager/api/graphql?variables=(start:N,paginationToken:T,query:(flagshipSearchIntent:SEARCH_MY_ITEMS_SAVED_POSTS))&queryId=voyagerSearchDashClusters.<hash>`. La primera página no trae `paginationToken` | captura |
| Formato del cuerpo | JSON normalizado (`application/vnd.linkedin.normalized+json+2.1`): `data.data.searchDashClustersByAll` con `elements[].items[].item['*entityResult']`, que referencian objetos de `included` por `entityUrn`. El orden de guardado es el de `elements`, no el de `included` | captura |
| Primera página | llega como request propia al cargar la página, no dentro del HTML | captura |
| Items por página | hasta 10; varias páginas traen 7 a 9 | recorrido |
| Señal de fin | la página siguiente a la última trae `elements: []`, `paginationToken: ""` y `paging.total: 0` | recorrido: 118 páginas |
| Cantidad de guardados | 1.126, sin repetidos, de 2022-10 a 2026-11 | recorrido |
| Tipos | 1.124 `urn:li:activity` (posts) y 2 `urn:li:article` (enlaces guardados, sin autor) | recorrido |
| Rutas de los campos | `trackingUrn` (id), `title.text` (nombre del autor), `summary.text` (texto completo del post), `entityEmbeddedObject.showPlayButton` (video), `.image.attributes[].detailData.vectorImage` (`rootUrl` + `artifacts[].fileIdentifyingUrlPathSegment`, `width`), `.title.text` y `.primarySubtitle.text` (título y dominio de la vista previa de un link) | captura |
| Fecha | no viene fecha absoluta, solo "1 semana". Los 41 bits altos del id de la actividad son el epoch en ms: coincidió con la etiqueta relativa de los 40 posts revisados | captura |
| Errores parciales | todas las páginas traen `errors` de GraphQL sobre un campo de metadata; se ignoran | recorrido |
| Error del servidor | en un sync, en `start:160`, llegó HTTP 200 con `metadata.blockedQueryError` ("¡Es culpa nuestra!") y sin token. En el recorrido del spike (pausas de 1,5 a 3 s) no pasó | sync |
| Adapter | las 1.126 se adaptan sin fallos: 480 videos, 527 imágenes, 119 de solo texto; 3 sin texto ni vista previa | adapter contra el recorrido |

**Decisiones que salen de esto:**

*   **`paging: 'scroll'` en LinkedIn, igual que Instagram:** la página de guardados es de scroll infinito; sin ventana, cada scroll con la rueda hizo que la página pidiera las 10 siguientes (4 de 4). La página pide `start:0` dos veces al cargar; la segunda cuenta como posts conocidos. Si la grilla deja de pedir, se usa el mismo respaldo híbrido de Instagram, con `csrf-token` entre los headers copiados (solo en memoria).
*   **`TransientFeedError`:** con `blockedQueryError`, el sync pide esa misma página por su cuenta a los 10, 30 y 60 s, y desde ahí sigue pidiendo las páginas él mismo, como en el respaldo híbrido. Si los tres reintentos fallan, termina con error.
*   **Ids:** las actividades usan el número; los enlaces guardados, `article-<número>`, para que no choquen. La URL es `https://www.linkedin.com/feed/update/<urn>/`.
*   **Autor:** LinkedIn no trae el nombre de usuario de la persona (solo un id de perfil opaco), así que `handle` es el nombre visible. En los enlaces guardados es el dominio.
*   **Tipos `article` y `document`:** no se agregan. Los posts con vista previa de un link quedan como `image` y el título y el dominio van a `altText`, así se pueden buscar. Ningún post del recorrido se distinguió como documento o carrusel.

## Critical User Journeys (CUJs)

### CUJ 1: Primer sync

*   **Given**: el repo instalado, Ollama corriendo con el modelo bajado y ninguna sesión guardada en `data/.session/`.
*   **When**: corrés `npm run sync -- instagram --login`, iniciás sesión a mano en la ventana que se abre y después corrés `npm run sync -- instagram --limit 30`.
*   **Then**:
    *   Quedan 30 posts en la base, cada uno con texto, autor, URL y miniatura en `data/media/`, y con su embedding.
    *   La consola imprime una línea de resumen con nuevos, salteados, fallos y embeddings pendientes.
    *   No quedó guardada ninguna credencial, solo la sesión del navegador.

### CUJ 2: Encontrar un recurso olvidado

*   **Given**: varios cientos de posts importados, entre ellos uno en inglés sobre un componente de calendario para React.
*   **When**: abrís la app y escribís "librería para crear un calendario".
*   **Then**:
    *   Los resultados aparecen mientras escribís. Con dos velocidades (`SEARCH_MODE = 'two-speed'`), primero llegan los de palabra clave y después se suman los semánticos. Con una sola, llegan todos juntos.
    *   El post del calendario aparece entre los primeros 10.
    *   Cada card muestra la miniatura, el autor, un extracto del texto y una etiqueta que dice si el resultado vino por palabra clave o por significado.
    *   Al hacer clic se abre el post original en Instagram.

### CUJ 3: Sync después de guardar posts nuevos

*   **Given**: el historial ya importado y 12 posts nuevos guardados en Instagram desde el último sync.
*   **When**: corrés `npm run sync -- instagram`.
*   **Then**:
    *   Entran los 12 posts nuevos.
    *   El recorrido para al llegar al watermark de la última corrida completa.
    *   Los posts nuevos quedan primeros en el orden de guardado.

### CUJ 4: Sync interrumpido

*   **Given**: un sync en curso que guardó parte de los posts nuevos.
*   **When**: el proceso se corta (Ctrl+C, se cierra el navegador o se cae la red) y después lo volvés a correr.
*   **Then**:
    *   La segunda corrida importa los posts que faltaban.
    *   El total coincide con el de una corrida sin cortes.
    *   No hay duplicados.

### CUJ 5: Borrar un post de la app

*   **Given**: un post importado que ya no te interesa.
*   **When**: lo borrás desde la UI y después corrés un sync.
*   **Then**:
    *   El post desaparece de los resultados y su miniatura se borra de `data/media/`.
    *   El sync no lo vuelve a importar.
    *   En Instagram sigue guardado.

### CUJ 6: Ollama no disponible

*   **Given**: Ollama apagado.
*   **When**: corrés un sync y después buscás.
*   **Then**:
    *   El sync guarda los posts sin embedding y avisa en el resumen cuántos quedaron pendientes.
    *   La búsqueda funciona solo por palabra clave y la UI avisa que la búsqueda semántica no está disponible.
    *   Cuando Ollama vuelve, `npm run embed` completa los embeddings que faltan.

## Technical Plan (Architecture)

### Componentes

Cuatro entradas de Node comparten un solo archivo SQLite (`data/app.db`):

1. **`npm run sync`** (`scripts/sync.ts`). Abre Chromium con Playwright, captura los guardados, los guarda y calcula los embeddings. Se corre a mano.
2. **`npm run embed`** (`scripts/embed.ts`). Completa los embeddings que faltan o que son de otro modelo.
3. **`npm run readapt`** (`scripts/readapt.ts`). Vuelve a correr el adapter sobre `raw_json` cuando cambia `ADAPTER_VERSION`, sin abrir el navegador.
4. **Servidor Astro** (`output: 'server'`, `@astrojs/node` en modo `standalone`, escuchando en `127.0.0.1`). Sirve la UI, la API de búsqueda, el borrado y las miniaturas.

Los tres CLI escriben en la base. El servidor solo escribe al borrar.

Ollama corre aparte como servicio local (`http://127.0.0.1:11434`). Lo usan los dos procesos: el sync para los embeddings de los posts y el servidor para el de cada query.

**Identidad de un post.** `externalId` es el shortcode del post (`DdMr42mADae`, de `/p/<code>/` o `/reel/<code>/`). Es estable, aparece en la URL pública y es el único dato que comparte con la exportación oficial de Instagram, que queda para una fase posterior (ver Future Improvements).

**La exportación oficial no forma parte del MVP.** Lo que se midió en ella (2026-11-15) sirve para la fase posterior:

- `saved_posts.html`: 1.163 posts del último año, con URL, caption, autor y fecha.
- `saved_collections.html`: 12 colecciones con 316 posts. No hay ID de colección y dos colecciones se llaman igual.

La verificación de que el primer backfill no dejó huecos se hace **una vez**, con un script descartable en el scratchpad. El script compara los shortcodes de `data/export/saved_posts.html` con los de la base.

```mermaid
flowchart LR
  subgraph Sync["npm run sync (CLI)"]
    PW["Playwright<br/>perfil data/.session"] -->|"page.on('response')<br/>JSON de guardados"| CL["instagram/client.ts<br/>extrae items"]
    CL --> AD["instagram/adapter.ts<br/>item → PostDraft"]
    AD --> RUN["sync/browser.ts + sync/run.ts<br/>fase async: adapt + miniatura<br/>fase sync: orden, insert, watermark"]
    RUN -->|"context.request"| MEDIA[("data/media/")]
    RUN --> EMB1["embeddings/ollama.ts"]
  end
  subgraph CLIs["npm run embed / readapt"]
    EMBCLI["scripts/embed.ts"] --> EMB1
    READ["scripts/readapt.ts<br/>raw_json → adapt"] --> REPO1
  end
  subgraph Server["Servidor Astro (127.0.0.1)"]
    MW["middleware.ts<br/>chequeo de Host + warm()"] --> UI
    MW --> API
    UI["index.astro + componentes"] -->|"fetch con debounce"| API["api/search.ts"]
    API --> HY["search/hybrid.ts<br/>FTS + vectores + RRF"]
    HY --> VI["search/vector-index.ts<br/>matriz en memoria"]
    HY --> EMB2["embeddings/ollama.ts"]
    DEL["api/posts/[id].ts<br/>DELETE"] --> REPO2
    MED["media/[...path].ts"] --> MEDIA
  end
  RUN --> REPO1["PostRepository"] --> DB[("data/app.db<br/>WAL")]
  HY --> REPO2["PostRepository"] --> DB
  VI --> REPO2
  EMB1 & EMB2 --> OLL["Ollama<br/>modelo fijo"]
```

Patrones:

- **Adapter:** `instagram/adapter.ts` convierte un item crudo en un `PostDraft`.
- **Strategy:** la interfaz `Source` define `name`, `extractItems(json)` y `adapt(item): PostDraft`, más las constantes de navegación. La fuente dice qué URL abrir y qué respuestas escuchar, y `sync/browser.ts` hace el recorrido. Ver Alternativa J para el costo con LinkedIn.
- **Registry:** un objeto literal `{ instagram }`.
- **Repository:** `PostRepository` es el único lugar con SQL.
- **Singleton:** `src/db/client.ts` exporta la conexión.

### Modelo de datos

`src/domain/post.ts` define los tipos del dominio. Las firmas exactas están en el ítem 11 del plan detallado.

- **`PostDraft`:** lo que devuelve el adapter. Tiene `source`, `externalId` (el shortcode), `url`, `author { handle, name? }`, `text` (el caption), `altText` (los `accessibility_caption` unidos), `mediaType`, `thumbnailUrl`, `publishedAt` y `raw`. No tiene nada que dependa de la corrida.
- **`Post`:** `PostDraft` más los campos de la corrida y del estado local: `id` (`source:externalId`), `thumbnailPath`, `savedOrder`, `importedAt`, `deletedAt` y `adapterVersion`.
- **`SourceName`:** `'instagram' | 'linkedin'`, con LinkedIn sin implementar.
- **`MediaType`:** `'image' | 'video' | 'carousel' | 'text'`.
- **`Filters`** y **`SearchResultDto`:** los contratos de la API (ver Búsqueda).

Tablas (SQLite, `journal_mode = WAL`):

**`posts`** (índice en `saved_order`; índices en `author_handle` y `media_type` para los filtros):

| Columna | Tipo (Drizzle) | Null | Notas |
|---|---|---|---|
| `id` | `text` PK | no | `source:external_id`. Es la única clave. |
| `source` | `text` | no | `SourceName`. |
| `external_id` | `text` | no | El shortcode. |
| `url` | `text` | no | |
| `author_handle` | `text` | no | |
| `author_name` | `text` | sí | |
| `text` | `text` | no | El caption; `''` si viene vacío. |
| `alt_text` | `text` | no | `''` si no viene. |
| `media_type` | `text` | no | `MediaType`. |
| `thumbnail_url` | `text` | sí | La última URL vista; se usa para reintentar. |
| `thumbnail_path` | `text` | sí | Relativa a `MEDIA_DIR`. |
| `published_at` | `integer({ mode: 'timestamp_ms' })` | sí | |
| `saved_order` | `integer` | no | Ver Sync. |
| `imported_at` | `integer({ mode: 'timestamp_ms' })` | no | |
| `deleted_at` | `integer({ mode: 'timestamp_ms' })` | sí | Borrado lógico. |
| `raw_json` | `text` | no | El item tal como llegó. |
| `adapter_version` | `integer` | no | `readapt` procesa solo los posts con una versión menor que `ADAPTER_VERSION`. |
| `embedding` | `blob({ mode: 'buffer' })` | sí | `Float32` normalizado. |
| `embedding_model` | `text` | sí | |

**`posts_fts`:** `post_id UNINDEXED`, `text`, `alt_text`, `author` (`author_handle + ' ' + author_name`). Es una FTS5 común, sin contenido externo, con `tokenize='unicode61 remove_diacritics 2'`. Solo escribe ahí `PostRepository`, en la misma transacción que `posts`. Los posts borrados se sacan de esta tabla.

**`sync_state`:** una fila por fuente.

| Columna | Tipo (Drizzle) | Null |
|---|---|---|
| `source` | `text` PK | no |
| `watermark_external_id` | `text` | sí |
| `backfill_complete` | `integer({ mode: 'boolean' })` | no (default `false`) |
| `last_run_at` | `integer({ mode: 'timestamp_ms' })` | sí |
| `last_status` | `text` (`'ok' \| 'limit' \| 'error'`) | sí |
| `last_error` | `text` | sí |

No hay foreign keys: no hay tablas relacionadas en el MVP. El schema de las tablas comunes vive en Drizzle (`src/db/schema.ts`). `posts_fts` va en una migración custom de SQL (`drizzle-kit generate --custom --name=fts`), porque Drizzle no declara tablas virtuales. Las migraciones se aplican con `migrate()` al abrir la conexión. No se usa `drizzle-kit push`.

### Sync: un recorrido desde arriba con watermark

**Términos.**

- **Watermark:** el `externalId` del primer post visto en la última corrida que terminó en el watermark anterior o en el fin del feed. Marca hasta dónde ya se recorrió el feed sin huecos.
- **Backfill:** importar el historial, desde los posts más viejos del feed hasta el primer post ya conocido.

**Pasos de cada corrida de `npm run sync -- instagram [--limit N] [--login] [--full]`:**

1. **Abrir el navegador.** `scripts/sync.ts` abre Chromium con `chromium.launchPersistentContext(SESSION_DIR, { headless, channel: BROWSER_CHANNEL })` y lo cierra en un `finally`.
   - Con `--login`, la ventana es visible: el CLI espera a que inicies sesión y termina sin importar nada.
   - Sin `--login`, `headless` toma el valor de `HEADLESS`, que fija el paso 0.
2. **Registrar el listener y abrir la página de guardados.** El listener `page.on('response')` se registra **antes** de `page.goto`, para no perder la primera respuesta. La URL exacta sale del paso 0. Si la página redirige a login o a una verificación (`challenge`), el CLI sale con el código 2 y el mensaje "sesión vencida, corré `--login`".
3. **Capturar.** El listener filtra las respuestas por el patrón de URL que confirme el paso 0. Cada respuesta se lee con `response.text()` y se limpia según el formato que mida el paso 0 (por ejemplo, un prefijo `for (;;);`). Después se parsea, y `source.extractItems(json)` devuelve `{ items, hasMore }`. Si falta la lista de items o la señal de fin, `extractItems` **lanza `FeedError`**. Nunca devuelve `hasMore: false` por omisión.
4. **Procesar cada página en dos fases: primero escribir, después descargar.** Los items se procesan en orden, del más nuevo al más viejo.
   - **Fase sync, en una sola transacción de `better-sqlite3` por página.** `processItems` hace lo siguiente para cada item:
     - Obtiene el id con `source.externalIdOf(item)`. Si no puede, cuenta un fallo del adapter y sigue con el siguiente.
     - Si ese id es el watermark, `backfill_complete` es verdadero y no se pasó `--full`, la corrida **termina bien**.
     - Si el post ya es conocido (existe, incluidos los borrados), se saltea.
     - Si no es conocido, `adapt(item)` devuelve el borrador. Si falta un campo obligatorio, lanza `AdaptError`; ese item cuenta como fallo y la corrida sigue. Si el borrador está bien, se calcula `saved_order` (ver abajo) y el post se inserta en `posts` y en `posts_fts` con `thumbnail_path = NULL`.
     - Si los posts nuevos llegan a `--limit`, la corrida **termina cortada por el límite**.
     - Al terminar, devuelve las miniaturas pendientes: las de los posts recién insertados y las de los conocidos **no borrados** que todavía no tienen una.
   - **Fase async, fuera de la transacción.** Descarga las miniaturas pendientes con `context.request`, que comparte las cookies de la sesión, usando la URL que trae esta respuesta. Cada una queda en `data/media/instagram_<externalId>.<ext>` y se guarda con `setThumbnail`. Si una descarga falla, ese post queda sin miniatura.
   - **Por qué este orden.**
     - La transacción no contiene nada asincrónico: better-sqlite3 rechaza una función de transacción que devuelve una promesa.
     - Solo se descargan miniaturas de posts que de verdad se insertaron.
     - Si la corrida se corta entre las dos fases, el post queda sin miniatura. La siguiente corrida la descarga, porque el watermark no avanzó y ese post aparece como un conocido sin miniatura.
5. **Pasar a la página siguiente o detectar el fin del feed.**
   - Si la respuesta trae `hasMore === false`, es el **fin del feed**.
   - Si no, hay una pausa al azar de 2 a 5 segundos, un scroll hasta abajo y una espera de la siguiente respuesta de hasta `RESPONSE_WAIT_MS`.
   - Si no llega ninguna respuesta en ese tiempo, o si `extractItems` lanza `FeedError`, la corrida **termina con error**. Puede ser un corte de red, un rate limit, una sesión vencida o un cambio en el JSON. Un error nunca marca el fin del feed.
   - Excepción: si el paso 0 no encuentra ninguna señal explícita de fin, se usan `END_OF_FEED_RETRIES` scrolls sin respuesta como fin del feed, y ese riesgo queda aceptado en Riesgos y Mitigaciones.
6. **Cerrar la corrida.**
   - Si se llegó al fin del feed, `backfill_complete` pasa a verdadero.
   - El watermark avanza al primer `externalId` visto en la corrida solo si la corrida terminó en el watermark o en el fin del feed. Si se cortó por el límite o por un error, no avanza.
   - Se actualiza `sync_state` con la fecha, el estado y el error.
7. **Embeddings y resumen.** Se llama a `embedPending()` (ver Embeddings) y se imprime una línea: nuevos, salteados, fallos del adapter, miniaturas fallidas y embeddings pendientes.

**`--full` (recuperación).**

- **Qué hace:** ignora el watermark durante una corrida. Recorre el feed completo, saltea los conocidos, importa los que falten y reintenta las miniaturas de los conocidos no borrados. Si llega al fin del feed, cierra igual que un backfill.
- **Qué recupera:**
  - un post que quedó debajo del watermark;
  - un post que había fallado en el adapter, después de corregir el adapter;
  - miniaturas viejas que faltan.
- **Si termina con error:** el estado queda como estaba.

**Garantía de completitud.**

- **Cuándo para el recorrido:** solo en tres casos: al llegar al límite, al llegar al fin del feed (con la señal explícita) o al llegar al watermark con el historial completo.
- **Qué pasa con cada post:** todo post que pasa por el recorrido se importa, ya era conocido o se cuenta como **fallo del adapter** en el resumen.
- **Cuándo avanza el watermark:** solo cuando la corrida vio todo lo que hay entre la parte de arriba del feed y el watermark anterior.
- **Excepción:** los fallos del adapter no frenan el watermark, porque un fallo permanente lo trabaría para siempre. Quedan informados y se recuperan con `--full` después de corregir el adapter.

Antes de completar el historial no hay watermark. Por eso cada corrida pasa por los posts conocidos, los saltea y sigue hacia los más viejos. Un backfill hecho con `--limit` repetido vuelve a recorrer todo lo conocido en cada corrida. Para el historial completo, conviene una sola corrida sin `--limit`.

**`saved_order`.** Es un entero, ordenado de mayor a menor, y sale solo de la posición en el recorrido. El feed de guardados ya viene ordenado por fecha de guardado, así que el orden de la app copia el del feed.

La corrida lleva `prevSavedOrder`, que arranca en `null`:

- **Ítem conocido:** `prevSavedOrder` pasa a ser el valor que devuelve `repo.savedOrderOf`.
- **Ítem nuevo:** recibe `prevSavedOrder === null ? runStartMs : prevSavedOrder − 1`, y `prevSavedOrder` pasa a ese valor. `runStartMs` es la hora de inicio de la corrida en milisegundos.
- **Ítem que falla en el adapter:** no cambia `prevSavedOrder`.

**Por qué funciona en todos los casos:**

- **Guardados nuevos:** quedan arriba, porque `runStartMs` es posterior a cualquier corrida anterior.
- **Una cabeza cortada:** los nuevos que faltaban quedan debajo del último que se importó y arriba de los viejos.
- **Un backfill, con o sin `--limit`:** los posts más viejos quedan debajo del último conocido.

**Límite conocido:**

- **Valor repetido:** un post que se importa entre dos conocidos con valores consecutivos (por ejemplo, un fallo del adapter recuperado con `--full`) recibe el mismo valor que el conocido de abajo. El empate se resuelve por `imported_at` descendente y los dos quedan juntos.
- **Re-guardado:** si el paso 0 muestra que volver a guardar un post lo sube al tope, ese post conserva su orden viejo.
- **Sin fecha visible:** la app no muestra la fecha en que se guardó cada post.

### Embeddings

- **Un solo modelo, fijo.** El nombre está en la constante `EMBED_MODEL` de `src/config.ts`; el candidato es `bge-m3`, a confirmar en el paso 0. Se usa el endpoint `/api/embed`, que acepta un array de textos y trunca las entradas largas.
- **Qué texto se embebe.** `embeddingText(post)` arma un solo texto con el handle, el nombre del autor, el caption y el texto alternativo.
- **Vectores normalizados.** `/api/embed` ya los devuelve normalizados. Igual se vuelven a normalizar (norma L2 = 1) al guardarlos, así comparar dos vectores es un producto punto. Se guardan como BLOB `Float32`, junto con `embedding_model`.
- **`embedPending()`.** Es idempotente:
  - Toma los posts no borrados con `embedding IS NULL OR embedding_model != MODELO_ACTUAL`.
  - Los manda en lotes de 32.
  - Si Ollama no responde, corta y deja la cuenta de pendientes.
  - Lo llaman el final del sync y `npm run embed`.
- **El sync nunca falla por un embedding.** El post se guarda igual.

### Búsqueda

**Endpoint.** `GET /api/search` recibe:

- `q`: el texto buscado;
- `mode`: `fast` o `full`. Solo existe si el paso 0 elige dos velocidades. Con una sola, todas las búsquedas son `full` y el parámetro no se implementa;
- los filtros `source`, `author` (handle) y `type`;
- `offset`: solo se usa con `q` vacío, para paginar la navegación.

No recibe `limit`. Con `q` devuelve hasta 30 resultados (`RESULT_LIMIT`); con `q` vacío, páginas de 60 (`BROWSE_PAGE`).

**Contratos** (en `src/domain/post.ts`):

```ts
type Filters = { source?: SourceName; author?: string; type?: MediaType };
type SearchResultDto = {
  id: string; url: string; authorHandle: string; authorName: string | null;
  mediaType: MediaType; thumbnailPath: string | null;
  excerpt: string;               // texto crudo; con \u0002/\u0003 si hubo match por palabra clave
  origin?: 'keyword' | 'semantic' | 'both'; // absent when browsing (empty q)
};
type SearchResponse =
  | { ok: true; data: { results: SearchResultDto[]; semanticAvailable?: boolean; hasMore?: boolean } }
  | { ok: false; error: string };
```

`hasMore` solo viene en la navegación (con `q` vacío). Indica si hay otra página de 60.

**Con `q` vacío.** Se listan los posts no borrados que cumplan los filtros, por `saved_order` descendente y después `imported_at` descendente, de a 60 por página. Es el modo para navegar.

**Parte por palabra clave (`fast` y `full`).** `search/query.ts` limpia la query:

1. Parte por espacios.
2. Saca unos 30 stopwords en español e inglés.
3. Pone cada palabra entre comillas, duplicando las comillas internas.
4. Agrega `*` a la última palabra para que funcione mientras escribís.
5. Une todo con `OR`.

Si después de la limpieza no queda nada, esta parte no corre. Después hace un MATCH sobre `posts_fts` con los filtros, ordenado por `rank` (`bm25`, cuanto menor, mejor), y toma los primeros 50. El extracto sale de `snippet(posts_fts, -1, char(2), char(3), '…', 12)`. Los marcadores `\u0002` y `\u0003` no son HTML. FTS5 **no escapa** el texto: devuelve el caption tal cual, con los marcadores insertados.

**Parte semántica (solo `full`).**

1. Se calcula el embedding de la query, con un timeout de `OLLAMA_TIMEOUT_MS` (2 s). No hay caché de queries: una persona rara vez repite la misma búsqueda. Se agrega solo si `npm run eval` muestra que hace falta.
2. Se hace el producto punto contra la matriz en memoria, restringida por los filtros.
3. Se descartan los resultados con coseno por debajo de `MIN_COSINE`, una constante de config que se ajusta con las queries de prueba.
4. Se toman los primeros 50.

Si Ollama no responde dentro del timeout, esta parte se saltea y `semanticAvailable` vuelve en `false`. Lo mismo pasa con la primera búsqueda después de que Ollama descargó el modelo, porque cargarlo tarda más de 2 s. Ese caso se acepta: la búsqueda siguiente ya lo tiene cargado. En modo `fast`, `semanticAvailable` no se envía, y la UI solo reacciona al valor que trae una respuesta `full`.

**Combinar las dos listas.** Se usa Reciprocal Rank Fusion: cada post suma `1/(60 + posición)` por cada lista donde aparece, y se devuelven los primeros 30. Si un post vino solo por la parte semántica, el extracto son los primeros 150 caracteres del texto.

**Matriz en memoria** (`search/vector-index.ts`).

- **Qué guarda:** un `Float32Array` con todos los vectores del modelo actual de los posts no borrados, más un array paralelo de metadatos (id, fuente, autor y tipo) para filtrar.
- **Cuándo se recarga:** cuando cambia `PRAGMA data_version`, es decir cuando el proceso de sync escribe algo. También se invalida a mano después de un borrado hecho desde el propio servidor: `data_version` no cambia con las escrituras de la misma conexión.
- **Copia de los BLOBs:** cada BLOB se copia antes de leerlo como `Float32Array`, por el alineamiento en memoria.
- **Filtros en dos lugares.** Decisión del autor: se mantiene la matriz en memoria en lugar de leer los vectores por query. Los filtros quedan en SQL (para FTS y la navegación) y en JS (para la matriz). Para que no se separen con el tiempo:
  - Las dos versiones salen de `src/search/filters.ts`, que define una sola vez qué campo de `Post` corresponde a cada filtro. De ahí se generan el `WHERE` de SQL y el predicado de JS.
  - Un test de paridad corre los mismos filtros sobre un fixture de posts por los dos caminos y exige el mismo conjunto de IDs.
- **Límite conocido:** compara contra todos los vectores, lo que alcanza hasta unos 50.000 posts (unos 200 MB de matriz, estimado). Si se pasa de eso, el reemplazo es `sqlite-vec`.

**Cliente (UI).**

La cantidad de requests por búsqueda se decide con la medición del paso 0 y queda en `SEARCH_MODE`.

- **Una velocidad (`SEARCH_MODE = 'single'`):** si el embedding de una query con el modelo cargado tarda **200 ms o menos** en el percentil 95. El input dispara una sola búsqueda `full` después de 250 ms sin teclear, o al apretar Enter.
- **Dos velocidades (`SEARCH_MODE = 'two-speed'`):** si tarda más. El input dispara `mode=fast` después de 150 ms sin teclear y `mode=full` después de 600 ms o al apretar Enter. Los resultados de `full` reemplazan a los de `fast`.
- **En los dos casos:** cada request nueva cancela la anterior con `AbortController`, y el servidor pasa esa misma señal a la llamada a Ollama.

**Modelo cargado.**

- **`keep_alive`:** cada llamada a `/api/embed`, del servidor y del sync, manda `keep_alive: KEEP_ALIVE` (`'1h'`). Ollama aplica ese valor por request; si solo lo mandara el precalentamiento, la búsqueda siguiente lo volvería a 5 minutos.
- **Precalentamiento:** el servidor lo hace con la primera request que recibe, desde `src/middleware.ts`, una sola vez y sin esperar el resultado. `@astrojs/node` en modo standalone no tiene un evento de arranque.
- **RAM:** mientras está cargado, el modelo ocupa unos 1,2 GB con `bge-m3`. Con `'1h'`, el sync también lo deja cargado una hora.

### Borrado

`DELETE /api/posts/:id` valida el id con `^instagram:[A-Za-z0-9_-]{5,40}$` y llama a `PostRepository.softDelete(id)`, que devuelve `{ found, thumbnailPath }`. Responde 204 si lo borró, 404 si el post no existe o ya estaba borrado, y 400 si el id es inválido. En una sola transacción:

- marca `deleted_at` en `posts`;
- borra la fila de `posts_fts`.

Fuera de la transacción:

- borra el archivo de la miniatura;
- invalida la matriz en memoria.

El sync trata al post como conocido y no lo vuelve a importar.

### Miniaturas

`GET /media/[...path]` usa `resolveMediaPath(MEDIA_DIR, pedido)` de `src/media.ts`:

1. decodifica la ruta;
2. la resuelve con `path.resolve(MEDIA_DIR, pedido)`;
3. calcula `rel = path.relative(MEDIA_DIR, resuelta)`;
4. la rechaza (404) si `rel` empieza con `..` o si es absoluta.

No se usa `startsWith`, porque dejaría pasar `data/media2`. Si la ruta es válida, devuelve el archivo con su content-type (`jpg`, `webp` o `png`) y `Cache-Control: public, max-age=31536000, immutable`. El nombre del archivo no cambia, así que el navegador lo guarda en caché durante un año.

### Seguridad del servidor local

Escuchar en `127.0.0.1` no alcanza: una página maliciosa puede hacer que su propio dominio resuelva a `127.0.0.1` (DNS rebinding) y leer `/api/search` o llamar a `DELETE`. `src/middleware.ts` responde 403 a cualquier request cuyo header `Host` no sea `127.0.0.1:<puerto>` o `localhost:<puerto>`. Tiene su propio test. El chequeo de origen que trae Astro no cubre este caso, porque con DNS rebinding el origen del atacante coincide con el host (a validar en la doc de Astro).

### Paso 0: exploración (antes del scaffold)

Son tres pruebas con un tope de medio día en total. Ninguna escribe código de producción.

1. **Tráfico de Instagram.**
   - **Cómo:** un script descartable en el scratchpad con `launchPersistentContext` + `recordHar`. Se loguea, abre los guardados y hace scroll hasta el final del feed, para capturar también la señal de fin de la última página.
   - **Qué se anota:**
     - el patrón de URL de la respuesta;
     - el content-type y el formato del cuerpo (JSON puro, prefijo `for (;;);` o varios JSON por línea);
     - dónde vienen la lista de items, el shortcode, el caption, el autor, `taken_at`, la miniatura y `accessibility_caption`;
     - **la señal explícita de fin del feed** (por ejemplo `more_available: false`) y cómo se ve en la última página. De esto depende la regla de fin del sync;
     - **si la primera página llega como respuesta capturable** con el listener registrado antes de `goto`, o si viene dentro del HTML inicial. En ese caso hay que diseñar su extracción antes del paso 2;
     - si funciona sin ventana, con `headless: true` y con `channel: 'chromium'`. De ahí salen `HEADLESS` y `BROWSER_CHANNEL`;
     - **si volver a guardar un post lo sube al tope del feed.** Se prueba sacando un post viejo de guardados y guardándolo de nuevo.
   - **Cómo se graba el HAR:** el script espera un Enter por stdin y cierra el contexto desde el código, porque Playwright escribe el HAR recién al cerrar. Después de extraer los fixtures, **se borra**, porque contiene las cookies de la sesión.
   - **Qué queda:** 3 fixtures recortados (imagen, carrusel, reel) en `tests/fixtures/instagram/`, sin cookies ni headers.
2. **Modelo.**
   - `ollama pull bge-m3`.
   - Medir la latencia de una query con el modelo frío y ya cargado: 20 queries cortas y el percentil 95 con el modelo cargado. Si da **200 ms o menos**, `SEARCH_MODE = 'single'`; si no, `'two-speed'`.
   - Confirmar la dimensión del vector.
   - Probar las dos queries de ejemplo contra unos 50 captions reales del HAR.
3. **Base de datos.** Verificar que `better-sqlite3` se instala con tu versión de Node en Windows y que la migración custom con FTS5 corre con `migrate()`.

Si el modelo no da resultados útiles, se prueban `granite-embedding:278m` o `snowflake-arctic-embed2`, antes de seguir.

## Alternatives Considered

### Alternativa A: llamadas propias al endpoint interno de guardados

*   **Pros**:
    *   Control total de la paginación: se puede retomar desde un cursor.
    *   Sin scroll ni esperas del navegador.
*   **Contras**:
    *   El sync manda requests que el cliente de Instagram no haría por su cuenta.
    *   Hay que copiar headers internos (`x-ig-app-id`, CSRF) que pueden cambiar.
*   **Motivo del descarte**: Rechazado por el autor. Se reemplaza por la captura pasiva de las respuestas que la página ya pide. Así el tráfico es el mismo que el de un uso normal.

### Alternativa B: scraping del DOM con Scrapling

*   **Pros**:
    *   Librería mantenida, con sesiones persistentes y modo navegador.
*   **Contras**:
    *   Es Python (≥3.10), lo que suma un segundo runtime a un proyecto TypeScript.
    *   Por debajo usa el Chromium de Playwright.
    *   Su diferencial es evadir la detección anti-bot, y eso no resuelve nada acá porque la sesión es real.
    *   El DOM de la grilla de guardados probablemente no muestra el caption, así que habría que abrir cada post (a validar).
*   **Motivo del descarte**: Rechazado por el autor. Agrega un runtime sin resolver ninguna restricción del proyecto, y la situación frente a los términos de Instagram es la misma.

### Alternativa C: reverse-api-engineer para descubrir los endpoints

*   **Pros**:
    *   Graba el HAR y genera un cliente tipado de forma automática.
*   **Contras**:
    *   Es Python (≥3.11).
    *   Un LLM (Claude por defecto) lee el HAR. Un HAR de una sesión logueada incluye los headers de las requests, cookies de sesión incluidas. El README no dice si las borra (a validar).
    *   El cliente que genera hace llamadas propias, que es la Alternativa A.
*   **Motivo del descarte**: Rechazado por el autor. La parte útil, grabar el HAR, ya está en el paso 0 con `recordHar` de Playwright.

### Alternativa D: cursor guardado para retomar el historial

*   **Pros**:
    *   Las corridas de backfill no vuelven a recorrer páginas conocidas.
*   **Contras**:
    *   Con captura pasiva no se puede usar. El cursor lo maneja el JS de la página, que siempre arranca desde arriba. Usarlo obligaría a reescribir requests (`page.route`) o a volver a la Alternativa A.
    *   No se sabe si un cursor de Instagram sigue sirviendo días después.
*   **Motivo del descarte**: Rechazado en la revisión del brainstorm por incompatible con la captura pasiva. Se reemplaza por un recorrido único desde arriba. El costo es volver a recorrer páginas conocidas mientras el historial no está completo.

### Alternativa E: parar después de K posts conocidos seguidos

*   **Pros**:
    *   No necesita guardar estado de la corrida.
*   **Contras**:
    *   Si una corrida que se cortó importó más de K posts nuevos, la siguiente encuentra K conocidos seguidos y para. Los posts que quedaron entre esos y los viejos no se importan nunca.
*   **Motivo del descarte**: Rechazado en la revisión del brainstorm. El watermark cubre ese caso.

### Alternativa F: freellmapi para los embeddings

*   **Pros**:
    *   Gratis, con muchos proveedores.
    *   No usa la CPU local.
    *   Tiene `/v1/embeddings` y `/v1/audio/transcriptions`.
*   **Contras**:
    *   Reparte las requests entre proveedores según el cupo disponible. Si cambia el modelo de embeddings entre requests, los vectores dejan de ser comparables y la búsqueda devuelve resultados sin sentido, sin ningún error que lo avise. A validar si se puede fijar el modelo.
    *   Los textos salen de la máquina.
    *   No tiene SLA y el propio repo se define como "Personal experimentation only".
*   **Motivo del descarte**: Rechazado por el autor para los embeddings. Puede servir en la fase 2 para transcripción, donde cambiar de modelo no rompe nada.

### Alternativa G: solo FTS5, sin embeddings

*   **Pros**:
    *   Sin Ollama, sin vectores y sin modelo que mantener cargado.
*   **Contras**:
    *   FTS5 compara palabras.
    *   El tokenizer `unicode61` no reduce palabras a su raíz, no conoce sinónimos y no traduce.
    *   "librería para crear un calendario" no encuentra un post que dice "React date picker".
*   **Motivo del descarte**: Rechazado por el autor. No cubre el caso principal, que son las queries por idea y entre idiomas.

### Alternativa H: solo embeddings, sin FTS5

*   **Pros**:
    *   Saca la tabla `posts_fts`, la limpieza de la query, los stopwords y la combinación RRF.
*   **Contras**:
    *   Peor para nombres exactos de librerías y handles de autores.
    *   La búsqueda mientras escribís depende de la latencia del embedding en CPU.
    *   Si Ollama no corre, no hay búsqueda.
*   **Motivo del descarte**: Rechazado por el autor por ahora. Se revisa con las queries de prueba: si ninguna depende de FTS, se puede sacar.

### Alternativa I: triggers para sincronizar `posts_fts`

*   **Pros**:
    *   El índice se actualiza aunque alguien escriba en `posts` por fuera del repositorio.
*   **Contras**:
    *   La variante con contenido externo necesita un rowid entero estable y triggers de borrado con los valores viejos exactos.
    *   `INSERT OR REPLACE` no dispara el trigger de borrado si `recursive_triggers` no está activo.
    *   Es un segundo mecanismo para proteger un caso que no existe: `PostRepository` ya es el único que escribe.
*   **Motivo del descarte**: Rechazado por el autor: el repositorio ya es el único que escribe, así que los triggers no protegen nada. El repositorio escribe las dos tablas en la misma transacción.

### Alternativa J: `fetchSaved` como generador asíncrono dentro de la fuente

*   **Pros**:
    *   Cada fuente encapsula su forma de paginar, y LinkedIn no tocaría `run.ts`.
*   **Contras**:
    *   Cada fuente reimplementa el scroll y la detección del fin del feed.
    *   Para testear hace falta un navegador o un mock de `page`, en vez de fixtures JSON.
*   **Motivo del descarte**: Rechazado por el autor (2026-11-15). Si LinkedIn pagina de otra forma, la lógica pasa a la fuente en ese momento.

### Alternativa K: guardar todas las imágenes de cada carrusel (tabla `media`)

*   **Pros**:
    *   Deja las imágenes listas para OCR en la fase 2.
*   **Contras**:
    *   Ocupa más disco (100 a 300 KB por imagen, a validar).
    *   Agrega una tabla y descargas que el MVP no usa.
*   **Motivo del descarte**: Rechazado por el autor. El MVP solo necesita encontrar el post y su URL. Para OCR, un recorrido completo del feed vuelve a traer URLs vigentes del CDN, y `raw_json` guarda la estructura.

### Alternativa L: tags manuales

*   **Pros**:
    *   Control total sobre los tags.
*   **Contras**:
    *   Hay que clasificar cada post a mano, que es el trabajo que el proyecto busca evitar.
*   **Motivo del descarte**: con más de mil guardados, clasificarlos a mano no es viable. Los tags automáticos quedan para la fase 2. Se piensan hacer con Jev, un modelo de clasificación de TypeSafe AI que responde preguntas de sí o no con una probabilidad, sobre una lista fija de tags.

### Alternativa M: la exportación hace la importación inicial y Playwright completa

*   **Pros**:
    *   El historial (1.163 posts del último año, medido) entra en minutos con caption, autor, fecha y colecciones, sin scrollear.
    *   La búsqueda se puede medir antes de escribir el sync.
*   **Contras**:
    *   Dos adapters para la misma red, con campos distintos.
    *   Completar las miniaturas y el `accessibility_caption` de los posts viejos igual exige recorrer el feed entero una vez.
    *   Si cambia la estructura del HTML de la exportación, se rompe el parser de la importación principal.
*   **Motivo del descarte**: dos importadores para la misma red duplican el mantenimiento, y aun así hay que recorrer el feed para las miniaturas. Se elige un solo camino de importación, el de Playwright. La exportación pasa a una fase posterior, solo para las colecciones (ver Future Improvements). También se descartó usarla para el orden: depende de que la fecha sea la de guardado y de la zona horaria, y el orden del feed ya alcanza.

### Alternativa N: solo la exportación, sin Playwright

*   **Pros**:
    *   Cero automatización sobre Instagram.
    *   Desaparecen el riesgo frente a los términos, la sesión guardada y el watermark.
*   **Contras**:
    *   Sin miniaturas.
    *   Sin `accessibility_caption`, así que los posts con caption vacío o de puro hashtag no se encuentran.
    *   Los guardados nuevos llegan solo cuando se pide una exportación a mano.
*   **Motivo del descarte**: sin miniaturas las cards quedan solo con texto. Sin `accessibility_caption`, los posts con caption vacío o de puro hashtag no se encuentran, y ese es el caso del CUJ 2. Además, los guardados nuevos solo llegan cuando se pide una exportación a mano.

--------------------------------------------------------------------------------

## Risks & Mitigations

| Riesgo | Señal de detección | Respuesta |
|---|---|---|
| Instagram cambia el patrón de URL o la forma del JSON | `extractItems` no encuentra items o falta `hasMore`, y la corrida termina con error. También puede subir mucho la tasa de `AdaptError` en el resumen. | Volver a capturar un HAR, ajustar `client.ts` y `adapter.ts`, subir `ADAPTER_VERSION`, y correr `npm run readapt` y después `--full`. |
| Sesión vencida o verificación (challenge), al empezar o a mitad de corrida | Redirección a login o challenge (código 2), o un timeout esperando respuestas (código 1). | `npm run sync -- instagram --login`. Un error no toca el watermark ni `backfill_complete`. |
| Bloqueo o restricción de la cuenta | Challenge recurrente o respuestas de error. | El autor acepta este riesgo (ver Non-Goals). El único freno es la pausa de 2 a 5 s entre páginas. No hay evasión. |
| Falso fin del feed | Si se usa la señal explícita, no puede pasar. Si el paso 0 no encontró ninguna señal y se usan los reintentos, no hay forma de detectarlo. | `--full`. Con los reintentos como regla, el riesgo se acepta de forma explícita. |
| Sacar de guardados el post del watermark | La corrida llega al fin del feed sin encontrar el watermark. | Se acepta: cuesta un recorrido completo una sola vez y después el watermark se renueva solo. |
| Miniaturas que faltan en posts viejos | `thumbnail_path` en `NULL`; la UI muestra un placeholder. | `--full` reintenta con URLs del CDN vigentes. |
| Ollama caído o sin el modelo | `semanticAvailable: false`, y embeddings pendientes en el resumen del sync. | Ver CUJ 6: la búsqueda sigue por palabra clave, y después se corre `npm run embed`. |
| Crecimiento del disco | — | Se acepta. `raw_json` (unos KB por post) y las miniaturas (decenas de KB) dan unos cientos de MB con algunos miles de posts. |
| Más de unos 50.000 posts | La latencia de `searchMs` en `npm run eval`. | Pasar a `sqlite-vec` (ver Future Improvements). |

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Seguridad y privacidad.**
    *   El servidor escucha solo en `127.0.0.1`.
    *   `media/[...path].ts` rechaza cualquier ruta fuera de `data/media` (path traversal). Los tests cubren `../app.db`, `..%2F`, una ruta absoluta y `data/media2`.
    *   `src/middleware.ts` rechaza los requests con un `Host` ajeno (DNS rebinding).
    *   El extracto del snippet se renderiza sin `innerHTML` (XSS por captions de terceros).
    *   `data/.session/` tiene cookies de sesión vivas:
        *   está en `.gitignore`;
        *   nunca se loguea;
        *   no tiene que estar en una carpeta que se sincronice con la nube.
    *   Los fixtures del paso 0 se guardan sin headers ni cookies, solo el cuerpo JSON recortado.
    *   La app nunca pide ni guarda credenciales.
    *   No se manda ningún dato a servicios externos: Ollama es local.
*   **Rendimiento.**
    *   Objetivos de latencia: los de la sección Goals.
    *   El embedding de la query se mide en el paso 0.
    *   Mientras el modelo está cargado, Ollama ocupa unos 1,2 GB de RAM.
    *   La matriz de vectores ocupa unos 8 MB con 2.000 posts de 1024 dimensiones.
*   **Migraciones y vuelta atrás.**
    *   Las migraciones solo van hacia adelante.
    *   El respaldo es copiar `data/app.db` (con el servidor y el sync detenidos) y `data/media/`.
    *   Si cambia el modelo de embeddings, alcanza con cambiar la constante y correr `npm run embed`. Los vectores viejos se ignoran hasta que se reemplazan.

--------------------------------------------------------------------------------

## Additional Resources

*   Exportación oficial de Instagram del 2026-11-15 (`saved_posts.html` y `saved_collections.html`): fuente de las mediciones de la exportación. Contiene datos personales y no entra al repo.
*   [Documentación de SQLite FTS5](https://sqlite.org/fts5.html): sintaxis de MATCH, `bm25`, `snippet` y tokenizers.
*   [Ollama, API de embeddings](https://github.com/ollama/ollama/blob/main/docs/api.md): `/api/embed` y `keep_alive`.
*   [Playwright, `launchPersistentContext` y `recordHar`](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context).
*   [OpenRouter, cookbook de clasificación con Jev](https://openrouter.ai/docs/cookbook/evaluate-and-optimize/jev-classification.md): para la fase 2.

## Future Improvements

*   **Fase 2, texto de las imágenes:**
    *   OCR o un modelo de visión sobre todas las imágenes del carrusel.
    *   Hace falta un recorrido completo para tener URLs vigentes.
*   **Fase 2, transcripción de reels:**
    *   Whisper local, o freellmapi con `/v1/audio/transcriptions`.
    *   El audio se descarga temporalmente y se borra después.
*   **Fase 2, tags automáticos:**
    *   Jev, con una lista fija de tags escritos como preguntas de sí o no.
    *   Los tags aparecen como filtros.
*   **LinkedIn como segunda fuente:**
    *   Suma los tipos `article` y `document`.
    *   Si pagina con un botón en lugar de scroll, la paginación pasa a la fuente.
*   **`sqlite-vec`:** si se pasa de unos 50.000 posts.
*   **Colecciones desde la exportación oficial:**
    *   Un parser de `saved_collections.html` (con `node-html-parser`) y `npm run import-export`.
    *   Las tablas `collections` y `post_collections`, con la clave en `(source, external_id)`.
    *   Un filtro por colección.
    *   A tener en cuenta: no hay ID de colección, hay nombres repetidos y las etiquetas del HTML están en inglés.
    *   La misma exportación sirve como lista de control de huecos con `--gaps`.
*   **Respuestas generadas (convertirlo en RAG):**
    *   Hoy la app es la parte de recuperación (*retrieval*) de una RAG: devuelve posts, no una respuesta redactada.
    *   Agregar un modelo generativo local en Ollama que reciba los primeros 10 resultados de `search()` (autor, caption y texto alternativo) y responda preguntas como "¿qué librerías de calendario para React guardé?" con un resumen que cite cada post por su link.
    *   Se reutiliza todo lo existente: `hybrid.ts` como retriever y `embed()` sin cambios. Lo nuevo es un endpoint aparte (por ejemplo `/api/ask`), para que la búsqueda siga respondiendo en ~90 ms.
    *   A medir antes de decidir: la latencia y la RAM de un modelo generativo en esta máquina, que se suman a los ~1,2 GB de `bge-m3`. La calidad de la recuperación ya está medida con `npm run eval`.
*   **Captura pasiva de miniaturas:** tomar las imágenes que ya carga la grilla con `page.on('response')`, y dejar `context.request` solo para las que no se cargaron.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

El orden de trabajo es el del brief: paso 0 (exploración), 1 (scaffold, schema y repository), 2 (sync), 3 (búsqueda) y 4 (UI). Cada archivo indica en qué paso se crea.

Las versiones de las dependencias se fijan exactas en `package.json` al hacer el scaffold, con la última estable de ese momento. Node medido en la máquina del autor: v24.15.0.

### Target Files to Create/Modify

**Archivos generados por herramientas, que se commitean pero no se escriben a mano:**

- `package-lock.json`, que genera `npm install`;
- `src/db/migrations/meta/_journal.json` y `src/db/migrations/meta/*_snapshot.json`, que genera `drizzle-kit generate`;
- `.astro/`, que genera Astro y no se commitea.

**Este mismo documento** se edita al terminar el paso 0, en "Resultado del paso 0", y al terminar el paso 1, con las versiones instaladas.

### Paso 0: exploración (sin código de producción)

#### 1. `<scratchpad>/spike-capture.ts` (fuera del repo, descartable)

*   **Tipo / Alcance**: script de exploración.
*   **Cambios propuestos**:
    *   `launchPersistentContext('data/.session', { headless: false, recordHar: { path, content: 'embed' } })`.
    *   Login manual, abrir guardados y scroll hasta el final del feed.
    *   El resultado se anota en la sección "Resultado del paso 0" de este documento, con todo lo que pide el Plan Técnico (Paso 0).
    *   El HAR no entra al repo, porque tiene cookies.

#### 2. `tests/fixtures/instagram/{image,carousel,reel}.json` (crear)

*   **Tipo / Alcance**: fixtures de test.
*   **Cambios propuestos**: un item real de cada tipo, sacado del cuerpo de las respuestas del HAR, más una respuesta completa de una página intermedia (`page.json`) y otra de la última página (`last-page.json`) para probar `extractItems`. Sin headers ni cookies. Los textos se pueden recortar.

#### 3. `<scratchpad>/spike-embed.ts` (fuera del repo, descartable)

*   **Tipo / Alcance**: script de exploración.
*   **Cambios propuestos**:
    *   **Latencia:** después de `ollama pull bge-m3`, medir el tiempo de carga en frío y el percentil 95 de 20 queries cortas con el modelo cargado.
    *   **Precalentamiento:** confirmar que, después de `embed(['warm'])` con timeout largo, la primera búsqueda responde en menos de `OLLAMA_TIMEOUT_MS`.
    *   Confirmar la dimensión del vector.
    *   **Calidad:** ordenar por similitud 50 captions del HAR contra "librería para crear un calendario" y "dashboard". El umbral de éxito es que el post esperado de cada query quede entre los primeros 10.
    *   El resultado se anota en este documento y fija `EMBED_MODEL`, `SEARCH_MODE` (200 ms o menos da `'single'`) y un `MIN_COSINE` inicial.

### Paso 1: scaffold, schema y repository

#### 4. `package.json` (crear)

*   **Tipo / Alcance**: configuración del proyecto.
*   **Cambios propuestos**:
    *   `"type": "module"` y `engines.node: ">=24"`.
    *   Scripts:
        *   `dev`: `astro dev`;
        *   `build`: `astro build`;
        *   `start`: `node dist/server/entry.mjs`;
        *   `sync`: `tsx scripts/sync.ts`;
        *   `embed`: `tsx scripts/embed.ts`;
        *   `readapt`: `tsx scripts/readapt.ts`;
        *   `eval`: `tsx scripts/eval.ts`;
        *   `test`: `vitest run`;
        *   `test:coverage`: `vitest run --coverage`;
        *   `typecheck`: `astro check && tsc --noEmit`;
        *   `db:generate`: `drizzle-kit generate`.
    *   Dependencias: `astro`, `@astrojs/node`, `better-sqlite3`, `drizzle-orm` y `playwright`. Para Ollama no se usa ningún paquete: alcanza con el `fetch` nativo de Node.
    *   Dependencias de desarrollo: `typescript`, `@astrojs/check`, `drizzle-kit`, `tsx`, `vitest`, `@vitest/coverage-v8`, `happy-dom` (para el test de `renderExcerpt`), `@types/better-sqlite3`, `@types/node`.
    *   **Instaladas en el paso 1 (2026-11-21):** `astro` 7.4.13, `@astrojs/node` 11.1.14, `better-sqlite3` 13.2.0, `drizzle-orm` 0.45.4, `playwright` 1.65.1; desarrollo: `typescript` 6.0.3, `@astrojs/check` 0.9.12, `drizzle-kit` 0.31.11, `tsx` 4.23.15, `vitest` 5.1.1, `@vitest/coverage-v8` 5.1.1, `happy-dom` 21.0.4, `@types/better-sqlite3` 9.6.0, `@types/node` 24.19.2.
        *   `typescript` queda en 6.x y no en la 7.0.2: `@astrojs/check` 0.9.12 pide `^5.0.0 || ^6.0.0`.
        *   `npm audit` informa 4 vulnerabilidades moderadas, todas de un `esbuild` viejo que trae `drizzle-kit` (GHSA-67mh-4wv8-2f99, sobre el servidor de desarrollo de esbuild). Es una dependencia de desarrollo que el proyecto no usa como servidor; el arreglo que propone npm baja `drizzle-kit` a 0.18.1, así que no se aplica.

#### 5. `tsconfig.json` (crear)

*   **Tipo / Alcance**: configuración de TypeScript.
*   **Cambios propuestos**: extiende `astro/tsconfigs/strictest`, que ya trae `noUncheckedIndexedAccess` y `verbatimModuleSyntax`. `include` cubre `.astro/types.d.ts`, `src`, `scripts` y `tests`. Los imports son relativos, sin alias de paths, para que `scripts/` corra con `tsx` fuera de Astro.

#### 6. `astro.config.mjs` (crear)

*   **Tipo / Alcance**: configuración de Astro.
*   **Cambios propuestos**:
    *   `output: 'server'`, `adapter: node({ mode: 'standalone' })` y `server: { host: '127.0.0.1', port: 4321 }`.
    *   No se configura `vite.ssr.external`: Vite ya deja las dependencias de `node_modules` fuera del bundle SSR. El checkpoint del paso 4 (`npm run build` + `npm start`) lo verifica.

#### 7. `drizzle.config.ts` (crear)

*   **Tipo / Alcance**: configuración de Drizzle Kit.
*   **Cambios propuestos**: `dialect: 'sqlite'`, `schema: './src/db/schema.ts'`, `out: './src/db/migrations'`. No se configura `push`.

#### 8. `vitest.config.ts` (crear)

*   **Tipo / Alcance**: configuración de tests.
*   **Cambios propuestos**:
    *   Cobertura v8 sobre `src/domain`, `src/sources`, `src/sync`, `src/search`, `src/db`, `src/embeddings`, `src/media.ts`, `src/middleware.ts` y `src/scripts/excerpt.ts`, con umbral del 80% en líneas y ramas.
    *   Se excluyen `src/sync/browser.ts` y `src/sync/thumbnail.ts`, porque necesitan Chromium real. Se verifican a mano con los CUJ 1, 3 y 4.
    *   El entorno del DOM no se configura acá. `tests/excerpt.test.ts` empieza con el comentario `// @vitest-environment happy-dom`, porque `environmentMatchGlobs` ya no existe en Vitest 4.
    *   `src/pages` y `src/components` quedan fuera: se verifican a mano con los CUJ.

#### 9. `.gitignore` (crear)

*   **Tipo / Alcance**: configuración de git.
*   **Cambios propuestos**: `node_modules/`, `dist/`, `.astro/`, `data/` y `coverage/`.

#### 10. `src/config.ts` (crear)

*   **Tipo / Alcance**: módulo de TypeScript.
*   **Cambios propuestos**:
    *   Constantes únicas del proyecto:
        *   rutas:
            *   `DATA_DIR = join(ROOT, 'data')`;
            *   `DB_PATH = join(DATA_DIR, 'app.db')`;
            *   `MEDIA_DIR = join(DATA_DIR, 'media')`;
            *   `SESSION_DIR = join(DATA_DIR, '.session')`;
            *   `LOCK_PATH = join(DATA_DIR, '.sync.lock')`;
        *   Ollama:
            *   `OLLAMA_HOST = 'http://127.0.0.1:11434'`, `EMBED_MODEL`, `EMBED_BATCH = 32` y `KEEP_ALIVE = '1h'`;
            *   `OLLAMA_TIMEOUT_MS = 2000`, para las búsquedas;
            *   `OLLAMA_BATCH_TIMEOUT_MS = 60000`, para los lotes del sync y para `warm()`;
        *   readapt: `READAPT_BATCH = 500`;
        *   búsqueda en el cliente: `SEARCH_MODE` (`'single'` o `'two-speed'`, según el paso 0). **El cliente no importa este archivo**, porque usa `process` y `node:path`. `index.astro` le pasa `SEARCH_MODE` y `BROWSE_PAGE` como atributos `data-*` (ver ítem 37);
        *   búsqueda: `MIN_COSINE`, `FTS_TOP_N = 50`, `VECTOR_TOP_N = 50`, `RRF_K = 60`, `RESULT_LIMIT = 30`, `BROWSE_PAGE = 60`;
        *   sync: `PAGE_PAUSE_MS = [2000, 5000]`, `RESPONSE_WAIT_MS = 15000` y `END_OF_FEED_RETRIES = 3` (solo si el paso 0 no encuentra una señal de fin);
        *   navegador: `HEADLESS` y `BROWSER_CHANNEL`, con los valores que fije el paso 0.
    *   `ROOT = process.cwd()`. Todos los comandos se corren con `npm` desde la raíz del repo, y `npm start` también. No se usa `import.meta.url`, porque después de `astro build` apunta a `dist/server/chunks/`.
    *   `MIGRATIONS_DIR = join(ROOT, 'src/db/migrations')`. `migrate()` lee los `.sql` del disco en tiempo de ejecución, así que no se empaquetan.
    *   `PORT = 4321` y `ALLOWED_HOSTS = ['127.0.0.1:4321', 'localhost:4321']`.

#### 11. `src/domain/post.ts` (crear)

*   **Tipo / Alcance**: tipos de dominio.
*   **Cambios propuestos**:
    *   `SourceName = 'instagram' | 'linkedin'`.
    *   `MediaType = 'image' | 'video' | 'carousel' | 'text'`. `article` y `document` se agregan con LinkedIn.
    *   `Filters`, `SearchResultDto` y `SearchResponse`, tal como están en la sección Búsqueda del Plan Técnico.
    *   `PostDraft` y `Post` (`externalId` es el shortcode):

        ```ts
        type PostDraft = {
          source: SourceName; externalId: string; url: string;
          author: { handle: string; name?: string };
          text: string; altText: string; mediaType: MediaType;
          thumbnailUrl: string | null; publishedAt: Date | null; raw: unknown;
        };
        type Post = PostDraft & {
          id: string; thumbnailPath: string | null; savedOrder: number;
          importedAt: Date; deletedAt: Date | null; adapterVersion: number;
        };
        ```

    *   `toPostId(source, externalId)`.

#### 12. `src/sources/source.ts` (crear)

*   **Tipo / Alcance**: interfaz Strategy.
*   **Cambios propuestos**:
    *   La interfaz:

        ```ts
        interface Source {
          name: SourceName;
          /** The saved-posts page needs the account username, which the sync CLI provides. */
          savedUrl(username: string): string;
          isSavedResponse(url: string, contentType: string): boolean;
          isLoginRedirect(url: string): boolean;
          /** Throws FeedError if the item list or the end-of-feed signal is missing. */
          extractItems(json: unknown): { items: unknown[]; hasMore: boolean };
          /** Throws AdaptError if the item has no id. */
          externalIdOf(item: unknown): string;
          /** Throws AdaptError (with externalId) if a required field is missing. */
          adapt(item: unknown): PostDraft;
          adapterVersion: number;
        }
        ```

    *   `class AdaptError extends Error { externalId?: string }`, `class FeedError extends Error {}` y `class SessionError extends Error {}`.

#### 13. `src/sources/instagram/client.ts` (crear)

*   **Tipo / Alcance**: implementación de Instagram, parte de navegación.
*   **Cambios propuestos**:
    *   `savedUrl(username)` (`https://www.instagram.com/<username>/saved/all-posts/`: la URL lleva el usuario, así que es una función y el sync recibe el usuario en el paso 2), `isSavedResponse`, `isLoginRedirect` (`/accounts/login`, `/challenge`), `extractItems` y `externalIdOf` (lee `item.code`), con los valores exactos que salgan del paso 0.
    *   `extractItems` lanza `FeedError` si falta la lista de items o la señal de fin. **Nunca** devuelve `hasMore: false` porque falte el campo.
    *   No hace llamadas de red propias.

#### 14. `src/sources/instagram/adapter.ts` (crear)

*   **Tipo / Alcance**: Adapter.
*   **Cambios propuestos**:
    *   `adapt(item): PostDraft` lee los campos de las rutas confirmadas en el paso 0.
    *   `altText` es la unión de los `accessibility_caption` de la media, si vienen.
    *   `mediaType` sale del tipo de media del item.
    *   `thumbnailUrl` es la imagen más chica que mida al menos 320 px de ancho. Si ninguna llega a 320 px, se usa la más grande. Si no hay ninguna imagen, es `null`.
    *   Quita los caracteres de control (`[\u0000-\u0008\u000B\u000C\u000E-\u001F]`) de `text`, `altText` y del autor. Así un caption no puede traer los centinelas `\u0002` y `\u0003` del snippet.
    *   `externalId` es el shortcode (`code`).
    *   `url` es `https://www.instagram.com/reel/<code>/` para los reels y `https://www.instagram.com/p/<code>/` para el resto.
    *   Valida `code` y `media_type` (1, 2 u 8): si falta alguno, lanza `AdaptError`. Si falta `user`, como pasa en algunos anuncios guardados, usa `author.handle = 'desconocido'`.
    *   `ADAPTER_VERSION = 1`.

#### 14b. `src/sources/instagram/index.ts` (crear)

*   **Tipo / Alcance**: arma la fuente.
*   **Cambios propuestos**: `export const instagram: Source = { name: 'instagram', ...client, adapt, adapterVersion: ADAPTER_VERSION }`.

#### 15. `src/sources/registry.ts` (crear)

*   **Tipo / Alcance**: Registry.
*   **Cambios propuestos**: `export const sources = { instagram } satisfies Record<string, Source>` y `getSource(name: string): Source`, que lanza un error con la lista de fuentes válidas si el nombre no existe.

#### 16. `src/db/schema.ts` (crear)

*   **Tipo / Alcance**: schema de Drizzle.
*   **Cambios propuestos**:
    *   Tablas `posts` y `sync_state`, con las columnas de la tabla del Plan Técnico.
    *   `embedding` es `blob({ mode: 'buffer' })`.
    *   `deleted_at`, `published_at` e `imported_at` son enteros (epoch en ms).

#### 17. `src/db/migrations/0000_*.sql` (generado) y `src/db/migrations/0001_fts.sql` (custom)

*   **Tipo / Alcance**: migraciones.
*   **Cambios propuestos**:
    *   La `0000` la genera `drizzle-kit generate`.
    *   La `0001` se crea con `npm run db:generate -- --custom --name=fts` y contiene `CREATE VIRTUAL TABLE posts_fts USING fts5(post_id UNINDEXED, text, alt_text, author, tokenize='unicode61 remove_diacritics 2')`.

#### 18. `src/db/client.ts` (crear)

*   **Tipo / Alcance**: Singleton de la conexión.
*   **Cambios propuestos**:
    *   Crea `DATA_DIR` y `MEDIA_DIR` si no existen.
    *   Abre `better-sqlite3` en `DB_PATH` y aplica `journal_mode = WAL` y `foreign_keys = ON`.
    *   Corre `migrate(db, { migrationsFolder: MIGRATIONS_DIR })`.
    *   Exporta `getDb()`, que abre la conexión de forma perezosa la primera vez que se la llama. Importar el módulo no crea `data/` ni abre la base, así que los tests no tocan `data/app.db`.
    *   Guarda la instancia en `globalThis`, para que la recarga en caliente (HMR) de `astro dev` no abra conexiones de más.
    *   `createDb(path)` permite usar `':memory:'` en los tests.

#### 19. `src/db/post-repository.ts` (crear)

*   **Tipo / Alcance**: Repository, el único lugar con SQL.
*   **Cambios propuestos**: `createPostRepository(db)` devuelve un objeto con los métodos de abajo.
    *   **Todos los métodos son sincrónicos.** Usan `.get()`, `.all()` y `.run()` de Drizzle (o `db.get`, `db.all` y `db.run` con `sql`), sin `async` y sin `await`. `transaction(fn)` es `db.transaction(() => fn())` y devuelve lo que devuelve `fn`. Es lo que permite llamarlos desde `processItems` dentro de una transacción de better-sqlite3.
    *   **Consultas del sync:**
        *   `savedOrderOf(source, externalId)`: devuelve el `saved_order` del post (incluidos los borrados), o `null` si no existe. Un post es "conocido" si el resultado no es `null`;
        *   `needsThumbnail(source, externalId)`: devuelve verdadero solo si el post existe, no está borrado (`deleted_at IS NULL`) y no tiene `thumbnail_path`.
    *   **Escritura:**
        *   `transaction(fn)`;
        *   `insert(post)`: escribe `posts` (con `thumbnail_path = NULL`) y `posts_fts`;
        *   `setThumbnail(id, path, url)`;
        *   `softDelete(id): { found: boolean; thumbnailPath: string | null }`:
            *   si el post no existe o ya tiene `deleted_at`, devuelve `found: false` y no escribe nada;
            *   si no, marca `deleted_at`, borra la fila de `posts_fts` y devuelve `found: true`.
    *   **Búsqueda:**
        *   `searchKeyword(ftsQuery, filters, limit)`: hace el MATCH con `snippet(posts_fts, -1, char(2), char(3), '…', 12)`, que devuelve texto crudo con centinelas y no HTML, y ordena por `rank`;
        *   `browse(filters, offset, limit)`;
        *   `getByIds(ids)`;
        *   `facets()`: devuelve `{ sources: SourceName[]; types: MediaType[]; authors: { handle, name, count }[] }` para los filtros. Los autores van ordenados por `count` descendente;
    *   **Embeddings:**
        *   `pendingEmbeddings(model, limit)`;
        *   `setEmbedding(id, vector, model)`;
        *   `loadVectors(model)`: devuelve los ids, los buffers y los metadatos para filtrar, solo de los posts no borrados.
    *   **Estado del sync:**
        *   `getSyncState(source)`;
        *   `saveSyncState(state)`.
    *   **Readapt:**
        *   `iterateRaw(source, belowVersion, afterId, limit)`: devuelve `id` y `raw_json` de los posts con `adapter_version < belowVersion`. Pagina por clave (`WHERE id > ? ORDER BY id LIMIT ?`) en vez de usar `.iterate()`, porque better-sqlite3 no deja escribir mientras hay un iterador abierto en la misma conexión;
        *   `updateFromDraft(id, draft, adapterVersion)`:
            *   actualiza `posts`;
            *   actualiza `posts_fts` **solo si el post no está borrado**, para que un post borrado no vuelva a aparecer en la búsqueda;
            *   si cambió el texto que se embebe, pone `embedding` en `NULL`;
            *   no toca `saved_order`, `imported_at`, `deleted_at` ni `thumbnail_path`.
    *   **Otros:**
        *   `dataVersion()`.
    *   Las queries FTS usan el template `sql` de Drizzle con parámetros, nunca concatenación.

#### 20. `tests/adapter.test.ts` (crear)

*   **Tipo / Alcance**: test unitario.
*   **Cambios propuestos**:
    *   Los tres fixtures dan el `PostDraft` esperado: tipo, url, autor, texto, altText y thumbnailUrl.
    *   Un item sin `code`: `externalIdOf` y `adapt` lanzan `AdaptError` con `externalId` indefinido.
    *   Un item con `code` y sin `media_type` reconocible: `adapt` lanza `AdaptError` con `externalId === code`.
    *   Un item sin `user` (anuncio): `author.handle === 'desconocido'`, sin error.
    *   Un caption con `\u0002` o `\u0003` sale sin esos caracteres.
    *   `extractItems(page.json)` devuelve la cantidad de items esperada y `hasMore === true`.
    *   Con una página final recortada (`last-page.json`), devuelve `hasMore === false`.
    *   Con un JSON sin la señal de fin, lanza `FeedError`.

#### 21. `tests/post-repository.test.ts` (crear)

*   **Tipo / Alcance**: test de integración con SQLite en memoria.
*   **Cambios propuestos**:
    *   `insert` deja el post buscable por FTS.
    *   Una búsqueda sin tildes encuentra texto con tildes (`remove_diacritics`).
    *   `softDelete` lo saca de la búsqueda y devuelve `found: true`, y `savedOrderOf` sigue devolviendo su valor.
    *   Un segundo `softDelete` sobre el mismo post devuelve `found: false` y no escribe nada. Lo mismo pasa con un id inexistente.
    *   `savedOrderOf` devuelve `null` para un post inexistente.
    *   `updateFromDraft` sobre un post borrado no lo vuelve a poner en `posts_fts`.
    *   `pendingEmbeddings` devuelve los posts sin vector y los de un modelo distinto, y no los borrados.

### Paso 2: sync de Instagram

#### 22. `src/sync/run.ts` (crear)

*   **Tipo / Alcance**: orquestación del sync.
*   **Cambios propuestos**: la lógica del sync, sin navegador. Las fases van en el orden del Plan Técnico: primero se escribe, después se descarga.
    *   **`processItems(items, ctx): { stop: 'watermark' | 'limit' | null; pendingThumbnails: { id, externalId, url }[] }`** es la fase sync y corre dentro de `repo.transaction`.
        *   No contiene ningún `await`.
        *   Aplica el algoritmo del Plan Técnico: `externalIdOf`, watermark (ignorado con `ctx.full`), conocido o nuevo, `adapt`, `saved_order` con `ctx.prevSavedOrder` e `insert` con `thumbnail_path = NULL`. Corta al llegar al límite.
        *   Junta las miniaturas pendientes: las de los posts insertados y las de los conocidos para los que `needsThumbnail` da verdadero. En los dos casos usa la URL de esta respuesta.
        *   Los `AdaptError` se cuentan como fallo y no cambian `ctx.prevSavedOrder`.
    *   **`downloadPending(pending, ctx)`** es la fase async y corre fuera de la transacción. Llama al `downloadThumbnail` inyectado y, si la descarga funciona, a `repo.setThumbnail`.
    *   **`ctx`** lleva:
        *   `repo`, `source`, `full`, `limit` y `runStartMs`;
        *   el estado de la corrida: `firstSeenId`, `newCount` y `prevSavedOrder` (que arranca en `null`);
        *   `counts: SyncSummary`.
    *   **`closeRun(ctx, outcome: 'watermark' | 'end-of-feed' | 'limit' | 'error', error?)`**:
        *   con `watermark` o `end-of-feed`, pone el watermark en `firstSeenId`, y con `end-of-feed` marca `backfill_complete`;
        *   con `limit` o `error`, no toca el watermark;
        *   siempre guarda `sync_state`, con `last_status = 'ok'` para `watermark` y `end-of-feed`, `'limit'` o `'error'`, más `last_error`.
    *   **`SyncSummary`** es `{ new, known, adaptFailures, thumbnailFailures, embedPending, stop }`.
    *   Los errores no esperados se guardan en `sync_state.last_error` y se relanzan.

#### 22b. `src/sync/browser.ts` (crear)

*   **Tipo / Alcance**: el bucle del navegador. Se excluye de la cobertura porque necesita Chromium real; se verifica a mano con los CUJ 1, 3 y 4.
*   **Cambios propuestos**: `runSync({ source, context, repo, limit, full }): Promise<SyncSummary>`.
    *   Usa la página que ya trae el contexto persistente (`context.pages()[0] ?? await context.newPage()`).
    *   Registra `page.on('response')` **antes** de `page.goto(source.savedUrl)`, y encola cada respuesta que cumple `source.isSavedResponse`.
    *   Si la URL cumple `source.isLoginRedirect`, lanza `SessionError`, que sale con el código 2.
    *   **Por cada respuesta:**
        1. `response.text()`;
        2. limpieza según el formato medido en el paso 0;
        3. `extractItems`;
        4. `repo.transaction(() => processItems(items, ctx))`;
        5. `downloadPending(pending, ctx)`.
    *   **Fin de la corrida:**
        *   si `processItems` devuelve un `stop` distinto de `null`, llama a `closeRun(ctx, stop)` y sale;
        *   con `hasMore === false`, llama a `closeRun(ctx, 'end-of-feed')` y sale.
    *   **Página siguiente:** pausa `PAGE_PAUSE_MS`, `page.mouse.move(ancho / 2, alto / 2)` y `page.mouse.wheel(0, 5000)`. Después espera la siguiente respuesta con un timeout de `RESPONSE_WAIT_MS`. Dentro de esa espera vuelve a hacer scroll cada 3 s mientras no llegue nada (agregado en el paso 2: en el spike, un solo scroll a veces no disparaba la página siguiente).
    *   **Errores:** un timeout, o un `FeedError` lanzado por `extractItems`, llaman a `closeRun(ctx, 'error', err)` y se relanzan como `FeedError`, que sale con el código 1.
    *   **Cola del historial (híbrido, agregado en el paso 2):** si no llega respuesta en `RESPONSE_WAIT_MS` y la última página tenía `more_available: true` y cursor, la corrida pasa a pedir ella misma `source.nextPageUrl(json)` con `fetch` dentro de la página, con los headers `x-*` y `accept` de la última request de la grilla. La respuesta llega por el mismo listener y sigue el mismo camino. Desde ahí pide cada página así, con la misma pausa. Un status distinto de 2xx es `FeedError`.
    *   **Excepción:** solo si el paso 0 no encontró ninguna señal de fin, `END_OF_FEED_RETRIES` scrolls sin respuesta cuentan como fin del feed.

#### 23. `src/sync/thumbnail.ts` (crear)

*   **Tipo / Alcance**: descarga de miniaturas.
*   **Cambios propuestos**:
    *   `downloadThumbnail(request: APIRequestContext, url, source, externalId)` guarda el archivo en `MEDIA_DIR/<source>_<externalId>.<ext>`.
    *   La extensión sale del content-type: `jpg`, `webp` o `png`.
    *   Devuelve la ruta relativa a `MEDIA_DIR`, o `null` si falla. Cuentan como fallo un status distinto de 2xx, otro content-type (por ejemplo, avif o heic) y un error de red. Si falla, deja una línea de log con el `externalId`.

#### 24. `scripts/sync.ts` (crear)

*   **Tipo / Alcance**: CLI.
*   **Cambios propuestos**:
    *   Lee los argumentos con `parseArgs` de `node:util`, con `allowPositionals: true`:
        *   la fuente es posicional;
        *   `--limit` es `type: 'string'` y se valida como entero positivo; si no lo es, sale con 1. Sin `--limit`, no hay límite;
        *   `--login` y `--full` son booleanos.
    *   **Usuario de Instagram (agregado en el paso 2):** la URL de guardados lleva el usuario, así que el CLI lo lee de `INSTAGRAM_USERNAME` en un `.env` en la raíz (con `process.loadEnvFile()`, sin dependencias). `.env` está en `.gitignore`. Si falta o no es un usuario válido, sale con 1.
    *   Hace `mkdirSync(DATA_DIR, { recursive: true })` **antes** de tomar el lock, porque en el primer sync `data/` todavía no existe.
    *   Toma el lock `LOCK_PATH` con `fs.openSync(path, 'wx')` y escribe el PID adentro.
        *   Si da `EEXIST` y ese PID sigue vivo, sale con el código 3. Vivo quiere decir que `process.kill(pid, 0)` no lanza, o que lanza con `EPERM`.
        *   Si el PID ya no existe (`ESRCH`), borra el lock viejo y lo vuelve a tomar.
        *   El lock se borra en un `finally`. No hay handler propio de `SIGINT`: si el proceso muere, el chequeo del PID limpia el lock en la corrida siguiente.
    *   Abre `chromium.launchPersistentContext(SESSION_DIR, { headless: login ? false : HEADLESS, channel: BROWSER_CHANNEL })` y lo cierra en un `finally`.
    *   Con `--login`:
        1. abre `source.savedUrl`, que redirige al login;
        2. espera con `page.waitForURL(<ruta de guardados>, { timeout: 0 })` a que inicies sesión;
        3. cierra.
    *   Sin `--login`, llama a `runSync` y después a `embedPending`. Imprime el `SyncSummary` en una línea.
    *   Códigos de salida:
        *   `0`: terminó bien;
        *   `1`: error;
        *   `2`: sesión vencida o verificación de Instagram;
        *   `3`: el perfil está bloqueado porque hay otro sync corriendo;
        *   `130`: interrumpido con Ctrl+C. Playwright cierra el navegador; el estado queda como en un error y el lock se limpia en la corrida siguiente.

#### 25. `tests/sync-run.test.ts` (crear)

*   **Tipo / Alcance**: test de integración de `processItems` con SQLite en memoria y fixtures.
*   **Cambios propuestos**: un feed simulado de 3 páginas armado con los fixtures, con ids distintos.
    *   (a) La primera corrida con límite 4 importa los 4 primeros.
    *   (b) La segunda corrida importa el resto y marca `backfill_complete`.
    *   (c) Agregar 2 posts arriba: la tercera corrida importa solo esos 2, para en el watermark y les da un `saved_order` mayor.
    *   (d) Interrupción: cortar después de la primera página de nuevos y volver a correr. El total y el **orden** (`ORDER BY saved_order DESC`) son iguales a los de una corrida sin interrupción.
    *   En (a), (b) y (c), además del total, se verifica que el orden por `saved_order DESC` es igual al orden del feed simulado.
    *   (e) Un post borrado no se vuelve a importar y su miniatura no se vuelve a descargar.
    *   (f) Un `AdaptError` cuenta como fallo y no frena la corrida. Si el que falla es el primer ítem, el siguiente nuevo recibe `runStartMs`.
    *   (j) Con `limit = 4` y una página de 12 items nuevos, `downloadThumbnail` (simulado) se llama exactamente 4 veces.
    *   (k) Un post conocido, no borrado y sin miniatura entra en `pendingThumbnails`. Uno borrado, no.
    *   (g) `--full` importa un post que quedó debajo del watermark.
    *   (h) Una corrida que termina con error (`closeRun(ctx, 'error')`) no cambia el watermark ni `backfill_complete`.
    *   (i) `processItems` es sincrónica: el test la llama dentro de `repo.transaction` y verifica que no devuelve una promesa.

#### 26. `src/embeddings/ollama.ts` (crear)

*   **Tipo / Alcance**: cliente de embeddings.
*   **Cambios propuestos**:
    *   `embeddingText(post)`.
    *   `embed`:

        ```ts
        async function embed(
          texts: string[],
          opts: { signal?: AbortSignal; timeoutMs?: number } = {},
        ): Promise<Float32Array[]> {
          const signals = [AbortSignal.timeout(opts.timeoutMs ?? OLLAMA_TIMEOUT_MS)];
          if (opts.signal) signals.push(opts.signal); // AbortSignal.any() throws on undefined
          const res = await fetch(`${OLLAMA_HOST}/api/embed`, {
            method: 'POST',
            body: JSON.stringify({ model: EMBED_MODEL, input: texts, keep_alive: KEEP_ALIVE }),
            signal: AbortSignal.any(signals),
          });
          // ...status check, then L2-normalize each vector
        }
        ```

        *   Lanza `OllamaUnavailableError` si la conexión es rechazada, si vence el timeout o si el status no es 2xx.
        *   Si se aborta la señal del llamador (`opts.signal.aborted`), relanza el `AbortError` tal cual: no cuenta como "Ollama no responde".
        *   Normaliza cada vector a norma L2 = 1.
    *   `embedPending(repo)` (usa `repo.pendingEmbeddingCount(model)`, agregado al repository, para informar los pendientes): procesa en lotes de `EMBED_BATCH` con `timeoutMs: OLLAMA_BATCH_TIMEOUT_MS` y devuelve `{ done, pending, error? }`. Si Ollama no responde, corta.
    *   `warm()`: hace `embed(['warm'], { timeoutMs: OLLAMA_BATCH_TIMEOUT_MS })` sin esperar el resultado e ignora los errores.
        *   El timeout largo es necesario porque Ollama probablemente cancela la carga del modelo si el cliente corta antes (a validar en el paso 0).
        *   Lo llama `src/middleware.ts` (ítem 34c).

#### 27. `scripts/embed.ts` (crear)

*   **Tipo / Alcance**: CLI.
*   **Cambios propuestos**: llama a `embedPending` e imprime cuántos quedaron hechos y cuántos pendientes. Sale con `1` si Ollama no responde.

#### 27b. `scripts/readapt.ts` (crear)

*   **Tipo / Alcance**: CLI.
*   **Cambios propuestos**:
    *   Recibe la fuente como argumento posicional.
    *   Recorre `iterateRaw(source, ADAPTER_VERSION, afterId, READAPT_BATCH)`, que trae solo los posts con una versión menor.
    *   Para cada post, vuelve a correr `source.adapt(raw)` y llama a `updateFromDraft`, en una transacción por tanda.
    *   Los `AdaptError` se cuentan y se imprimen con el `externalId`, sin frenar el proceso.
    *   Al final llama a `embedPending` e imprime cuántos posts se actualizaron, cuántos fallaron y cuántos embeddings quedaron pendientes.
    *   No abre el navegador ni hace requests a Instagram.
    *   Los tests de `updateFromDraft` están en el ítem 21: cambia el texto y el FTS, conserva `saved_order` y `deleted_at`, pone `embedding` en `NULL` solo si cambió el texto y no toca el FTS de un post borrado.

#### 28. `tests/embeddings.test.ts` (crear)

*   **Tipo / Alcance**: test unitario con el cliente de Ollama simulado.
*   **Cambios propuestos**:
    *   Los vectores quedan normalizados.
    *   `embedPending` procesa por lotes y marca `embedding_model`.
    *   Si Ollama falla, devuelve los pendientes sin lanzar.
    *   `embed` sin `signal` no lanza; con un `signal` ya abortado, relanza el `AbortError`.
    *   `fetch` se simula con `vi.spyOn(globalThis, 'fetch')`.
    *   `embeddingText` incluye el texto alternativo.

### Paso 3: búsqueda

#### 29. `src/search/query.ts` (crear)

*   **Tipo / Alcance**: función pura.
*   **Cambios propuestos**: `toFtsQuery(input): string | null` y `STOPWORDS`.
    *   **Pasos:**
        1. Pasa la query a minúsculas y la parte por espacios.
        2. Descarta los tokens que no tienen ninguna letra ni número (`/[\p{L}\p{N}]/u`) y los que están en `STOPWORDS`. Los stopwords se comparan en minúsculas y sin tildes.
        3. Pone cada token restante entre comillas, duplicando las comillas internas.
        4. Agrega `*` al último token, solo si es alfanumérico (`/^[\p{L}\p{N}]+$/u`). Con símbolos, el tokenizer `unicode61` partiría el token y el `*` buscaría un prefijo de más. Por ejemplo, `"c++"*` busca en la práctica `c*`.
        5. Une todo con ` OR `. Si no queda ningún token, devuelve `null`.
    *   **`STOPWORDS` iniciales** (se ajustan con `npm run eval`):
        *   español: `a, al, con, de, del, el, en, es, la, las, lo, los, para, por, que, se, sin, su, un, una, y, o, como`;
        *   inglés: `the, a, an, and, or, of, to, for, in, on, with, is`.
    *   **Tabla de casos esperados** (la usa `tests/query.test.ts`):

        | Entrada | Salida |
        |---|---|
        | `dashboard` | `"dashboard"*` |
        | `librería para crear un calendario` | `"librería" OR "crear" OR "calendario"*` |
        | `c++` | `"c++"` |
        | `NOT react` | `"not" OR "react"*` |
        | `say "hi"` | `"say" OR """hi"""` |
        | `""` (vacío), `para el`, `😀` | `null` |

    *   **Verificación contra una base en memoria:**
        *   `c++` no da error de sintaxis y encuentra un post que dice "C++";
        *   `c++` **no** encuentra un post que dice "calendario".

#### 30. `src/search/filters.ts` (creado en el paso 1, porque `searchKeyword` y `browse` ya filtran)

*   **Tipo / Alcance**: la definición única de los filtros.
*   **Cambios propuestos**:
    *   Un mapa `FILTER_FIELDS = { source: 'source', author: 'author_handle', type: 'media_type' }`.
    *   `toSqlWhere(filters)`: devuelve un fragmento `sql` de Drizzle con los parámetros.
    *   `toPredicate(filters)`: devuelve `(meta) => boolean` para la matriz en memoria.
    *   Las dos funciones recorren el mismo mapa.

#### 30b. `src/search/vector-index.ts` (crear)

*   **Tipo / Alcance**: índice en memoria.
*   **Cambios propuestos**:
    *   `createVectorIndex(repo, model)` arma la matriz copiando cada buffer antes de leerlo como `Float32Array`. Guarda junto a cada vector sus metadatos: `id`, `source`, `author_handle` y `media_type`.
    *   `query(vector, filters, topN, minCosine)` filtra con `toPredicate(filters)`.
    *   `invalidate()`.
    *   `refreshIfStale()`: compara `repo.dataVersion()` con la última versión leída.

#### 31. `src/search/hybrid.ts` (crear)

*   **Tipo / Alcance**: orquestación de la búsqueda.
*   **Cambios propuestos**:
    *   `fuse(lists, k)` es una función pura.
    *   `createSearch({ repo, embed, index })` devuelve `search({ q, mode = 'full', filters, offset = 0, signal })`:
        *   sin `q`, llama a `browse(filters, offset, BROWSE_PAGE + 1)` y devuelve `BROWSE_PAGE` resultados más `hasMore`. En la navegación, `origin` no viene y `excerpt` son los primeros 150 caracteres;
        *   con `q`, corre la parte por palabra clave y, en modo `full`, la semántica, sin caché de queries. Le pasa `signal` a `embed`;
        *   combina las dos listas con `fuse`, completa los posts con `getByIds` y devuelve los primeros `RESULT_LIMIT`;
        *   marca el origen de cada resultado y elige el extracto;
        *   los "primeros 150 caracteres" se cortan con `Array.from(text).slice(0, 150).join('')`, para no partir un emoji;
        *   devuelve `SearchResponse['data']`.
    *   **`getSearchServices(): { search, index, repo }`**:
        *   se arma recién en la primera llamada, con `getDb()`, `embed` y `createVectorIndex`, y se memoiza en `globalThis`;
        *   **no hay ninguna instancia a nivel de módulo**, así que importar `hybrid.ts` desde un test no abre `data/app.db`;
        *   la usan `api/search.ts` (`.search`) y `api/posts/[id].ts` (`.repo` y `.index`).
    *   Los tests usan `createSearch` con un repo en memoria y un `embed` simulado.

#### 32. `src/pages/api/search.ts` (crear)

*   **Tipo / Alcance**: endpoint de Astro.
*   **Cambios propuestos**:
    *   `GET` valida los parámetros:
        *   `q`: hasta 200 caracteres;
        *   `mode`: `fast` o `full` (por defecto `full`), solo con `SEARCH_MODE = 'two-speed'`;
        *   `source` y `type`: valores de `SourceName` y `MediaType`;
        *   `author`: hasta 100 caracteres;
        *   `offset`: entero de 0 o más, múltiplo de 60.
    *   Llama a `getSearchServices().search({ ..., signal: context.request.signal })` y responde `SearchResponse`. A validar: que `@astrojs/node` aborte esa señal cuando el cliente se desconecta. Si no lo hace, Ollama termina un embedding que nadie va a usar, lo que cuesta poco.
    *   Responde `400` si un parámetro es inválido y `500` con un mensaje genérico si algo falla. El detalle del error va al log.

#### 33. `src/pages/api/posts/[id].ts` (crear)

*   **Tipo / Alcance**: endpoint de Astro.
*   **Cambios propuestos**:
    *   `DELETE` valida el id con `^instagram:[A-Za-z0-9_-]{5,40}$` (si no, responde 400).
    *   Toma `{ repo, index } = getSearchServices()` y llama a `repo.softDelete`, que devuelve `{ found, thumbnailPath }`.
    *   Con `found: false`, responde 404.
    *   Borra el archivo de la miniatura. Si el archivo no existe, no es un error.
    *   Llama a `index.invalidate()` y responde 204.

#### 34. `src/pages/media/[...path].ts` (crear)

*   **Tipo / Alcance**: endpoint de Astro.
*   **Cambios propuestos**: `GET` llama a `resolveMediaPath(MEDIA_DIR, params.path)` de `src/media.ts`. Responde 404 si devuelve `null` o si el archivo no existe. Si existe, sirve el archivo con su content-type y `Cache-Control: public, max-age=31536000, immutable`.

#### 34b. `src/media.ts` (crear)

*   **Tipo / Alcance**: función pura testeable.
*   **Cambios propuestos**:
    *   `resolveMediaPath(root, requested): string | null`:
        *   aplica `decodeURIComponent` y devuelve `null` si lanza `URIError` (por ejemplo, con `%E0%A4%A`);
        *   después aplica `path.resolve` y `path.relative`;
        *   rechaza si el resultado empieza con `..` o es absoluto.
    *   `CONTENT_TYPES = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }`.

#### 34c. `src/middleware.ts` (crear)

*   **Tipo / Alcance**: middleware de Astro.
*   **Cambios propuestos**:
    *   Se tipa sin el módulo virtual `astro:middleware`, para que Vitest lo pueda importar: `import type { MiddlewareHandler } from 'astro'; export const onRequest: MiddlewareHandler = (ctx, next) => …`.
    *   Responde 403 si `ctx.request.headers.get('host')` no está en `ALLOWED_HOSTS` (`127.0.0.1:<PORT>` y `localhost:<PORT>`).
    *   En la primera request, llama a `warm()` sin esperar el resultado, con una marca en `globalThis`.
    *   **Test** (`tests/middleware.test.ts`):
        *   hace `vi.mock('../src/embeddings/ollama.ts')`;
        *   llama a `onRequest({ request: new Request('http://x/', { headers: { host } }) } as any, next)` con un `next` simulado.
        *   **Qué verifica:**
            *   `evil.example:4321` responde 403 y no llama a `next`;
            *   `127.0.0.1:4321` y `localhost:4321` llaman a `next`;
            *   `warm` se llama una sola vez después de dos requests.

#### 35. `tests/{query,hybrid,excerpt,vector-index,filters,media,middleware}.test.ts` (crear)

*   **Tipo / Alcance**: tests unitarios.
*   **Cambios propuestos**:
    *   **`query`:** la tabla de casos del ítem 29, más la verificación contra una base en memoria.
    *   **`hybrid`:**
        *   `fuse` con listas que se solapan y que no;
        *   si Ollama falla, devuelve solo resultados por palabra clave y `semanticAvailable: false`;
        *   el origen es `keyword`, `semantic` o los dos, según en qué lista apareció el resultado;
        *   el extracto es el `snippet()` con centinelas si hubo match por palabra clave, o si no los primeros 150 caracteres del texto;
        *   un caption con `<img src=x onerror=alert(1)>` y otro con `<script>` salen del repositorio como texto crudo con centinelas.
    *   **`tests/excerpt.test.ts`** (empieza con `// @vitest-environment happy-dom`):
        *   `renderExcerpt` con un caption que tiene `<script>` y `<img onerror>` no crea ningún elemento salvo `<mark>`, y el texto queda visible tal cual;
        *   con centinelas desbalanceados (`\u0003` sin abrir, o `\u0002` sin cerrar), no crea marcas vacías ni anidadas.
    *   **`vector-index`:**
        *   respeta el umbral de coseno y los filtros;
        *   con un buffer desalineado (un `Buffer` con `byteOffset` impar) devuelve los mismos resultados que con uno alineado;
        *   después de `invalidate()`, vuelve a leer la base.
    *   **`filters` (paridad):** sobre un fixture de 20 posts con fuentes, autores y tipos mezclados, `toSqlWhere` (contra SQLite en memoria) y `toPredicate` devuelven el mismo conjunto de IDs para cada combinación de filtros.
    *   **`media`:** `resolveMediaPath` devuelve `null` para `../app.db`, `..%2Fapp.db`, una ruta absoluta, `../media2/x.jpg` y `%E0%A4%A`. Con un directorio temporal (`fs.mkdtemp`) que contiene `a.jpg`, devuelve su ruta.

#### 36. `scripts/eval.ts` y `data/golden-queries.json` (crear; el JSON queda fuera de git)

*   **Tipo / Alcance**: evaluación.
*   **Cambios propuestos**:
    *   El JSON es `[{ q, expected: string[] }]`, con entre 15 y 20 queries que arma el autor después del primer sync real.
    *   El script arma su propio `createSearch({ repo, index, embed: timedEmbed })`. `timedEmbed` envuelve a `embed` y suma el tiempo de cada llamada en `embedMs`; `searchMs` es el tiempo total menos `embedMs`.
    *   Corre `search` en modo `full` e imprime, para cada query, si encontró el post esperado entre los primeros 10, la posición, `embedMs` (el embedding de la query) y `searchMs` (FTS, vectores y fusión). Al final imprime el total de aciertos en el top 10 y el percentil 95 de `embedMs`, `searchMs` y la suma de los dos.
    *   Se usa para ajustar `MIN_COSINE` y los stopwords.

### Paso 4: UI

#### 37. `src/pages/index.astro` (crear)

*   **Tipo / Alcance**: página.
*   **Cambios propuestos**:
    *   Renderiza en el servidor, dentro de `src/layouts/Layout.astro`, el buscador, los filtros con las opciones de `facets()` y la primera página de `browse`.
    *   Incluye el script del cliente.
    *   Le pasa la configuración al cliente con atributos en el `<form>`: `data-search-mode={SEARCH_MODE}` y `data-browse-page={BROWSE_PAGE}`. El cliente **no importa** `src/config.ts`, que usa APIs de Node.
    *   Si la URL trae `q`, el servidor renderiza de todos modos la primera página de `browse`, y el cliente dispara la búsqueda apenas carga.

#### 37b. `src/layouts/Layout.astro` y `src/styles/global.css` (crear)

*   **Tipo / Alcance**: layout y estilos globales.
*   **Cambios propuestos**: el `<html>` base y los tokens de diseño (colores, tipografía y espaciado, con modo oscuro). El resto del CSS va en el `<style>` de cada componente.

#### 38. `src/components/{SearchBar,Filters,PostCard,ResultsGrid}.astro` (crear)

*   **Tipo / Alcance**: componentes.
*   **Cambios propuestos**:
    *   `PostCard` muestra la miniatura (`/media/...` con `loading="lazy"`, o un placeholder), el autor, el extracto con `<mark>` y la etiqueta de origen. Tiene un link al post original (`target="_blank" rel="noopener"`) y un botón de borrar que pide confirmación antes.
    *   `ResultsGrid` incluye un `<template>` de la card para que el cliente renderice los resultados. Además tiene:
        *   un botón "Ver más", que aparece solo sin `q` y con `hasMore`, y pide `offset += data-browse-page`;
        *   el estado vacío: "No hay resultados para «…»";
        *   el estado de error: "No se pudo buscar. Probá de nuevo.";
        *   el aviso "Búsqueda por significado no disponible: Ollama no responde", que se muestra cuando una respuesta `full` trae `semanticAvailable: false`.
    *   La etiqueta de origen de la card tiene tres valores: "palabra clave", "significado" y "los dos". En la navegación, sin `q`, no se muestra.
    *   El diseño visual se hace con las skills `impeccable` y `apple-design`, instaladas en `.claude/skills/` del proyecto.

#### 39. `src/scripts/search-client.ts` (crear)

*   **Tipo / Alcance**: script del navegador.
*   **Cambios propuestos**:
    *   Lee `SEARCH_MODE` y `BROWSE_PAGE` de los atributos `data-search-mode` y `data-browse-page` del `<form>`. No importa `src/config.ts`.
    *   Debounce según `SEARCH_MODE`:
        *   `'single'`: 250 ms (o Enter) para `full`;
        *   `'two-speed'`: 150 ms para `fast` y 600 ms (o Enter) para `full`.
    *   En los dos casos se cancela la request anterior con `AbortController`.
    *   Lee los filtros y renderiza con el `<template>`. Todo el texto que viene de Instagram (caption, autor y extracto) se inserta con `textContent`; ningún texto de Instagram pasa por `innerHTML`. El extracto se arma con `renderExcerpt` (ítem 39b). Lo verifica `tests/excerpt.test.ts`.
    *   Borra un post con `fetch(url, { method: 'DELETE' })` y lo saca de la grilla.
    *   Guarda la query y los filtros en la URL (`history.replaceState`), así el estado sobrevive a una recarga.

#### 39b. `src/scripts/excerpt.ts` (crear)

*   **Tipo / Alcance**: función del navegador, testeable con `happy-dom`.
*   **Cambios propuestos**: `renderExcerpt(excerpt: string): DocumentFragment`.
    *   Recorre el texto. Abre un `<mark>` con `\u0002` solo si no hay uno abierto, y lo cierra con `\u0003` solo si hay uno abierto. Ignora los centinelas desbalanceados.
    *   Crea nodos de texto y elementos `<mark>` con `textContent`, y nunca usa `innerHTML`.

#### 39c. Resultado del paso 4 (2026-11-21)

*   **Dirección visual:** "Señalética del subte", elegida por el autor en la ronda de `impeccable`. El contrato está en `.impeccable/surfaces/src-pages-index-astro.md` y el sistema visual en `DESIGN.md`.
*   **Dependencia agregada:** `@fontsource-variable/archivo` 5.3.0, una tipografía autoalojada para no pedir fuentes a servicios externos.
*   **Medido:** la query sin sentido "zzqxwv" devuelve 14 resultados semánticos con coseno ≥ 0,52, en vez del estado vacío. `MIN_COSINE` es bajo para queries sin coincidencias reales; ajustarlo con `npm run eval` y más queries del autor.
*   **Sin capturar:** el aviso de Ollama no disponible se verificó solo en el código.

#### 40. `README.md` (crear)

*   **Tipo / Alcance**: documentación.
*   **Cambios propuestos**:
    *   Requisitos: Node 24 y Ollama con el modelo bajado.
    *   Instalación: `npm install` y `npx playwright install chromium`.
    *   Primer login, sync, embed, dev y eval.
    *   Qué hay en `data/` y qué no hay que compartir (`.session` y `export/`).
    *   Los códigos de salida del sync.

### Verification Plan

*   **Compilación/Build**: `npm run typecheck` y `npm run build`, y después `npm start` respondiendo en `http://127.0.0.1:4321`.
*   **Tests unitarios y de integración**: `npm test` (Vitest, SQLite en memoria, fixtures y Ollama simulado).
*   **Cobertura**: `npm run test:coverage`, con un mínimo del 80% en líneas y ramas sobre los archivos que define `vitest.config.ts` (ítem 8).
*   **Lo que tiene que pasar al cerrar cada paso:**
    *   **paso 1:** `npm run typecheck` y `npm test`;
    *   **paso 2:** lo anterior, más los CUJ 1, 3 y 4 a mano;
    *   **paso 3:** lo anterior, más `npm run eval` con los objetivos de calidad y latencia;
    *   **paso 4:** `npm run build`, `npm start` y los CUJ 2, 5 y 6 a mano.
*   **Calidad de búsqueda**: `npm run eval` sobre las queries de prueba. El objetivo es que el post esperado aparezca entre los primeros 10 en al menos el 80% de las queries, con un percentil 95 de `embedMs + searchMs` de menos de 1 s y de `searchMs` de menos de 300 ms. Se mide antes de empezar la UI.
*   **Recorridos de uso a mano**:
    *   CUJ 1 a 6 sobre la cuenta real.
    *   La interrupción (CUJ 4) se prueba con Ctrl+C a mitad de un sync y comparando el conteo con `SELECT count(*) FROM posts`.
*   **Análisis estático**: `astro check` y `tsc --noEmit` en modo estricto. No se agrega ESLint en el MVP.

--------------------------------------------------------------------------------

*Drafted with EGM*
