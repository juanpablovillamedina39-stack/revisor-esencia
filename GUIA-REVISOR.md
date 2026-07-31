# Guía para quien revisa

Hola. Vas a revisar los subtítulos de unos reels antes de que se publiquen.
No hace falta que sepas editar video ni instalar nada. Con esto tienes de sobra.

---

## Lo que necesitas

- El **link** que te pasaron.
- Una carpeta con los **videos** (`reel01.mp4`, `reel02.mp4`…).
- Una carpeta con los **subtítulos** (`reel01.srt`, `reel02.srt`…).
- El **documento Word** con los guiones.

Los tres los tiene quien te pidió la revisión. Guárdalos en una carpeta de tu computador.

---

## Paso 1 · Montar

Abre el link. Verás la pestaña **1 · Montar** con tres cajas.

1. Arrastra el **documento Word** a la primera caja.
2. Arrastra **todos los `.srt` a la vez** a la segunda.
3. Arrastra **todos los videos a la vez** a la tercera. (Tarda unos segundos: son pesados.)
4. Escribe el nombre del cliente y tu nombre.
5. Pulsa **Empezar la revisión**.

Abajo aparece una tabla que te dice qué clip tiene guion, subtítulo y video.
Si algo sale en rojo, avisa antes de empezar.

> ¿No tienes los archivos todavía? Pulsa **Ver un ejemplo de prueba** para practicar.

---

## Paso 2 · Revisar

La pantalla se divide en tres:

- **Izquierda** — la lista de clips. Un punto de color indica cómo va cada uno.
- **Centro** — el texto de los subtítulos, línea por línea, con su segundo exacto.
- **Derecha** — el video. Se queda fijo aunque bajes: siempre lo tienes a la vista.

### Empieza por los avisos automáticos

Arriba del centro hay una tarjeta gris: **Auditoría automática**. El sistema ya comparó el
subtítulo con el guion aprobado y te dice lo que no cuadra. Cada aviso tiene un botón:

- **Anotar** — sí, es un error de verdad. Se añade al reporte.
- **Está bien** — falsa alarma. Desaparece y no molesta más.

Haz clic en el segundo (el número azul) para que el video salte justo ahí y lo compruebes.

### Después, mira el video

Dale al play y ve leyendo. La línea que está sonando se resalta sola, así siempre sabes
por dónde va. Lo que hay que cazar:

| Qué buscar | Ejemplo |
|---|---|
| Tildes y letras cambiadas | *tambien* en vez de *también* |
| Palabras que no pegan | dice *avión* pero se oye *acción* |
| Palabras que no se entienden | audio confuso, texto raro |
| Frases que se dicen y no aparecen | se habla y la pantalla está en blanco |
| Texto que va antes o después de la voz | desincronizado |
| El color está en la palabra equivocada | resaltado *para* en vez de *libertad* |

> El último solo aplica a los reels que llevan una palabra en color. Si el reel no lleva
> resalte, ese tipo de error ni siquiera aparece en la lista.

### Para anotar un error

**Haz clic en la palabra** que está mal. Se abre una ventanita:

1. Elige el **tipo** de error.
2. En **Dice** ya viene la palabra que marcaste.
3. En **Debería decir** escribe cómo tiene que quedar.
4. Si hace falta, añade una **nota**.
5. **Guardar error**.

Si el problema no está en ninguna palabra (por ejemplo, falta una frase entera), pausa el
video en ese punto y pulsa **+ Anotar error en el segundo actual**, en el panel derecho.

### ¿Y si el error no encaja en ningún tipo?

Elige **Otro…** y aparecerá un campo para que le pongas nombre tú: *música tapa la voz*,
*corte brusco*, *encuadre torcido*, *falta el logo*… lo que sea.

Esa etiqueta queda guardada: la próxima vez que elijas **Otro…** la tienes ahí abajo como
botón, a un clic. Úsalas siempre que puedas en vez de inventar una nueva cada vez — así el
reporte sale agrupado y el editor ve de un vistazo cuántas veces se repite el mismo problema.

### Cuando termines un clip

- **✓ Aprobar clip** si está limpio.
- **⚠ Necesita arreglos** si tiene errores. (Se marca solo al anotar el primero.)

Y pasa al siguiente. Puedes cerrar el navegador y seguir mañana: se guarda solo.

---

## Si los subtítulos van desfasados

A veces el texto va medio segundo antes o después de la voz. **No es un error del reel**,
es que el archivo de subtítulos está corrido. Se arregla así:

1. Pausa el video justo donde **empieza** una frase.
2. En el centro, haz clic en el **segundo** (el número gris de la izquierda) de esa frase.
   Se pone un borde amarillo: es la referencia.
3. Pulsa **Calibrar con el video**, en el panel derecho.

Si todos los reels van igual de corridos, pulsa **Aplicar a todos** y listo.

---

## Paso 3 · Entregar

Ve a la pestaña **3 · Reporte**. Ahí está todo ordenado por clip y por segundo.

Cuatro maneras de entregarlo, elige la que te pidan:

- **Descargar CSV** — para abrirlo en Excel o Google Sheets.
- **Descargar reporte HTML** — un archivo bonito para mandar por correo o imprimir.
- **Guardar en el registro (JSON)** — para el archivo histórico. **Hazlo siempre**, aunque
  además entregues otro formato.
- **Copiar como texto** — se copia al portapapeles listo para pegar en WhatsApp o Slack.

---

## Atajos que ahorran tiempo

| Tecla | Hace |
|---|---|
| `espacio` | play / pausa |
| `←` `→` | 2 segundos atrás / adelante |
| `Alt` + `↑` `↓` | clip anterior / siguiente |
| `Alt` + `A` | aprobar el clip |
| `Esc` | cerrar la ventana de anotación |

---

## Preguntas frecuentes

**¿Se sube algo a internet?**
No. Todo pasa dentro de tu navegador. Los videos ni siquiera se copian: se leen desde tu carpeta.

**¿Y si cierro sin querer?**
Se guarda solo. Al volver a abrir el link te ofrece retomar donde lo dejaste.
Ojo: los **videos** hay que volver a arrastrarlos, porque no se guardan (pesarían demasiado).

**¿Y si un clip no tiene video?**
Puedes revisar el texto igual. También puedes cargar ese video suelto desde el panel derecho.

**Un aviso automático está equivocado.**
Pasa: la máquina compara palabra por palabra y a veces se confunde con muletillas o cortes.
Pulsa **Está bien** y desaparece. Tú tienes la última palabra.

**No estoy seguro de si algo es un error.**
Anótalo con gravedad **Baja** y explica la duda en la nota. Mejor sobra que falta.

---

*REVISOR ESENCIA · Juan Pablo Villa + Claude*
