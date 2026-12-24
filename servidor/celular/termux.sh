#!/data/data/com.termux/files/usr/bin/bash
# Flota en un celular Android SIN root, dentro de Termux. No borra ni desbloquea nada.
# Uso, en Termux:  bash termux.sh instalar | conectar | publicar | link-dueno | nueva-clave <celular> | estado | arrancar | parar | actualizar
set -u
CASA=$HOME/.flota
AQUI=$(cd "$(dirname "$0")" && pwd)
PROG=$(cd "$AQUI/../.." && pwd)
YO=$AQUI/termux.sh
VERSION=1.106.6 # Tailscale: desde la 1.104 corre en Android sin root
DESCARGAS=${FLOTA_DESCARGAS:-https://pkgs.tailscale.com/stable}
ENCHUFE=$CASA/tailscaled.sock
mal() { echo "ERROR: $*" >&2; exit 1; }
mkdir -p "$CASA"; chmod 700 "$CASA"

# PATH=/nada: Android mata a Tailscale si revisa si un programa se puede ejecutar; así no encuentra ninguno que revisar
ts() { PATH=/nada "$CASA/tailscale" --socket="$ENCHUFE" "$@"; }
url() { cat "$CASA/url" 2>/dev/null; }
flota() { (cd "$PROG" && FLOTA_URL=$(url) exec node servidor/flota.mjs "$@"); }
vivo() { [ -s "$CASA/$1.pid" ] && kill -0 "$(cat "$CASA/$1.pid")" 2>/dev/null; }
salud() { curl -fsS -m 5 http://127.0.0.1:8787/api/salud >/dev/null 2>&1; }

# Si el programa se cae, lo vuelve a prender; si se cae seguido, espera cada vez más (hasta 1 minuto)
cuidar() {
  local nombre=$1 espera=2 antes hijo; shift
  trap 'kill "$hijo" 2>/dev/null; wait "$hijo"; exit 0' TERM
  while :; do
    [ -f "$CASA/$nombre.log" ] && [ "$(wc -c <"$CASA/$nombre.log")" -gt 1000000 ] && mv "$CASA/$nombre.log" "$CASA/$nombre.log.1"
    antes=$SECONDS; "$@" >>"$CASA/$nombre.log" 2>&1 & hijo=$!; wait "$hijo"
    [ $((SECONDS - antes)) -gt 60 ] && espera=2
    sleep $espera & hijo=$!; wait "$hijo"
    espera=$((espera * 2)); [ $espera -gt 60 ] && espera=60
  done
}
correr_red() { PATH=/nada exec "$CASA/tailscaled" --tun=userspace-networking --statedir="$CASA/tailscale-datos" --socket="$ENCHUFE"; }
correr_flota() { cd "$PROG" && exec node servidor/flota.mjs iniciar; }

arrancar() {
  [ "${1:-}" = solo ] && [ -e "$CASA/parar" ] && return 0 # apagada a propósito
  rm -f "$CASA/parar"
  command -v termux-wake-lock >/dev/null && termux-wake-lock
  for n in red flota; do
    vivo $n && continue
    (trap '' HUP; cuidar $n correr_$n) </dev/null >/dev/null 2>&1 &
    echo $! >"$CASA/$n.pid"
  done
}
parar() {
  touch "$CASA/parar"
  for n in flota red; do vivo $n && kill "$(cat "$CASA/$n.pid")"; done
  for _ in 1 2 3 4 5 6 7 8; do vivo flota || vivo red || break; sleep 1; done
  rm -f "$CASA/flota.pid" "$CASA/red.pid"
  command -v termux-wake-unlock >/dev/null && termux-wake-unlock
  echo "Flota apagada."
}

bajar_tailscale() {
  [ "$(cat "$CASA/version" 2>/dev/null)" = "$VERSION" ] && [ -x "$CASA/tailscaled" ] && return 0
  local tipo tmp nombre
  case $(dpkg --print-architecture) in arm) tipo=arm;; aarch64|arm64) tipo=arm64;; *) mal "procesador desconocido.";; esac
  nombre=tailscale_${VERSION}_$tipo; tmp=$(mktemp -d)
  curl -fL --progress-bar -o "$tmp/t.tgz" "$DESCARGAS/$nombre.tgz" && curl -fsSL -o "$tmp/suma" "$DESCARGAS/$nombre.tgz.sha256" || mal "no se pudo bajar Tailscale. Revisa el wifi y repite."
  echo "$(cut -c1-64 "$tmp/suma")  $tmp/t.tgz" | sha256sum -c --quiet || mal "la descarga de Tailscale llegó dañada. Repite."
  tar -xzf "$tmp/t.tgz" -C "$tmp" && mv "$tmp/$nombre/tailscale" "$tmp/$nombre/tailscaled" "$CASA/" || mal "no se pudo abrir Tailscale."
  chmod 700 "$CASA/tailscale" "$CASA/tailscaled"; echo "$VERSION" >"$CASA/version"; rm -rf "${tmp:?}"
}
instalar() {
  echo "1/3 Programas"; pkg install -y nodejs-lts curl || mal "no se pudo instalar Node. Revisa el wifi y repite."
  echo "2/3 Tailscale"; bajar_tailscale
  echo "3/3 Que prenda solo"
  mkdir -p ~/.termux/boot
  printf '#!/data/data/com.termux/files/usr/bin/bash\nrm -f %q/*.pid\nbash %q arrancar solo\n' "$CASA" "$YO" >~/.termux/boot/flota; chmod 700 ~/.termux/boot/flota
  # Si el celular cierra Termux, abrirlo de nuevo la levanta. "flota" queda como comando corto
  touch ~/.bashrc; grep -q '# Flota$' ~/.bashrc || printf 'flota() { bash %q "$@"; } # Flota\nflota arrancar solo # Flota\n' "$YO" >>~/.bashrc
  arrancar; sleep 6; estado
}
estado() {
  if salud; then echo "Flota: prendida"; else echo "Flota: apagada. Lo último que dijo:"; tail -n 5 "$CASA/flota.log" 2>/dev/null; fi
  if ts status --peers=false >/dev/null 2>&1; then echo "Tailscale: conectado"; else echo "Tailscale: sin conectar"; fi
  echo "Dirección: $(url | grep . || echo todavía no tiene)"
}
publicar() {
  local nombre
  ts funnel --bg 8787 || mal "Tailscale no dejó publicar. Si mostró una página, ábrela, apruébala y repite."
  nombre=$(ts status --json | node -p 'JSON.parse(require("fs").readFileSync(0)).Self.DNSName.replace(/\.$/, "")')
  case $nombre in *.ts.net) ;; *) mal "no se pudo leer la dirección.";; esac
  echo "https://$nombre" >"$CASA/url"; echo "Dirección para todos: https://$nombre"
}
actualizar() { git -C "$PROG" pull --ff-only || mal "no se pudo bajar lo nuevo."; exec bash "$YO" reiniciar; }

orden=${1:-estado}; [ $# -gt 0 ] && shift
case $orden in
  instalar) instalar;;
  conectar) ts up --hostname=flota;;
  publicar) publicar;;
  link-dueño|link-dueno) flota link-dueño;;
  nueva-clave) flota nueva-clave "${1:-}";;
  estado) estado;;
  arrancar) arrancar "$@";;
  parar) parar;;
  actualizar) actualizar;;
  reiniciar) parar >/dev/null; bajar_tailscale; arrancar; sleep 6; estado;;
  *) mal "no conozco '$orden'.";;
esac
