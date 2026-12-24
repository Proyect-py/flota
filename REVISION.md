# Revisión de Flota (22-dic-2026)

Revisión del código completo y pruebas automáticas con Playwright, usando solo los
**datos de ejemplo** de la app (ficticios) y sin internet: los mapas y OSRM quedaron bloqueados.

## Cómo se probó

- Se cargan los carros de ejemplo y se recorren todas las pantallas: calendario, carros, cada
  pestaña de cada carro, contratos, recorridos, avisos, ajustes, cuentas (cuadro en sus 3 modos,
  viajes y bombas) y cada viaje. **No hubo errores de JavaScript.**
- Cuentas comprobadas:
  - El total del cuadro de todo el año es igual a la suma de los recibos del año.
  - Cada recibo cae en una sola columna: lo que no tiene concepto propio va a "Varios".
  - El saldo de cada bomba es igual a los abonos menos los tanqueos.
  - La liquidación de ejemplo cuadra: 700.000 − 612.000 = 88.000.
- Formulario de gastos, probado después de las correcciones:
  - "150,000" se guarda como 150.000.
  - Un recibo se puede pasar a otro carro.
  - "Pagó el conductor" sin viaje se rechaza.

## Fallos ya corregidos

1. **Valores en pesos y kilómetros mal leídos.** "150,000" se guardaba como 150 pesos y
   "85,300" km como 85,3 km. Ahora pesos y km se leen como enteros con `entero()` en
   `mecanica.js`. Aplica a gastos, anticipos, valor cobrado, abonos al crear una bomba, km de
   salida y de regreso, lecturas y mantenimientos. Galones, tanque y rendimiento siguen
   aceptando decimales.
2. **Gasto "pagado por el conductor" sin viaje.** No entraba en ninguna liquidación, así que
   al conductor nunca se le devolvía esa plata. Ahora se exige elegir el viaje, y la opción solo
   aparece si el carro tiene viajes.
3. **Recibo en el carro equivocado.** No había forma de pasarlo a otro carro sin borrarlo y
   perder la foto. Ahora "Editar gasto" tiene un campo "Carro". Si el recibo es de un viaje, hay
   que quitarle el viaje primero, y al pasarlo de carro se suelta del mantenimiento del carro
   anterior.

4. **En el celular no se podía guardar un gasto.** La etiqueta oculta "Foto" de la tabla de
   gastos se salía de la tabla y dejaba la página casi el doble de ancha que la pantalla. El botón
   "Guardar gasto" quedaba fuera de alcance. Se arregló con `position: relative` en
   `.tabla-simple`.

## Prueba en celular (22-dic-2026)

App publicada con GitHub Pages: https://proyect-py.github.io/flota/ (el repositorio pasó a
público para esto). Se probó simulando un Pixel 7, con los datos de ejemplo y abriendo la app
desde ese link, sin usar ningún PC como servidor. Resultados:
- 54 pantallas sin errores.
- La página tiene el mismo ancho que la pantalla.
- Se puede añadir un gasto tocando los botones.
- Los datos siguen ahí al recargar.
- El cuadro, las bombas y la liquidación cuadran.

Ojo: cada celular guarda sus propios datos. Lo que anote el papá no lo ve la abuela hasta que
haya un servidor o una nube compartida.

## Segunda tanda corregida (22-dic-2026, desde la nube)

1. **Abonos a bombas.** En "Ver movimientos", tocar un abono permite corregirlo o borrarlo.
   "2,000,000" ya se lee como 2.000.000 (`entero()`).
2. **"Borrar todo"** vacía las fotos en el momento (`Fotos.vaciar`), así que ya no puede llevarse
   las que se suban después.
3. **Cambiar el carro de un viaje.** Avisa y pasa los recibos del viaje al carro nuevo. La
   liquidación busca los recibos del viaje en todos los carros, así que los viajes que quedaron
   dañados antes vuelven a cuadrar solos.
4. **Viaje liquidado.** Queda cerrado: no se le añaden gastos, ni se editan sus datos o recibos,
   hasta tocar "Volver a abrir". El regreso no puede ser anterior a la salida.
5. **Pestaña "Gastos" de cada carro.** Un mes (con flechas) o todos los meses, organizado por
   concepto, por quién pagó o por fecha, siempre con el mismo total, y "Descargar para Excel".
6. **Cuadro.** Tocar la placa abre las cuentas de ese carro; en "Todo el año" baja a sus meses y
   de cada mes a sus recibos. Los retirados con recibos salen en "Un carro mes a mes".
7. **Orden.** Todas las listas muestran lo más nuevo primero, y los del mismo día por hora de anotado.
8. **Perfil de conductor.** Solo abre los viajes de su carro y no puede borrar recibos.

