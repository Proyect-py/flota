'use strict';
// Pantallas y botones de la app.

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mayus = s => s.charAt(0).toUpperCase() + s.slice(1);
const pesos = n => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);
const plural = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;

const ICONOS = {
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  carros: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M3 11h18"/><circle cx="7.5" cy="19" r="1.8"/><circle cx="16.5" cy="19" r="1.8"/>',
  avisos: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  historial: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  contratos: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  recorridos: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  ajustes: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  atras: '<path d="M15 18l-6-6 6-6"/>',
  camara: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  buscar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  filtrar: '<path d="M3 6h18M7 12h10M10 18h4"/>',
};
const icono = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;

// Estado de la pantalla (no se guarda)
const ui = { mes: hoy().slice(0, 7), vinc: '', buscar: '', puestos: '', agrupar: 'vinculacion', tipoC: '', verTerm: false, contratoCal: '', filtros: false, buscarC: '', rolP: '', miCarro: '' };
const despues = [];

// ---------- Ayudas para formularios ----------
const campo = (titulo, control, ayuda = '') => `<label class="campo"><span>${titulo}</span>${control}${ayuda ? `<small>${ayuda}</small>` : ''}</label>`;
const entrada = (nombre, valor = '', extra = '') => `<input name="${nombre}" value="${esc(valor)}" ${extra}>`;
const lista = (nombre, opciones, valor) => `<select name="${nombre}">${opciones.map(o => `<option${o === valor ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
const casilla = (nombre, marcada, texto) => `<label class="casilla"><input type="checkbox" name="${nombre}"${marcada ? ' checked' : ''}><span>${texto}</span></label>`;
const placa = (texto, grande = false) => `<span class="placa${grande ? ' grande' : ''}">${esc(texto)}</span>`;

const campoAviso = (x, normal, ayuda = '') => campo('¿Desde cuándo avisar?', opciones('avisa', [['', normal], ...AVISAR.map(([n, t]) => [String(n), t])], String(x.avisa ?? '')), ayuda);

function dialogo(titulo, cuerpo, alGuardar, { guardar = 'Guardar', peligro = false, botones = [] } = {}) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form>
    <header><h2>${titulo}</h2><button type="button" class="cerrar" aria-label="Cerrar">✕</button></header>
    <div class="cuerpo">${cuerpo}</div>
    <footer>${botones.map((b, i) => `<button type="button" class="btn ${b.clase || 'sec'}" data-b="${i}">${b.texto}</button>`).join('')}
      <span class="hueco"></span>
      <button type="button" class="btn sec" data-cancelar>${alGuardar ? 'Cancelar' : 'Cerrar'}</button>
      ${alGuardar ? `<button class="btn${peligro ? ' peligro' : ''}">${guardar}</button>` : ''}</footer></form>`;
  document.body.append(d);
  const f = $('form', d);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (await alGuardar(Object.fromEntries(new FormData(f)), f) !== false) d.close();
  });
  d.querySelectorAll('.cerrar,[data-cancelar]').forEach(b => b.onclick = () => d.close());
  botones.forEach((b, i) => $(`[data-b="${i}"]`, d).onclick = async () => { if (await b.accion() !== false) d.close(); });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

const confirmar = (texto, si = 'Sí, borrar') => new Promise(ok => {
  let r = false;
  dialogo('¿Seguro?', `<p class="grande">${texto}</p>`, () => { r = true; }, { guardar: si, peligro: true })
    .addEventListener('close', () => ok(r));
});

function avisar(texto) {
  document.querySelector('.toast')?.remove();
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: texto, role: 'status' });
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

// Cierra también las ventanas que quedaron debajo: su contenido ya es viejo
function guardarYMostrar(texto = 'Guardado') {
  guardar(); document.querySelectorAll('dialog[open]').forEach(d => d.close()); render(); avisar('✓ ' + texto);
}

// ---------- Navegación ----------
// En el celular abajo solo van cuatro pestañas: FUEC y Recorridos se abren dentro de Contratos.
// En el computador hay espacio y siguen arriba, cada una con su botón.
const EN_CONTRATOS = ['contratos', 'fuecs', 'recorridos'];
function secciones(v) {
  const toca = activos().flatMap(unidades).filter(u => u.avisar).length;
  return `<nav class="segmento" aria-label="Contratos, FUEC y recorridos">${[['contratos', 'Contratos'], ['fuecs', 'FUEC', toca], ['recorridos', 'Recorridos']].map(([k, t, n]) =>
    `<a href="#/${k}"${k === v ? ' aria-current="page"' : ''}>${t}${n ? `<span class="num" aria-label="${n} por sacar">${n}</span>` : ''}</a>`).join('')}</nav>`;
}
// En el celular los filtros se abren con este botón, que dice cuántos hay puestos
const btnFiltrar = n => `<button class="btn sec chico filtrar" data-acc="filtros" aria-expanded="${ui.filtros}">${icono('filtrar')} Filtrar${n ? `<span class="num">${n}</span>` : ''}</button>`;
const plegable = () => ui.filtros ? '' : ' plegado';

function render() {
  document.documentElement.dataset.letra = D.letra;
  window.normalizar?.();
  $('#empresa').textContent = D.empresa || 'Horizontes';
  const [, v = 'calendario', id, sub] = (location.hash || '#/calendario').split('/');
  if (window.permitido && !permitido(v, id)) return location.replace(rutaInicio());
  const vistas = { calendario: vCalendario, carros: vCarros, carro: () => vCarro(id, sub), avisos: vAvisos, historial: vHistorial, ajustes: () => vPerfil() + (puede('configurar') ? vAjustes() : ''),
    cuentas: () => vCuentas(id), viaje: () => vViaje(id), inicio: () => vInicio(), contratos: vContratos, contrato: () => vContrato(id),
    recorridos: () => vRecorridos(), recorrido: () => vRecorrido(id, sub),
    fuecs: () => vFuecs(id), fuec: () => vFuec(id), personas: () => vPersonas(id), conductores: () => vPersonas(id) }; // #/conductores: links de antes
  window.limpiarMapa?.();
  // Una tabla que se vuelve a pintar sigue en el mismo punto
  const antes = $('#main [data-guarda]'), punto = antes && [antes.dataset.guarda, antes.scrollLeft, antes.scrollTop];
  $('#main').innerHTML = (EN_CONTRATOS.includes(v) && grupo() !== 'trabajador' ? secciones(v) : '') + (vistas[v] || vCalendario)();
  const activa = { carro: 'carros', historial: 'carros', personas: 'carros', conductores: 'carros', contrato: 'contratos', recorrido: 'recorridos', viaje: 'cuentas', fuec: 'fuecs' }[v] || v;
  window.aplicarPerfil?.();
  document.querySelectorAll('[data-v]').forEach(a => a.toggleAttribute('aria-current', a.dataset.v === activa));
  $('.menu [data-v=contratos]').classList.toggle('dentro', EN_CONTRATOS.includes(activa));
  const n = avisos().filter(a => a.nivel !== 'info').length;
  $('#cuenta').textContent = n || '';
  $('#cuenta').hidden = !n;
  cargarFotos();
  const tabla = $('#main [data-guarda]');
  if (punto && tabla?.dataset.guarda === punto[0]) [tabla.scrollLeft, tabla.scrollTop] = [punto[1], punto[2]];
  despues.splice(0).forEach(f => f());
}

// Las fotos se cargan al irse viendo: un carro puede tener cientos de recibos
async function ponerFoto(img) {
  const b = await Fotos.leer(img.dataset.foto);
  if (!b) return img.replaceWith(Object.assign(document.createElement('span'), { className: 'falta-foto', textContent: img.closest('.mini') ? 'Sin foto' : 'La foto de este recibo no está en este aparato.' }));
  img.onload = () => URL.revokeObjectURL(img.src);
  img.src = URL.createObjectURL(b);
}
const alVerse = 'IntersectionObserver' in window && new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { alVerse.unobserve(e.target); ponerFoto(e.target); }
}), { rootMargin: '300px' });
function cargarFotos() {
  document.querySelectorAll('img[data-foto]:not([src])').forEach(img => alVerse ? alVerse.observe(img) : ponerFoto(img));
}

// ---------- Calendario ----------
function vCalendario() {
  const carros = activos().filter(c => (!ui.vinc || c.vinculacion === ui.vinc) && (!ui.contratoCal || contrato(ui.contratoCal)?.carros.includes(c.id)));
  const [y, m] = ui.mes.split('-').map(Number);
  const dias = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => iso(new Date(y, m - 1, i + 1)));
  const h = hoy();
  const mesTexto = nombreMes(ui.mes);
  const cuenta = { ocupado: 0, taller: 0, nodisp: 0 };
  activos().forEach(c => { const a = D.agenda[c.id + '|' + h]; if (a) cuenta[a.estado]++; });
  const libres = activos().length - cuenta.ocupado - cuenta.taller - cuenta.nodisp;

  if (!activos().length) return vacio();

  const cabeza = dias.map(d => {
    const f = aFecha(d), finde = f.getDay() === 0 || f.getDay() === 6;
    return `<th class="${finde ? 'finde' : ''}${d === h ? ' hoy' : ''}" scope="col"><span>${f.toLocaleDateString('es-CO', { weekday: 'short' }).replace('.', '')}</span><b>${f.getDate()}</b></th>`;
  }).join('');
  const filas = carros.map(c => `<tr><th scope="row"><a href="#/carro/${c.id}">${placa(c.placa)}<small>${esc(c.tipo)} · ${c.puestos || '?'} p.</small></a></th>${dias.map(d => {
    const a = D.agenda[c.id + '|' + d];
    const desc = a ? `${ESTADOS[a.estado]}${a.que ? ': ' + a.que : ''}` : 'libre';
    return `<td class="${a ? a.estado : ''}${d === h ? ' hoy' : ''}"><button data-acc="dia" data-id="${c.id}" data-f="${d}" aria-label="${esc(c.placa)}, ${fmtFecha(d)}, ${esc(desc)}" title="${esc(desc)}">${a ? esc(a.que || ESTADOS[a.estado]) : ''}</button></td>`;
  }).join('')}</tr>`).join('');

  despues.push(() => {
    const t = $('.tabla thead .hoy'), caja = $('.tabla');
    if (t && caja) caja.scrollLeft = t.offsetLeft - caja.clientWidth / 2;
  });

  const av = avisos(), urgentes = av.filter(a => a.nivel === 'mal').length, pronto = av.filter(a => a.nivel === 'pronto').length;
  return `<h1 class="sobra">Calendario</h1>
  ${urgentes + pronto ? `<a class="tira ${urgentes ? 'mal' : 'pronto'}" href="#/avisos">${icono('avisos')}<b>${[urgentes && plural(urgentes, 'urgente'), pronto && `${pronto} para pronto`].filter(Boolean).join(' · ')}</b><span>Ver</span>${icono('atras')}</a>` : ''}
  <div class="resumen-hoy">
    <span><b>Hoy</b> ${fmtFecha(h)}</span>
    <span class="pildora ocupado">${plural(cuenta.ocupado, 'ocupado')}</span>
    <span class="pildora libre">${plural(libres, 'libre')}</span>
    ${cuenta.taller ? `<span class="pildora taller">${cuenta.taller} en taller</span>` : ''}
    ${cuenta.nodisp ? `<span class="pildora nodisp">${cuenta.nodisp} no disponible</span>` : ''}
    ${btnFiltrar(!!ui.vinc + !!ui.contratoCal)}
  </div>
  <div class="barra">
    <div class="mes">
      <button class="btn sec" data-acc="mes" data-n="-1" aria-label="Mes anterior">${icono('atras')}</button>
      <h2>${mesTexto}</h2>
      <button class="btn sec voltear" data-acc="mes" data-n="1" aria-label="Mes siguiente">${icono('atras')}</button>
      <button class="btn sec" data-acc="mes" data-n="0">Hoy</button>
    </div>
    <div class="extra${plegable()}">${chipsVinculacion()}${selContratoCal()}</div>
  </div>
  <p class="ayuda solo-pc">Toque un cuadrito para anotar si ese carro está ocupado ese día y en qué.</p>
  <div class="tabla" tabindex="0" aria-label="Calendario de carros"><table><thead><tr><th class="esquina">Carro</th>${cabeza}</tr></thead><tbody>${filas}</tbody></table></div>
  <p class="ayuda solo-cel">Toque un cuadrito para anotar en qué está ese carro ese día.</p>
  <div class="leyenda"><span class="pildora libre">Libre</span>${Object.entries(ESTADOS).map(([k, t]) => `<span class="pildora ${k}">${t}</span>`).join('')}</div>`;
}

const chipsVinculacion = () => `<div class="chips" role="group" aria-label="Filtrar por vinculación">
  ${['', ...D.vinculaciones].map(v => `<button class="chip" data-acc="vinc" data-v="${esc(v)}" aria-pressed="${ui.vinc === v}">${esc(v || 'Todos')}</button>`).join('')}</div>`;

function vacio() {
  return `<div class="vacio">${icono('carros')}<h1>Todavía no hay carros</h1>
  <p>Empiece añadiendo el primer carro de la empresa.</p>
  <button class="btn grande" data-acc="nuevoCarro">${icono('mas')} Añadir el primer carro</button>
  <button class="btn sec" data-acc="ejemplo">Ver con carros de ejemplo</button>
  <a class="btn sec" href="#/personas">Personas</a></div>`;
}

function dlgDia(id, f) {
  const c = carro(id), a = D.agenda[id + '|' + f] || { estado: '' };
  const opciones = [['', 'Libre'], ...Object.entries(ESTADOS)].map(([k, t]) =>
    `<label class="opcion ${k || 'libre'}"><input type="radio" name="estado" value="${k}"${a.estado === k ? ' checked' : ''}><span>${t}</span></label>`).join('');
  const vig = D.contratos.filter(vigente).sort((x, y) => y.carros.includes(id) - x.carros.includes(id));
  const dlg = dialogo(`${placa(c.placa)} ${fmtFecha(f)}`, `
    <fieldset class="opciones"><legend>¿Cómo está este día?</legend>${opciones}</fieldset>
    ${vig.length ? campo('Contrato (opcional)', `<select name="contrato"><option value="">Ninguno</option>${vig.map(k => `<option value="${k.id}"${a.contrato === k.id ? ' selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select>`) : ''}
    ${campo('¿En qué está? (cliente, ruta o servicio)', entrada('que', a.que, 'placeholder="Ej: Colegio San José"'))}
    ${campo('Conductor', entrada('conductor', a.conductor ?? c.conductor))}${sugerirConductor(c)}
    ${campo('Nota', entrada('nota', a.nota))}
    ${campo('Repetir hasta el día', `<input type="date" name="hasta" min="${f}">`, 'Opcional: para anotar varios días seguidos de una vez.')}`,
    v => {
      const fin = v.hasta > f ? v.hasta : f;
      if (diasHasta(fin) - diasHasta(f) > 366) return avisar('Máximo un año seguido'), false;
      for (let d = f; d <= fin; d = sumarDias(d, 1)) {
        const k = id + '|' + d;
        if (v.estado) D.agenda[k] = { estado: v.estado, que: v.que.trim(), conductor: v.conductor.trim(), nota: v.nota.trim(), contrato: v.contrato || undefined };
        else delete D.agenda[k];
      }
      guardarYMostrar();
    });
  const s = $('select[name=contrato]', dlg);
  if (s) s.onchange = () => {
    const k = contrato(s.value), q = $('input[name=que]', dlg);
    if (k && (!q.value || D.contratos.some(x => x.nombre === q.value))) q.value = k.nombre;
  };
}

// ---------- Lista de carros ----------
function vCarros() {
  if (!activos().length) return vacio();
  const puestos = [...new Set(activos().map(c => c.puestos).filter(Boolean))].sort((a, b) => a - b);
  return `<div class="titulo"><h1>Carros <small>${activos().length}</small></h1>
    <div class="botonera sin-margen"><a class="btn sec" href="#/personas">Personas</a><a class="btn sec" href="#/historial">${icono('historial')} Retirados (${retirados().length})</a>
    <button class="btn" data-acc="nuevoCarro">${icono('mas')} <span>Añadir<span class="solo-pc"> carro</span></span></button></div></div>
  <div class="filtros">
    <label class="buscar">${icono('buscar')}<input type="search" data-ui="buscar" value="${esc(ui.buscar)}" placeholder="Buscar placa, conductor, número…" aria-label="Buscar"></label>
    ${btnFiltrar(!!ui.vinc + !!ui.puestos + (ui.agrupar !== 'vinculacion'))}
    <div class="extra${plegable()}">${chipsVinculacion()}
    <div class="selects">
      <label>Puestos <select data-ui="puestos"><option value="">Todos</option>${puestos.map(p => `<option${String(p) === ui.puestos ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Dividir por <select data-ui="agrupar">${[['vinculacion', 'Vinculación'], ['puestos', 'Puestos'], ['tipo', 'Tipo de carro'], ['contrato', 'Contrato'], ['etiqueta', 'Etiqueta'], ['', 'No dividir']]
      .map(([k, t]) => `<option value="${k}"${k === ui.agrupar ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    </div></div>
  </div>
  ${tiraSinActivo()}
  <div id="lista">${listaCarros()}</div>`;
}

function listaCarros() {
  const q = ui.buscar.trim().toLowerCase();
  const carros = activos().filter(c =>
    (!ui.vinc || c.vinculacion === ui.vinc) && (!ui.puestos || String(c.puestos) === ui.puestos) &&
    (!q || [c.placa, c.interno, ...conductoresDe(c).map(x => x.nombre), c.propietario, c.marca, c.linea, ...(c.etiquetas || []), ...nombresContratos(c)].join(' ').toLowerCase().includes(q)));
  if (!carros.length) return '<p class="nada">No hay carros con esa búsqueda.</p>';
  const grupos = {};
  for (const c of carros) {
    const claves = ui.agrupar === 'contrato' ? (nombresContratos(c).length ? nombresContratos(c) : ['Sin contrato'])
      : ui.agrupar === 'etiqueta' ? (c.etiquetas?.length ? c.etiquetas : ['Sin etiqueta'])
      : ui.agrupar === 'puestos' ? [c.puestos ? `${c.puestos} puestos` : 'Sin dato'] : [ui.agrupar ? c[ui.agrupar] || 'Sin dato' : ''];
    claves.forEach(k => (grupos[k] ??= []).push(c));
  }
  return Object.entries(grupos).sort(([a], [b]) => a.localeCompare(b, 'es', { numeric: true })).map(([g, cs]) =>
    `${g ? `<h2 class="grupo">${esc(g)} <small>${cs.length}</small></h2>` : ''}<div class="tarjetas">${cs.map(tarjetaCarro).join('')}</div>`).join('');
}

function tarjetaCarro(c) {
  const estados = c.docs.map(estadoDoc);
  const mal = estados.filter(s => s.k === 'mal').length, pronto = estados.filter(s => s.k === 'pronto').length;
  const pend = c.pendientes.filter(p => !p.hecho).length;
  return `<a class="tarjeta carro" href="#/carro/${c.id}">
    ${placa(c.placa)}
    <div class="info"><b>${esc([c.marca, c.linea].filter(Boolean).join(' ') || c.tipo)}</b>
      <span>${esc(c.tipo)} · ${c.puestos || '?'} puestos${c.interno ? ` · Nº ${esc(c.interno)}` : ''}</span>
      ${(n => c.conductor ? `<span>Conductor: ${esc(c.conductor)}${n > 1 ? ` y ${n - 1} más` : ''}</span>` : n ? `<span>${n > 1 ? `${n} conductores · falta elegir el activo` : 'Falta elegir el conductor activo'}</span>` : '')(conductoresDe(c).length)}</div>
    <div class="estados"><span class="etq${ui.agrupar === 'vinculacion' ? ' repetida' : ''}">${esc(c.vinculacion)}</span>${nombresContratos(c).map(n => `<span class="etq contrato">${esc(n)}</span>`).join('')}
      ${mal ? `<span class="badge mal">${plural(mal, 'papel vencido o pendiente', 'papeles vencidos o pendientes')}</span>` : ''}
      ${pronto ? `<span class="badge pronto">${plural(pronto, 'papel por revisar', 'papeles por revisar')}</span>` : ''}
      ${!mal && !pronto ? '<span class="badge ok">Papeles al día</span>' : ''}
      ${pend ? `<span class="badge info">${plural(pend, 'pendiente')}</span>` : ''}</div></a>`;
}

// ---------- Formulario de carro ----------
// Lo que trae SIROCO y casi nunca cambia: va aparte para no estorbar
const MAS_CARRO = [['motor', 'Número de motor'], ['chasis', 'Número de chasis'], ['cilindraje', 'Cilindraje'], ['carroceria', 'Carrocería'], ['puestosReales', 'Puestos reales'],
  ['ciudadPlaca', 'Ciudad de la placa'], ['servicio', 'Servicio'], ['ciudadTrabajo', 'Ciudad donde trabaja'], ['afiliadora', 'Empresa'], ['afiliacion', 'Fecha de afiliación', 'date'], ['matricula', 'Fecha de matrícula', 'date'],
  ['docPropietario', 'Documento del propietario'], ['tel2Propietario', 'Otro teléfono del propietario', 'tel'], ['correoPropietario', 'Correo del propietario'], ['dirPropietario', 'Dirección del propietario'],
  ['locatario', 'Locatario'], ['docLocatario', 'Documento del locatario'], ['telLocatario', 'Teléfono del locatario', 'tel'], ['tel2Locatario', 'Otro teléfono del locatario', 'tel'], ['correoLocatario', 'Correo del locatario'], ['dirLocatario', 'Dirección del locatario']];
function dlgCarro(c) {
  const nuevo = !c;
  c ??= { tipo: 'Van', vinculacion: D.vinculaciones[0], etiquetas: [] };
  dialogo(nuevo ? 'Añadir carro' : 'Editar datos del carro', `
    <div class="dos">
      ${campo('Placa *', entrada('placa', c.placa, 'required autocapitalize="characters" placeholder="ABC 123"'))}
      ${campo('Número interno', entrada('interno', c.interno, 'inputmode="numeric"'))}
      ${campo('Tipo', lista('tipo', TIPOS, c.tipo))}
      ${campo('Número de puestos', entrada('puestos', c.puestos, 'type="number" min="1" max="80" inputmode="numeric"'))}
      ${campo('Vinculación', lista('vinculacion', D.vinculaciones, c.vinculacion))}
      ${campo('Color', entrada('color', c.color))}
      ${campo('Marca', entrada('marca', c.marca, 'placeholder="Ej: Renault"'))}
      ${campo('Línea', entrada('linea', c.linea, 'placeholder="Ej: Master"'))}
      ${campo('Modelo (año)', entrada('modelo', c.modelo, 'type="number" min="1980" max="2100" inputmode="numeric"'))}
      ${campo('Propietario', entrada('propietario', c.propietario))}
      ${campo('Teléfono del propietario', entrada('telPropietario', c.telPropietario, 'type="tel"'))}
      ${nuevo ? campo('Conductor', entrada('conductor'), 'El que lo maneja siempre. Los demás se añaden después, en Datos.') + campo('Teléfono del conductor', entrada('telConductor', '', 'type="tel"')) : ''}
    </div>
    <details class="hechos"><summary>Más datos: motor, chasis, propietario y locatario</summary><div class="dos">
      ${MAS_CARRO.map(([k, t, tipo]) => campo(t, entrada(k, c[k], tipo ? `type="${tipo}"` : ''))).join('')}</div></details>
    ${campo('Etiquetas', entrada('etiquetas', (c.etiquetas || []).join(', '), 'placeholder="Ej: Colegios, Turismo"'), 'Palabras para agrupar los carros como quiera, separadas por coma.')}
    ${campo('Notas', `<textarea name="notas" rows="3">${esc(c.notas)}</textarea>`)}`,
    v => {
      v.placa = v.placa.trim().toUpperCase().replace(/^([A-Z]{3})-?\s*(\w+)$/, '$1 $2');
      if (activos().some(o => o.placa === v.placa && o.id !== c.id)) return avisar('Ya hay un carro con esa placa'), false;
      v.puestos = Number(v.puestos) || '';
      v.etiquetas = v.etiquetas.split(',').map(s => s.trim()).filter(Boolean);
      if (nuevo) {
        const n = nuevoCarro(v);
        D.carros.push(n);
        if (v.conductor.trim()) ponerActivo(n, anotarConductor(n, v.conductor, v.telConductor.trim()));
        location.hash = `#/carro/${n.id}/papeles`;
        guardarYMostrar('Carro añadido');
      } else { Object.assign(c, v); guardarYMostrar(); }
    }, { guardar: nuevo ? 'Añadir carro' : 'Guardar' });
}

// ---------- Ficha de un carro ----------
function vCarro(id, sub = 'papeles') {
  const c = carro(id);
  if (!c) return '<p class="nada">Ese carro no existe.</p>';
  const pend = c.pendientes.filter(p => !p.hecho).length;
  const malos = c.docs.filter(d => estadoDoc(d).k !== 'ok').length;
  const mecanica = c.mant.filter(m => ['mal', 'pronto'].includes(estadoMant(c, m).k)).length, nivel = nivelCombustible(c);
  const pestanas = [['papeles', 'Papeles', malos], ['mecanica', 'Mecánica', mecanica], ['combustible', 'Combustible', nivel && nivel.pct < .25 ? 1 : 0],
    ['viajes', 'Viajes', D.viajes.filter(v => v.carro === c.id && estadoViaje(v) === 'Falta liquidar').length], ['recibos', 'Gastos', puede('liquidar') ? porRevisar([c]).filter(x => marca(x.r) !== 'km').length + !!c.ojo : 0], ['pendientes', 'Pendientes', pend], ['datos', 'Datos', 0]];
  const cuerpo = { papeles: subPapeles, mecanica: subMecanica, combustible: subCombustible, pendientes: subPendientes, recibos: subRecibos, viajes: subViajesCarro, datos: subDatos }[sub] || subPapeles;
  return `<a class="volver" href="${grupo() === 'trabajador' ? '#/inicio' : c.retirado ? '#/historial' : '#/carros'}">${icono('atras')} ${grupo() === 'trabajador' ? 'Inicio' : c.retirado ? 'Historial' : 'Todos los carros'}</a>
  ${c.retirado ? `<div class="aviso-retirado">Este carro fue retirado el ${fmtFecha(c.retirado.fecha)} (${esc(c.retirado.motivo)}).</div>` : ''}
  <div class="cabecera-carro">${placa(c.placa, true)}
    <div><h1>${esc([c.marca, c.linea, c.modelo].filter(Boolean).join(' ') || c.tipo)}</h1>
    <p>${esc(c.tipo)} · ${c.puestos || '?'} puestos · <span class="etq">${esc(c.vinculacion)}</span>${c.interno ? ` · Nº<span class="solo-pc"> interno</span>&nbsp;${esc(c.interno)}` : ''}</p></div></div>
  <nav class="pestanas" aria-label="Secciones del carro">${pestanas.map(([k, t, n]) =>
    `<a href="#/carro/${c.id}/${k}"${k === sub ? ' aria-current="page"' : ''}>${t}${n ? ` <span class="num">${n}</span>` : ''}</a>`).join('')}</nav>
  ${cuerpo(c)}`;
}

function subPapeles(c) {
  const orden = { mal: 0, pronto: 1, ok: 2 };
  const docs = c.docs.map(d => ({ d, s: estadoDoc(d) })).sort((a, b) => orden[a.s.k] - orden[b.s.k]);
  return `${fuecDelCarro(c)}<h2 class="grupo">Otros papeles</h2><div class="filas">${docs.map(({ d, s }) => `<div class="fila ${s.k}">
      <div class="texto"><b>${esc(d.nombre)}</b><span class="badge ${s.k}">${s.t}</span>${s.k === 'ok' && d.vence && !d.noVence ? `<small>Avisa desde el ${fmtFecha(sumarDias(d.vence, -diasAviso(d, D.aviso)))}</small>` : ''}${d.numero ? `<small>Nº ${esc(d.numero)}</small>` : ''}${d.nota ? `<small>${esc(d.nota)}</small>` : ''}</div>
      <button class="btn sec" data-acc="doc" data-id="${c.id}" data-d="${d.id}">Cambiar</button></div>`).join('') || '<p class="nada">Sin papeles.</p>'}</div>
    <button class="btn" data-acc="doc" data-id="${c.id}">${icono('mas')} Añadir otro papel</button>`;
}

function dlgDoc(c, d) {
  const nuevo = !d;
  d ??= { nombre: '', vence: '', noVence: false, falta: false, nota: '' };
  dialogo(nuevo ? 'Añadir papel' : esc(d.nombre), `
    ${campo('Nombre del papel', entrada('nombre', d.nombre, 'required placeholder="Ej: SOAT"'))}
    <div class="dos">${campo('Fecha en que vence', `<input type="date" name="vence" value="${d.vence}">`)}
      ${campo('Número', entrada('numero', d.numero))}</div>
    ${campoAviso(d, `Lo normal (${D.aviso} días antes)`, 'Desde ese día sale en Avisos, y el celular avisa al abrir la app.')}
    ${casilla('todos', false, 'Usar este mismo aviso para este papel en todos los carros')}
    ${casilla('noVence', d.noVence, 'Este papel no vence')}
    ${casilla('falta', d.falta, 'Todavía no lo tenemos (queda como pendiente)')}
    ${campo('Nota', entrada('nota', d.nota, 'placeholder="Ej: lo tiene el propietario"'))}`,
    v => {
      Object.assign(d, { nombre: v.nombre.trim(), vence: v.vence, numero: v.numero.trim(), noVence: !!v.noVence, falta: !!v.falta, nota: v.nota.trim(), avisa: v.avisa });
      if (nuevo) c.docs.push({ id: uid(), ...d });
      if (v.todos) {
        D.avisosPapel[d.nombre] = d.avisa;
        D.carros.forEach(o => o.docs.forEach(x => { if (x.nombre === d.nombre) x.avisa = d.avisa; }));
      }
      guardarYMostrar();
    }, {
    botones: nuevo ? [] : [{
      texto: 'Borrar papel', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿Borrar "${esc(d.nombre)}" de este carro?`)) return false;
        c.docs = c.docs.filter(x => x !== d); guardarYMostrar('Borrado');
      }
    }]
  });
}

function subPendientes(c) {
  const abiertos = c.pendientes.filter(p => !p.hecho), hechos = c.pendientes.filter(p => p.hecho);
  const fila = p => {
    const tarde = p.fecha && !p.hecho && diasHasta(p.fecha) < 0;
    return `<div class="fila pendiente${p.hecho ? ' hecho' : ''}">
      <button class="marcar" role="checkbox" aria-checked="${!!p.hecho}" data-acc="hecho" data-id="${c.id}" data-p="${p.id}" aria-label="Marcar como hecho">${icono('check')}</button>
      <div class="texto"><b>${esc(p.texto)}</b>${p.fecha ? `<span class="badge ${tarde ? 'mal' : 'info'}">${tarde ? 'Atrasado · ' : 'Para el '}${fmtFecha(p.fecha)}</span>` : ''}</div>
      <button class="btn sec chico" data-acc="editarPend" data-id="${c.id}" data-p="${p.id}">Cambiar</button></div>`;
  };
  return `<form class="nuevo-pendiente" data-form="pendiente" data-id="${c.id}">
      ${campo('¿Qué hay que hacer o arreglar?', entrada('texto', '', 'required placeholder="Ej: Cambiar aceite"'))}
      ${campo('¿Para cuándo? (opcional)', '<input type="date" name="fecha">')}
      ${campoAviso({}, 'Lo normal (una semana antes)')}
      <button class="btn">${icono('mas')} Añadir</button></form>
    <div class="filas">${abiertos.map(fila).join('') || '<p class="nada">No hay nada pendiente con este carro. 👍</p>'}</div>
    ${hechos.length ? `<details class="hechos"><summary>Ya hechos (${hechos.length})</summary><div class="filas">${hechos.map(fila).join('')}</div></details>` : ''}`;
}

function dlgPendiente(c, p) {
  dialogo('Cambiar pendiente', `
    ${campo('¿Qué hay que hacer o arreglar?', entrada('texto', p.texto, 'required'))}
    ${campo('¿Para cuándo? (opcional)', `<input type="date" name="fecha" value="${p.fecha || ''}">`)}
    ${campoAviso(p, 'Lo normal (una semana antes)')}`,
    v => { Object.assign(p, { texto: v.texto.trim(), fecha: v.fecha, avisa: v.avisa }); guardarYMostrar(); }, {
    botones: [{
      texto: 'Quitar', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar('¿Quitar este pendiente?', 'Sí, quitar')) return false;
        c.pendientes = c.pendientes.filter(x => x !== p); guardarYMostrar('Quitado');
      }
    }]
  });
}

function subDatos(c) {
  const dato = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  const tel = (t, n, v) => n ? `<div><dt>${t}</dt><dd>${esc(n)}${v ? ` · <a href="tel:${esc(v)}">${esc(v)}</a>` : ''}</dd></div>` : '';
  const proximos = Object.entries(D.agenda).filter(([k]) => k.startsWith(c.id + '|') && k.split('|')[1] >= hoy())
    .sort().slice(0, 8).map(([k, a]) => `<li><b>${fmtFecha(k.split('|')[1])}</b> ${ESTADOS[a.estado]}${a.que ? ': ' + esc(a.que) : ''}</li>`).join('');
  return `<dl class="datos">
      ${dato('Placa', c.placa)}${dato('Número interno', c.interno)}${dato('Tipo', c.tipo)}${dato('Puestos', c.puestos)}
      ${dato('Vinculación', c.vinculacion)}${dato('Marca', c.marca)}${dato('Línea', c.linea)}${dato('Modelo', c.modelo)}${dato('Color', c.color)}
      ${tel('Propietario', c.propietario, c.telPropietario)}
      ${dato('Etiquetas', (c.etiquetas || []).join(', '))}${dato('Notas', c.notas)}${dato('En la empresa desde', fmtFecha(c.creado))}</dl>
    ${(xs => xs.length ? `<details class="hechos"><summary>Más datos: motor, chasis, propietario y locatario</summary><dl class="datos">${xs.map(([k, t, tipo]) =>
      tipo === 'tel' ? tel(t, c[k], c[k]).replace(/<dd>.*? · /, '<dd>') : dato(t, tipo === 'date' ? fmtFecha(c[k], true) : c[k])).join('')}</dl></details>` : '')(MAS_CARRO.filter(([k]) => c[k]))}
    ${listaConductores(c)}
    <h2 class="grupo">Contratos</h2>
    ${(ks => ks.length ? `<div class="filas">${ks.map(k => `<a class="fila enlace" href="#/contrato/${k.id}"><span class="etq">${esc(k.tipo)}</span>
      <div class="texto"><b>${esc(k.nombre)}</b><span>${rangoTexto(k)}</span></div>${icono('atras')}</a>`).join('')}</div>`
      : '<p class="nada">No está en ningún contrato.</p>')(D.contratos.filter(k => vigente(k) && k.carros.includes(c.id)))}
    <h2 class="grupo">Próximos días anotados</h2>
    ${proximos ? `<ul class="proximos">${proximos}</ul>` : '<p class="nada">No hay días anotados en el calendario.</p>'}
    <div class="botonera">
      <button class="btn" data-acc="editarCarro" data-id="${c.id}">Editar datos</button>
      ${c.retirado ? `<button class="btn sec" data-acc="reactivar" data-id="${c.id}">Volver a activar</button>`
      : `<button class="btn peligro-sec" data-acc="retirar" data-id="${c.id}">Retirar este carro</button>`}</div>`;
}

function dlgRetirar(c) {
  dialogo(`Retirar ${placa(c.placa)}`, `
    <p>El carro sale de la lista y del calendario, pero queda guardado en el <b>Historial</b> con todos sus datos y recibos.</p>
    ${campo('Fecha', `<input type="date" name="fecha" value="${hoy()}" required>`)}
    ${campo('Motivo', lista('motivo', MOTIVOS, MOTIVOS[0]))}
    ${campo('¿Qué pasó?', '<textarea name="detalle" rows="4" placeholder="Cuente lo que pasó con este carro"></textarea>')}`,
    v => {
      c.retirado = { fecha: v.fecha, motivo: v.motivo, detalle: v.detalle.trim(), notas: [] };
      location.hash = '#/historial';
      guardarYMostrar('Carro pasado al historial');
    }, { guardar: 'Retirar carro', peligro: true });
}

// ---------- Contratos ----------
const nombresContratos = c => contratosDe(c).map(k => k.nombre);
function rangoTexto(k) {
  if (k.terminado) return 'Terminado';
  const fin = k.hasta && k.hasta < hoy() ? 'Terminó · ' : '';
  if (k.desde && k.hasta) return `${fin}Del ${fmtFecha(k.desde)} al ${fmtFecha(k.hasta)}`;
  if (k.desde) return `${k.desde > hoy() ? 'Empieza' : 'Desde'} el ${fmtFecha(k.desde)}`;
  if (k.hasta) return `${fin}Hasta el ${fmtFecha(k.hasta)}`;
  return 'Sin fechas';
}
const selContratoCal = () => {
  const vig = D.contratos.filter(vigente);
  return vig.length ? `<label class="sel-contrato">Contrato <select data-ui="contratoCal"><option value="">Todos los carros</option>${vig.map(k =>
    `<option value="${k.id}"${k.id === ui.contratoCal ? ' selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select></label>` : '';
};

function vContratos() {
  const hoyPorTipo = {};
  D.contratos.filter(enCurso).forEach(k => k.carros.forEach(id => {
    if (carro(id) && !carro(id).retirado) (hoyPorTipo[k.tipo] ??= new Set()).add(id);
  }));
  const grupos = {};
  D.contratos.filter(k => vigente(k) !== ui.verTerm && (!ui.tipoC || k.tipo === ui.tipoC))
    .sort((a, b) => a.nombre.localeCompare(b.nombre)).forEach(k => (grupos[k.tipo] ??= []).push(k));
  return `<div class="titulo accion"><h1 class="sobra">Contratos</h1>${btnFiltrar(!!ui.tipoC + ui.verTerm)}<button class="btn" data-acc="nuevoContrato">${icono('mas')} Nuevo contrato</button></div>
  ${Object.keys(hoyPorTipo).length ? `<div class="resumen-hoy"><b>Hoy</b>${Object.entries(hoyPorTipo).map(([t, s]) =>
    `<button class="pildora tipo" data-acc="tipoC" data-v="${esc(t)}">${s.size}<span class="solo-pc"> ${s.size === 1 ? 'carro' : 'carros'}</span> en ${esc(t.toLowerCase())}</button>`).join('')}</div>` : ''}
  <div class="filtros extra${plegable()}">
    <div class="chips" role="group" aria-label="Filtrar por tipo">${['', ...D.tiposContrato].map(t =>
      `<button class="chip" data-acc="tipoC" data-v="${esc(t)}" aria-pressed="${ui.tipoC === t}">${esc(t || 'Todos')}</button>`).join('')}</div>
    <div class="chips" role="group" aria-label="Vigentes o terminados">
      <button class="chip" data-acc="verTerm" data-v="" aria-pressed="${!ui.verTerm}">Vigentes</button>
      <button class="chip" data-acc="verTerm" data-v="1" aria-pressed="${ui.verTerm}">Terminados</button></div>
  </div>
  ${Object.entries(grupos).map(([t, ks]) => `<h2 class="grupo">${esc(t)} <small>${ks.length}</small></h2>
    <div class="tarjetas">${ks.map(tarjetaContrato).join('')}</div>`).join('')
    || `<div class="vacio">${icono('contratos')}<h2>${D.contratos.length ? 'No hay contratos aquí' : 'Todavía no hay contratos'}</h2>
      <p>Un contrato es un colegio, una empresa o un viaje, con los carros que trabajan en él.</p>
      ${D.contratos.length ? '' : `<button class="btn grande" data-acc="nuevoContrato">${icono('mas')} Crear el primer contrato</button>`}</div>`}`;
}

function tarjetaContrato(k) {
  const cs = k.carros.map(carro).filter(c => c && !c.retirado);
  return `<a class="tarjeta contrato" href="#/contrato/${k.id}">
    <span class="etq repetida">${esc(k.tipo)}</span><b class="nombre">${esc(k.nombre)}</b>
    <span class="fechas">${rangoTexto(k)} · ${plural(cs.length, 'carro')}</span>
    <div class="placas">${cs.map(c => placa(c.placa)).join('')}</div></a>`;
}

function vContrato(id) {
  const k = contrato(id);
  if (!k) return '<p class="nada">Ese contrato no existe.</p>';
  const cs = k.carros.map(carro).filter(c => c && !c.retirado);
  const dato = (t, v) => v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '';
  return `<a class="volver" href="#/contratos">${icono('atras')} Todos los contratos</a>
  <div class="cabecera-contrato"><span class="etq">${esc(k.tipo)}</span><h1>${esc(k.nombre)}</h1><p>${rangoTexto(k)}</p></div>
  <dl class="datos">${dato('Contacto', esc(k.contacto))}${dato('Teléfono', k.telefono ? `<a href="tel:${esc(k.telefono)}">${esc(k.telefono)}</a>` : '')}
    ${dato('Valor', k.valor ? pesos(k.valor) : '')}${dato('Nota', esc(k.nota))}</dl>
  <h2 class="grupo">Carros en este contrato <small>${cs.length}</small></h2>
  ${cs.length ? `<div class="tarjetas">${cs.map(tarjetaCarro).join('')}</div>` : '<p class="nada">Todavía no tiene carros. Toque "Elegir carros".</p>'}
  <h2 class="grupo">Recorridos</h2>
  ${(rs => rs.length ? `<div class="tarjetas">${rs.map(r => tarjetaRecorrido(r)).join('')}</div>` : '<p class="nada">No tiene recorridos.</p>')(D.recorridos.filter(r => r.contrato === k.id))}
  ${vigente(k) && cs.length ? `<h2 class="grupo">FUEC</h2><div class="filas">${ordenar(cs.map(c => estadoUnidad(c, k))).map(filaUnidad).join('')}</div>` : ''}
  <div class="botonera">
    <button class="btn sec" data-acc="nuevoRecorrido" data-contrato="${k.id}">${icono('recorridos')} Añadir recorrido</button>
    <button class="btn" data-acc="carrosContrato" data-id="${k.id}">Elegir carros</button>
    ${cs.length ? `<button class="btn sec" data-acc="calContrato" data-id="${k.id}">${icono('calendario')} Anotar en el calendario</button>` : ''}
    <button class="btn sec" data-acc="editarContrato" data-id="${k.id}">Editar datos</button>
    <button class="btn sec" data-acc="terminarContrato" data-id="${k.id}">${k.terminado ? 'Volver a abrir' : 'Terminar contrato'}</button>
    <button class="btn peligro-sec" data-acc="borrarContrato" data-id="${k.id}">Borrar</button></div>`;
}

function dlgContrato(k) {
  const nuevo = !k;
  k ??= { tipo: ui.tipoC || D.tiposContrato[0], desde: hoy(), carros: [] };
  dialogo(nuevo ? 'Nuevo contrato' : 'Editar contrato', `
    ${campo('Nombre *', entrada('nombre', k.nombre, 'required placeholder="Ej: Fondo Nacional del Ahorro"'))}
    ${campo('Tipo', lista('tipo', D.tiposContrato, k.tipo))}
    <div class="dos">
      ${campo('Desde', `<input type="date" name="desde" value="${k.desde || ''}">`)}
      ${campo('Hasta', `<input type="date" name="hasta" value="${k.hasta || ''}">`, 'Vacío si no tiene fecha de fin.')}
      ${campo('Persona de contacto', entrada('contacto', k.contacto))}
      ${campo('Teléfono', entrada('telefono', k.telefono, 'type="tel"'))}
    </div>
    ${campoAviso(k, 'No avisar', 'Para renovarlo o cerrarlo a tiempo. Necesita la fecha "Hasta".')}
    ${campo('Valor del contrato (pesos)', entrada('valor', k.valor ? k.valor.toLocaleString('es-CO') : '', 'inputmode="numeric"'))}
    ${campo('Nota', `<textarea name="nota" rows="3">${esc(k.nota)}</textarea>`)}`,
    v => {
      if (v.desde && v.hasta && v.hasta < v.desde) return avisar('"Hasta" tiene que ser después de "Desde"'), false;
      Object.assign(k, { nombre: v.nombre.trim(), tipo: v.tipo, desde: v.desde, hasta: v.hasta, contacto: v.contacto.trim(),
        telefono: v.telefono.trim(), valor: Number(v.valor.replace(/\D/g, '')) || 0, nota: v.nota.trim(), avisa: v.avisa });
      if (!nuevo) return guardarYMostrar();
      Object.assign(k, { id: uid(), terminado: false });
      D.contratos.push(k);
      location.hash = `#/contrato/${k.id}`;
      guardarYMostrar('Contrato creado');
      dlgCarrosContrato(k);
    }, { guardar: nuevo ? 'Crear contrato' : 'Guardar' });
}

function dlgCarrosContrato(k) {
  const otros = c => D.contratos.filter(x => x !== k && vigente(x) && x.carros.includes(c.id)).map(x => x.nombre);
  dialogo(`Carros de ${esc(k.nombre)}`, `<p>Marque los carros que trabajan en este contrato.</p>
    <div class="lista-casillas">${activos().map(c => casilla('c_' + c.id, k.carros.includes(c.id),
      `${placa(c.placa)} ${esc(c.tipo)} · ${c.puestos || '?'} puestos${otros(c).length ? `<small>También en: ${esc(otros(c).join(', '))}</small>` : ''}`)).join('')
      || '<p class="nada">Todavía no hay carros.</p>'}</div>`,
    v => {
      k.carros = [...k.carros.filter(id => carro(id)?.retirado), ...activos().filter(c => v['c_' + c.id]).map(c => c.id)];
      guardarYMostrar();
    });
}

function dlgCalContrato(k) {
  const cs = k.carros.map(carro).filter(c => c && !c.retirado);
  dialogo(`Anotar en el calendario`, `
    <p class="grande">Se marcan como <b>Ocupado en ${esc(k.nombre)}</b> los ${plural(cs.length, 'carro')} de este contrato.</p>
    <div class="dos">${campo('Desde', `<input type="date" name="desde" value="${k.desde > hoy() ? k.desde : hoy()}" required>`)}
      ${campo('Hasta', `<input type="date" name="hasta" value="${k.hasta || ''}" required>`)}</div>
    ${casilla('semana', ['Colegio', 'Empresa'].includes(k.tipo), 'Solo de lunes a viernes')}
    ${casilla('respetar', true, 'No cambiar los días que ya tienen algo anotado')}`,
    v => {
      if (v.hasta < v.desde) return avisar('"Hasta" tiene que ser después de "Desde"'), false;
      if (diasHasta(v.hasta) - diasHasta(v.desde) > 366) return avisar('Máximo un año seguido'), false;
      let n = 0;
      for (let d = v.desde; d <= v.hasta; d = sumarDias(d, 1)) {
        const dia = aFecha(d).getDay();
        if (v.semana && (dia === 0 || dia === 6)) continue;
        for (const c of cs) {
          const clave = c.id + '|' + d;
          if (v.respetar && D.agenda[clave]) continue;
          D.agenda[clave] = { estado: 'ocupado', que: k.nombre, conductor: c.conductor || '', nota: '', contrato: k.id };
          n++;
        }
      }
      guardarYMostrar(plural(n, 'día anotado', 'días anotados'));
    }, { guardar: 'Anotar' });
}

// ---------- Avisos ----------
function vAvisos() {
  const todos = avisos();
  const grupos = [['mal', 'Urgente'], ['pronto', 'Pronto'], ['info', 'Otros pendientes']];
  const permiso = 'Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied';
  return `<h1>Avisos</h1>
    ${permiso ? `<div class="cartel"><p>¿Quiere que este celular o computador le avise cuando un papel esté por vencer?</p>
      <button class="btn" data-acc="permiso">${icono('avisos')} Sí, activar avisos</button></div>` : ''}
    ${todos.length ? grupos.map(([k, t]) => {
      const g = todos.filter(a => a.nivel === k);
      return g.length ? `<h2 class="grupo ${k}">${t} <small>${g.length}</small></h2><div class="filas">${g.map(a =>
        `<a class="fila ${k} enlace" href="${a.ir}">${a.c ? placa(a.c.placa) : `<span class="etq">${esc(a.etq)}</span>`}<div class="texto"><b>${esc(a.titulo)}</b><span>${esc(a.texto)}</span></div>${icono('atras')}</a>`).join('')}</div>` : '';
    }).join('') : `<div class="vacio">${icono('check')}<h2>Todo está al día</h2><p>No hay papeles, mantenimientos ni cuentas pendientes.</p></div>`}`;
}

async function notificarSiToca() {
  if (!('Notification' in window) || Notification.permission !== 'granted' || !permitido('avisos')) return;
  if (localStorage.getItem('flota-notificado') === hoy()) return;
  const urgentes = avisos().filter(a => a.nivel !== 'info');
  if (!urgentes.length) return;
  localStorage.setItem('flota-notificado', hoy());
  const reg = await navigator.serviceWorker?.ready;
  const cuerpo = urgentes.slice(0, 4).map(a => `${a.c?.placa || a.etq}: ${a.titulo} — ${a.texto}`).join('\n');
  const titulo = `${plural(urgentes.length, 'cosa', 'cosas')} por revisar en los carros`;
  reg ? reg.showNotification(titulo, { body: cuerpo, icon: 'icono.svg', tag: 'flota' }) : new Notification(titulo, { body: cuerpo });
}

// ---------- Historial ----------
function vHistorial() {
  const rs = retirados();
  return `<a class="volver" href="#/carros">${icono('atras')} Todos los carros</a>
  <h1>Historial <small>carros retirados</small></h1>
    ${rs.map(c => `<article class="tarjeta retirado">
      <div class="fila-arriba">${placa(c.placa)}<div><b>${esc([c.marca, c.linea, c.modelo].filter(Boolean).join(' ') || c.tipo)}</b>
        <span>${esc(c.vinculacion)} · ${c.puestos || '?'} puestos</span></div></div>
      <p class="motivo"><b>Retirado el ${fmtFecha(c.retirado.fecha)}</b> · ${esc(c.retirado.motivo)}</p>
      ${c.retirado.detalle ? `<p>${esc(c.retirado.detalle)}</p>` : ''}
      ${c.retirado.notas.length ? `<ul class="notas">${c.retirado.notas.map(n => `<li><b>${fmtFecha(n.fecha)}</b> ${esc(n.texto)}</li>`).join('')}</ul>` : ''}
      <div class="botonera">
        <button class="btn sec" data-acc="notaHist" data-id="${c.id}">${icono('mas')} Añadir lo que pasó</button>
        <a class="btn sec" href="#/carro/${c.id}/datos">Ver ficha y recibos</a>
        <button class="btn sec" data-acc="reactivar" data-id="${c.id}">Volver a activar</button></div>
    </article>`).join('') || `<div class="vacio">${icono('historial')}<h2>No hay carros retirados</h2>
      <p>Cuando retire un carro, aparecerá aquí con lo que pasó.</p></div>`}`;
}

// ---------- Ajustes ----------
function vAjustes() {
  const letras = [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muy grande']];
  return `<section class="tarjeta ajuste">
    ${campo('Nombre de la empresa', `<input data-aj="empresa" value="${esc(D.empresa)}" placeholder="Horizontes">`)}
    <fieldset class="opciones"><legend>Tamaño de la letra</legend>${letras.map(([k, t]) =>
    `<label class="opcion libre"><input type="radio" name="letra" data-aj="letra" value="${k}"${D.letra === k ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
    ${campo('Avisar cuando falten', `<select data-aj="aviso">${[7, 15, 30, 45, 60].map(n => `<option value="${n}"${D.aviso === n ? ' selected' : ''}>${n} días</option>`).join('')}</select>`, 'Es lo normal para todos los papeles. En cada papel se puede elegir otro.')}
  </section>
  <section class="tarjeta ajuste"><details class="listas"${matchMedia('(max-width: 700px)').matches ? '' : ' open'}><summary>Listas: vinculación, gastos, contratos y papeles</summary>
    ${campo('Tipos de vinculación', `<textarea data-aj="vinculaciones" rows="4">${esc(D.vinculaciones.join('\n'))}</textarea>`, 'Uno por renglón. Sirven para dividir los carros.')}
    ${campo('Conceptos de gastos (columnas del cuadro)', `<textarea data-aj="conceptos" rows="8">${esc(D.conceptos.join('\n'))}</textarea>`, 'Uno por renglón. Lo que no esté aquí se suma en "Varios".')}
    <p><button class="enlace" data-acc="columnas">¿Qué va en cada columna?</button></p>
    ${campo('Tipos de contrato', `<textarea data-aj="tiposContrato" rows="5">${esc(D.tiposContrato.join('\n'))}</textarea>`, 'Uno por renglón. Ej: Colegio, Empresa, Viaje.')}
    ${campo('Papeles que se le piden a cada carro nuevo', `<textarea data-aj="plantilla" rows="8">${esc(D.plantilla.join('\n'))}</textarea>`, 'Uno por renglón. No cambia los carros que ya existen.')}
  </details></section>
  <section class="tarjeta ajuste">
    <h2>Copia de seguridad</h2>
    <p>Los datos están guardados en este aparato. Descargue una copia de vez en cuando para no perder nada.</p>
    <div class="botonera">
      <button class="btn" data-acc="exportar">Descargar copia</button>
      <label class="btn sec">Cargar una copia<input type="file" accept=".json,application/json" data-acc-cambio="importar" hidden></label>
      ${!activos().length ? '<button class="btn sec" data-acc="ejemplo">Cargar carros de ejemplo</button>' : ''}
      <button class="btn peligro-sec" data-acc="borrarTodo">Borrar todo</button></div>
  </section>`;
}

// ---------- Acciones de los botones ----------
const ACC = {
  filtros: () => { ui.filtros = !ui.filtros; render(); },
  mes: ({ n }) => {
    if (n === '0') ui.mes = hoy().slice(0, 7);
    else { const [y, m] = ui.mes.split('-').map(Number); ui.mes = iso(new Date(y, m - 1 + Number(n), 1)).slice(0, 7); }
    render();
  },
  vinc: ({ v }) => { ui.vinc = v; render(); },
  dia: ({ id, f }) => dlgDia(id, f),
  tipoC: ({ v }) => { ui.tipoC = v; ui.verTerm = false; render(); },
  verTerm: ({ v }) => { ui.verTerm = !!v; render(); },
  nuevoContrato: () => dlgContrato(),
  editarContrato: ({ id }) => dlgContrato(contrato(id)),
  carrosContrato: ({ id }) => dlgCarrosContrato(contrato(id)),
  calContrato: ({ id }) => dlgCalContrato(contrato(id)),
  terminarContrato: async ({ id }) => {
    const k = contrato(id);
    if (!k.terminado && !await confirmar(`¿Dar por terminado "${esc(k.nombre)}"? Pasa a la lista de terminados.`, 'Sí, terminar')) return;
    k.terminado = !k.terminado; guardarYMostrar(k.terminado ? 'Contrato terminado' : 'Contrato abierto otra vez');
  },
  borrarContrato: async ({ id }) => {
    const k = contrato(id);
    if (!await confirmar(`¿Borrar el contrato "${esc(k.nombre)}"? Lo anotado en el calendario se queda.`)) return;
    D.contratos = D.contratos.filter(x => x !== k); location.hash = '#/contratos'; guardarYMostrar('Borrado');
  },
  nuevoCarro: () => dlgCarro(),
  editarCarro: ({ id }) => dlgCarro(carro(id)),
  doc: ({ id, d }) => { const c = carro(id); dlgDoc(c, c.docs.find(x => x.id === d)); },
  hecho: ({ id, p }) => { const x = carro(id).pendientes.find(x => x.id === p); x.hecho = !x.hecho; guardarYMostrar(x.hecho ? '¡Hecho!' : 'Pendiente otra vez'); },
  editarPend: ({ id, p }) => { const c = carro(id); dlgPendiente(c, c.pendientes.find(x => x.id === p)); },
  recibo: ({ id }) => dlgRecibo(carro(id)),
  verRecibo: ({ id, r }) => { const c = carro(id); dlgVerRecibo(c, c.recibos.find(x => x.id === r)); },
  retirar: ({ id }) => dlgRetirar(carro(id)),
  reactivar: async ({ id }) => {
    const c = carro(id);
    if (activos().some(o => o.placa === c.placa)) return avisar('Ya hay un carro activo con esa placa');
    if (!await confirmar(`¿Volver a poner ${esc(c.placa)} en la lista de carros?`, 'Sí, activar')) return;
    c.retiros = [...(c.retiros || []), c.retirado]; c.retirado = null;
    location.hash = `#/carro/${c.id}/datos`; guardarYMostrar('Carro activo otra vez');
  },
  notaHist: ({ id }) => dialogo('Añadir lo que pasó', campo('¿Qué pasó?', '<textarea name="texto" rows="4" required></textarea>'),
    v => { carro(id).retirado.notas.push({ fecha: hoy(), texto: v.texto.trim() }); guardarYMostrar(); }),
  permiso: async () => { await Notification.requestPermission(); render(); notificarSiToca(); },
  ejemplo: () => { cargarEjemplo(); location.hash = '#/calendario'; guardarYMostrar('Carros de ejemplo cargados'); },
  exportar: async () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([await exportar()], { type: 'application/json' })), download: `flota-copia-${hoy()}.json` });
    a.click(); avisar('✓ Copia descargada');
  },
  borrarTodo: async () => {
    if (!await confirmar('Se borran TODOS los carros, el calendario y los recibos de este aparato. ¿Ya descargó una copia?', 'Sí, borrar todo')) return;
    D = nuevoEstado(); await Fotos.vaciar(); guardarYMostrar('Todo borrado');
  },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-acc]');
  if (b && ACC[b.dataset.acc]) { e.preventDefault(); ACC[b.dataset.acc](b.dataset, b); }
});

// Los grupos de recibos que se abren siguen abiertos al guardar o cambiar de mes
document.addEventListener('toggle', e => {
  const g = e.target.dataset?.grupo;
  if (g) ui.abiertos[e.target.open ? 'add' : 'delete'](g);
}, true);

document.addEventListener('input', e => {
  const k = e.target.dataset.ui;
  if (!k) return;
  ui[k] = e.target.value;
  if (k === 'buscar') $('#lista').innerHTML = listaCarros(); else if (k === 'buscarC') $('#lista').innerHTML = listaPersonas(); else render();
});

document.addEventListener('change', async e => {
  const t = e.target, k = t.dataset.aj;
  if (k) {
    const v = t.value;
    if (k === 'aviso') D.aviso = Number(v);
    else if (k === 'vinculaciones' || k === 'plantilla' || k === 'tiposContrato' || k === 'conceptos') { const l = v.split('\n').map(s => s.trim()).filter(Boolean); if (l.length) D[k] = l; }
    else D[k] = v.trim();
    guardarYMostrar();
  }
  if (t.dataset.accCambio === 'importar' && t.files[0]) {
    if (!await confirmar('Esto reemplaza lo que hay ahora por la copia. ¿Seguir?', 'Sí, cargar copia')) return;
    try { await importar(await t.files[0].text()); guardarYMostrar('Copia cargada'); }
    catch (err) { avisar('No se pudo cargar: ' + err.message); }
  }
});

document.addEventListener('submit', e => {
  const f = e.target;
  if (f.dataset.form !== 'pendiente') return;
  e.preventDefault();
  const v = Object.fromEntries(new FormData(f));
  carro(f.dataset.id).pendientes.push({ id: uid(), texto: v.texto.trim(), fecha: v.fecha, avisa: v.avisa, hecho: false });
  guardarYMostrar('Pendiente añadido');
});

// ---------- Arranque ----------
cargar();
window.addEventListener('hashchange', () => { ui.filtros = false; render(); window.scrollTo(0, 0); });
// Los avisos esperan a que carguen mecánica y cuentas, para contar también mantenimientos y bombas
document.addEventListener('DOMContentLoaded', () => { render(); notificarSiToca(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) notificarSiToca(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
