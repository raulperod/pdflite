---
name: PDFLITE
description: Caja de herramientas PDF autoalojada; las 19 herramientas cuelgan de un tablero de sombras y se trabajan en el banco.
colors:
  trazo: "#f2c230"
  tablero: "#26292c"
  tablero-agujero: "#1a1c1e"
  sobre-tablero: "#f2efe4"
  placa: "#151515"
  placa-texto: "#cfcabb"
  banco: "#e7e8e3"
  banco-borde: "#c9cbc3"
  hoja: "#ffffff"
  tinta: "#151515"
  tinta-2: "#4a4d47"
  corte: "#d2372c"
  corte-fondo: "#fbe9e6"
  corte-texto: "#8a1f16"
  hecho: "#2f6b45"
  hecho-fondo: "#e4efe6"
  apagado: "#6f716a"
  apagado-borde: "#a7a99f"
  placa-borde: "#4a463a"
  placa-tenue: "#a19c8e"
  placa-claro: "#f4f1e6"
  led: "#5bc27a"
  apagado-fondo: "#f1f2ee"
  hoja-borde: "#e4e5e0"
  resalte: "#fffbe9"
  barra: "#9a9c95"
typography:
  display:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "0.01em"
  marca:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "26px"
    fontWeight: 800
    letterSpacing: "0.06em"
  title:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "20px"
    fontWeight: 800
    letterSpacing: "0.04em"
  herramienta:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.04em"
  boton:
    fontFamily: "'Barlow', system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  label:
    fontFamily: "'Barlow', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
  rotulo-panel:
    fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.16em"
  body:
    fontFamily: "'Barlow', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  body-fuerte:
    fontFamily: "'Barlow', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
rounded:
  recto: "0px"
  contorno: "14px"
  contorno-compacto: "10px"
spacing:
  campo: "6px"
  apretado: "10px"
  medio: "14px"
  comodo: "20px"
  zona: "32px"
  banco: "40px"
components:
  button-primary:
    backgroundColor: "{colors.trazo}"
    textColor: "{colors.tinta}"
    typography: "{typography.boton}"
    rounded: "{rounded.recto}"
    padding: "0 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.trazo}"
  button-primary-disabled:
    backgroundColor: "transparent"
    textColor: "{colors.apagado}"
  button-secondary:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    typography: "{typography.boton}"
    rounded: "{rounded.recto}"
    padding: "0 20px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.trazo}"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.tinta}"
    typography: "{typography.boton}"
    padding: "0 8px"
    height: "44px"
  control:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    rounded: "{rounded.recto}"
    padding: "8px 12px"
    height: "44px"
  segmento:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    typography: "{typography.boton}"
    rounded: "{rounded.recto}"
    padding: "0 16px"
    height: "44px"
  segmento-activo:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.trazo}"
  rotulo-panel:
    backgroundColor: "{colors.trazo}"
    textColor: "{colors.tinta}"
    typography: "{typography.rotulo-panel}"
    padding: "4px 9px 3px"
  contorno-herramienta:
    backgroundColor: "transparent"
    textColor: "{colors.trazo}"
    rounded: "{rounded.contorno}"
    size: "90px"
  albaran:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    padding: "13px 16px 13px 20px"
  placa:
    backgroundColor: "{colors.placa}"
    textColor: "{colors.placa-texto}"
    padding: "0 32px"
    height: "58px"
---

# Design System: PDFLITE

## Overview

**Creative North Star: "El tablero de sombras"**

PDFLITE es un taller, no un catálogo. Las 19 herramientas cuelgan de un tablero perforado grafito, cada una dentro de su silueta amarilla con un número pintado (01 a 19) que es a la vez su atajo de teclado. Tomar una herramienta deja su contorno vacío, a trazos, con el aviso "ABIERTA"; el tablero se compacta en una franja y la herramienta se trabaja abajo, sobre el banco de acero claro, con hojas reales. Esc la vuelve a colgar. Arriba, una placa de máquina negra declara el servidor local y los límites reales.

