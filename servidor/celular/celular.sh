#!/system/bin/sh
# Flota dentro de un celular Android con root. Corre en el celular, no en el PC: la manda enviar.sh.
# Pone un Linux pequeño (Alpine) en su propia carpeta, al lado de Android y sin tocarlo.
# Uso: celular.sh instalar <alpine.tar.gz> <flota.tar> | arrancar | parar | estado | conectar | publicar | link-dueño | nueva-clave <celular> | copia | entrar | quitar-arranque
CASA=${FLOTA_CASA:-/data/flota}
R=$CASA/linux
INICIO=${FLOTA_INICIO:-/data/adb/service.d}
BB=/data/adb/magisk/busybox; [ -x "$BB" ] || BB=
RUTA=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

mal() { echo "ERROR: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || mal "falta el permiso de root."

montado() { grep -q " $1 " /proc/mounts; }
montar() {
  [ -x "$R/bin/busybox" ] || mal "Flota no está instalada en $R."
  montado "$R/proc" || $BB mount -t proc proc "$R/proc" || mal "no se pudo montar proc."
  montado "$R/dev" || $BB mount -o bind /dev "$R/dev" || mal "no se pudo montar dev."
}
# Todo lo de adentro empieza con un entorno limpio, sin nada de Android
dentro() { montar; $BB chroot "$R" /usr/bin/env -i HOME=/root PATH=$RUTA TZ=America/Bogota TERM="${TERM:-xterm}" "$@"; }
# Flota corre con un usuario sin permisos: root solo prende las cosas
flota() { dentro /bin/su -s /bin/sh flota -c "cd /opt/flota && exec env HOME=/home/flota FLOTA_DATOS=/home/flota/flota-datos FLOTA_URL='$(url)' node servidor/flota.mjs $*"; }
url() { cat "$CASA/url" 2>/dev/null; }
vivo() { [ -s "$CASA/$1.pid" ] && kill -0 "$(cat "$CASA/$1.pid")" 2>/dev/null; }

# Si el programa se cae, lo vuelve a prender; si se cae seguido, espera cada vez más (hasta 1 minuto)
cuidar() {
  nombre=$1; shift; espera=2
  while [ ! -e "$CASA/parar" ]; do
    [ -f "$CASA/$nombre.log" ] && [ "$(wc -c <"$CASA/$nombre.log")" -gt 1000000 ] && mv "$CASA/$nombre.log" "$CASA/$nombre.log.1"
    antes=$(date +%s); "$@" >>"$CASA/$nombre.log" 2>&1 </dev/null
    [ $(($(date +%s) - antes)) -gt 60 ] && espera=2
    [ -e "$CASA/parar" ] && break
    sleep $espera; espera=$((espera * 2)); [ $espera -gt 60 ] && espera=60
  done
}
red() { dentro tailscaled --tun=userspace-networking --statedir=/var/lib/tailscale --socket=/run/tailscale/tailscaled.sock; }

arrancar() {
  montar; rm -f "$CASA/parar"
  # Que Android no duerma el procesador ni cierre esto por memoria
  [ -w /sys/power/wake_lock ] && echo flota >/sys/power/wake_lock
  echo -900 >/proc/self/oom_score_adj 2>/dev/null
  trap '' HUP # que siga aunque se desconecte el cable
  mkdir -p "$R/run/tailscale"
  for n in red flota; do
    vivo $n && continue
    if [ $n = red ]; then cuidar red red </dev/null >/dev/null 2>&1 & else cuidar flota flota iniciar </dev/null >/dev/null 2>&1 & fi
    echo $! >"$CASA/$n.pid"
  done
}
parar() {
  touch "$CASA/parar"
  # Solo lo que corre dentro de esta carpeta; TERM deja que Flota cierre bien la base
  for s in TERM KILL; do
    quedan=
    for p in /proc/[0-9]*; do [ "$(readlink "$p/root" 2>/dev/null)" = "$R" ] && kill -$s "${p#/proc/}" 2>/dev/null && quedan=1; done
    [ -z "$quedan" ] && break
    [ $s = TERM ] && sleep 6
  done
  rm -f "$CASA/red.pid" "$CASA/flota.pid"
  [ -w /sys/power/wake_unlock ] && echo flota >/sys/power/wake_unlock 2>/dev/null
  echo "Flota apagada."
}

instalar() {
  case $(uname -m) in aarch64) ;; *) mal "este celular dice $(uname -m) y esta instalación es para aarch64. No se cambió nada.";; esac
  [ -f "$1" ] && [ -f "$2" ] || mal "faltan los archivos. Se corre desde el PC con enviar.sh."
  sistema=$1 paquete=$2; set -- $(df -k "${CASA%/*}" | tail -1); [ "${4:-0}" -gt 1000000 ] || mal "hace falta 1 GB libre."
  [ -e "$CASA/flota.pid" ] && parar
  umask 022; mkdir -p "$R"; chmod 711 "$CASA"
  if [ ! -x "$R/bin/busybox" ]; then
    echo "1/4 Linux pequeño"; $BB tar -xzf "$sistema" -C "$R" || mal "no se pudo abrir el sistema."
  fi
  rm -f "$R/etc/resolv.conf"; printf 'nameserver 9.9.9.9\nnameserver 8.8.8.8\n' >"$R/etc/resolv.conf"
  echo "2/4 Node y Tailscale"
  dentro apk add --no-cache nodejs tailscale || mal "no se pudieron bajar. Revisa el wifi y vuelve a intentar."
  # Android solo deja usar internet a quien esté en el grupo 3003
  dentro sh -c 'grep -q "^internet:" /etc/group || addgroup -g 3003 internet; id flota >/dev/null 2>&1 || adduser -D -u 7777 -h /home/flota -s /sbin/nologin flota; addgroup flota internet' || mal "no se pudo crear el usuario."
  echo "3/4 Flota"
  rm -rf "$R/opt/flota.nueva"; mkdir -p "$R/opt/flota.nueva"
  $BB tar -xf "$paquete" -C "$R/opt/flota.nueva" || mal "no se pudo abrir Flota."
  [ -f "$R/opt/flota.nueva/servidor/flota.mjs" ] || mal "el paquete de Flota está incompleto."
  chown -R 0:0 "$R/opt/flota.nueva"; rm -rf "$R/opt/flota"; mv "$R/opt/flota.nueva" "$R/opt/flota"
  echo "4/4 Que prenda solo"
  mi=$CASA/celular.sh; [ "$0" = "$mi" ] || cp "$0" "$mi"; chmod 700 "$mi"
  mkdir -p "$INICIO"; printf '#!/system/bin/sh\nrm -f %s/*.pid\nsh %s arrancar\n' "$CASA" "$mi" >"$INICIO/flota.sh"; chmod 700 "$INICIO/flota.sh"
  sh "$mi" arrancar; sleep 8; estado
}

