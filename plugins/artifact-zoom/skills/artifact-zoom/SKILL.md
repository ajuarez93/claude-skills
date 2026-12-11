---
name: artifact-zoom
description: Agrega barra de zoom, pan con arrastre, pantalla completa y tema Mermaid (desde los tokens CSS) a los diagramas de un artifact HTML. Úsala cuando el usuario diga "zoom", "diagrama grande", "el Mermaid no se lee", "pan", "artifact con diagrama" o invoque /artifact-zoom, o cuando vayas a publicar un artifact con uno o más diagramas Mermaid o SVG grandes. No la uses para páginas de solo texto, tablas o sin diagrama.
version: 0.1.0
---

# Artifact zoom

Un bloque de CSS y JS que se pega **inline** en un artifact HTML y le da a cada diagrama Mermaid: barra de zoom (− / + / Restablecer), pan con scroll (rueda, barras o arrastre táctil; el bloque no trae arrastre con ratón), pantalla completa (Ampliar / Cerrar, Escape cierra) y colores tomados de los tokens CSS del artifact, así que sigue el tema claro y oscuro sin volver a dibujar.

## Cuándo usarlo
- Artifact HTML con uno o más diagramas Mermaid (flowchart, sequence, etc.) o SVG que no caben legibles en el ancho de la página.
- El usuario se queja de que el diagrama se ve chico, cortado o no se puede leer en el celular.

## Cuándo NO
- Páginas de texto, tablas o gráficas simples sin diagrama grande.
- Diagramas de 3 a 5 nodos que ya se leen bien: el bloque solo añade peso.

## Archivos del skill
- `assets/zoom.css` y `assets/zoom.js`: el bloque. Llevan los marcadores `ZOOM-BLOCK:CSS start/end` y `ZOOM-BLOCK:JS start/end`.
- El visor de artifacts no carga archivos externos: **copia el contenido de cada archivo inline** en el HTML (no uses `<link>` ni `<script src>`).

## Reglas
- No modifiques el bloque salvo los tokens del artifact (que viven fuera del bloque, en tu `:root`).
- Conserva los marcadores: permiten reemplazar el bloque entero cuando salga una versión nueva.
- Un solo bloque CSS y un solo bloque JS por página, aunque haya varios diagramas.

## Pasos

### 1. Define los tokens CSS
El bloque pinta todo con `var(--token)`. Defínelos en `:root` (tema claro) y redefínelos para el oscuro según la convención de tema del artifact (`prefers-color-scheme` y `[data-theme]`).

| Token | Significado |
|---|---|
| `--bg` | fondo de la página y de los nodos |
| `--surface` | fondo de tarjeta: contenedor, canvas y clusters |
| `--line` | bordes y líneas suaves |
| `--ink` | texto principal |
| `--ink-2` | texto secundario, flechas y aristas |
| `--org` | color de acento: borde de nodos y foco del teclado |
| `--body` | familia tipográfica (sin comillas dobles dentro del valor) |

Tokens para notas, activaciones y clases de estado. **Defínelos también**: si falta alguno, la regla con `!important` queda inválida y el elemento se pinta en negro.

| Token | Uso |
|---|---|
| `--gold` | borde de las notas |
| `--run-bg`, `--run-fg` | notas y clase `mid` |
| `--plan-bg` | activaciones y color secundario |
| `--bug-bg`, `--bug-fg` | clase `high` |
| `--plan-fg`, `--ok-bg`, `--ok-fg` | clases `low` y `ok` en `classDef` |

Ejemplo:

```css
:root {
  --bg:#f6f7f4; --surface:#ffffff; --line:#d9ded9; --ink:#17201b; --ink-2:#4a564f;
  --org:#00a85a; --body:system-ui,-apple-system,"Segoe UI",sans-serif;
  --gold:#a8841c; --run-bg:#fff4d6; --run-fg:#7a5a00; --plan-bg:#e9edf5; --plan-fg:#2d4a7a;
  --bug-bg:#fde8e8; --bug-fg:#9b1c1c; --ok-bg:#e3f5ea; --ok-fg:#14633a;
}
:root:not([data-theme="light"]) { color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg:#0f1512; --surface:#18211c; --line:#2c3a32; --ink:#e8efe9; --ink-2:#a3b2a8; --org:#2fd183;
  --gold:#e0b84a; --run-bg:#3a2f10; --run-fg:#f3d98a; --plan-bg:#1f2a3d; --plan-fg:#a9c1ee;
  --bug-bg:#3b1717; --bug-fg:#f5a3a3; --ok-bg:#12301f; --ok-fg:#8fe3b3; } }
:root[data-theme="dark"] { /* mismos valores oscuros */ }
```

