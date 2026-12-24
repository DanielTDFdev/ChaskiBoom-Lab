# ChaskiBoom-Lab

## 0.13.0

Entrenar con el tutor permite elegir Aprender o Practicar junto al color, el reloj y el nivel. El modo se guarda al comenzar para que cancelar la configuración no altere la preferencia anterior.

## 0.12.0

El menú de CPU y entrenamiento permite cambiar entre Aprender, Practicar y Jugar. Las variantes se muestran en copias de la posición para evitar que una amenaza o defensa de ejemplo altere el historial y los relojes. Dos jugadores queda al final del bloque Jugar.

## 0.11.0

Entrenar con el tutor y el enlace `?tutor` abren la configuración y la partida de la CPU con la ayuda encendida. Así comparten el tablero, el menú, los relojes, los sonidos y los 25 sets. Academia y progreso queda accesible desde la portada y mantiene los datos locales.

## 0.10.0

El tutor explica las jugadas de ambos colores con voz y flechas en el tablero contra la CPU. Podés apagarlo desde el menú sin reiniciar la partida. El entrenamiento adopta el escudo, las tipografías y los marcos de la portada para mantener la identidad del juego.

## 0.9.0

Se recuperaron la portada, los controles, el juego online, los relojes y los sonidos de BattleChess. El tablero 2D y el tutor comparten el selector de piezas. El análisis pedagógico de las partidas online queda disponible al terminar.

## 0.8.0

Se integraron las piezas, el tablero y los efectos de BattleChess con el tutor, con almacenamiento separado y despliegue independiente.

## Antecedentes de chess-mentor


## 0.8.0

- En Practicar, **Ver cómo defenderme** muestra una respuesta o una forma de prevenir el mate. Las flechas y el ejemplo no modifican la partida.
- El lado que tiene más material muestra la diferencia junto a las capturas. Se cuentan las piezas en el tablero para incluir promociones y respetar el historial.

## 0.7.2

- Practicar explica los riesgos desde el punto de vista del jugador. El puntaje se usa internamente para decidir cuándo avisar.
- El aviso deja visible el tablero y permite explorar amenazas de mate o ataques a piezas sin guardar la variante.

## 0.7.1

- Un único botón avanza la explicación visual y, en el último paso, ofrece darle el turno al rival. Así se evita saltar la guía por error.
- Las flechas izquierda y derecha recorren las jugadas guardadas. No intervienen en los diálogos, los ejemplos ni al escribir.

## 0.7.0

- La voz arranca desactivada incluso en instalaciones que la activaban solas. Se puede habilitar en Configuración sin cambiar el sonido de las piezas.
- Aprender muestra una frase, una flecha y una casilla por paso. En pausa, tocar el tablero avanza la explicación. Solo Continuar le da el turno al rival.
- Los ejemplos animados permiten avanzar, volver y ver posibles capturas sin modificar la partida.

## 0.6.4

- Daniela pronuncia «peón» y «peones» sin separar las vocales en dos palabras. La muestra de Configuración reproduce el mismo «Fijate en tu peón» de la partida.
- En las frases habladas y sus subtítulos se usa «tu oponente» para evitar que «rival» se escuche como «dival».

## 0.6.3

- Se amplió la corrección de Daniela a todas las erres fuertes, incluidas las de «rey», «rincón» y «respuesta». Se mantiene la erre suave de «para».
- En WebKit, la flecha y el resaltado se actualizan antes de reproducir la frase siguiente, incluso si el audio ya está en memoria.

## 0.6.2

- Se regrabaron las frases de Daniela con «rival», «torre», «peón» y las formas de «enrocar». Se simplificaron la indicación de la pieza y la explicación del enroque para evitar confusiones al escucharlas.

## 0.6.1

- Daniela es la voz predeterminada. Las preferencias explícitas se conservan. Hay 26 grabaciones nuevas para señalar amenazas, reconocer un mate y proponer alternativas con un tono más cercano.

## 0.6.0