9. **Recibos organizados.** En "Gastos" de cada carro van en carpetas que suman el total del mes:
   por concepto, por quién pagó o por fecha. Cada gasto muestra la miniatura de su recibo y al
   tocarlo se abre la foto en grande, desde el carro, el cuadro, los viajes, las bombas y el
   combustible. Si no tiene foto, lo dice y deja añadirla. Un recibo con `origen: 'whatsapp'` ya
   muestra "Llegó por: WhatsApp", para cuando exista esa parte.
10. **Recibos de ejemplo con foto.** Al cargar los carros de ejemplo se dibujan recibos inventados
   para los últimos 40 días, y algunos quedan sin foto a propósito.

11. **Desde cuándo avisar.** Cada papel (SOAT, tecnomecánica, pólizas…), mantenimiento, pendiente y
   contrato tiene la opción "¿Desde cuándo avisar?": el mismo día, 3, 7, 15, 30, 45, 60 o 90 días
   antes. En los papeles se puede aplicar a todos los carros de una vez. Queda guardado como `avisa`
   en cada cosa (vacío = lo normal), listo para usarlo cuando haya nube.
   **Límite:** la notificación del celular solo sale al abrir la app, una vez al día y si se dio
   permiso en Avisos. Con la app cerrada hace falta la nube.

Encontrados y corregidos de paso:
- "12.345" galones, como sale en muchas bombas, se leía como doce mil galones.
- Un gasto con fecha anterior al viaje abierto se proponía como gasto de ese viaje.
- Editar el viaje de un carro retirado lo cambiaba de carro sin avisar.
- La notificación al abrir la app no contaba los mantenimientos ni las bombas con saldo bajo.
- Al borrar un recibo desde una casilla del cuadro, la lista de abajo quedaba vieja.

**Cómo se probó:** 17 pruebas automáticas con los datos de ejemplo sobre el código real. Suman por
aparte cada recibo y lo comparan con lo que muestra la pantalla: por carro y mes, el cuadro, el
saldo de cada bomba y cada liquidación. Los datos guardados con la versión anterior abren y dan los
mismos totales.

## FUEC (24-dic-2026)

Flota expide los FUEC (`expedir.js`) y lleva el registro de todos (`fuec.js`), también de los que se hagan en SIROCO.

**Norma (24-dic-2026).** Rige la Resolución 6652 de 2019: los expide la empresa habilitada, impresos y firmados por
el gerente. El Decreto 1048 de 2026 dice que se expedirán por el RUNT con el mecanismo que defina el Ministerio; el proyecto
de esa resolución (junio de 2026) no aparece expedido. Cuando empiece a regir, desde aquí ya no se podrán expedir.

- **Orden:** carro, contrato, conductor, recorrido y fechas. Al elegir el carro se llena lo que ya se sabe. El contrato y el
  conductor se crean ahí mismo. La empresa y los logos se ponen una vez (`D.fuecEmpresa`; los logos son archivos).
- **Número** (`fuec-numero.js`, art. 4): 21 dígitos. Sigue el más alto entre lo que se diga que va en SIROCO (`k.fuec.ultimo`),
  los guardados con su número y los expedidos aquí, contando anulados y borrados. Con cuentas lo da el servidor
  (`POST /api/fuec`) y por eso necesita señal; repetir el mismo pedido devuelve el mismo número. Sin servidor sale del aparato.
- **Bloquea:** datos incompletos, sin logos, papeles o licencia vencidos, sin fecha o pendientes, y fechas por fuera del contrato.
- **Vista previa:** la hoja completa con "BORRADOR", sin gastar número.
- **Lo expedido no cambia:** queda copiado en `f.hecho`. No se edita ni se borra, se anula (lo cuida `revisarFuec` en `permisos.mjs`).
- **Firma:** Flota no firma sola. Hay tres formas y todas son del gerente:
  - *A mano:* se imprimen original y copia.
  - *Electrónica* (`servidor/firma.mjs`): el gerente, desde su cuenta y volviendo a escribir su clave. Quien administra dice
    cuál cuenta es la del gerente. La llave para firmar se guarda cifrada con esa clave: sin ella no firma ni quien administra
    ni el servidor. Queda quién, cuándo y una huella del contenido. Si le cambian la clave con un link, la firma se apaga
    hasta que lo vuelvan a nombrar. Lo ya firmado sigue sirviendo.
  - *PDF con certificado:* se firma por fuera y se sube. Flota solo mira que traiga firma, no valida el certificado.
