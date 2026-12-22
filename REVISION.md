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

## Fallos que faltan (en orden de importancia)

1. **Los abonos a las bombas no se pueden corregir ni borrar.** Un abono mal escrito deja el
   saldo mal para siempre. En "Ver movimientos" de cada bomba, tocar un abono debería permitir
   editarlo o borrarlo. Los abonos de `dlgAbono` todavía usan `numero()`, así que "2,000,000" se
   lee como 2 pesos: hay que pasarlos a `entero()`.
2. **"Borrar todo" puede borrar fotos nuevas.** `indexedDB.deleteDatabase` queda bloqueado
   porque la conexión sigue abierta, y el borrado se ejecuta al recargar la página: se lleva
   también las fotos subidas después en la misma sesión. Arreglo: en `Fotos` (`datos.js`)
   cerrar la conexión en `onversionchange` y poner `abierta = null`.
3. **Cambiar el carro de un viaje que ya tiene gastos.** Los recibos se quedan en el carro
   anterior y desaparecen de la liquidación. Hay que impedirlo, o mover los recibos, en
   `dlgViaje`.
4. **Viaje ya liquidado.** Sigue el botón "Añadir gasto del viaje", que cambia la liquidación
   sin avisar: hay que mostrarlo solo si el viaje está abierto. Además `dlgLiquidar` acepta una
   fecha de regreso anterior a la salida.
5. **Pestaña "Gastos" de cada carro (objetivo 1: ver las cuentas de cada carro por separado).**
   Hoy solo muestra el mes actual por concepto y el total histórico. Falta:
   - Cambiar de mes, o ver "todos los meses".
   - Separar por **quién pagó**: empresa, conductor en viaje o cada bomba, y que esa suma dé el
     mismo total que la suma por concepto.
   - Botón "Descargar para Excel" con la lista de recibos del carro.
   - En el cuadro, tocar la placa debería abrir los gastos de ese carro en ese mes.
6. **Cuadro "Un carro mes a mes".** No deja elegir carros retirados que tengan recibos, así que
   sus cuentas viejas no se ven por meses.
7. **Orden de los recibos del mismo día.** Depende del orden en que se guardaron. Conviene
   ordenar por fecha y luego por `id` en todas las listas. Hoy el carro y las bombas muestran
   lo más nuevo primero, y el viaje y las casillas del cuadro lo más viejo primero.
8. **Perfiles.** Solo cambian lo que se ve. Un conductor puede abrir cualquier viaje por la
   dirección, y borrar recibos desde "Ver recibo". La clave de gerente queda en el navegador.
   La seguridad real llega con la nube y una cuenta para cada persona.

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