- Daniela permite probar frases completas en español de Argentina. La muestra se puede escuchar antes de activar las grabaciones. La voz anterior cubre los textos que faltan y se puede recuperar en Configuración.

## 0.5.1

- Alex reutiliza más de 60 frases de uso frecuente y empieza a preparar la frase siguiente mientras se escucha la actual.

- La cabecera y Configuración muestran la versión del paquete. Si se activa una actualización en segundo plano, podés recargar la app con un botón sin interrumpir la partida automáticamente.

## 0.5.0

- Alex lee las explicaciones con Kokoro local. Podés escuchar la muestra antes de activar la descarga. Las últimas 16 frases se reutilizan para agilizar la repetición.

## 0.4.1

- La opción para probar otra respuesta se veía como texto suelto. Ahora aparece como botón principal desde el inicio del ejemplo y sigue disponible al seleccionar una pieza.

## 0.4.0

- En Aprender podés discutir la jugada del tutor sobre el tablero. El tutor advierte si la pieza queda expuesta, comprueba capturas y compara tu variante con la suya sin cambiar la partida.

## 0.3.2

- El tutor habla al jugar o pedir una demostración en Aprender, salvo que lo silencies. Recuerda tu elección y usa una voz local si el navegador no puede leer en español. El control de efectos de las piezas es independiente.

## 0.3.1

- En Aprender, «¿Qué harías vos?» reemplaza las pistas, el menú de preguntas y la comparación en otra ventana. El ejemplo termina solo y conserva el turno y el historial.
- El tablero empieza despejado. Si una jugada necesita revisión, se muestra el peligro en el tablero de la partida.

## 0.3.0

- En Aprender, podés ensayar dos movimientos desde la misma posición y ver cómo podría responder el rival sin tocar el historial.
- Las pistas y la voz señalan las piezas sin leer coordenadas. Se conserva la notación en el historial.
- Un toque sin arrastre ya no mueve una pieza si cambia el alto del texto.

## 0.2.5

- En Aprender, el texto usa las mismas frases que la voz. La frase que escuchás se resalta junto con su flecha, también al repetir una explicación. El resaltado desaparece cuando se detiene la lectura.

## 0.2.4

- En Aprender, cada frase del profesor muestra su propia flecha para que puedas seguir la explicación. Al terminar vuelven a aparecer todas. También funciona con «Volver a escuchar».

## 0.2.3

- En Aprender, «Volver a escuchar» repite la explicación de una jugada y vuelve a mostrar sus flechas sin avanzar la partida. Si falta la voz del navegador, podés seguir el texto y las flechas.

## 0.2.2

- En Aprender, el rival espera a que toques Continuar después de cada jugada tuya. Las flechas y la explicación quedan visibles durante la pausa.
- Nueva marca Chaskiboom con el subtítulo Chess Tutor, también en la aplicación instalable.

## 0.2.1

- Flechas automáticas en Aprender para los ejemplos, movimientos propios y del rival, amenazas y casillas cubiertas.
- Revisión desde el comentario, seguimiento de la narración y control de visibilidad guardado por navegador.

## 0.2.0

- Aprender es el modo inicial. El tutor comenta ambos lados y permite volver a leer las jugadas, con voz opcional del navegador.
- Practicar avisa solo ante posibles errores importantes. En Jugar, la revisión se habilita al terminar.
- Se puede cambiar el modo durante la partida y conservar el historial de la versión anterior.

## Correcciones de la versión 0.1

- Las 64 casillas mantienen sus dimensiones al seleccionar o arrastrar una pieza, incluso al mostrar destinos y capturas.

## 0.1.0

- Primera partida asistida contra Stockfish Lite con validación de chess.js, controles táctiles, sonido y temas claro y oscuro.
- Tutor con pistas progresivas, evaluación, flechas y avisos de piezas indefensas.
- Cuatro lecciones con corrección e historial local de partidas y progreso.
- PWA, créditos, pruebas de reglas y navegador, y flujo de GitHub Actions para Pages.
