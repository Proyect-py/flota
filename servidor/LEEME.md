# Flota con cuentas

Un solo programa que sirve la app y guarda los datos de todos en un solo lugar. Necesita Node 22.13 o
más nuevo y nada más. **La app publicada en GitHub Pages no lo usa** y sigue guardando en cada aparato.

## Ponerlo a andar (Linux)

```sh
git clone https://github.com/Proyect-py/flota ~/flota-servidor
cd ~/flota-servidor
node servidor/flota.mjs            # queda en http://localhost:8787, solo para ese equipo
```

Para que tenga una dirección pública con https, sin que la familia instale nada (Tailscale Funnel):

```sh
tailscale funnel --bg 8787         # la primera vez pide aprobarlo en una página; muestra la dirección
FLOTA_URL=https://LA-DIRECCION node servidor/flota.mjs link-dueño
```

El último comando muestra un link que crea **una** cuenta: la de quien administra. Desde ahí, en
Ajustes, se mandan los links de registro.

Para que prenda solo con el equipo:

```sh
mkdir -p ~/.config/systemd/user && cp servidor/flota.service ~/.config/systemd/user/
systemctl --user enable --now flota && loginctl enable-linger
```

Actualizar: `git pull` y `systemctl --user restart flota`. El equipo no se puede dormir.

## En un celular Android sin root (Termux)

Sirve desde Tailscale 1.104, que ya corre en Android sin root. No borra ni desbloquea nada. Con Termux y Termux:Boot
de F-Droid (no los de Play), en Termux:

```sh
apt update && apt full-upgrade -y   # sin esto, git falla en un Termux recién instalado
pkg install -y git && git clone https://github.com/Proyect-py/flota flota-servidor
bash flota-servidor/servidor/celular/termux.sh instalar
```

Al abrir Termux de nuevo queda el comando corto `flota`: `flota conectar`, `flota publicar`, `flota link-dueno`,
`flota estado`, `flota parar`, `flota arrancar`, `flota actualizar`. Prende solo al encender el celular, se levanta si
se cae, y abrir Termux la revive si Android la cerró. Los datos quedan dentro de Termux: **desinstalarlo los borra**.
Prendió en un Redmi 9A (aarch64, MIUI 12.5, Node 24.24) y el link público abre desde afuera; falta comprobar ahí el reinicio.

## En un celular Android con root

`celular/enviar.sh` lo instala desde un PC con Linux, con el celular por USB: pone un Alpine pequeño (arm64) en
`/data/flota`, con Node y Tailscale adentro, sin apps y sin tocar Android. Flota corre con un usuario sin
permisos, prende sola con el celular (Magisk, `service.d`) y se levanta si se cae.

```sh
cd servidor/celular
./enviar.sh               # instala; repetirlo actualiza y conserva los datos
./enviar.sh conectar      # muestra el link para unirlo a Tailscale
./enviar.sh publicar      # le da la dirección pública
./enviar.sh link-dueno    # crea la cuenta que administra
./enviar.sh estado        # también: parar, arrancar, copia, nueva-clave <celular>, entrar
```

`copia` la baja al PC, en `~/flota-copias`. En la consola de Tailscale hay que apagar el vencimiento de la llave de
ese equipo, o se desconecta a los 180 días. Probado con un arm64 simulado; falta en un celular real.

| Variable | Qué es | Normal |
|---|---|---|
| `FLOTA_DATOS` | carpeta de la base, las fotos y las copias. Nunca dentro del repositorio | `~/flota-datos` |
| `FLOTA_PUERTO` | puerto en ese equipo | `8787` |
| `FLOTA_URL` | dirección pública, para armar los links | `http://localhost:8787` |

## Quién ve y cambia qué

Lo decide el servidor (`permisos.mjs`); la pantalla solo esconde botones.

- **Familia:** ve y cambia todo. Cualquiera puede mandarle a otro un link para poner una clave nueva.
- **Quien administra** (familia): además prende o apaga el registro, da o quita accesos y descarga la copia completa.
- **Conductor:** los carros que la familia le ponga en su ficha, sea el activo o un ocasional. Sin carro no ve ninguno.
  - Ve: sus carros, papeles, FUEC, calendario, recorridos, contratos (sin valor ni contacto) y sus viajes (sin lo cobrado).
  - Recibos: los que subió él y los que la oficina anotó con la plata de su viaje. No ve los demás del carro, ni los viajes de los otros conductores.
  - Si la familia ya lo tenía en la lista: Quién puede entrar > Cambiar > "Ya está en la lista: decir cuál es".
  - Puede subir recibos, corregir los suyos mientras el viaje no esté liquidado y anotar kilometraje. No borra.

El registro usa dos links con claves de 256 bits. El de conductores nace apagado. "Cerrar el registro y elegir
quién queda" quita el acceso a los demás y apaga los dos. Volver a prender uno saca un link nuevo.

## Traer los carros de SIROCO

En Ajustes > Copias, "Traer el Excel de SIROCO o una copia": sirve el "Listado de vehículos Afiliados, detallado
conductores", tal como se descarga. Lo lee `siroco.js` en el aparato de quien lo elige. Suma carros, papeles y conductores;
al traerlo otra vez pone al día lo que vence después y no repite. Si un carro trae un solo conductor, ese es el activo;
si trae varios, se elige en Carros > Personas. Lo dudoso sale en una lista al terminar.

## Gastos por revisar

Un gasto puede traer marca: amarillo (`ojo`: raro, pero se suma), rojo (`ojo` y `fuera`: no se suma hasta que alguien lo
acepte) o de kilometraje (`ojo` y `ojoDe: 'km'`). Se resuelven en Cuentas > "por revisar", o tocando el gasto. Al resolverla,
`ojo` queda vacío. Un archivo de Excel que se traiga otra vez solo marca lo que sigue igual y nadie ha revisado; no repite ni
devuelve lo que se borró.

## Cómo se guarda

- Cada carro, recibo, papel, día… es una ficha. El celular manda solo los campos que cambió, y si dos
  personas cambian el mismo dato queda el último; lo anterior queda un año en la tabla `historial`.
- Sin señal se sigue anotando, y se manda al volver. Lo borrado se guarda 90 días en la base.
- Claves con scrypt (32 MB por intento). La sesión dura 180 días y se renueva sola. 8 intentos fallidos
  por celular y conexión cada 15 minutos.
- Solo escucha en `127.0.0.1`: hacia afuera solo sale por Funnel.

## Copias

- Cada día queda una de la base en `copias/` (14 días), en el mismo equipo. **Si ese equipo se daña, no sirve.**
- Completa, con fotos: Ajustes → "Descargar copia completa", o `node servidor/flota.mjs copia /otra/parte/flota.tar`.
- Restaurar, con Flota apagada: `node servidor/flota.mjs restaurar flota.tar`. Lo que había no se borra.
- Quien administra y olvidó la clave: `node servidor/flota.mjs nueva-clave 3001234567`.

## Pruebas

`node --test servidor/pruebas/*.test.mjs`. Datos inventados y una carpeta temporal.