- **Qué dice la norma de la firma:** firma el gerente (art. 7) y se admiten "firmas digitales" de la Ley 527 (art. 8). La
  electrónica se apoya en el Decreto 1074 de 2015, arts. 2.2.2.47.1 y siguientes, pero **no hay concepto del Ministerio que
  confirme que baste para el FUEC**. Preguntado por la escaneada (radicado 20254070307091 de 2025), respondió que la digital.
- **Código QR** (`qr.js`): lleva a `/comprobar?c=CÓDIGO`, pública y del servidor. Dice si es auténtico, si está vigente, vencido
  o anulado, o si el contenido no es el que se firmó. Muestra número, empresa, placa, fechas y firma; nunca cédulas,
  teléfonos ni direcciones. Solo abre con el celular del servidor prendido y mientras no cambie su dirección.
- **Segunda hoja:** el instructivo del número, con el texto del art. 4. La ficha vigente no la exige; SIROCO la trae.
- **Traer los datos de la empresa:** un archivo en Ajustes, Copias. Solo llena lo que esté vacío (`juntar` en `comun.js`).
- **Avisos** (art. 15): cuando se va a vencer y el contrato sigue; o cuando un carro entra a un contrato que ya lleva sus FUEC
  aquí y no tiene el suyo. Lo normal son 3 días antes. No avisa si llega hasta el fin del contrato, si el contrato terminó, si el
  carro se retiró o si tocaron "Ya no necesita otro".
- Los de la primera versión (22 dic) siguen aparte en `fuecsViejos`: no cuentan como vigentes, pero sus números no se repiten.
- **Probado** con datos inventados: dos celulares expidiendo a la vez, señal cortada a mitad, sin señal, textos muy largos en una
  hoja, 360/390/1280 px y tres tamaños de letra, y sin las funciones que le faltan a un navegador viejo.
  El QR se leyó desde el PDF a 150 ppp. El orden y los campos se compararon con un FUEC de SIROCO.
  **Sin probar:** celular e impresora reales, y un PDF firmado con un certificado de verdad.

## Cuentas y datos compartidos (22-dic-2026)

`servidor/` tiene el programa para que todos vean lo mismo con su propia cuenta (ver `servidor/LEEME.md`).
**Todavía no está en línea.** La app publicada no lo carga: ningún archivo suyo cambió, y sigue guardando en cada aparato.

- La familia ve todo; el conductor solo su carro, sus papeles y sus recibos, y lo decide el servidor.
- `servidor/nube.js` se apoya en estos nombres de la app: `D`, `guardar`, `render`, `Fotos`, `ACC`, `dialogo`, `dlgPersona`,
  `normalizar`, `notificarSiToca` y los botones por su `data-acc` (`cambiarPerfil`, `exportar`, `borrarTodo`, `ejemplo`). Si se
  renombran, hay que cambiarlos ahí también. Un dato nuevo dentro de `D` que no esté en `servidor/comun.js` no se comparte.
- Lo guardado antes en un celular se pasa con "Descargar copia" en la app de antes y "Traer lo de otro celular" en la nueva.

## Diseño en el celular (22-dic-2026)

- **Cuatro pestañas abajo:** Calendario, Carros, Cuentas y Contratos. FUEC y Recorridos se abren con un
  selector dentro de Contratos (`secciones()` en `app.js`). En el computador siguen las seis arriba.
- **Lo urgente primero:** el calendario abre con una tira que cuenta los avisos urgentes y lleva a ellos.
- **Tamaños:** todo se mide en `rem`; hasta 700 px de ancho la letra base es 15 px, y "Tamaño de la letra" la
  sube a 19 o 23. Clases: `solo-cel` y `solo-pc` para lo que cambia, `sobra` para títulos que ya dice la pestaña.
- **Filtros** plegados en el botón "Filtrar", que dice cuántos hay puestos. En el cuadro, el Total va junto a la placa.
- **Fechas cortas:** "22 dic", y con el año solo si no es el actual. La hoja del viaje, que se imprime, lleva el año.
- Probado con datos inventados a 360, 390 y 412 px con los tres tamaños de letra, en tableta y en computador:
  ninguna pantalla ni ventana se sale del ancho, y los totales son los mismos de antes.

## Cuadrícula por carro y por viaje (24-dic-2026)

Reemplaza las carpetas de la pestaña "Gastos" de cada carro (puntos 5 y 9 de arriba).

- **Gastos del carro:** una hoja por mes, un renglón por día y una columna por tipo de gasto, como el Excel de la
  empresa; "Todo 2026" muestra los meses. Se toca la casilla y se escribe (`abrirCasilla` y `cerrarCasilla`): se guarda
  al tocar otra cosa. Si hay varios gastos, una marca o un viaje liquidado, abre la lista. Vacía = pregunta si se borra.
  Un valor muy distinto de lo normal queda sumado y en amarillo. Lo rojo sale tachado y no suma.
