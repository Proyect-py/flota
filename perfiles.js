'use strict';
// Perfiles: gerentes (ven todo), empleados de oficina (la operación, sin el cuadro de cuentas ni los ajustes)
// y trabajadores (conductores y monitoras: su carro, sus recorridos y subir recibos).
// Por ahora solo cambia lo que se ve en este aparato; con la nube cada persona entra con su propia cuenta.

const ROLES = { gerente: 'Gerente', empleado: 'Empleado de oficina', conductor: 'Conductor', monitora: 'Monitora' };
const persona = id => D.personas.find(p => p.id === id);
const yo = () => persona(localStorage.getItem('flota-perfil'));
const grupo = () => { const p = yo(); return !p ? 'gerente' : ['conductor', 'monitora'].includes(p.rol) ? 'trabajador' : p.rol; };
// Cada persona guarda en `carros` los que maneja (`carro` es de antes, cuando cada una tenía uno solo).
const carrosDe = p => Array.isArray(p?.carros) ? p.carros : p?.carro ? [p.carro] : [];
const misCarros = () => carrosDe(yo()).map(carro).filter(c => c && !c.retirado);
const rutaInicio = () => grupo() === 'trabajador' ? '#/inicio' : '#/calendario';

const VISTAS = {
  empleado: ['calendario', 'carros', 'carro', 'historial', 'personas', 'conductores', 'contratos', 'contrato', 'fuecs', 'fuec', 'recorridos', 'recorrido', 'avisos', 'cuentas', 'viaje', 'ajustes'],
  trabajador: ['inicio', 'recorridos', 'recorrido', 'carro', 'viaje', 'fuec', 'ajustes'],
};

function puede(que) {
  const g = grupo();
  if (que === 'cuadro' || que === 'configurar') return g === 'gerente';
  if (que === 'liquidar' || que === 'borrarRecibo') return g !== 'trabajador';
  return true;
}

function permitido(v, id) {
  const g = grupo();
  if (v === 'inicio') return g === 'trabajador';
  if (g === 'trabajador' && v === 'carro') return carrosDe(yo()).includes(id);
  if (g === 'trabajador' && v === 'viaje') return carrosDe(yo()).includes(D.viajes.find(x => x.id === id)?.carro);
  if (g === 'trabajador' && v === 'fuec') return carrosDe(yo()).includes(fuec(id)?.carro);
  return !VISTAS[g] || VISTAS[g].includes(v);
}

function aplicarPerfil() {
  document.querySelectorAll('[data-roles]').forEach(a => a.hidden = !a.dataset.roles.split(' ').includes(grupo()));
  $('#txt-ajustes').textContent = puede('configurar') ? 'Ajustes' : 'Mi perfil';
}

