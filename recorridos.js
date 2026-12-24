'use strict';
// Recorridos: rutas con paradas sobre el mapa de OpenStreetMap (gratis, sin clave).
// La ruta por calles reales la calcula OSRM y las direcciones las busca Nominatim; ambos necesitan internet.

const BOGOTA = [4.65, -74.09];
const COLORES = ['#1d4ed8', '#c2410c', '#15803d', '#7c3aed', '#be123c', '#0e7490', '#a16207'];
const recorrido = id => D.recorridos.find(r => r.id === id);
const duracion = m => m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`;
const resumenRuta = r => [plural(r.paradas.length, 'parada'), r.km ? `${r.km.toFixed(1)} km` : '', r.min ? `unos ${duracion(r.min)}` : '', esc(r.horario)].filter(Boolean).join(' · ');

let mapa = null, capaEdicion = null, edicion = null;
function limpiarMapa() { if (mapa) { mapa.stop(); mapa.off(); mapa.remove(); mapa = null; capaEdicion = null; } }

function crearMapa(el) {
  limpiarMapa();
  if (!el) return null;
  if (!window.L) { el.innerHTML = '<p class="nada">No se pudo cargar el mapa.</p>'; return null; }
  mapa = L.map(el).setView(BOGOTA, 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  return mapa;
}

const pin = (n, color) => L.divIcon({ className: 'pin', html: `<span style="background:${color}">${n}</span>`, iconSize: [36, 36], iconAnchor: [18, 18] });

// Pinta un recorrido y devuelve sus puntos (para encuadrar el mapa)
function dibujar(r, color) {
  if (!mapa) return [];
  const linea = r.linea?.length ? r.linea : r.paradas.map(p => [p.lat, p.lng]);
  if (linea.length > 1) L.polyline(linea, { color, weight: 6, opacity: .85 }).bindTooltip(esc(r.nombre)).addTo(mapa);
  r.paradas.forEach((p, i) => L.marker([p.lat, p.lng], { icon: pin(i + 1, color) })
    .bindTooltip(`${i + 1}. ${esc(p.nombre)}${p.hora ? ' · ' + p.hora : ''}`).addTo(mapa));
  return linea;
}
const encuadrar = puntos => { if (mapa && puntos.length) mapa.fitBounds(puntos, { padding: [30, 30], maxZoom: 15, animate: false }); };

const enlaceGoogle = r => {
  const p = r.paradas.map(x => `${x.lat},${x.lng}`);
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${p[0]}&destination=${p.at(-1)}`
    + (p.length > 2 ? `&waypoints=${encodeURIComponent(p.slice(1, -1).join('|'))}` : '');
};

// ---------- Pantallas ----------
function vRecorridos() {
  const rs = D.recorridos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!rs.length) return `<h1 class="sobra">Recorridos</h1><div class="vacio">${icono('recorridos')}<h2>Todavía no hay recorridos</h2>
    <p>Un recorrido es una ruta con sus paradas en el mapa, por ejemplo la ruta de la mañana de un colegio.</p>
    <button class="btn grande" data-acc="nuevoRecorrido">${icono('mas')} Crear el primer recorrido</button></div>`;
  despues.push(() => { crearMapa($('#mapa')); encuadrar(rs.flatMap((r, i) => dibujar(r, COLORES[i % COLORES.length]))); });
  return `<div class="titulo accion"><h1 class="sobra">Recorridos <small>${rs.length}</small></h1>
    <button class="btn" data-acc="nuevoRecorrido">${icono('mas')} Nuevo recorrido</button></div>
  <div id="mapa" class="mapa" aria-label="Mapa con todos los recorridos"></div>
  <div class="tarjetas">${rs.map((r, i) => tarjetaRecorrido(r, COLORES[i % COLORES.length])).join('')}</div>`;
}

function tarjetaRecorrido(r, color = COLORES[0]) {
  const c = carro(r.carro), k = contrato(r.contrato);
  return `<a class="tarjeta recorrido" href="#/recorrido/${r.id}" style="border-left: 8px solid ${color}">
    <b class="nombre">${esc(r.nombre)}</b>${k ? `<span class="etq contrato">${esc(k.nombre)}</span>` : ''}
    <span class="fechas">${resumenRuta(r)}</span>
    ${c ? `<div class="placas">${placa(c.placa)}<span class="fechas">${esc(r.conductor || c.conductor || '')}</span></div>` : ''}</a>`;
}