El mundo se divide en tres zonas de color plano que nunca se mezclan: placa negra, tablero grafito con trazo amarillo, banco claro con tinta negra. Todo el ornamento es funcional: la rejilla de agujeros es el tablero, el amarillo es el contorno de lo que se puede tomar, el rojo es el corte. Los controles son rectos, de borde de 2 px, con rótulos en Barlow Condensed en mayúsculas; las únicas esquinas redondeadas son las de las siluetas. La densidad es de herramienta de trabajo: todo a la vista, sin asistentes ni tarjetas decorativas.

El sistema rechaza la rejilla de baldosas con iconos sobre blanco que publica toda la categoría, y también el aspecto frío de ERP y el juguetón.

**Key Characteristics:**
- Tres zonas planas: placa (negro), tablero (grafito perforado), banco (acero claro).
- Amarillo cromo solo como trazo: siluetas, rótulos de panel, botón primario e inversión al pasar el ratón.
- Número fijo por herramienta = atajo; el hueco vacío marca la herramienta en uso.
- Controles rectos de 2 px de borde; esquinas de 14 px solo en contornos.
- Hojas blancas con sombra de papel como único objeto elevado.
- Movimiento mínimo: un asentamiento de 0,18 s y el despegue de la silueta.

## Colors

Color plano por zonas: grafito y negro con un único acento amarillo cromo, banco neutro cálido-acero, y rojo y verde reservados a estados.

### Primary
- **Amarillo cromo de trazo** (`trazo`): siluetas y contornos del tablero, números pintados, rótulos de panel, marca PDFLITE, botón primario y el texto de todo estado invertido (fondo tinta, texto amarillo). También el halo de foco de los campos y la selección de texto.

### Secondary
- **Rojo de corte** (`corte`): la acción destructiva o divisoria. Línea de corte entre hojas, tijera del hueco, marca y aspa de las páginas a eliminar, borde de error y asterisco de obligatorio. Su fondo (`corte-fondo`) y texto (`corte-texto`) solo en alertas y mensajes de error.
- **Verde de hecho** (`hecho`, `hecho-fondo`): confirmación de resultado (icono del resultado, alerta de éxito). El LED de "Servidor local" de la placa es un verde propio más luminoso, sin tokenizar.

### Neutral
- **Grafito de tablero** (`tablero`) con **agujero** (`tablero-agujero`): fondo del tablero; la rejilla de agujeros de 25 px se dibuja con un gradiente radial.
- **Hueso sobre tablero** (`sobre-tablero`): nombres de herramienta sobre el grafito.
- **Negro de placa** (`placa`) y **texto de placa** (`placa-texto`): la cabecera de máquina.
- **Acero de banco** (`banco`) y **borde de banco** (`banco-borde`): fondo del área de trabajo; el borde sirve como filete inferior de 1 px de fichas y albaranes y como trazo discontinuo de vacíos.
- **Hoja** (`hoja`): papel blanco para hojas, campos, fichas, resultado y albaranes.
- **Tinta** (`tinta`) y **tinta secundaria** (`tinta-2`): texto principal y secundario en el banco (la secundaria mantiene 7:1 sobre el banco); la tinta es también el color de borde y de foco.
- **Apagado** (`apagado`, `apagado-borde`, `apagado-fondo`): estados deshabilitados y placeholder.
- **Placa** (`placa-borde`, `placa-tenue`, `placa-claro`, `led`): bordes, texto secundario y entrada de la barra superior; el LED verde marca el servidor local.
- **Auxiliares** (`hoja-borde`, `resalte`, `barra`): filetes dentro del papel, zona de subida activa y barra de desplazamiento.

### Named Rules
**The Una Zona, Un Color Rule.** Cada zona tiene su fondo plano: placa negra, tablero grafito, banco acero. No se usan degradados de fondo ni transiciones de color entre zonas.

**The Trazo Amarillo Rule.** El amarillo es trazo y señal, nunca relleno de superficie: en el banco solo aparece en el botón primario, en el halo de foco, en las rayas de la cinta de carga y como texto de estados invertidos.

**The Inversión Rule.** El estado activo y el hover de cualquier control rectangular del banco es la inversión tinta + amarillo (fondo `tinta`, texto `trazo`). No se inventan hovers de otro color.

