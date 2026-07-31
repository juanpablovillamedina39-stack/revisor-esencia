# REVISOR ESENCIA

**Sistema de control de calidad de subtítulos para reels de entrevista.**

Compara los subtítulos de cada reel editado contra el guion aprobado, detecta los errores
automáticamente y produce un reporte con el **segundo exacto** de cada fallo para que el equipo
de edición lo arregle sin buscar nada.

Desarrollado por **Juan Pablo Villa** con **Claude** (Anthropic).

---

## Qué resuelve

Antes: alguien ve 29 reels, apunta errores en un WhatsApp, y el editor tiene que adivinar
en qué segundo estaba el problema.

Ahora: el revisor abre un link, arrastra tres cosas, y sale un reporte así:

| Clip | Segundo | Tipo | Dice | Debe decir |
|------|---------|------|------|------------|
| CLIP 05 | 0:12.4 (00:00:12,400) | Ortografía | tambien | también |
| CLIP 05 | 0:31.0 (00:00:31,000) | Falta subtítulo | — | y todo el mundo lo entendió |
| CLIP 12 | 1:04.2 (00:01:04,200) | Fuera de contexto | avión | acción |

---

## Cómo funciona

```
  .docx del guion  ─┐
  .srt de cada reel ├─→  emparejado automático por número  ─→  auditoría  ─→  revisión humana  ─→  reporte
  .mp4 de cada reel ─┘        (reel07 = CLIP 07)              (la máquina)     (el revisor)      (CSV/HTML/JSON)
```

### 1 · Lectura del guion

Del `.docx` se leen **solo** los bloques `B) Orden final del vídeo`. Ese texto es la verdad:
lo que la clienta aprobó que iba a decir el reel. Se ignoran las frases a cortar, el título
y la descripción.

### 2 · Auditoría automática

Por cada clip se alinean palabra a palabra el subtítulo y el guion (algoritmo de subsecuencia
común más larga) y salen cuatro tipos de aviso, cada uno con su timecode:

- **Falta** — palabra del guion que no aparece en el subtítulo (se habló y no se subtituló).
- **No está en el guion** — palabra del subtítulo que no está en el guion (mal transcrita o de más).
- **Tilde / ortografía** — la palabra coincide pero está escrita distinto (`decision` → `decisión`).
- **Hueco** — más de 2,2 s sin subtítulo entre dos líneas, o línea demasiado rápida de leer.

Además hay un diccionario de tildes que Whisper se come habitualmente en español, que actúa
incluso en clips que no tienen guion en el documento.

### 2b · Dos orígenes de `.srt`, dos revisiones distintas

El sistema detecta solo de dónde viene cada archivo y ajusta lo que comprueba:

| Origen | Cómo se reconoce | Qué se revisa de más |
|--------|------------------|----------------------|
| **Pipeline ESENCIA** | trae `**palabra**` marcada | el resalte: que no sea una palabra de relleno, que no haya dos en la misma línea, que no cubra media frase, que no salgan cuatro líneas seguidas resaltadas |
| **Premiere** | texto plano, sin asteriscos | nada extra — el tipo de error *Palabra resaltada* ni siquiera aparece |

Se pueden mezclar los dos en la misma revisión: cada clip lleva su etiqueta de origen a la vista.

### 3 · Revisión humana

Lo que la máquina no puede oír: si la palabra encaja en el contexto, si se entiende, si el
tono es el correcto. El revisor mira el video con los subtítulos sincronizados y marca lo que vea.

Hay seis tipos fijos (ortografía, fuera de contexto, no se entiende, falta subtítulo,
desincronizado, palabra resaltada) y un séptimo, **Otro…**, que es un campo libre: el revisor
escribe cómo se llama ese error —*música tapa la voz*, *corte brusco*, *encuadre torcido*— y
la etiqueta queda guardada en el proyecto para reutilizarla con un clic en el siguiente error.
Así el equipo nombra igual los mismos problemas sin tener que ponerse de acuerdo antes.

### 4 · Reporte

CSV para Excel/Sheets, HTML para mandar por correo o imprimir, JSON para el registro histórico,
y texto plano para pegar en WhatsApp o Slack.

---

## Publicar en GitHub Pages (5 minutos)