salud() { dentro wget -q -T 5 -O - http://127.0.0.1:8787/api/salud >/dev/null 2>&1; }
estado() {
  salud && echo "Flota: prendida" || { echo "Flota: apagada. Lo último que dijo:"; tail -5 "$CASA/flota.log" 2>/dev/null; }
  dentro tailscale status --peers=false >/dev/null 2>&1 && echo "Tailscale: conectado" || echo "Tailscale: sin conectar"
  echo "Dirección: $(url | grep . || echo todavía no tiene)"
  for b in /sys/class/power_supply/battery; do [ -r $b/capacity ] && echo "Batería: $(cat $b/capacity) %, $(($(cat $b/temp 2>/dev/null || echo 0) / 10)) °C"; done
}
publicar() {
  dentro tailscale funnel --bg 8787 || mal "Tailscale no dejó publicar. Si mostró una página, ábrela, apruébala y repite."
  nombre=$(dentro sh -c "tailscale status --json | node -p 'JSON.parse(require(\"fs\").readFileSync(0)).Self.DNSName.replace(/\\.\$/, \"\")'")
  case $nombre in *.ts.net) ;; *) mal "no se pudo leer la dirección.";; esac
  echo "https://$nombre" >"$CASA/url"; echo "Dirección para todos: https://$nombre"
}

orden=${1:-estado}; [ $# -gt 0 ] && shift
case $orden in
  instalar) instalar "$@";;
  arrancar) arrancar;;
  parar) parar;;
  estado) estado;;
  conectar) dentro tailscale up --hostname=flota;;
  publicar) publicar;;
  link-dueño|link-dueno) flota link-dueño;;
  nueva-clave) case $1 in ''|*[!0-9+]*) mal "falta el celular, solo números.";; esac; flota nueva-clave "$1";;
  copia) flota copia /home/flota/copia.tar >/dev/null && mv "$R/home/flota/copia.tar" "$CASA/copia.tar" && chmod 600 "$CASA/copia.tar" && echo "Copia lista.";;
  entrar) dentro sh;;
  quitar-arranque) rm -f "$INICIO/flota.sh"; echo "Ya no prende solo.";;
  *) mal "no conozco '$orden'.";;
esac