**The Rojo Es Corte Rule.** El rojo marca solo cortes, eliminación y error. Nunca decora.

## Typography

**Display Font:** Barlow Condensed (con Arial Narrow, sans-serif), pesos 600/700/800
**Body Font:** Barlow (con system-ui, sans-serif), pesos 400/500/600

Ambas autoalojadas con @fontsource: ninguna petición a terceros, coherente con el principio de que el documento no sale de casa.

**Character:** La condensada en mayúsculas es la rotulación pintada del taller: compacta, legible a distancia, industrial sin frialdad. Barlow redonda lleva las descripciones y los datos con cifras tabulares.

### Hierarchy
- **Display** (800, 40px, 1.05, mayúsculas): título de la herramienta en el banco y del banco vacío. Uno por vista.
- **Marca** (800, 26px, 0.06em, amarillo): PDFLITE en la placa.
- **Title** (800, 20px, mayúsculas): título del resultado; nombres de herramienta grandes (700, 20px).
- **Herramienta** (700, 16px, 1.05, mayúsculas): nombre bajo cada silueta; 12px en la franja compacta, 13px en móvil.
- **Botón** (Barlow 600, 17px, caja normal): todos los botones, mín. 44px de alto; 19px y 700 en el botón ancho.
- **Label** (Barlow 700, 16px, caja normal): etiquetas de campo, leyendas, opciones de barra segmentada (600), subtítulos de bloque, «Más opciones».
- **Rótulo de panel** (700, 13px, 0.16em, mayúsculas): nombre de categoría pintado sobre la placa amarilla del panel.
- **Body** (400, 16px, 1.5, cifras tabulares): descripciones (máx. 60 a 65ch) y ayudas, también a 16px en `tinta-2`. Nombres de archivo en 600, partidos por `_ - .` y nunca a mitad de palabra.

### Named Rules
**The Rótulo Condensado Rule.** La condensada mayúscula es la rotulación pintada del taller y se reserva para lo que se lee de lejos: títulos de herramienta, nombres bajo las siluetas, rótulos de panel, «LISTO», «PARTE 1» y la cabecera de «Tus resultados». Todo lo que se toca o se lee de cerca (botones, etiquetas, opciones, ayudas, avisos) va en Barlow en caja normal, para que lo lea cualquier persona, también con vista cansada.

**The Cifra Tabular Rule.** Números de página, tamaños y límites usan cifras tabulares; los números grandes de ficha y de lectura de deslizador van en condensada 700 a 800.

## Layout

Pila vertical de tres zonas a todo el ancho: placa (58px de alto mínimo, márgenes laterales de 32px), tablero, banco. El tablero es una rejilla de 4 paneles (`minmax(480px, 1.6fr) 1fr .8fr 1fr`) separados por un listón amarillo de 4px a la izquierda; el primer panel (uso diario) dispone sus tres herramientas en 2+1 con contornos de 156px y nombres de 22px, de modo que llenan la altura del panel; el resto lleva siluetas de 90px, con huecos de 14 a 16px. Por debajo de 1180px el tablero pasa a dos columnas de paneles (el 2+1 se mantiene desde 701px) y por debajo de 700px a una sola, con las tres herramientas frecuentes en fila a 96px. Con una herramienta en el banco, el tablero se compacta en una franja de siluetas de 56px en una sola fila.

El banco es una rejilla de dos columnas: área de trabajo flexible a la izquierda y columna de albaranes de 340px a la derecha, separadas 36px; márgenes de 40px arriba, 32px a los lados y 48px abajo. Los formularios se apilan con 20px; los campos se reparten en columnas automáticas de 220px mínimo. Las hojas de página son de 104px con su número debajo y la parte encima.

Adaptación: entre 1181 y 1620px la franja compacta baja el cuarto panel a una segunda línea; por debajo de 1180px el tablero pasa a dos columnas y los albaranes bajan bajo el trabajo; por debajo de 700px la placa se parte en líneas con el buscador a todo el ancho, el tablero va en una columna sin listones (siluetas de 72px, grandes de 96px), la franja compacta se desplaza en horizontal manteniendo el hueco a la vista y los márgenes laterales bajan a 16px.