1. Crea un repositorio nuevo en GitHub, por ejemplo `revisor-esencia`. Puede ser **público**
   (no contiene material del cliente: los videos y documentos nunca salen del computador del revisor).
2. Sube el contenido de esta carpeta a la raíz del repositorio:

   ```
   index.html
   assets/app.css
   assets/app.js
   registro/
   .nojekyll
   README.md
   GUIA-REVISOR.md
   ```

   Se puede arrastrar en la web de GitHub: **Add file → Upload files**.
3. Ve a **Settings → Pages**.
4. En *Source* elige **Deploy from a branch**, rama `main`, carpeta `/ (root)`. Guarda.
5. Espera un minuto. Tu link queda así:

   ```
   https://TU-USUARIO.github.io/revisor-esencia/
   ```

Ese es el único link que hay que compartir con quien vaya a revisar.

> El archivo `.nojekyll` está para que GitHub no procese la carpeta `assets/`. No lo borres.

---

## El registro histórico

Cada revisión se guarda **sola** en el navegador de quien la hace, y se puede exportar a JSON
desde la pestaña *Reporte*. Ese JSON guarda:

- los datos del proyecto (cliente, revisor, fecha, estilo),
- todos los clips con su guion y sus líneas de subtítulo,
- todos los errores anotados con su timecode,
- el resumen de aprobados / con arreglos / pendientes.

**No guarda el video.** Por eso pesa unos pocos KB y el sistema sigue siendo rápido.

Para tener un archivo consultable de todas las entrevistas:

1. Al terminar cada revisión, pulsa **Guardar en el registro (JSON)**.
2. Sube ese archivo a la carpeta `registro/` del repositorio.
3. Cualquiera puede volver a abrirlo desde la pestaña **Registro → Cargar un registro (.json)**,
   consultar los errores de aquella entrevista y regenerar el reporte HTML.

Convención de nombres sugerida (la aplicación ya los genera así):

```
registro/REVISION_Gloria_Bravo_2026-07-30.json
registro/REVISION_Sara_Mendez_2026-08-14.json
```

---

## Nombres de archivo

El emparejado automático depende del número en el nombre. Estos formatos funcionan:

| Nombre | Se empareja con |
|--------|-----------------|
| `reel07.mp4` / `reel07.srt` | CLIP 07 |
| `reel_07_final.mp4` | CLIP 07 |
| `clip-7.srt` | CLIP 07 |
| `07.mp4` | CLIP 07 |

Si un archivo no tiene número reconocible, el sistema lo avisa en el paso 2 del montaje.
Cualquier video se puede cargar después, clip por clip, desde el panel derecho.

---

## Estructura del proyecto

```
index.html          Interfaz completa (montaje, revisión, reporte, registro, ayuda)
assets/app.css      Diseño. Los colores de marca están en las variables :root
assets/app.js       Todo el motor:
                      §3  parser del .docx
                      §4  parser de .srt / .vtt
                      §5  auditoría automática (LCS + diccionario de tildes)
                      §8  pintado de la revisión
                      §11 reporte y exportables
                      §12 registro histórico
registro/           Archivo de revisiones anteriores (.json)
GUIA-REVISOR.md     Instrucciones para quien revisa. Imprimible.
```

## Requisitos

Un navegador moderno: Chrome, Edge, Safari o Firefox actualizados. Nada más.
No hay servidor, no hay base de datos, no hay cuentas que crear.

## Privacidad

Todo el procesamiento ocurre en el navegador. Ni los videos, ni el documento, ni los subtítulos
se envían a ningún servidor. La única petición externa es la librería que lee archivos `.docx`
(Mammoth, desde CDN) y la tipografía Poppins de Google Fonts.

## Ajustes frecuentes

**Cambiar los colores de marca** → `assets/app.css`, bloque `:root` (`--azul`, `--ambar`).

**Añadir palabras al corrector** → `assets/app.js`, objeto `TILDES` (§5): `sinacento: 'conacento'`.

**Cambiar el umbral de hueco sospechoso** → `assets/app.js`, buscar `2.2` en la función `auditar`.

**Añadir un tipo de error** → añadir la entrada en el objeto `TIPOS` (§1), un botón en
`#modal-tipos` (`index.html`) y su color en `.t-XXX` (`app.css`).

---

*Juan Pablo Villa + Claude — el equipo ideal.*