function vRecorrido(id, sub) {
  const r = recorrido(id);
  if (!r) return '<p class="nada">Ese recorrido no existe.</p>';
  if (sub === 'editar') return vEditor(r);
  const c = carro(r.carro), k = contrato(r.contrato);
  const dato = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  despues.push(() => { crearMapa($('#mapa')); encuadrar(dibujar(r, COLORES[0])); });
  return `<a class="volver" href="#/recorridos">${icono('atras')} Todos los recorridos</a>
  <div class="cabecera-contrato">${k ? `<a class="etq contrato" href="#/contrato/${k.id}">${esc(k.nombre)}</a>` : ''}
    <h1>${esc(r.nombre)}</h1><p>${resumenRuta(r)}</p></div>
  ${r.paradas.length ? '<div id="mapa" class="mapa"></div>' : ''}
  <div class="botonera">
    <a class="btn" href="#/recorrido/${r.id}/editar">${icono('recorridos')} ${r.paradas.length ? 'Cambiar paradas' : 'Poner paradas en el mapa'}</a>
    ${r.paradas.length > 1 ? `<a class="btn sec" href="${enlaceGoogle(r)}" target="_blank" rel="noopener">Abrir en Google Maps</a>` : ''}
    <button class="btn sec" data-acc="editarRecorrido" data-id="${r.id}">Editar datos</button>
    <button class="btn peligro-sec" data-acc="borrarRecorrido" data-id="${r.id}">Borrar</button></div>
  <dl class="datos">${dato('Carro', c && `${c.placa} · ${c.tipo}`)}${dato('Conductor', r.conductor || c?.conductor)}${dato('Días y horario', r.horario)}${dato('Nota', r.nota)}</dl>
  ${r.paradas.length ? `<h2 class="grupo">Paradas</h2><ol class="paradas">${r.paradas.map(p =>
    `<li><b>${esc(p.nombre)}</b>${p.hora ? ` <span class="badge info">${esc(p.hora)}</span>` : ''}</li>`).join('')}</ol>` : ''}
  ${r.paradas.length > 1 && !r.linea?.length ? '<p class="ayuda">La línea va recta entre paradas porque no se pudo calcular la ruta por las calles (¿sin internet?). Toque "Cambiar paradas" y guarde otra vez.</p>' : ''}`;
}

function vEditor(r) {
  edicion = { r, paradas: r.paradas.map(p => ({ ...p })) };
  despues.push(() => {
    if (!crearMapa($('#mapa'))) return;
    mapa.on('click', e => agregarParada(e.latlng.lat, e.latlng.lng));
    pintarEditor(true);
  });
  return `<a class="volver" href="#/recorrido/${r.id}">${icono('atras')} Volver sin guardar</a>
  <h1>Paradas de ${esc(r.nombre)}</h1>
  <p class="cartel">Toque el mapa donde va cada parada, <b>en orden</b>. También puede buscar una dirección. Para mover una parada, arrástrela.</p>
  <form class="buscar-dir" data-form="buscarDir">
    <input name="q" required placeholder="Ej: Calle 72 con Carrera 11, Bogotá" aria-label="Buscar dirección o lugar">
    <button class="btn sec">${icono('buscar')} Buscar</button></form>
  <div id="resultados"></div>
  <div class="editor"><div id="mapa" class="mapa alto"></div>
    <div><h2 class="grupo">Paradas en orden</h2><ol id="lista-paradas" class="paradas edit"></ol>
    <button class="btn grande" data-acc="guardarParadas">${icono('check')} Guardar recorrido</button></div></div>`;
}