## Elevation & Depth

El mundo es plano por zonas. La profundidad solo pertenece a dos cosas físicas: el papel y la herramienta que se levanta. No hay sombras de tarjeta ni de botón.

### Shadow Vocabulary
- **Sombra de hoja** (`--sombra-papel`: `0 1px 1px rgba(0,0,0,.12), 0 8px 16px -10px rgba(0,0,0,.4)`): hojas de página sobre el banco; un único valor para todo el papel. Su versión como filtro (`--sombra-papel-filtro`) se aplica a las miniaturas contenidas en un cuadrado, para que la sombra siga la hoja y no el cuadrado; se aplica al envoltorio de la hoja, que no gira, para que caiga siempre hacia abajo.
- **Filete de banco** (`box-shadow: 0 1px 0 var(--banco-borde)`): archivo elegido, filas de la lista de archivos y albaranes; asienta el papel sin elevarlo.
- **Despegue de silueta** (`--sombra-despegue`, `filter: drop-shadow(0 7px 4px rgba(0,0,0,.55))` con `translateY(-5px)`): al pasar el ratón o enfocar una herramienta del tablero, la silueta se levanta de su contorno.
- **Marcado** (`box-shadow: 0 0 0 3px` en `tinta`, o `corte` al eliminar): anillo de selección de una hoja.
- **Halo de foco de campo** (`outline: 3px solid tinta` más `box-shadow: 0 0 0 7px trazo`).

### Named Rules
**The Solo Papel Se Eleva Rule.** Solo las hojas y fichas de papel llevan sombra. Botones, campos, paneles y alertas son planos con borde.

## Shapes

Rectos por defecto: todos los controles, campos, segmentos, alertas, resultado y fichas tienen 0 de radio y borde sólido de 2px en tinta (1.5px en botones pequeños de mover y girar). La única curva del sistema es el contorno de la silueta en el tablero (14px; 10px en la franja compacta), trazado a 2.5px en amarillo. El trazo discontinuo tiene significado: contorno de herramienta ausente, zona de subida, destino de arrastre, vacío de albaranes y la línea de corte entre hojas. El albarán lleva una perforación discontinua vertical a la izquierda, como un talón. El LED de la placa es el único círculo.

## Components

### Buttons
Rotulados y rectos, como interruptores de taller.
- **Shape:** rectos (0px), borde de 2px en tinta, alto mínimo de 44px.
- **Primary:** fondo amarillo de trazo, texto tinta, Barlow 600 a 17px, 0 20px. El ancho (`boton--ancho`) ocupa el formulario con 54px y 19px a 700.
- **Hover / Focus:** inversión a fondo tinta y texto amarillo en 0.15s; foco con contorno de 3px en tinta separado 3px.
- **Secondary:** fondo hoja con la misma inversión al pasar.
- **Texto:** sin borde, subrayado de 2px separado 4px (otro documento, descargar).
- **Disabled:** igual en primario y secundario: transparente, borde `apagado-borde`, texto `apagado`.
- **Cerrar herramienta:** transparente, de 44px y 0 16px; Esc hace lo mismo.

### Chips
- **Segmentos:** barras segmentadas de opciones a la vista; celdas rectas de 2px que solapan su borde (-2px). La activa invierte a tinta + amarillo. Foco visible en el segmento con contorno de 3px.

### Cards / Containers
- **Corner Style:** rectos.
- **Background:** hoja blanca sobre el banco.
- **Shadow Strategy:** filete de banco para filas; sombra de hoja solo para miniaturas de página (ver Elevation & Depth).
- **Border:** el resultado lleva borde de 2px en tinta; el albarán nuevo, un borde interior de 2px en tinta que desaparece al descargarlo.
- **Internal Padding:** 10 a 18px.

