# Study Canvas

Workspace privado para estudiar con materiales propios y una conversación con IA siempre accesible, aunque el canvas se desplace.

## Funcionalidades
- Biblioteca de notas en lista ordenada, con título, vista previa y botón para abrir cada documento; el material previo se conserva y sus antiguas coordenadas no afectan la vista. Eliminar una nota requiere confirmación. Los cambios se guardan automáticamente en el servidor.
- Cada tarjeta abre un editor inmersivo a pantalla completa: título editable, formato **T1/T2/T3/¶** para convertir el párrafo seleccionado en título, subtítulo, subsección o texto normal, selección resaltable y guardado automático de texto enriquecido. Al abrir texto sin formato, encabezados Markdown `#` a `######` y `\\section{...}` se convierten en títulos editables.
- El botón **Deshacer** restaura versiones anteriores del documento incluso después de recargar; conserva hasta 12 pasos por tarjeta con un límite global de almacenamiento.
- **Aclarar selección** genera una explicación sin escribir una pregunta. Se puede marcar más de un pasaje pulsando **Usar como contexto** después de cada selección; todos se envían en orden a la IA y la explicación se inserta después del último pasaje. Los pasajes guardados se resaltan temporalmente sin modificar el documento y se limpian al aclarar, quitar el contexto o cerrar el editor. **Aclarar con mi pregunta** conserva el flujo con una duda escrita. Las preguntas generales van al chat lateral. Cada aclaración se puede eliminar.
- Las subaclaraciones se insertan dentro de la aclaración del pasaje seleccionado. Cada nivel se identifica por su color y cada rama tiene un control de plegado independiente; el estado se guarda sin sumar pasos al historial.
- **Buscar en internet y citar** usa el buscador configurado en Hermes para la pregunta escrita (no envía el documento al buscador). Solo se enlazan referencias devueltas por la búsqueda; si no respaldan la respuesta, se indica.
- El editor de pantalla completa acepta pegado HTML de Word y otras apps: normaliza títulos, énfasis, colores, listas y tablas de texto. Se conserva el formato compatible al guardar y deshacer; se descartan imágenes y diseño de página.
- **Editar documento con IA** propone parches de texto sobre fragmentos exactos. Los cambios se muestran en rojo y verde y solo se guardan al aceptarlos. La misma casilla de búsqueda permite consultar fuentes y mostrar sus enlaces en la revisión; se pueden descartar o revertir con **Deshacer**.
- Las ecuaciones y símbolos se renderizan con KaTeX local, tanto en el editor como en las respuestas del chat IA (`\\(...\\)`, `\\[...\\]`, `$...$`, `$$...$$`); también normaliza fórmulas Unicode del material guardado. El LaTeX fuente se conserva al guardar. Las respuestas del chat se insertan como texto antes de renderizar, sin interpretar HTML enviado por el modelo.
- Al pegar texto o HTML enriquecido en el editor, se aplica KaTeX inmediatamente (incluidas fórmulas cuyos delimitadores llegan separados entre spans de formato). También se envuelven comandos TeX sueltos reconocibles como `\mathbb{Q}_p`, tanto en material pegado como en notas anteriores al abrirlas. Se preserva el cursor y se guarda TeX fuente, no el HTML generado por KaTeX. Las fórmulas que llegan solo como imagen o MathML sin fuente TeX no pueden reconstruirse automáticamente.
- El editor tiene un botón **Modo oscuro / Modo claro** que cambia únicamente la presentación, sin alterar el documento; recuerda la elección en el navegador y usa la preferencia del sistema la primera vez. Las notas de PDFs públicos ofrecen **Ver PDF original** para contrastar símbolos y fórmulas.
- `pdftotext` no reconstruye fielmente superíndices, subíndices, alfabetos matemáticos ni fórmulas complejas. La nota de ejemplo «The Minimum Description Length Principle — fórmulas recuperadas (IA)» se creó aparte, contrastando imágenes del PDF con el texto y validando los delimitadores de KaTeX; es una transcripción asistida, no exacta, y debe comprobarse con el PDF original. La nota anterior (con posibles ediciones del usuario) se conserva intacta. La importación normal de otros PDFs aún no hace transcripción matemática por IA.
- El botón **Usar como contexto** acumula rangos del DOM con resaltado transitorio mediante CSS Highlight API; la selección no se guarda en `rich_html`. La última selección determina dónde se inserta la aclaración, y los rangos se validan antes y después de la consulta.
- Chat lateral fijo, minimizable y restaurable desde un botón flotante; en pantallas chicas se inicia minimizado si no hay preferencia previa, para no cubrir la lista. Conserva la conversación en la sesión de página y la preferencia minimizada en el navegador.
- Zoom automático moderado según `devicePixelRatio` (la API no expone los PPI físicos con fiabilidad); recalcula al cambiar tamaño/orientación.
- Importa múltiples archivos TXT, Markdown, CSV, JSON y HTML. Para PDF, permite subir un archivo local o usar **PDF desde URL** (HTTPS público): el servidor descarga hasta 8 MB y extrae texto seleccionable con `pdftotext`, creando una nota editable con título y fuente. Hasta 500.000 caracteres de texto por nota y 5 MB para el conjunto guardado; no almacena el PDF original ni conserva su diseño, imágenes o fórmulas vectoriales. La IA recibe como máximo 100.000 caracteres de contexto por consulta, aunque la nota completa sigue siendo editable. PDF escaneado requiere OCR externo. DOCX queda indicado para pegar su contenido.
- La IA usa el contexto de las tarjetas para resumir, explicar, relacionar conceptos y ampliar contenido.
- Exportación de tarjetas a Markdown.
- IA OpenAI Codex Responses API con la sesión OAuth almacenada en Hermes (`~/.hermes/auth.json`); el backend resuelve/renueva credenciales y nunca las entrega al navegador. Usa el modelo `gpt-6-luna` configurado en esta instalación.
- El proveedor recibe el texto de las notas al enviar explícitamente una consulta. El request usa `store=False`; los archivos no se suben aparte.
- La autenticación web del canvas sigue siendo el token habitual con cookie privada.

## Implementación
- `index.html`: shell de la app y panel conversacional persistente.
- `styles.css`: interfaz responsive oscura, lista vertical de notas y panel lateral de IA.
- `app.js`: lista de notas con vista previa, import/export, persistencia en servidor y límite global del historial sincronizado; mantiene el formato de datos anterior.
- `editor.js` / `editor.css`: editor a pantalla completa, contexto de selección, historial de versiones y botón deshacer, inserción/borrado de aclaraciones, formato responsive y agrupación de bloques TeX repartidos en varios párrafos.
- `math-support.js`: normaliza fórmulas simples y restaura TeX antes de persistir.
- `vendor/katex/`: KaTeX 0.19.1, auto-render, fuentes locales y licencia.
- `server.py`: servidor loopback, persistencia atómica, saneamiento de HTML e historial sincronizado, ruta `/api/import-pdf` y proxy privado Codex.
- `pdf_import.py`: validación de URL pública HTTPS, descarga acotada sin redirecciones y extracción de texto por `pdftotext`; archivos locales comparten el mismo extractor.
- `data/canvas.json`: contenido privado persistente, incluido el historial de deshacer (directorio 0700 y archivo 0600), ignorado por Git.
- `tests/test_rich_html.py`: pruebas de saneamiento HTML, historial persistido, límites y presupuesto.

## Pruebas
`python3 -m unittest discover -s tests -v`

## Ejecución local
`python3 server.py` (127.0.0.1:3098)
