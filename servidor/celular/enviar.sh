#!/usr/bin/env bash
# Se corre en el PC, con el celular ya con root y conectado por USB. Instala o actualiza Flota en el celular.
# Uso: ./enviar.sh            instala o actualiza
#      ./enviar.sh <orden>    estado, conectar, publicar, link-dueño, parar, arrancar, copia…  (ver celular.sh)
set -euo pipefail
cd "$(dirname "$0")"
VERSION=3.25.1
SUMA=1d5a6f3634c6645dc84ee5d99395ae28d2202b752c19ee82601f92897a6a9d732715639966df64e6b39d97c7045583aab1b23942b829352be29ca4d0869ec22e
NOMBRE=alpine-minirootfs-$VERSION-aarch64.tar.gz
CELULAR=/data/flota/celular.sh
LLEGADA=/data/local/tmp/flota

command -v adb >/dev/null || { echo "Falta adb: sudo pacman -S android-tools"; exit 1; }
[ "$(adb devices | grep -cw 'device$')" = 1 ] || { echo "Debe haber un solo celular conectado, con la depuración USB aceptada."; exit 1; }
adb shell su -c id | grep -q 'uid=0' || { echo "El celular no dio permiso de root. Mira su pantalla y acepta."; exit 1; }

if [ $# -gt 0 ]; then
  [[ "$*" =~ ^[a-zñ0-9+\ -]+$ ]] || { echo "Orden no válida."; exit 1; }
  if [ "$1" = copia ]; then # la copia sale directo al PC, con permisos solo para ti
    adb shell su -c "'sh $CELULAR copia'"
    destino=~/flota-copias/flota-$(date +%Y-%m-%d-%H%M).tar; (umask 077; mkdir -p ~/flota-copias; adb exec-out su -c "'cat /data/flota/copia.tar'" >"$destino")
    tar -tf "$destino" | grep -cx 'flota.db' >/dev/null || { echo "La copia llegó incompleta."; exit 1; }
    adb shell su -c "'rm -f /data/flota/copia.tar'"; echo "Quedó en $destino"; exit
  fi
  exec adb shell -t su -c "'sh $CELULAR $*'"
fi

mkdir -p ~/.cache/flota; base=~/.cache/flota/$NOMBRE
[ -f "$base" ] || curl -fL --proto '=https' -o "$base" "https://dl-cdn.alpinelinux.org/alpine/v${VERSION%.*}/releases/aarch64/$NOMBRE"
echo "$SUMA  $base" | sha512sum -c --quiet || { rm -f "$base"; echo "La descarga no es la original. Vuelve a intentar."; exit 1; }
paquete=$(mktemp --suffix=.tar); trap 'rm -f "$paquete"' EXIT
git -C ../.. archive --format=tar -o "$paquete" HEAD
adb shell mkdir -p $LLEGADA
adb push "$base" $LLEGADA/alpine.tar.gz; adb push "$paquete" $LLEGADA/flota.tar; adb push celular.sh $LLEGADA/celular.sh
adb shell -t su -c "'sh $LLEGADA/celular.sh instalar $LLEGADA/alpine.tar.gz $LLEGADA/flota.tar'"
adb shell rm -rf $LLEGADA