### 2. Estructura HTML mínima
Una `section.flow` por diagrama, con `.canvas > .sizer > .inner > pre.mermaid`. La barra `.zoombar` **la crea el JS**; no la escribas.

```html
<section class="flow">
  <div class="canvas"><div class="sizer"><div class="inner">
    <pre class="mermaid">
flowchart LR
  A[Inicio] --> B{Decisión}
  B -->|sí| C[Hecho]
  B -->|no| D[Reintentar]
    </pre>
  </div></div></div>
</section>
```

### 3. Pega el bloque
- Copia `assets/zoom.css` completo dentro de un `<style>`, después de tus tokens.
- Copia `assets/zoom.js` completo en un `<script>` inline **al final de la página**, después de todos los `.flow`.
- Mermaid lo dibuja el visor de artifacts de forma nativa a partir de `pre.mermaid`: no cargues la librería.

### 4. Inicialización
Automática: el JS es una función que se ejecuta sola, crea la barra de cada `.flow`, mide el SVG cuando aparece (observa el DOM) y lo ajusta al ancho. No hay nada que llamar.

### 5. Varios diagramas
Repite la `section.flow` por cada diagrama; cada una tiene su propia barra y su propio zoom (los ids se numeran por posición). Usa un solo CSS y un solo JS. Solo un diagrama debe estar en pantalla completa a la vez.

### 6. Comportamiento
- **Ajuste inicial:** el diagrama se escala para caber en el ancho (nunca más de 100 %). Zoom de 25 % a 300 %; pantalla completa llega a 200 % al ajustar.
- **400 px:** el diagrama se reduce al ancho; el canvas y la barra no desbordan la página (la barra envuelve a varias filas). Acerca con `+` y desplaza (arrastre táctil) para recorrerlo. La pantalla completa respeta el área segura del teléfono.
- **Tema oscuro:** los colores salen de los tokens; al cambiar el tema el CSS recolorea el SVG y, si la librería mermaid está accesible, lo redibuja con la paleta nueva.
- **Opciones de Mermaid:** un `%%{init: {...}}%%` al inicio del diagrama se respeta; el tema siempre se fuerza a `base` con los tokens.
- **Clases de estado:** `classDef high`, `mid`, `low` y `ok` toman los colores de `--bug-*`, `--run-*`, `--plan-*` y `--ok-*`.
- **Extra:** el bloque también incluye una pista "Desplaza para ver más →" para contenedores `.tablewrap` y `th { white-space: nowrap }`. Si el artifact tiene tablas `th`, revisa que no se vean afectadas.
- **Requisito:** ningún ancestro de `.flow` debe tener `transform` o `filter`, o la pantalla completa (`position: fixed`) se ancla mal.

### 7. Verifica en el navegador
1. Abre el artifact en Chrome. Cada diagrama muestra la barra (`100 %`, −, +, Restablecer, Ampliar) y se ve completo.
2. Pulsa `+` varias veces: el porcentaje sube hasta 300 % y se detiene; `−` baja hasta el mínimo; Restablecer vuelve al ajuste.
3. Con zoom alto, desplaza el canvas (rueda, barras o arrastre táctil): se mueve sin mover la página. En escritorio arrastrar con el ratón no mueve el diagrama: es una limitación conocida del bloque.
4. Pulsa Ampliar: ocupa toda la pantalla; Escape o Cerrar regresa al estado anterior, con el mismo zoom y posición.
5. Cambia a tema oscuro: texto, nodos y flechas siguen legibles y no queda ningún elemento negro sobre negro.
6. Reduce la ventana a 400 px de ancho (emulación de dispositivo en DevTools): sin scroll horizontal en la página, la barra envuelve y el diagrama se ve al abrir.
7. Con varios diagramas, comprueba que cada barra afecta solo a su diagrama.
8. Revisa la consola: sin errores.