### Inputs / Fields
- **Style:** fondo hoja, borde de 2px en tinta, 0 de radio, 44px de alto, Barlow 500 a 16px. Etiqueta encima en Barlow 700 a 16px; ayuda debajo a 16px en `tinta-2`.
- **Focus:** contorno de 3px en tinta más halo amarillo de 7px.
- **Error / Disabled:** error con borde `corte` y mensaje en `corte-texto`; deshabilitado con borde `apagado-borde` y fondo gris muy claro. Los selects dibujan su propia flecha con dos gradientes. Los deslizadores llevan lectura en vivo del valor en condensada 700 18px.

### Navigation
- **Placa:** negra, 58px; marca amarilla, datos en condensada 600 14px mayúscula (servidor local en blanco con LED verde), buscador con borde de 1px que se vuelve amarillo al enfocar y atajo `/` en `kbd`.
- **Tablero:** es la navegación. Cada herramienta es un botón con silueta, número y nombre; la búsqueda atenúa las no coincidentes a 0.28 de opacidad. La herramienta activa queda marcada con `aria-current` y su contorno a trazos.

### Silueta de herramienta (firma)
Contorno redondeado de 14px y 2.5px en amarillo con la silueta SVG propia (rejilla 48x48) a 62% de su tamaño y el número de dos cifras arriba a la izquierda. Hover: la silueta se levanta 5px con sombra (`--sombra-despegue`). Foco de teclado: un anillo de 3px en `sobre-tablero` a 7px del contorno (5px en la franja compacta), sin despegue, para que el foco nunca se confunda con el ratón. Tomada: contorno discontinuo, silueta solo en trazo discontinuo, nombre en amarillo y aviso "ABIERTA".

### Rótulo de panel
Placa amarilla con el nombre de la categoría en tinta, condensada 700 13px con tracking de 0.16em, colgada en el borde superior del panel junto al listón amarillo.

### Hojas en el banco
Miniaturas A4 de 104px con sombra de hoja, número debajo y "PARTE N" encima. Entre hojas, un hueco de 26px que al pasar muestra una línea discontinua y la tijera; un corte fijado se pinta en rojo. Las hojas seleccionables se marcan con anillo de 3px en tinta y marca cuadrada; al eliminar, anillo rojo, imagen al 35% y aspa diagonal roja.

### Barra segmentada
Las elecciones de hasta tres opciones (nivel de compresión, formato, tipo de marca, modo de división, tamaño y orientación de página) se muestran como una barra de botones unidos con borde de 2px en `tinta`; la opción activa se invierte (`tinta` con texto `trazo`). Son radios nativos (accesibles por teclado). Ocupa la fila completa en la rejilla de campos; en móvil, si salta de línea, cada fila llena el ancho y se lee como una columna unida. Deshabilitada: `apagado-fondo`, `apagado-borde`, `apagado`. Componente: `ui/Segmentos.tsx`.

### Visor de miniatura
En Unir, Rotar, Reordenar y Crear desde imágenes las páginas son hojas sueltas, igual que en Dividir y Extraer: sin ficha alrededor, sombra de papel sobre la propia hoja (`--sombra-papel-filtro`, que sigue su forma real) y número debajo en condensada 700. Cada hoja vive en un cuadrado fijo (máx. 160px), contenida y apoyada en la base (`object-fit: contain; object-position: center bottom`): vertical, apaisada o girada, siempre cabe y todas las hojas de una fila comparten línea de apoyo y altura de controles. Al girar, gira la propia hoja sobre su centro y su envoltorio toma la forma girada (vertical o apaisada), de modo que sigue apoyada en la línea común y centrada sobre su número. La sombra va en ese envoltorio, que no gira: la luz siempre viene de arriba, a 0, 90, 180 o 270°. La hoja girada se señala con su ángulo invertido (`tinta` con texto `trazo`), no con un recuadro. Los controles que pertenecen a una hoja (quitar) se anclan a la esquina real de la hoja, no a la del cuadrado. Componente: `HojaMiniatura.tsx`.