- **Qué va en cada columna:** `GUIA` en `cuentas.js`, y `D.guia` con lo que cambien. `conceptoDe(texto)` escoge la
  columna por las palabras; lo que no reconoce va a "Varios".
- **Viajes en cada carro:** pestaña con lo que se dio, lo gastado y lo que sobró o faltó. Un viaje se crea antes o después.
- **Dentro del viaje:** cuadrícula donde se escribe nombre, valor, fecha, columna y con qué se pagó, y el recibo de respaldo.
  Cada renglón es un recibo del carro con `viaje`, así que está una sola vez en las cuentas.
- **Respaldo:** foto nueva o un recibo guardado del carro. Si el gasto ya estaba escrito a mano, los dos quedan en uno.

**Para la lectura de recibos (no hecha):** debe devolver fecha, valor, nombre y una de las columnas de `D.conceptos`, con
`guiaDe(columna)` como instrucción, y guardar con `reciboNuevo({ ..., foto, origen: 'whatsapp' })`. Si duda, columna "Varios"
y `ojo` con el motivo: queda en amarillo y en "Por revisar". Así aparece solo en la hoja del carro y en los selectores del viaje.
- En el viaje siempre hay cuatro renglones vacíos de sobra (no se guardan ni cuentan hasta escribirles algo) y un botón "Agregar gasto". Enter pasa del nombre al valor y del valor al renglón siguiente. Lo escrito también se guarda si salen de la pantalla sin tocar otra casilla.
- En la hoja del carro, una casilla que ya tiene un gasto ofrece "Otro gasto" para sumar uno más del mismo tipo ese día.

## Lo que falta

1. **Seguridad real de los perfiles.** En la app publicada solo cambian lo que se ve, y la clave de gerente
   queda en el navegador. Ya está hecha en `servidor/`; falta ponerlo en línea.
2. **Calendario al cambiar el carro de un viaje.** Los días marcados se quedan en el carro anterior.
3. **Kilometrajes mal anotados.** Una lectura del tablero no se puede corregir ni borrar, y una
   muy alta daña el rendimiento y los avisos de mantenimiento.

## WhatsApp para recibos y números autorizados (no construido: costos y servidor en estudio)

**Lo que ya existe y sirve:**
- Personas con rol (gerente, empleado, conductor, monitora), teléfono y carro asignado.
- Recibos con foto, concepto, valor, fecha, quién pagó (empresa, conductor-viaje o bomba),
  viaje, galones, km y mantenimiento.
- Viajes con anticipo y liquidación, y bombas con saldo.

**Lo que falta para soportarlo:**
1. **Nube compartida.** Es el bloqueo principal: hoy todo vive en el navegador de un solo
   aparato. Hace falta una base de datos y un lugar para las fotos (por ejemplo Supabase) para
   que lo que llegue por WhatsApp aparezca en la app de todos.
2. **Servidor del webhook** de WhatsApp Cloud API. Recibe los mensajes, baja la foto y la
   guarda. La clave de WhatsApp y la de la API de Claude van solo en el servidor, nunca en la app.
3. **Registro de números en el servidor**, separado en dos grupos:
   - **Familia o dueños (mamá, papá y abuela):** los únicos que pueden pedirle cualquier cosa a
     Claude. Hoy no existe ese rol: hay que agregar un rol o un permiso, por ejemplo
     `familia: true`, que se pueda cambiar solo desde el perfil de gerente.
   - **Todos los demás números:** la foto solo se usa para ver si es un recibo y leer sus
     datos. Todo lo demás se ignora y no se manda a Claude.
   - Teléfono → persona → carro, para asignar el recibo solo, con números en un mismo formato
     (+57…).
4. **Bandeja "Recibos por revisar".** Un recibo que llega por WhatsApp debe quedar como
   borrador con `origen: 'whatsapp'`, `estado: 'por revisar'`, número que lo mandó y datos
   leídos por la IA (valor, fecha, NIT o comercio, galones). Un gerente o empleado lo confirma
   y lo asigna a un carro, concepto, pago y viaje antes de que cuente en las cuentas. Además
   hay que detectar fotos o recibos repetidos.
5. **Respuesta al conductor** por WhatsApp: "Recibido: $X, peajes, carro ABC 123", o "No
   parece un recibo".
6. Límites de gasto y registro de lo que se le pidió a Claude, para controlar costos.

## Notas

- La copia de la carpeta antes de esta revisión quedó en el PC: `~/flota-copia-2026-12-22`.
- Los datos de ejemplo (`cargarEjemplo` y `cargarEjemploCuentas`) son inventados.
