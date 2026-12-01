# Study Canvas

Workspace privado para estudiar con materiales propios y una conversación con IA siempre accesible, aunque el canvas se desplace.

## Funcionalidades
- Canvas de tarjetas libres, movibles por drag y editables en línea; cambios guardados automáticamente en el servidor.
- Chat lateral fijo, minimizable y restaurable desde un botón flotante; conserva la conversación en la sesión de página y la preferencia minimizada en el navegador.
- Zoom automático moderado según `devicePixelRatio` (la API no expone los PPI físicos con fiabilidad); recalcula al cambiar tamaño/orientación.
- Importa múltiples archivos TXT, Markdown, CSV, JSON, HTML y PDF con texto seleccionable; DOCX queda indicado para pegar su contenido. PDF escaneado requiere OCR externo.
- La IA usa el contexto de las tarjetas para resumir, explicar, relacionar conceptos y ampliar contenido.
- Exportación de tarjetas a Markdown.
- IA OpenAI Codex Responses API con la sesión OAuth almacenada en Hermes (`~/.hermes/auth.json`); el backend resuelve/renueva credenciales y nunca las entrega al navegador. Usa el modelo `gpt-6-luna` configurado en esta instalación.
- El proveedor recibe el texto de las notas al enviar explícitamente una consulta. El request usa `store=False`; los archivos no se suben aparte.
- La autenticación web del canvas sigue siendo el token habitual con cookie privada.

## Implementación
- `index.html`: shell de la app y panel conversacional persistente.
- `styles.css`: interfaz responsive oscura; panel de IA fixed y área canvas desplazable.
- `app.js`: editor visual drag/resize, import/export, carga inicial desde servidor y sincronización automática; localStorage se usa para caché/migración inicial.
- `server.py`: servidor loopback, API JSON de estado persistente (`data/canvas.json`) y proxy privado a Codex Responses.
- `data/canvas.json`: fuente de verdad del canvas, guardada atómicamente con permisos 0600 en carpeta privada 0700. `.gitignore` excluye textos del versionado.
- `icon.svg`: favicon.

## Ejecución local
`python3 server.py` (127.0.0.1:3098)