### Color y deslizador
El color es una muestra cuadrada de 44px con borde de 2px en `tinta`, sin lectura hexadecimal. El deslizador tiene pista de 6px en `tinta` y tirador cuadrado `trazo` con borde `tinta`. Donde una cifra no significa nada para quien la usa (opacidad, grados, puntos), se sustituye por tres palabras en barra segmentada: «Suave / Media / Fuerte», «Recta / En diagonal / Vertical», «Pequeña / Mediana / Grande».

### Lenguaje y ayudas (para cualquier usuario)
El taller vive en la forma (tablero, siluetas, hojas sobre el banco), no en las palabras: todo el texto habla en lenguaje llano. Paneles: «Lo más usado», «Páginas y documentos», «Reducir y convertir», «Proteger y revisar». Cerrar una herramienta es «Cerrar»; la lista de la derecha es «Tus resultados»; la herramienta abierta lleva el aviso «ABIERTA». Las tres herramientas de «Lo más usado» muestran su descripción bajo el nombre; las demás la muestran al pasar el ratón o al enfocarlas (no dependen de `title`). Los números 01–16 son una pista discreta de atajo (12px al 70 %), y desaparecen si el usuario desactiva los atajos. Las opciones técnicas se eligen en palabras: calidad de imagen «Ligera / Normal / Alta» en lugar de DPI, formato de numeración con ejemplos «1, 2, 3… / 1/10 / Página 1 de 10» en lugar de `{n}`. Un solo verbo por acción: «Girar» (nunca «rotar») en el tablero, el título y los botones («Girar todas a la izquierda», «Guardar las páginas giradas»); el giro de cada hoja se dice en palabras («Sin girar», «Derecha», «Del revés», «Izquierda»). Los números siguen el orden en que se ven en el tablero. Bajo todo botón que transforma un documento: «Tu archivo original no cambia: descargarás una copia nueva.» (`NotaOriginal.tsx`).

### Pantalla de inicio
La pregunta «¿Qué quieres hacer con tu PDF?» y los tres pasos (cuadro `trazo` con número `tinta`, en fila) van sobre el propio tablero, encima de las herramientas que explican. El tablero arranca resumido: solo «Lo más usado» y un botón con contorno `trazo` «Ver las otras 16 herramientas» con una línea de ejemplos; la preferencia se recuerda en el navegador y al buscar se ven siempre las 19. En el banco quedan una pista para el buscador y el interruptor de atajos. La privacidad se dice solo en la placa y en la zona de subida.

### Repetir, ver antes y decidir
- **Revisión al elegir:** el archivo se comprueba nada más elegirlo (páginas, si está dañado o protegido), no al final. Cerrar el aviso de un archivo dañado devuelve la zona de subida.
- **Una sola salida tras el resultado:** «Descargar» (recibe el foco), «Hacer lo mismo con otro archivo» (conserva las opciones y enfoca la zona de subida) y «Empezar de cero» como botón de texto. Mientras hay resultado o error, la barra del archivo no ofrece «Cambiar archivo». Cambiar una opción retira el «Listo» anterior.
- **Más opciones:** lo poco frecuente (tamaño de letra, inclinación, color) va plegado en `<details>` «Más opciones».
- **Posición sobre la hoja:** se elige pulsando en un dibujo de página 3×3 (radios nativos), con el nombre del sitio al lado (`SelectorPosicion.tsx`).
- **Vista previa:** Marca de agua y Números de página muestran la página 1 con el cambio encima, con la misma geometría que el servidor; la marca nunca se sale de la hoja (`VistaPrevia.tsx`).
- **Ver en grande:** cada hoja de Dividir, Extraer, Eliminar y Girar lleva una lupa de 36px que la abre en un `<dialog>` nativo (`VisorGrande.tsx`).

### Contraseñas y recuperación
La contraseña de un PDF solo se pide cuando el servidor dice que la necesita. Todo campo de contraseña lleva «Mostrar». Proteger pide repetirla y avisa de que no se puede recuperar. Cerrar una herramienta no pierde lo cargado: aparece el aviso «Has cerrado … · Volver a abrirla · Descartar». Esc dentro de un campo solo sale del campo. Los errores ofrecen «Elegir otro archivo». Componentes: `ui/Clave.tsx`, `AperturaPdf.tsx`.