// ---------- Inicio de conductores y monitoras ----------
function vInicio() {
  const p = yo(), cs = misCarros(), activo = x => mismoNombre(x.conductor, p.nombre);
  const c = cs.find(x => x.id === ui.miCarro) || cs.find(activo) || cs[0];
  if (!c) return `<h1>Hola, ${esc(p?.nombre.split(' ')[0])}</h1><p class="cartel">Todavía no tiene un carro asignado. Pídale al gerente que se lo asigne.</p>`;
  const viaje = viajesAbiertos(c)[0], cv = viaje && cuentasViaje(viaje);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoy(), i)).map(d => [d, D.agenda[c.id + '|' + d]]).filter(([, a]) => a);
  const rs = D.recorridos.filter(r => r.carro === c.id);
  const lic = estadoLicencia(p);
  const papeles = [...lic.k !== 'ok' ? [{ d: { nombre: 'Su licencia de conducción' }, s: lic }] : [], ...c.docs.map(d => ({ d, s: estadoDoc(d) })).filter(x => x.s.k !== 'ok')];
  return `<h1>Hola, ${esc(p.nombre.split(' ')[0])}</h1>
  ${cs.length > 1 ? `<p class="ayuda">¿Con cuál carro está? Tóquelo antes de anotar.</p><div class="chips tope" role="group" aria-label="Sus carros">${cs.map(x =>
    `<button class="chip" data-acc="miCarro" data-id="${x.id}" aria-pressed="${x === c}">${esc(x.placa)}</button>`).join('')}</div>` : ''}
  <div class="cabecera-carro">${placa(c.placa, true)}<div><h2>${esc([c.marca, c.linea].filter(Boolean).join(' ') || c.tipo)}</h2><p>${cs.length > 1 && !activo(c) ? 'Lo maneja a veces' : 'Su carro'} · ${c.puestos || '?'} puestos</p></div></div>
  <div class="botones-grandes">
    <button class="btn grande" data-acc="recibo" data-id="${c.id}">${icono('camara')} Subir recibo</button>
    <button class="btn grande sec" data-acc="tanqueo" data-id="${c.id}">Anotar tanqueo</button>
    <button class="btn grande sec" data-acc="lectura" data-id="${c.id}">Anotar kilometraje</button></div>
  ${viaje ? `<a class="tarjeta contrato" href="#/viaje/${viaje.id}"><span class="etq contrato">Viaje en curso</span><b class="nombre">Viaje a ${esc(viaje.destino)}</b>
    <span class="fechas">Le entregaron ${pesos(viaje.anticipo)} · Ha gastado ${pesos(cv.delConductor)} con recibo</span>
    <b class="${cv.saldo >= 0 ? 'ok-texto' : 'mal-texto'}">${cv.saldo >= 0 ? `Le quedan ${pesos(cv.saldo)}` : `La empresa le debe ${pesos(-cv.saldo)}`}</b></a>` : ''}
  <h2 class="grupo">Sus próximos días</h2>
  ${dias.length ? `<ul class="proximos">${dias.map(([d, a]) => `<li><b>${d === hoy() ? 'Hoy' : fmtFecha(d)}</b> ${ESTADOS[a.estado]}${a.que ? ': ' + esc(a.que) : ''}</li>`).join('')}</ul>` : '<p class="nada">No hay nada anotado esta semana.</p>'}
  ${rs.length ? `<h2 class="grupo">Sus recorridos</h2><div class="tarjetas">${rs.map(r => tarjetaRecorrido(r)).join('')}</div>` : ''}
  <h2 class="grupo">Papeles del carro</h2>
  ${papeles.length ? `<div class="filas">${papeles.map(({ d, s }) => `<div class="fila ${s.k}"><div class="texto"><b>${esc(d.nombre)}</b><span class="badge ${s.k}">${s.t}</span></div></div>`).join('')}</div>`
    : '<p class="nada">Todos los papeles están al día.</p>'}`;
}