function pintarEditor(ajustar) {
  const ps = edicion.paradas;
  if (mapa) {
    capaEdicion?.remove();
    capaEdicion = L.layerGroup().addTo(mapa);
    if (ps.length > 1) L.polyline(ps.map(p => [p.lat, p.lng]), { color: COLORES[0], weight: 4, dashArray: '8 8' }).addTo(capaEdicion);
    ps.forEach((p, i) => L.marker([p.lat, p.lng], { icon: pin(i + 1, COLORES[0]), draggable: true })
      .on('dragend', e => { const ll = e.target.getLatLng(); p.lat = ll.lat; p.lng = ll.lng; pintarEditor(); })
      .addTo(capaEdicion));
    if (ajustar) encuadrar(ps.map(p => [p.lat, p.lng]));
  }
  $('#lista-paradas').innerHTML = ps.map((p, i) => `<li><span class="num-parada">${i + 1}</span>
    <div class="campos-parada">
      <input value="${esc(p.nombre)}" data-par="${i}" data-k="nombre" aria-label="Nombre de la parada ${i + 1}">
      <label class="hora">Hora <input type="time" value="${esc(p.hora || '')}" data-par="${i}" data-k="hora"></label></div>
    <div class="mover">
      <button class="btn sec chico" data-acc="moverParada" data-i="${i}" data-n="-1" aria-label="Subir parada ${i + 1}"${i === 0 ? ' disabled' : ''}>↑</button>
      <button class="btn sec chico" data-acc="moverParada" data-i="${i}" data-n="1" aria-label="Bajar parada ${i + 1}"${i === ps.length - 1 ? ' disabled' : ''}>↓</button>
      <button class="btn peligro-sec chico" data-acc="quitarParada" data-i="${i}" aria-label="Quitar parada ${i + 1}">✕</button></div></li>`).join('')
    || '<p class="nada">Todavía no hay paradas. Toque el mapa.</p>';
}

async function agregarParada(lat, lng, nombre) {
  const p = { lat, lng, nombre: nombre || `Parada ${edicion.paradas.length + 1}`, hora: '' };
  edicion.paradas.push(p);
  pintarEditor();
  if (nombre) return;
  const dir = await direccion(lat, lng);
  if (dir && /^Parada \d+$/.test(p.nombre)) { p.nombre = dir; pintarEditor(); }
}

// ---------- Servicios de internet ----------
async function direccion(lat, lng) {
  try {
    const j = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es&lat=${lat}&lon=${lng}`)).json();
    const a = j.address || {};
    return [a.road, a.house_number].filter(Boolean).join(' # ') || j.name || '';
  } catch { return ''; }
}

async function trazar(paradas) {
  try {
    const puntos = paradas.map(p => `${p.lng},${p.lat}`).join(';');
    const j = await (await fetch(`https://router.project-osrm.org/route/v1/driving/${puntos}?overview=full&geometries=geojson`)).json();
    const ruta = j.routes?.[0];
    return ruta && { linea: ruta.geometry.coordinates.map(([lng, lat]) => [+lat.toFixed(5), +lng.toFixed(5)]), km: ruta.distance / 1000, min: ruta.duration / 60 };
  } catch { return null; }
}