### Accesibilidad de uso
Enlace «Saltar al área de trabajo»; al abrir una herramienta el foco va a su título; al reordenar se anuncia «archivo, posición X de N» y el foco sigue al elemento. Botones de mover, quitar y girar de 44px, con la × separada de las flechas; la flecha que no se puede usar desaparece (no se queda pálida). Huecos de corte de 44px con tijeras siempre visibles en `tinta-2`. Un error nuevo recibe el foco. En móvil, «Cerrar» flota abajo a la derecha (fondo `tinta`, texto y borde de 2px en `trazo`, sin sombra: solo el papel se eleva). Todos los botones llevan `type` explícito (dentro de un formulario, un botón sin tipo envía). En móvil la franja de herramientas se desvanece en el borde para indicar que se desplaza.

### Albarán
Talón de trabajo terminado: hoja blanca con perforación discontinua a la izquierda, nombre del archivo en 600, herramienta y tamaño en 14px `tinta-2`, y "DESCARGAR" como botón de texto subrayado. Persisten mientras dure la sesión.

### Cinta de carga
Barra de 8px con rayas diagonales tinta y amarillo que avanzan en bucle (0.6s), bajo un rótulo condensado en mayúsculas.

## Ui-kit

Las piezas están en `frontend/src/ui/`, cada una con sus estilos al lado, y todas las pantallas se montan con ellas. Se ven juntas, con sus variantes, en `/catalogo.html` con el servidor de desarrollo; esa página no se publica.

- **Botones:** `Boton` (primario, secundario, texto, enlace, colgar, tablero), `BotonIcono` (redondo, plano, borde).
- **Formularios:** `Campo`, `Entrada`, `Clave`, `Lista`, `Segmentos`, `Interruptor`, `Deslizador`, `Color`, `ElegirArchivo`.
- **Estados:** `Alerta`, `Cargando`, `Progreso`.
- **Papel y archivos:** `ZonaSubida`, `Ficha`. **Dibujos:** `Icono`.

Reglas, que comprueba `frontend/src/coherencia.test.ts`:
- Una pantalla no escribe `<button>`, `<input>` ni `<select>`. Si a una pieza le falta algo, se le añade una variante y su muestra en el catálogo. Las excepciones están en la prueba, con su motivo.
- Las piezas no aceptan `style` y no saben nada de PDF ni del servidor.
- Los colores solo se escriben en `estilos/variables.css`, y cada clase es de un solo archivo.

## Do's and Don'ts

### Do:
- **Do** mantener las tres zonas planas: placa `placa`, tablero `tablero` con rejilla de agujeros de 25px, banco `banco`.
- **Do** usar la inversión tinta + amarillo para hover y estado activo de botones, segmentos y botones de mover o girar.
- **Do** rotular en Barlow Condensed mayúscula con tracking (0.04em a 0.16em) y explicar en Barlow en caja normal.
- **Do** dar a toda herramienta nueva una silueta SVG propia en la rejilla 48x48 y un número fijo que sea su atajo.
- **Do** usar borde de 2px en tinta y 0 de radio en todo control del banco, con alto mínimo de 44px.
- **Do** reservar la sombra de hoja para el papel y el despegue para la silueta tomada.
- **Do** ofrecer siempre la alternativa de teclado (mover arriba o abajo, girar) junto al arrastre.
- **Do** limitar el movimiento a transiciones de 0.15 a 0.25s con `cubic-bezier(.2, .8, .2, 1)` y anularlo con `prefers-reduced-motion`.

### Don't:
- **Don't** volver a la rejilla de baldosas con icono sobre fondo blanco para elegir herramienta.
- **Don't** redondear controles, campos o fichas; la curva de 14px es solo del contorno de la silueta.
- **Don't** usar el amarillo como relleno de superficies del banco ni el rojo fuera de corte, eliminación y error.
- **Don't** poner sombras en botones, campos, alertas o paneles.
- **Don't** cargar fuentes ni recursos desde terceros; las fuentes se sirven desde el propio servidor.
- **Don't** usar iconos de librería ni glifos de texto como iconos; todo icono es SVG propio de relleno.
