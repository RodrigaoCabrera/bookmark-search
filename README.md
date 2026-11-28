# bookmark-search

Buscador local de tus guardados de Instagram y LinkedIn. Busca por palabra y por significado a la vez, y todo corre en tu máquina: SQLite para los datos y Ollama para los embeddings. Nada sale de la computadora.

## Requisitos

- Node 24 o más nuevo.
- [Ollama](https://ollama.com) corriendo, con el modelo `bge-m3` descargado.

## Instalación

```powershell
git clone https://github.com/RodrigaoCabrera/bookmark-search.git
cd bookmark-search
npm install
npx playwright install chromium
ollama pull bge-m3
```

Creá un archivo `.env` en la raíz con tu usuario de Instagram. La URL de guardados de Instagram lo necesita; LinkedIn no. El archivo no entra a git.

```powershell
Set-Content -Path .env -Value "INSTAGRAM_USERNAME=tu.usuario" -Encoding ascii
```

Usá `-Encoding ascii`: en Windows PowerShell 5.1, `-Encoding utf8` agrega un BOM y Node no lee la variable.

## Uso

Hay dos fuentes: `instagram` y `linkedin`. Los comandos de abajo usan `instagram`; con LinkedIn son iguales cambiando el nombre.

**1. Primer login.** Abre una ventana de Chromium. Iniciás sesión a mano y la ventana se cierra sola cuando aparece la página de guardados. La sesión queda en `data/.session/`. La app nunca pide ni guarda tu contraseña.

```powershell
npm run sync -- instagram --login
```

**2. Sync.** Trae los guardados nuevos y calcula sus embeddings. La primera vez recorre todo el historial: unos minutos de scroll y unos 15 minutos de embeddings para unos 2.700 posts. Después solo trae lo nuevo y tarda segundos.

```powershell
npm run sync -- instagram
```

En LinkedIn la primera vez son unos 1.100 posts en 118 páginas: unos 8 minutos. Si LinkedIn responde con un error propio a mitad de camino, el sync reintenta esa página hasta 3 veces (a los 10, 30 y 60 segundos).

Opciones:

- `--limit N`: importa como máximo N posts nuevos.
- `--full`: recorre el feed entero aunque el historial ya esté completo. Sirve para recuperar posts que faltan o miniaturas viejas.

**3. Embeddings pendientes.** Si Ollama estaba apagado durante el sync, completá los que faltan:

```powershell
npm run embed
```

**4. Buscar.**

```powershell
npm run build; npm start
```

Abrí `http://127.0.0.1:4321`. Para desarrollo, `npm run dev`.

**5. Evaluar la búsqueda.** Lee `data/golden-queries.json`, con el formato `[{ "q": "...", "expected": ["shortcode"] }]`, y muestra si cada post esperado aparece entre los primeros 10.

```powershell
npm run eval
```

**Otros comandos:**

- `npm run readapt -- instagram`: vuelve a procesar los posts guardados cuando cambia el adapter, sin abrir el navegador.
- `npm test` y `npm run typecheck`.

## Códigos de salida del sync

| Código | Significado |
|---|---|
| 0 | Terminó bien. |
| 1 | Error: sin respuesta del feed, respuesta inesperada o argumentos inválidos. El watermark no avanza y la próxima corrida retoma. |
| 2 | La sesión venció o la red social pide una verificación. Corré `npm run sync -- <fuente> --login`. |
| 3 | Ya hay otro sync corriendo. |
| 130 | Interrumpido con Ctrl+C. |

También podés sincronizar desde la web con los botones «Sincronizar Instagram» y «Sincronizar LinkedIn», arriba a la derecha. Si la sesión venció, la web ofrece «Iniciar sesión» y abre la misma ventana de Chromium.

## Privacidad

Cada persona corre la app en su propia computadora y se loguea con su propia cuenta. La sesión, la base y las miniaturas quedan en `data/`, que nunca entra a git. El servidor escucha solo en `127.0.0.1` y rechaza pedidos de otros hosts y de otros sitios. No lo expongas a la red: no tiene login propio.

Los fixtures de `tests/fixtures/` son respuestas reales anonimizadas: nombres, usuarios, ids, textos y URLs firmadas reemplazados por valores de ejemplo. Si agregás fixtures nuevos, anonimizalos antes de commitear.

## Qué hay en `data/` (no compartir)

Todo `data/` está fuera de git.

- `app.db`: la base con tus posts y sus embeddings.
- `media/`: las miniaturas.
- `.session/`: el perfil de Chromium con tu sesión de Instagram. **Tiene cookies activas: no lo compartas ni lo subas a ningún lado.**
- `export/`: la exportación oficial de Instagram, si la bajaste. Son datos personales.
- `golden-queries.json`: tus búsquedas de evaluación.

## Diseño

El diseño técnico completo está en [`docs/designs/bookmark-search.md`](docs/designs/bookmark-search.md).

## Página del proyecto

`site/` es una página estática (HTML y CSS, sin JavaScript) para Cloudflare Pages. No incluye la app: la app corre en la computadora de cada persona.

Para publicarla, en el panel de Cloudflare: Workers & Pages → Create → Pages → conectá este repo de GitHub, con framework preset **None**, build command vacío y build output directory **`site`**. `site/_headers` agrega la Content-Security-Policy y otros headers de seguridad.

Para verla localmente:

```powershell
python -m http.server 4400 --bind 127.0.0.1 --directory site
```

## Licencia

[MIT](LICENSE).