// ---------- Perfil (dentro de Ajustes) ----------
function vPerfil() {
  const p = yo(), letras = [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muy grande']];
  return `<h1>${puede('configurar') ? 'Ajustes' : 'Mi perfil'}</h1>
  <section class="tarjeta ajuste"><h2>¿Quién usa este aparato?</h2>
    <p class="grande">${p ? `<b>${esc(p.nombre)}</b> · ${ROLES[p.rol]}` : '<b>Gerente</b> (ve todo)'}</p>
    <button class="btn sec" data-acc="cambiarPerfil">Cambiar de persona</button>
    ${puede('configurar') ? campo('Clave de gerente (4 números)', `<input data-aj="pin" value="${esc(D.pin || '')}" inputmode="numeric" maxlength="4">`, 'Se pide para volver a ser gerente desde el celular de otra persona.') : ''}</section>
  ${puede('configurar') ? '' : `<section class="tarjeta ajuste"><fieldset class="opciones"><legend>Tamaño de la letra</legend>${letras.map(([k, t]) =>
      `<label class="opcion libre"><input type="radio" name="letra" data-aj="letra" value="${k}"${D.letra === k ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset></section>`}`;
}

// ---------- Conductores de un carro ----------
// c.conductor es el nombre del activo, el que lo maneja siempre. Los demás que lo tienen en su lista son ocasionales.
const nombrePlano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const mismoNombre = (a, b) => !!nombrePlano(a) && nombrePlano(a) === nombrePlano(b);
const conductorLlamado = n => D.personas.find(p => p.rol === 'conductor' && mismoNombre(p.nombre, n));

function conductoresDe(c) {
  const xs = D.personas.filter(p => p.rol === 'conductor' && carrosDe(p).includes(c.id))
    .map(p => ({ p, nombre: p.nombre, telefono: p.telefono || (mismoNombre(p.nombre, c.conductor) ? c.telConductor : ''), activo: mismoNombre(p.nombre, c.conductor) }));
  // Los carros de antes traen al conductor solo como texto
  if (c.conductor && !xs.some(x => x.activo)) xs.push({ p: null, nombre: c.conductor, telefono: c.telConductor, activo: true });
  return xs.sort((a, b) => b.activo - a.activo || a.nombre.localeCompare(b.nombre));
}
const ponerCarros = (p, ids) => Object.assign(p, { carros: [...new Set(ids)], carro: ids[0] || '' });
const soltarActivo = (p, cuales = () => true) => D.carros.forEach(c => { if (p.rol === 'conductor' && mismoNombre(c.conductor, p.nombre) && carrosDe(p).includes(c.id) && cuales(c)) Object.assign(c, { conductor: '', telConductor: '' }); });

// Busca al conductor por su nombre, o lo crea, y le suma el carro
function anotarConductor(c, nombre, telefono = '') {
  let p = conductorLlamado(nombre);
  if (!p) { p = { id: uid(), nombre: nombre.trim(), rol: 'conductor', telefono: '', carro: '', carros: [] }; D.personas.push(p); }
  if (telefono) p.telefono = telefono;
  ponerCarros(p, [...carrosDe(p), c.id]);
  return p;
}
function ponerActivo(c, p) {
  const antes = conductoresDe(c).find(x => x.activo);
  if (antes && !antes.p && !mismoNombre(antes.nombre, p.nombre)) anotarConductor(c, antes.nombre, antes.telefono); // el de antes queda como ocasional
  Object.assign(c, { conductor: p.nombre, telConductor: p.telefono || '' });
}
// El nombre también está escrito en el carro y en los viajes sin liquidar
function renombrar(p, nombre) {
  if (p.nombre && p.nombre !== nombre) for (const x of [...D.carros, ...D.viajes.filter(v => v.estado !== 'liquidado')])
    if (mismoNombre(x.conductor, p.nombre) && carrosDe(p).includes(x.placa ? x.id : x.carro)) x.conductor = nombre;
  p.nombre = nombre;
}
// La cuenta que creó un conductor y la ficha que ya tenía quedan en una sola
function unirPersonas(p, vieja) {
  const { id, carro: c, carros, telefono, ...datos } = vieja, ids = [...carrosDe(p), ...carrosDe(vieja)];
  renombrar(p, vieja.nombre);
  Object.assign(p, datos, { telefono: p.telefono || telefono });
  ponerCarros(p, ids);
  D.personas = D.personas.filter(x => x !== vieja);
}

function listaConductores(c) {
  const xs = conductoresDe(c), hay = xs[0]?.activo;
  return `<h2 class="grupo">Conductores <small>${xs.length || ''}</small></h2>
    ${xs.length && !hay ? '<p class="cartel ojo">Falta elegir cuál es el activo. Toque "Poner activo" en el que lo maneja siempre.</p>' : ''}
    <div class="filas">${xs.map((x, i) => `<div class="fila${x.activo ? ' ok' : ''}"><div class="texto"><b>${esc(x.nombre)}</b>
      <span class="badge ${x.activo ? 'ok' : 'info'}">${x.activo ? 'Activo' : hay ? 'Ocasional' : 'Falta elegir'}</span>${insigniaLicencia(x.p)}${x.telefono ? `<a href="tel:${esc(x.telefono)}">${esc(x.telefono)}</a>` : ''}</div>
      ${x.activo ? '' : `<button class="btn sec chico" data-acc="activar" data-id="${c.id}" data-p="${x.p.id}">Poner activo</button>`}
      <button class="btn sec chico" data-acc="conductor" data-id="${c.id}" data-i="${i}">Cambiar</button></div>`).join('') || '<p class="nada">Todavía no tiene conductor.</p>'}</div>
    <button class="btn sec" data-acc="conductor" data-id="${c.id}">${icono('mas')} Añadir conductor</button>`;
}

// ---------- Licencias ----------
const estadoLicencia = p => p?.licVence ? (s => ({ ...s, t: s.t.replace(/^Vencido/, 'Vencida') }))(estadoDoc({ vence: p.licVence })) : { k: 'ok', t: '' };
const insigniaLicencia = p => (s => s.k === 'ok' ? '' : `<span class="badge ${s.k}">Licencia: ${s.t.toLowerCase()}</span>`)(estadoLicencia(p));
const avisosSinLicencias = avisosExtra;
avisosExtra = () => [...avisosSinLicencias(), ...D.personas.filter(p => p.rol === 'conductor' && p.licVence).map(p => ({ p, s: estadoLicencia(p) }))
  .filter(({ p, s }) => s.k !== 'ok' && carrosDe(p).some(id => carro(id) && !carro(id).retirado))
  .map(({ p, s }) => ({ nivel: s.k, etq: 'Conductor', titulo: `Licencia de ${p.nombre}`, texto: s.t, ir: `#/personas/${p.id}` }))];

// ---------- Pantalla Personas: toda la gente, por lo que hace; y elegir los conductores activos ----------
const GENTE = [['conductor', 'Conductores'], ['monitora', 'Monitoras'], ['empleado', 'Empleados de oficina'], ['gerente', 'Gerentes']];
// Quien no configura la empresa solo ve a los conductores
const rolesVisibles = () => puede('configurar') ? GENTE.map(([k]) => k) : ['conductor'];
const laGente = () => D.personas.filter(p => rolesVisibles().includes(p.rol));
const sinActivo = () => activos().filter(c => !c.conductor && conductoresDe(c).length);
function vPersonas(id) {
  const uno = laGente().find(p => p.id === id), falta = sinActivo(), todos = laGente(), n = k => todos.filter(p => p.rol === k).length;
  const volver = (a, t) => `<a class="volver" href="#/${a}">${icono('atras')} ${t}</a>`;
  if (uno) return `${volver('personas', 'Todas las personas')}<h1>${esc(uno.nombre)} <small>${ROLES[uno.rol]}</small></h1><div class="filas">${filaPersona(uno)}</div>`;
  if (id === 'falta') return `${volver('personas', 'Todas las personas')}<h1>Falta elegir el activo <small>${plural(falta.length, 'carro')}</small></h1>
    ${falta.length ? `<p class="ayuda">Toque en cada carro el conductor que lo maneja siempre. Después se puede cambiar.</p>
    <div class="filas">${falta.map(c => `<div class="fila pronto elegir"><a href="#/carro/${c.id}/datos">${placa(c.placa)}</a><div class="chips sugeridos">${conductoresDe(c).map(x =>
      `<button class="chip" data-acc="activar" data-id="${c.id}" data-p="${x.p.id}">${esc(x.nombre)}</button>`).join('')}</div></div>`).join('')}</div>` : '<p class="nada">Listo: no falta ninguno.</p>'}`;
  const hay = GENTE.filter(([k]) => n(k));
  if (!n(ui.rolP)) ui.rolP = '';
  return `${volver('carros', 'Todos los carros')}
  <div class="titulo"><h1>Personas <small>${todos.length}</small></h1><button class="btn" data-acc="persona"${ui.rolP ? ` data-rol="${ui.rolP}"` : ''}>${icono('mas')} Añadir</button></div>
  ${tiraSinActivo()}
  <div class="filtros"><label class="buscar">${icono('buscar')}<input type="search" data-ui="buscarC" value="${esc(ui.buscarC)}" placeholder="Buscar nombre, teléfono o placa…" aria-label="Buscar"></label></div>
  ${hay.length > 1 ? `<div class="chips tope" role="group" aria-label="Qué hace">${[['', 'Todos'], ...hay].map(([k, t]) =>
    `<button class="chip" data-acc="rolP" data-v="${k}" aria-pressed="${ui.rolP === k}">${t}</button>`).join('')}</div>` : ''}
  <div id="lista">${listaPersonas()}</div>`;
}
const tiraSinActivo = () => (n => n ? `<a class="tira pronto siempre" href="#/personas/falta">${icono('carros')}<b>Falta elegir el conductor activo en ${plural(n, 'carro')}</b><span>Elegir</span>${icono('atras')}</a>` : '')(sinActivo().length);
function filaPersona(p) {
  const cs = carrosDe(p).map(carro).filter(c => c && !c.retirado), s = estadoLicencia(p), maneja = ['conductor', 'monitora'].includes(p.rol);
  return `<div class="fila ${p.licVence ? s.k : ''}"><div class="texto"><b>${esc(p.nombre)}</b>
    ${cs.length ? `<span>${cs.map(c => esc(c.placa) + (p.rol === 'conductor' && mismoNombre(c.conductor, p.nombre) ? ' (activo)' : '')).join(', ')}</span>` : maneja ? '<span>Sin carro</span>' : ''}
    ${p.telefono ? `<a href="tel:${esc(p.telefono)}">${esc(p.telefono)}</a>` : ''}${s.k === 'ok' ? (p.licVence ? `<small>Licencia ${esc(p.licCat || '')} hasta el ${fmtFecha(p.licVence, true)}</small>` : '') : insigniaLicencia(p)}</div>
    <button class="btn sec chico" data-acc="persona" data-id="${p.id}">Cambiar</button></div>`;
}
function listaPersonas() {
  const q = nombrePlano(ui.buscarC);
  const ps = laGente().filter(p => (!ui.rolP || p.rol === ui.rolP) && (!q || nombrePlano([p.nombre, p.telefono, ...carrosDe(p).map(id => carro(id)?.placa)].join(' ')).includes(q))).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return GENTE.map(([k, t]) => [t, ps.filter(p => p.rol === k)]).filter(([, xs]) => xs.length)
    .map(([t, xs]) => `<h2 class="grupo">${t} <small>${xs.length}</small></h2><div class="filas">${xs.map(filaPersona).join('')}</div>`).join('')
    || `<p class="nada">${q ? 'No hay personas con esa búsqueda.' : 'Todavía no hay personas.'}</p>`;
}

function dlgConductor(c, x) {
  const otros = D.personas.filter(p => p.rol === 'conductor' && !carrosDe(p).includes(c.id)), mas = x?.p ? carrosDe(x.p).filter(id => id !== c.id).map(carro).filter(Boolean) : [];
  dialogo(`${x ? 'Conductor' : 'Añadir conductor'} · ${placa(c.placa)}`, `
    ${campo('Nombre', entrada('nombre', x?.nombre, 'required maxlength="80" list="otros-conductores" autocomplete="off"'), !x && otros.length ? 'Si ya maneja otro carro, escriba su nombre y elíjalo de la lista.' : '')}
    <datalist id="otros-conductores">${x ? '' : otros.map(p => `<option value="${esc(p.nombre)}">`).join('')}</datalist>
    ${campo('Teléfono', entrada('telefono', x?.telefono, 'type="tel"'))}
    ${casilla('activo', x ? x.activo : !c.conductor, 'Es el activo: el que lo maneja siempre')}
    ${mas.length ? `<p class="ayuda">También maneja ${esc(mas.map(o => o.placa).join(', '))}.</p>` : ''}`,
    v => {
      const nombre = v.nombre.trim(), otro = conductorLlamado(nombre), telefono = v.telefono.trim();
      if (!nombre) return avisar('Escriba el nombre'), false;
      if (x?.p && otro && otro !== x.p) return avisar('Ya hay otro conductor con ese nombre'), false;
      if (x?.p) { renombrar(x.p, nombre); x.p.telefono = telefono; }
      if (x?.activo) Object.assign(c, { conductor: '', telConductor: '' });
      const p = anotarConductor(c, nombre, telefono);
      if (v.activo) ponerActivo(c, p);
      guardarYMostrar();
    }, {
    botones: !x ? [] : [...x.p ? [{ texto: 'Licencia y más datos', accion: () => { setTimeout(() => dlgPersona(x.p)); } }] : [], {
      texto: 'Quitar de este carro', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿${esc(x.nombre)} ya no maneja ${esc(c.placa)}?`, 'Sí, quitar')) return false;
        if (x.activo) Object.assign(c, { conductor: '', telConductor: '' });
        if (x.p) ponerCarros(x.p, carrosDe(x.p).filter(id => id !== c.id));
        guardarYMostrar('Quitado de este carro');
      }
    }]
  });
}

// Debajo de donde se escribe el conductor: los del carro, a un toque
const botonesConductor = c => (xs => xs.length > 1 ? xs.map(x => `<button type="button" class="chip" data-acc="escribirConductor" data-n="${esc(x.nombre)}">${esc(x.nombre)}</button>`).join('') : '')(c ? conductoresDe(c) : []);
const sugerirConductor = c => `<div class="chips sugeridos conductores">${botonesConductor(c)}</div>`;

function dlgCambiarPerfil() {
  const pide = D.pin && grupo() !== 'gerente';
  dialogo('¿Quién va a usar este aparato?', `
    <fieldset class="opciones lista"><legend class="oculto">Persona</legend>
      <label class="opcion libre"><input type="radio" name="p" value=""${!yo() ? ' checked' : ''}><span>Gerente (ve todo)</span></label>
      ${D.personas.filter(x => x.rol !== 'gerente').map(x => `<label class="opcion libre"><input type="radio" name="p" value="${x.id}"${yo() === x ? ' checked' : ''}>
        <span>${esc(x.nombre)} · ${ROLES[x.rol]}</span></label>`).join('')}</fieldset>
    ${pide ? campo('Clave de gerente', '<input name="pin" inputmode="numeric" maxlength="4" autocomplete="off">', 'Solo se necesita para pasar a gerente o a empleado.') : ''}`,
    v => {
      const destino = persona(v.p), sube = !destino || destino.rol === 'empleado';
      if (pide && sube && v.pin !== D.pin) return avisar('Clave incorrecta'), false;
      localStorage.setItem('flota-perfil', v.p || '');
      location.hash = rutaInicio();
      guardarYMostrar(destino ? `Ahora es ${destino.nombre}` : 'Ahora es gerente');
    }, { guardar: 'Cambiar' });
}

const MAS_PERSONA = [['licVence', 'La licencia vence el', 'date'], ['licCat', 'Categoría de la licencia'], ['licDesde', 'Licencia expedida el', 'date'], ['documento', 'Número de la licencia'], ['cedula', 'Cédula'],
  ['telefono2', 'Otro teléfono', 'tel'], ['correo', 'Correo'], ['direccion', 'Dirección']];
function dlgPersona(p, rol = 'conductor') {
  const nuevo = !p;
  p ??= { nombre: '', rol, telefono: '', carro: '', carros: [] };
  const suyos = carrosDe(p), lista = activos().sort((a, b) => suyos.includes(b.id) - suyos.includes(a.id));
  const d = dialogo(nuevo ? 'Añadir persona' : esc(p.nombre), `
    ${campo('Nombre', entrada('nombre', p.nombre, 'required'))}
    <div class="dos">
      ${campo('¿Qué hace?', opciones('rol', Object.entries(ROLES).filter(([k]) => rolesVisibles().includes(k)), p.rol))}
      ${campo('Teléfono', entrada('telefono', p.telefono, 'type="tel"'))}</div>
    <details class="hechos"${p.licVence ? ' open' : ''}><summary>Licencia, documento y más datos</summary><div class="dos">
      ${MAS_PERSONA.map(([k, t, tipo]) => campo(t, entrada(k, p[k], tipo ? `type="${tipo}"` : ''))).join('')}</div></details>
    <fieldset class="opciones solo-carro"><legend>¿Qué carros maneja?</legend><div class="lista-casillas corta">${lista.map(c => casilla('c_' + c.id, suyos.includes(c.id),
      `${placa(c.placa)} ${esc(c.tipo)}${c.conductor ? `<small>${mismoNombre(c.conductor, p.nombre) ? 'Es el conductor activo' : 'Activo: ' + esc(c.conductor)}</small>` : ''}`)).join('') || '<p class="nada">Todavía no hay carros.</p>'}</div></fieldset>`,
    v => {
      const nombre = v.nombre.trim(), otro = v.rol === 'conductor' && conductorLlamado(nombre);
      if (otro && otro !== p) return avisar('Ya hay un conductor con ese nombre'), false;
      if (nuevo) { p.id = uid(); D.personas.push(p); }
      const conCarro = ['conductor', 'monitora'].includes(v.rol), ids = conCarro ? [...suyos.filter(id => carro(id)?.retirado), ...lista.filter(c => v['c_' + c.id]).map(c => c.id)] : [];
      renombrar(p, nombre);
      soltarActivo(p, c => v.rol !== 'conductor' || !ids.includes(c.id));
      Object.assign(p, { rol: v.rol, telefono: v.telefono.trim() });
      for (const [k] of MAS_PERSONA) if (v[k].trim() || p[k]) p[k] = v[k].trim();
      ponerCarros(p, ids);
      if (p.rol === 'conductor') ids.map(carro).forEach(c => { if (!c.conductor && !c.retirado) ponerActivo(c, p); });
      guardarYMostrar();
    }, {
    botones: nuevo ? [] : [{
      texto: 'Quitar', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿Quitar a ${esc(p.nombre)}?`, 'Sí, quitar')) return false;
        soltarActivo(p); D.personas = D.personas.filter(x => x !== p); guardarYMostrar('Quitada');
      }
    }]
  });
  const cual = $('select[name=rol]', d), mostrar = () => $('.solo-carro', d).hidden = !['conductor', 'monitora'].includes(cual.value);
  cual.addEventListener('change', mostrar);
  mostrar();
}

Object.assign(ACC, {
  cambiarPerfil: dlgCambiarPerfil,
  persona: ({ id, rol }) => dlgPersona(persona(id), rol),
  rolP: ({ v }) => { ui.rolP = v; render(); },
  miCarro: ({ id }) => { ui.miCarro = id; render(); },
  conductor: ({ id, i }) => dlgConductor(carro(id), i === undefined ? undefined : conductoresDe(carro(id))[i]),
  activar: ({ id, p }) => { ponerActivo(carro(id), persona(p)); guardarYMostrar(`${persona(p).nombre} es el conductor activo`); },
  escribirConductor: ({ n }, b) => { $('[name=conductor]', b.closest('form')).value = n; },
});
