# ChaskiBoom-Lab

Laboratorio de ajedrez 2D. El tablero, las piezas, los sonidos de jugada y los efectos de llegada y mate se adaptaron de [BattleChess](https://github.com/DanielTDFdev/BattleChess/tree/989db7179f6f7e31ab3331bc504356afce94b9a9), © 2026 Daniel Camargo. El [tutor de chess-mentor](https://github.com/DanielTDFdev/chess-mentor/tree/087f7445e217d79ebab1fab198d71c205749a523) usa el mismo set de piezas y las preferencias de sonido del juego.

## [Jugar en GitHub Pages](https://danieltdfdev.github.io/ChaskiBoom-Lab/)

En la portada elegí **Set de piezas** para ver los caballos de cada uno de los 25 estilos. También podés cambiarlo en **Menú → Piezas** durante la partida y en **Configuración → Piezas 2D** en la Academia.

- **Contra la CPU** ofrece seis niveles y elección de color. **Dos jugadores** permite compartir el dispositivo. En ambos modos podés elegir un cronómetro sin límite o una cuenta regresiva de 3+0, 3+2, 5+0, 10+0, 10+5 o 15+10. En 3+2 cada jugador dispone de tres minutos y suma dos segundos por jugada. Los relojes locales se detienen durante animaciones y diálogos. En dos jugadores, pulsá **Tutor** para explicar la última jugada de la posición que estás viendo.
- Durante la partida contra la CPU o el entrenamiento, elegí **Menú → Aprender, Practicar o Jugar**. La cabecera **Tutoría** muestra el modo activo aunque cierres el menú. Podés cambiar en cualquier turno. Se conservan el tablero, los relojes y el historial. Cambiar de modo descarta una propuesta sin confirmar y, si la CPU estaba esperando el fin de una explicación, le da el turno. El botón **Tutor** alterna entre Jugar y el último modo con ayuda.
- **Online** requiere conexión y acceso con Google. Elegí **Nueva partida**, seleccioná Blitz, Rápida o Por días y creá un enlace o invitá a un amigo. La invitación dura 24 horas. El blanco inicia la partida. En las partidas con reloj cada jugador tiene 30 segundos para hacer su primera jugada. La cuenta regresiva normal empieza después de esas dos jugadas. El tiempo online sigue corriendo si salís del tablero. El tutor se habilita al terminar para revisar las jugadas.
- **[Entrenar con el tutor](https://danieltdfdev.github.io/ChaskiBoom-Lab/?tutor)** abre la configuración de la CPU. Elegí **Aprender** para recibir una guía paso a paso o **Practicar** para recibir avisos de riesgo. En la misma pantalla elegí color, reloj y nivel. La primera vez se propone Aprender. **Comenzar** guarda el modo elegido y **Cancelar** conserva el anterior. Al comenzar, el tutor ya está activo en el mismo tablero, con los mismos sonidos, menú y 25 sets. Entrar a entrenar mantiene la preferencia del modo CPU normal. Cambiar el interruptor manualmente guarda la nueva elección.
- **[Academia y progreso](https://danieltdfdev.github.io/ChaskiBoom-Lab/?academia#cursos)** conserva los cursos y el historial. En la pestaña **Partida** podés retomar la partida asistida guardada en versiones anteriores.

### Modos del tablero contra la CPU

- **Aprender** muestra destinos y comenta las jugadas con flechas y voz opcional. Después de tu jugada usá **Continuar** o tocá el tablero para avanzar. El botón **‹** retrocede un paso. Al final, **Dar turno al rival** habilita la respuesta de la CPU.
- **Practicar** deja que juegues y avisa antes de confirmar una jugada que el motor considera muy costosa. Revisá **Mi idea**, **Amenaza** y, cuando hay una respuesta comprobada, **Defensa**. **Pensarlo de nuevo** vuelve a la posición real. **Jugar igual** confirma tu propuesta original.
- **Jugar** oculta los destinos, consejos y alertas del tutor. Al terminar podés revisar el historial y analizar la partida.

En los dos modos asistidos el análisis de riesgos se ejecuta en el dispositivo. Los relojes se pausan durante el análisis, la revisión de la propuesta y los comentarios sobre jugadas terminadas. Explorar destinos durante tu turno consume tiempo. Si falla el motor, podés confirmar o descartar la jugada sin evaluación.

### Datos online

La aplicación usa el servicio de Firebase de BattleChess con una sesión independiente. Los perfiles, apodos, preferencias de cuenta, amigos, presencia, invitaciones y chat se comparten con ese servicio. La lista de partidas del laboratorio se guarda en `users/<uid>/labGames` y solo admite identificadores `lab-`. La base de datos conserva el formato de BattleChess en `games/<id>`. El prefijo separa las listas en el cliente, no crea una base privada. Las partidas locales y el entrenamiento funcionan sin iniciar sesión. Nunca incluyas credenciales de administrador en el cliente.

## Ejecución

Usá Node.js 24 y npm desde la raíz del repositorio.

```sh
npm ci
npm run dev
```

Abrí la dirección que imprime Vite. Tocá una pieza y su destino o arrastrala. Elegí **Nueva partida** para cambiar color y dificultad.

## Modos de la pestaña Partida de Academia

- **Aprender** se activa al empezar por primera vez y al recuperar partidas de la versión anterior. Tocá una pieza para explorar un destino legal. Después de cada jugada tuya, el rival espera. Tocá **Continuar** para avanzar una explicación por vez. En el último paso, el mismo botón dice **Dar turno al rival**. Solo entonces, al tocarlo, responde el rival. La pausa se conserva al recargar. Si jugás con negras, las blancas abren automáticamente. Cada paso muestra una frase y señala una casilla. También podés avanzar tocando el tablero durante la pausa, sin darle el turno al rival. La flecha hacia atrás repite el paso anterior. En tu turno, el tablero queda libre para jugar.
- **Practicar** explica qué podría pasar en palabras cotidianas, sin puntajes ni códigos de jugadas. Cuando aparece **Ver la amenaza**, podés explorar la respuesta en el tablero sin cambiar la partida. Con **Ver cómo defenderme** podés ver una respuesta y por qué sirve. Si ya sería mate, el tutor busca cómo evitarlo antes. Si no encuentra una defensa clara, te lo avisa.

Junto a las capturas, un **+3** indica que ese lado tiene tres puntos más de material en la posición mostrada del historial. El peón vale 1, el alfil y el caballo 3, la torre 5 y la dama 9. En caso de empate se oculta el número.
- **Jugar** oculta las sugerencias, los destinos legales y la evaluación. Cuando termine la partida, elegí **Revisar desde la primera jugada** y avanzá con las flechas del historial.

En tu turno, tocá **¿Qué harías vos?**. El profesor señala la pieza, muestra su jugada y una respuesta posible del rival en el mismo tablero. Después vuelve a la posición original sin guardar los movimientos del ejemplo. Podés cortar la demostración con **Volver a la partida** o la tecla Escape. Con la voz apagada, cada paso espera tu toque. **Terminar ejemplo** restaura la posición. Con la voz activada, el ejemplo avanza al ritmo de la narración.

En Aprender, desde que el tutor señala la pieza y hasta que juegues, tocá el botón destacado **¿Y si el rival juega otra cosa?**. Mové una pieza rival o escribí una pregunta de captura como «¿Y si la reina se come al alfil?». El reconocimiento por reglas se limita a capturas. Si hay varias opciones, elegí en el tablero. Stockfish compara las respuestas a profundidad 13. Una diferencia de 0,8 peones distingue las variantes. Si encuentra otra jugada inicial y estima una mejora de al menos un peón frente a tu variante, ofrece revisar la sugerencia. Son estimaciones. Todo se analiza en el dispositivo.

En **Aprender**, las flechas verdes muestran tu movimiento o el ejemplo propuesto y las violetas muestran el del rival. El rojo indica ataque y el azul muestra control, defensa o líneas que se abren. En la demostración, el naranja indica la jugada sugerida. Usá **Ver mi jugada anterior** o el historial para repasar la posición exacta. El botón **Flechas** guarda la visibilidad de las explicaciones automáticas. Al activar **Escuchar** se resalta la jugada que se está leyendo.

En la computadora, **←** y **→** recorren el historial de a una jugada sin modificar la partida.

El selector cambia el modo sin reiniciar la partida. Se recuerda la última elección en este navegador. En Aprender podés tocar una jugada del historial para releerla. Elegí **Volver a la partida** para continuar. La barra de evaluación usa el punto de vista de las blancas.

## Voz argentina de Daniela

La narración empieza apagada. Activá **Configuración → Voz del tutor** para escuchar las explicaciones, elegir una voz o repetir una jugada con **Volver a escuchar**. Daniela es la primera opción si no elegiste otra. La preferencia se guarda en este dispositivo por separado del sonido de las piezas. Se conservan las voces elegidas, las partidas y el progreso. La clave anterior de voz podía activarse automáticamente y por eso se inicia una nueva preferencia silenciosa. La aplicación guarda tu elección y busca cada explicación entre 317 grabaciones. Si el texto es nuevo, intenta unir oraciones completas. Si alguna falta, usa tu voz anterior para esa explicación. Al dar mate, al recibir una amenaza de caballo o al encontrar una respuesta más fuerte, el comentario explica qué cambió en esa posición. En Aprender se mantienen las flechas, el resaltado y el silencio si lo activaste.

Los ajustes de pronunciación están en `scripts/pronunciation.py`. Solo afectan la entrada de Piper. Para comprobar la erre y la separación de las vocales de «peón», ejecutá `python3 scripts/test_pronunciation.py`. El generador reutiliza los audios de la versión anterior por texto, así que al modificar una regla hay que regenerar las frases afectadas.

Las grabaciones se generan con Piper y la voz es_AR-daniela-high de larcanio. Se distribuyen bajo CC BY-SA 4.0 con atribuciones en los créditos. Las frases son textos del tutor y se generan sin datos de partidas personales. El directorio audio incluye el banco de Daniela y su licencia de [chess-mentor](https://github.com/DanielTDFdev/chess-mentor/tree/396793e70eaac5e9d47ce970fa380f692d5c6a03/engine/argentina). La compilación copia estos archivos automáticamente.

## Voz local de Alex

En Configuración podés escuchar cinco segundos de muestra antes de activar la voz masculina en español. El navegador descarga unos 113 MB al elegirla y puede guardar los archivos para reutilizarlos. Kokoro genera las frases en un trabajador web local, sin enviar partidas ni texto. La voz usa voseo y ajustes de pronunciación rioplatense, sin garantía de acento argentino. Las frases frecuentes están preparadas de antemano. Las nuevas se empiezan a generar durante la frase anterior y pueden tardar varios segundos. Si la síntesis falla se usa meSpeak. Para desactivarla elegí **Volver a la voz anterior**.

La compilación prepara las seis partes de Kokoro Q8, verifica su suma SHA-256, crea un diccionario desde los textos de la app con eSpeak NG y genera la muestra. Los pesos y ONNX Runtime quedan fuera de la precarga de la aplicación.

## Verificación

```sh
npm test
npm run build
npx playwright install --with-deps chromium webkit
npm run e2e
```

Para probar con un Chromium ya instalado en Linux, después de compilar ejecutá `CHROMIUM_PATH=/usr/bin/chromium npm run e2e -- --project chromium --project android`. Playwright levanta un servidor de archivos en el puerto 4180 con la ruta de Pages. El perfil Android emula un Pixel 5 en Chromium. El perfil iPhone 13 usa WebKit y no sustituye la prueba en Safari de un iPhone real.

## Arquitectura

- React, TypeScript y Vite generan archivos estáticos en `dist/`. Los scripts previos a desarrollo y compilación copian el motor y los avisos legales desde las dependencias instaladas.
- `src/main.tsx` organiza la navegación, preferencias y partidas archivadas. `src/storage.ts` guarda en localStorage bajo el prefijo `mentor:1:`. Borrar los datos del sitio elimina el progreso. No hay sincronización entre dispositivos.
- `src/Board.tsx` maneja puntero, teclado, promoción, indicaciones y orientación. `src/chess.ts` reconstruye la partida con chess.js para conservar la repetición, valida movimientos y calcula cobertura y ataques.
- `src/Play.tsx` coordina la partida y descarta respuestas obsoletas. `src/engine.ts` serializa consultas UCI a Stockfish en un Web Worker. Usa profundidad 10 para el tutor y 3, 6 o 10 para el rival, con diferentes niveles de habilidad. Son ajustes de práctica sin equivalencia de ELO.
- Las demostraciones usan una jugada del motor y propiedades verificables del tablero. Antes de confirmar una jugada se comparan las evaluaciones desde el lado del jugador. El umbral del aviso es un punto en Aprender y dos en Practicar. Se excluyen la jugada preferida del motor y las posiciones terminales. `src/mentor.ts` compara las posiciones anterior y posterior para explicar los efectos de cada movimiento. `src/Commentary.tsx` muestra los comentarios y gestiona su lectura opcional. Las evaluaciones son aproximaciones y una pieza atacada puede ser parte de un sacrificio. El motor recibe la posición FEN, mientras que chess.js conserva el historial completo para resolver tablas.
- `src/Academy.tsx` usa ejercicios definidos en `src/chess.ts` con posición FEN, consigna, jugada y explicación.

## GitHub Pages y PWA

El sitio se publica desde la raíz de la rama `gh-pages`. El entorno de GitHub permite desplegar esa rama. En `main` y en los PR, `.github/workflows/pages.yml` ejecuta las pruebas. En `main` también genera el artefacto con el sitio. Para publicar una versión, sincronizá el contenido de `dist/` en la copia de `gh-pages`, conservá `.nojekyll` y subí el commit. La ruta de prueba es `/ChaskiBoom-Lab/`. El motor Lite de un hilo evita SharedArrayBuffer y las cabeceras COOP/COEP. El servidor debe entregar WASM como `application/wasm`.

Para probar la instalación, cargá el sitio por HTTPS y esperá a que termine la descarga inicial de unos 16 MiB. En Safari para iPhone usá **Compartir → Agregar a inicio**. Verificá en el dispositivo que el rival responda, que funcionen los toques y el arrastre, y que después de cerrar y abrir sin conexión se recupere la partida. El caché depende del espacio disponible y de las políticas del navegador.

## Licencias

El código del tutor mantiene la licencia MIT. Consultá [autores y licencias de las piezas](public/pieces/LICENCIAS.md). Varios juegos de piezas son solo para uso no comercial. Stockfish.js 17.1.0 se distribuye bajo GPLv3 como motor independiente sin modificaciones. El archivo [de créditos](public/credits.html) enlaza el código fuente correspondiente, atribuciones y licencias, incluidas las piezas CC BY-SA 3.0 y Manrope OFL. También se accede desde Configuración. Al actualizar el motor revisá la versión, las fuentes y el tamaño máximo del caché.

Consultá [ROADMAP.md](ROADMAP.md) para el alcance pendiente y [CHANGELOG.md](CHANGELOG.md) para las versiones.