document.addEventListener('submit', async e => {
  if (e.target.dataset.form !== 'buscarDir') return;
  e.preventDefault();
  const caja = $('#resultados');
  caja.innerHTML = '<p class="nada">Buscando…</p>';
  try {
    const q = encodeURIComponent(e.target.q.value.trim());
    const rs = await (await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=co&limit=5&accept-language=es&viewbox=-74.25,4.85,-73.95,4.45&q=${q}`)).json();
    const corto = x => x.display_name.split(',').slice(0, 2).join(','), resto = x => x.display_name.split(',').slice(2, 5).join(',');
    caja.innerHTML = rs.length ? `<div class="filas">${rs.map(x => `<button class="fila enlace" data-acc="usarDir" data-lat="${x.lat}" data-lng="${x.lon}" data-nombre="${esc(corto(x))}">
      <div class="texto"><b>${esc(corto(x))}</b><span>${esc(resto(x))}</span></div><span class="btn chico">${icono('mas')} Añadir</span></button>`).join('')}</div>`
      : '<p class="nada">No se encontró. Pruebe escribiéndola de otra forma, o toque el mapa.</p>';
  } catch { caja.innerHTML = '<p class="nada">No se pudo buscar (¿hay internet?).</p>'; }
});

document.addEventListener('input', e => {
  const i = e.target.dataset.par;
  if (i !== undefined && edicion) edicion.paradas[i][e.target.dataset.k] = e.target.value;
});

// ---------- Formulario ----------
function dlgRecorrido(r, contratoId = '') {
  const nuevo = !r;
  r ??= { contrato: contratoId, carro: '', conductor: '', horario: '', nota: '', paradas: [], linea: [], km: 0, min: 0 };
  const opciones = (items, valor, vacio) => `<option value="">${vacio}</option>` +
    items.map(([id, t]) => `<option value="${id}"${id === valor ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const dlg = dialogo(nuevo ? 'Nuevo recorrido' : 'Editar recorrido', `
    ${campo('Nombre *', entrada('nombre', r.nombre, 'required placeholder="Ej: Ruta Suba – mañana"'))}
    ${campo('Contrato', `<select name="contrato">${opciones(D.contratos.filter(k => vigente(k) || k.id === r.contrato).map(k => [k.id, k.nombre]), r.contrato, 'Ninguno')}</select>`)}
    <div class="dos">
      ${campo('Carro', `<select name="carro">${opciones(activos().map(c => [c.id, `${c.placa} · ${c.tipo}`]), r.carro, 'Sin asignar')}</select>`)}
      ${campo('Conductor', entrada('conductor', r.conductor), 'Vacío = el conductor activo del carro.')}</div>
    ${sugerirConductor(carro(r.carro))}
    ${campo('Días y horario', entrada('horario', r.horario, 'placeholder="Ej: Lunes a viernes, 6:00 a. m."'))}
    ${campo('Nota', `<textarea name="nota" rows="2">${esc(r.nota)}</textarea>`)}`,
    v => {
      Object.assign(r, { nombre: v.nombre.trim(), contrato: v.contrato, carro: v.carro, conductor: v.conductor.trim(), horario: v.horario.trim(), nota: v.nota.trim() });
      if (!nuevo) return guardarYMostrar();
      r.id = uid();
      D.recorridos.push(r);
      location.hash = `#/recorrido/${r.id}/editar`;
      guardarYMostrar('Ahora ponga las paradas en el mapa');
    }, { guardar: nuevo ? 'Seguir al mapa' : 'Guardar' });
  $('[name=carro]', dlg).onchange = e => { $('.conductores', dlg).innerHTML = botonesConductor(carro(e.target.value)); };
}

// ---------- Botones ----------
const ejemploSinRutas = ACC.ejemplo;
Object.assign(ACC, {
  nuevoRecorrido: ({ contrato }) => dlgRecorrido(null, contrato),
  editarRecorrido: ({ id }) => dlgRecorrido(recorrido(id)),
  borrarRecorrido: async ({ id }) => {
    const r = recorrido(id);
    if (!await confirmar(`¿Borrar el recorrido "${esc(r.nombre)}"?`)) return;
    D.recorridos = D.recorridos.filter(x => x !== r);
    location.hash = '#/recorridos'; guardarYMostrar('Borrado');
  },
  usarDir: ({ lat, lng, nombre }) => {
    agregarParada(+lat, +lng, nombre);
    mapa?.setView([+lat, +lng], 16, { animate: false });
    $('#resultados').innerHTML = '';
    $('.buscar-dir').reset();
  },
  moverParada: ({ i, n }) => {
    const ps = edicion.paradas, a = +i, b = a + +n;
    [ps[a], ps[b]] = [ps[b], ps[a]];
    pintarEditor();
  },
  quitarParada: ({ i }) => { edicion.paradas.splice(+i, 1); pintarEditor(); },
  guardarParadas: async (_, boton) => {
    const r = edicion.r;
    r.paradas = edicion.paradas.map(p => ({ ...p, nombre: p.nombre.trim() || 'Parada', lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) }));
    Object.assign(r, { linea: [], km: 0, min: 0 });
    if (r.paradas.length > 1) {
      boton.disabled = true; boton.textContent = 'Calculando la ruta por las calles…';
      Object.assign(r, await trazar(r.paradas) || {});
    }
    location.hash = `#/recorrido/${r.id}`;
    guardarYMostrar('Recorrido guardado');
  },
  // Los recorridos de ejemplo se trazan por las calles al cargarlos
  ejemplo: async (...a) => {
    ejemploSinRutas(...a);
    for (const r of D.recorridos) if (!r.linea?.length) Object.assign(r, await trazar(r.paradas) || {});
    guardar(); render();
  },
});
