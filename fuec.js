'use strict';
// FUEC: Formato Único de Extracto del Contrato del transporte especial.
// Norma: Resolución 6652 de 2019 del Ministerio de Transporte (contenido art. 3, número art. 4, ficha técnica).
// Lo expide la empresa habilitada, va impreso y firmado por el gerente, y no puede durar más que el contrato.
// Si el Ministerio pone a funcionar el FUEC electrónico del RUNT, este módulo deja de servir para expedirlos.

Object.assign(ui, { fuec: null, fuecTodos: false });

// Código de la Dirección Territorial que habilitó a la empresa (art. 4, literal a)
const TERRITORIALES = [['305', 'Antioquia-Chocó'], ['208', 'Atlántico'], ['213', 'Bolívar-San Andrés y Providencia'], ['415', 'Boyacá-Casanare'], ['317', 'Caldas'],
  ['319', 'Cauca'], ['220', 'Cesar'], ['223', 'Córdoba-Sucre'], ['425', 'Cundinamarca'], ['241', 'Guajira'], ['441', 'Huila-Caquetá'], ['247', 'Magdalena'],
  ['550', 'Meta-Vaupés-Vichada'], ['352', 'Nariño-Putumayo'], ['454', 'Norte de Santander-Arauca'], ['363', 'Quindío'], ['366', 'Risaralda'], ['468', 'Santander'],
  ['473', 'Tolima'], ['376', 'Valle del Cauca']];
const CLASES = ['Automóvil', 'Bus', 'Buseta', 'Camioneta', 'Campero', 'Microbús'];
const OBJETOS = { Colegio: 'Transporte de estudiantes', Empresa: 'Transporte de empleados', Turismo: 'Transporte de turistas', Salud: 'Transporte de usuarios del servicio de salud', '': 'Transporte de un grupo específico de usuarios' };
// Papeles sin los que el carro no puede prestar el servicio
const EXIGIDOS = [['el SOAT', /soat/i], ['la revisión técnico-mecánica', /t[eé]cnico|tecnomec/i], ['la tarjeta de operación', /tarjeta de operaci/i],
  ['la póliza contractual', /^(?!.*extra).*contractual/i], ['la póliza extracontractual', /extra\s*contractual/i]];

const fuec = id => D.fuecs.find(f => f.id === id);
const digitos = s => String(s ?? '').replace(/\D/g, '');
const cuatro = s => digitos(s).slice(-4).padStart(4, '0');
const conductores = () => D.personas.filter(p => p.rol === 'conductor').sort((a, b) => a.nombre.localeCompare(b.nombre));
const claseDe = c => c.fuec?.clase || (CLASES.includes(c.tipo) ? c.tipo : '');
const enConvenio = c => /convenio/i.test(c.vinculacion || '');
const mismoNombre = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const fuecsDe = (k, c) => D.fuecs.filter(f => f.contrato === k.id && (!c || f.carro === c.id));
const siguiente = k => Math.max(+k.fuec?.ultimo || 0, ...fuecsDe(k).map(f => f.consecutivo)) + 1;

// 21 números: territorial (3), resolución (4), año de habilitación (2), año en que se expide (4), contrato (4) y extracto de ese contrato (4)
const armarNumero = (e, k, n) => `${e.territorial}${digitos(e.resolucion).padStart(4, '0')}${digitos(e.anio).slice(-2)}${hoy().slice(0, 4)}${cuatro(k.fuec?.numero)}${cuatro(n)}`;
const separarNumero = n => [n.slice(0, 3), n.slice(3, 7), n.slice(7, 9), n.slice(9, 13), n.slice(13, 17), n.slice(17)].join(' ');

function estadoFuec(f) {
  if (f.anulado) return { k: 'sin', t: 'Anulado' };
  if (f.hasta < hoy()) return { k: 'mal', t: `Se venció el ${fmtFecha(f.hasta)}` };
  if (f.desde > hoy()) return { k: 'info', t: `Empieza el ${fmtFecha(f.desde)}` };
  const n = diasHasta(f.hasta);
  return n <= 3 ? { k: 'pronto', t: n ? `Vence en ${plural(n, 'día')}` : 'Vence hoy' } : { k: 'ok', t: `Vigente hasta el ${fmtFecha(f.hasta)}` };
}
const sirve = f => !f.anulado && f.hasta >= hoy();

// ---------- Qué falta ----------
const faltan = (o, campos) => campos.filter(([k]) => !String(o?.[k] ?? '').trim()).map(([, t]) => t);
const faltaEmpresa = e => faltan(e, [['razon', 'razón social'], ['nit', 'NIT'], ['direccion', 'dirección'], ['telefono', 'teléfono'], ['correo', 'correo'], ['gerente', 'nombre del gerente'],
  ['territorial', 'Dirección Territorial'], ['resolucion', 'resolución de habilitación'], ['anio', 'año de habilitación']]);
const faltaContrato = k => faltan(k.fuec, [['numero', 'número'], ['contratante', 'contratante'], ['nit', 'NIT o cédula del contratante'], ['objeto', 'objeto'],
  ['resp', 'nombre del responsable'], ['respCC', 'cédula del responsable'], ['respTel', 'teléfono del responsable'], ['respDir', 'dirección del responsable']])
  .concat(k.fuec?.total && !k.fuec.zonas ? ['zonas y municipios del servicio'] : []);
const faltaCarro = c => [...faltan(c, [['placa', 'placa'], ['modelo', 'modelo'], ['marca', 'marca'], ['interno', 'número interno']]),
  ...(claseDe(c) ? [] : ['clase']), ...faltan(c.fuec, [['tarjeta', 'número de la tarjeta de operación']]), ...(enConvenio(c) && !c.fuec?.convenio ? ['empresa con la que hay convenio'] : [])];
const faltaConductor = p => faltan(p, [['cedula', 'cédula'], ['licencia', 'número de la licencia'], ['licenciaVence', 'vencimiento de la licencia']]);

// Lo que impide expedir (nivel "mal") y lo que solo conviene mirar (nivel "pronto")
function revisarFuec(b) {
  const l = [], e = D.fuecEmpresa, k = contrato(b.contrato), c = carro(b.carro), ps = b.conductores.map(persona).filter(Boolean);
  const mal = (t, acc, d = '', boton = 'Completar') => l.push({ k: 'mal', t, acc, d, boton }), ojo = (t, acc, d = '', boton = 'Completar') => l.push({ k: 'pronto', t, acc, d, boton });
  const pedir = (de, xs, acc, d) => xs.length && mal(`Falta ${de}: ${xs.join(', ')}`, acc, d);
  pedir('de la empresa', faltaEmpresa(e), 'fuecEmpresa');
  if (!k) mal('Falta elegir el contrato');
  else {
    pedir('del contrato', faltaContrato(k), 'fuecContrato', `data-id="${k.id}"`);
    if (!vigente(k)) mal('Ese contrato ya terminó: con él no se puede expedir', 'editarContrato', `data-id="${k.id}"`, 'Ver fechas');
  }
  if (!c) mal('Falta elegir el carro');
  else {
    pedir('del carro', faltaCarro(c), 'fuecCarro', `data-id="${c.id}"`);
    if (k && !k.carros.includes(c.id)) ojo('Ese carro no está en la lista de carros del contrato', 'carrosContrato', `data-id="${k.id}"`, 'Elegir carros');
    for (const [nombre, re] of EXIGIDOS) {
      const d = c.docs.find(d => re.test(d.nombre)), en = d && `data-id="${c.id}" data-d="${d.id}"`;
      if (!d) { ojo(`En ${esc(c.placa)} no está anotada ${nombre}`.replace('anotada el', 'anotado el'), 'doc', `data-id="${c.id}"`, 'Añadir'); continue; }
      if (d.noVence && !d.falta) continue;
      const corto = esc(d.nombre);
      if (d.falta) mal(`${corto}: está como pendiente`, 'doc', en, 'Cambiar');
      else if (!d.vence) mal(`${corto}: falta la fecha en que vence`, 'doc', en, 'Poner fecha');
      else if (d.vence < hoy()) mal(`${corto}: se venció el ${fmtFecha(d.vence)}`, 'doc', en, 'Ya se renovó');
      else if (b.hasta && d.vence < b.hasta) ojo(`${corto}: vence el ${fmtFecha(d.vence)}, antes que este FUEC`, 'doc', en, 'Cambiar');
    }
  }
  if (!ps.length) mal('Falta elegir el conductor');
  for (const p of ps) {
    pedir(`de ${esc(p.nombre)}`, faltaConductor(p), 'fuecConductor', `data-id="${p.id}"`);
    if (p.licenciaVence && p.licenciaVence < hoy()) mal(`La licencia de ${esc(p.nombre)} se venció el ${fmtFecha(p.licenciaVence)}`, 'fuecConductor', `data-id="${p.id}"`, 'Ya se renovó');
    else if (p.licenciaVence && b.hasta && p.licenciaVence < b.hasta) ojo(`La licencia de ${esc(p.nombre)} vence el ${fmtFecha(p.licenciaVence)}, antes que este FUEC`);
  }
  if (!b.origen.trim() || !b.destino.trim()) mal('Falta escribir de dónde sale y a dónde va');
  if (!b.desde || !b.hasta) mal('Faltan las fechas');
  else if (b.hasta < b.desde) mal('La fecha final está antes de la inicial');
  else if (b.hasta < hoy()) mal('La fecha final ya pasó');
  else if (k && (k.desde && b.desde < k.desde || k.hasta && b.hasta > k.hasta)) mal(`Las fechas se salen del contrato (${rangoTexto(k).toLowerCase()})`, 'editarContrato', `data-id="${k.id}"`, 'Ver contrato');
  if (k && c && b.desde && b.hasta) {
    const otro = fuecsDe(k, c).find(f => sirve(f) && f.desde <= b.hasta && f.hasta >= b.desde);
    if (otro) ojo(`${esc(c.placa)} ya tiene un FUEC de este contrato que sirve hasta el ${fmtFecha(otro.hasta)}`);
  }
  if (!faltaEmpresa(e).length) {
    const sin = [!e.logo && 'el logo de la empresa', !e.logoMin && 'los logos del Ministerio'].filter(Boolean);
    if (sin.length) ojo(`El formato oficial lleva arriba ${sin.join(' y ')}, y falta${sin.length > 1 ? 'n' : ''}`, 'fuecEmpresa', '', 'Subir');
  }
  return l.sort((x, y) => (x.k === 'pronto') - (y.k === 'pronto'));
}

// ---------- Borrador: al elegir el contrato, lo demás se llena solo ----------
const borrador = () => ui.fuec ??= { contrato: '', carro: '', conductores: [''], origen: '', destino: '', regreso: true, desde: '', hasta: '' };

function llenarContrato(b, id) {
  const k = contrato(id);
  Object.assign(b, { contrato: id, carro: '', conductores: [''], origen: '', destino: '', desde: k?.desde || hoy(), hasta: k?.hasta || '' });
  if (!k) return;
  const cs = k.carros.map(carro).filter(c => c && !c.retirado), sin = cs.filter(c => !fuecsDe(k, c).some(sirve));
  if (cs.length === 1 || sin.length === 1) llenarCarro(b, (sin[0] || cs[0]).id);
  else llenarRecorrido(b);
}

function llenarCarro(b, id) {
  const c = carro(id), r = D.recorridos.find(r => r.contrato === b.contrato && r.carro === id), ps = conductores();
  b.carro = id;
  const p = c && (r?.conductor && ps.find(p => mismoNombre(p.nombre, r.conductor)) || ps.find(p => c.conductor && mismoNombre(p.nombre, c.conductor)) || ps.find(p => p.carro === id));
  b.conductores = [p?.id || ''];
  llenarRecorrido(b);
}

// Primero lo que se puso la última vez en ese contrato; si no, las puntas del recorrido
function llenarRecorrido(b) {
  const de = D.fuecs.filter(f => f.contrato === b.contrato).reverse(), f = de.find(f => f.carro === b.carro) || de[0];
  const rs = D.recorridos.filter(r => r.contrato === b.contrato && r.paradas.length > 1), r = rs.find(r => r.carro === b.carro) || (rs.length === 1 ? rs[0] : null);
  if (f) Object.assign(b, { origen: f.origen, destino: f.destino, regreso: f.regreso });
  else if (r) usarRecorrido(b, r);
}
const usarRecorrido = (b, r) => Object.assign(b, { origen: r.paradas[0].nombre, destino: r.paradas.at(-1).nombre });

// Todo lo que se imprime queda copiado aquí: si mañana cambia el conductor o el contrato, el FUEC ya expedido no cambia
function datosFuec(b) {
  const e = D.fuecEmpresa, k = contrato(b.contrato), c = carro(b.carro), q = k?.fuec || {}, n = k ? siguiente(k) : 0;
  const ps = b.conductores.map(persona).filter(Boolean);
  const total = q.total ? ` · Disposición total del vehículo en: ${q.zonas || ''}` : '';
  return {
    numero: k && !faltaEmpresa(e).length ? armarNumero(e, k, n) : '', consecutivo: n, contrato: b.contrato, carro: b.carro, desde: b.desde, hasta: b.hasta,
    origen: b.origen.trim(), destino: b.destino.trim(), regreso: !!b.regreso, nombreContrato: k?.nombre || '', placa: c?.placa || '',
    ejemplo: !!(e.ejemplo || k?.ejemplo || c?.ejemplo || ps.some(p => p.ejemplo)),
    empresa: { razon: e.razon, nit: e.nit, direccion: e.direccion, telefono: e.telefono, correo: e.correo, gerente: e.gerente },
    numContrato: q.numero, contratante: q.contratante, nitContratante: q.nit, objeto: (q.objeto || '') + total,
    recorrido: `${b.origen.trim()} – ${b.destino.trim()}${b.regreso ? ' (ida y regreso)' : ''}`,
    convenio: c?.fuec?.convenio || '', modelo: c?.modelo, marca: c?.marca, clase: c ? claseDe(c) : '', interno: c?.interno, tarjeta: c?.fuec?.tarjeta,
    conductores: ps.map(p => ({ nombre: p.nombre, cedula: p.cedula, licencia: p.licencia, vence: p.licenciaVence })),
    resp: { nombre: q.resp, cedula: q.respCC, telefono: q.respTel, direccion: q.respDir },
  };
}

// ---------- Pantallas ----------
function vFuecs(sub) {
  if (sub === 'nuevo') return vNuevoFuec();
  const falta = faltaEmpresa(D.fuecEmpresa).length || D.fuecEmpresa.ejemplo;
  const orden = D.fuecs.slice().reverse(), ver = orden.filter(f => ui.fuecTodos ? !sirve(f) : sirve(f));
  const sin = D.contratos.filter(enCurso).flatMap(k => k.carros.map(carro).filter(c => c && !c.retirado && !fuecsDe(k, c).some(f => sirve(f))).map(c => ({ k, c })));
  return `<div class="titulo"><h1>FUEC <small>extracto del contrato</small></h1>
    <div class="botonera sin-margen">${puede('configurar') ? `<button class="btn sec" data-acc="fuecEmpresa">Datos de la empresa</button>` : ''}
    <button class="btn" data-acc="nuevoFuec">${icono('mas')} Nuevo FUEC</button></div></div>
  ${falta ? `<div class="cartel"><p>${D.fuecEmpresa.ejemplo ? 'La empresa que está puesta es inventada: los FUEC salen marcados como EJEMPLO.' : 'Para empezar, ponga una sola vez los datos de la empresa.'}</p>
    ${puede('configurar') ? '<button class="btn" data-acc="fuecEmpresa">Poner los datos de la empresa</button>' : '<p>Pídale al gerente que los ponga.</p>'}</div>` : ''}
  ${sin.length ? `<h2 class="grupo">Trabajan en un contrato y no tienen FUEC <small>${sin.length}</small></h2><div class="filas">${sin.slice(0, 5).map(sinFuec).join('')}</div>
    ${sin.length > 5 ? `<details class="hechos"><summary>Ver los otros ${sin.length - 5}</summary><div class="filas">${sin.slice(5).map(sinFuec).join('')}</div></details>` : ''}` : ''}
  <h2 class="grupo">Expedidos</h2>
  <div class="chips formas" role="group" aria-label="Cuáles mostrar"><button class="chip" data-acc="fuecTodos" data-v="" aria-pressed="${!ui.fuecTodos}">Vigentes</button>
    <button class="chip" data-acc="fuecTodos" data-v="1" aria-pressed="${ui.fuecTodos}">Vencidos y anulados</button></div>
  ${ver.length ? `<div class="filas">${ver.map(filaFuec).join('')}</div>` : `<p class="nada">${ui.fuecTodos ? 'No hay vencidos ni anulados.' : 'No hay ninguno vigente.'}</p>`}
  <p class="ayuda">Expídalos siempre desde el mismo aparato: por ahora cada celular o computador lleva su propia cuenta y podría repetir un número.</p>`;
}

const sinFuec = ({ k, c }) => `<div class="fila pronto">${placa(c.placa)}<div class="texto"><b>${esc(k.nombre)}</b></div>
  <button class="btn sec chico" data-acc="nuevoFuec" data-contrato="${k.id}" data-carro="${c.id}">Hacer</button></div>`;

function filaFuec(f) {
  const s = estadoFuec(f);
  return `<a class="fila ${s.k} enlace" href="#/fuec/${f.id}">${placa(f.placa)}<div class="texto"><b>${esc(f.nombreContrato)}</b>
    <span class="badge ${s.k}">${s.t}</span><small>FUEC ${f.consecutivo} del contrato ${esc(f.numContrato)}${f.ejemplo ? ' · Ejemplo' : ''}</small></div>${icono('atras')}</a>`;
}

function vNuevoFuec() {
  const b = borrador(), k = contrato(b.contrato), c = carro(b.carro), ps = conductores();
  const ks = D.contratos.filter(x => vigente(x) || x === k).sort((x, y) => x.nombre.localeCompare(y.nombre));
  const suyos = k ? activos().filter(c => k.carros.includes(c.id)) : [], otros = activos().filter(c => !suyos.includes(c));
  const op = (id, t, v) => `<option value="${esc(id)}"${id === v ? ' selected' : ''}>${esc(t)}</option>`;
  const opCarro = c => op(c.id, `${c.placa} · ${c.tipo}`, b.carro);
  const rs = D.recorridos.filter(r => r.contrato === b.contrato && r.paradas.length > 1);
  const libre = c?.conductor && !ps.some(p => mismoNombre(p.nombre, c.conductor)) ? c.conductor : '';
  const paso = (n, t, cuerpo) => `<section class="tarjeta paso"><h2><span class="num-parada">${n}</span>${t}</h2>${cuerpo}</section>`;
  if (!ks.length) return `<a class="volver" href="#/fuecs">${icono('atras')} Todos los FUEC</a><div class="vacio">${icono('contratos')}<h2>Primero cree el contrato</h2>
    <p>El FUEC es un extracto de un contrato. Créelo una vez y sirve para todos sus FUEC.</p><button class="btn grande" data-acc="nuevoContrato">${icono('mas')} Crear contrato</button></div>`;
  return `<a class="volver" href="#/fuecs">${icono('atras')} Todos los FUEC</a>
  <h1>Nuevo FUEC</h1>
  <div class="pasos">
  ${paso(1, 'Contrato', `<select data-fuec="contrato" aria-label="Contrato">${op('', 'Elija el contrato', b.contrato)}${ks.map(k => op(k.id, k.nombre, b.contrato)).join('')}</select>
    ${k ? `<button class="btn sec chico" data-acc="fuecContrato" data-id="${k.id}">Datos del contrato</button>` : ''}`)}
  ${k ? paso(2, 'Carro', `<select data-fuec="carro" aria-label="Carro">${op('', 'Elija el carro', b.carro)}
      ${suyos.length ? `<optgroup label="De este contrato">${suyos.map(opCarro).join('')}</optgroup>` : ''}${otros.length ? `<optgroup label="Otros carros (relevo)">${otros.map(opCarro).join('')}</optgroup>` : ''}</select>
    ${c ? `<button class="btn sec chico" data-acc="fuecCarro" data-id="${c.id}">Datos del carro</button>` : ''}`)
    + paso(3, 'Conductor', `${b.conductores.map((id, i) => `<div class="con-quitar"><select data-fuec="conductor" data-i="${i}" aria-label="Conductor ${i + 1}">${op('', i ? `Conductor ${i + 1}` : 'Elija el conductor', id)}
        ${ps.filter(p => p.id === id || !b.conductores.includes(p.id)).map(p => op(p.id, p.nombre, id)).join('')}</select>
        ${i ? `<button class="btn peligro-sec chico" data-acc="fuecQuitar" data-i="${i}" aria-label="Quitar conductor ${i + 1}">✕</button>` : ''}</div>`).join('')}
      <div class="botonera sin-margen">${b.conductores.length < 3 && b.conductores[0] ? '<button class="btn sec chico" data-acc="fuecOtro">Otro conductor</button>' : ''}
      ${b.conductores.filter(Boolean).map(persona).map(p => p ? `<button class="btn sec chico" data-acc="fuecConductor" data-id="${p.id}">Datos de ${esc(p.nombre.split(' ')[0])}</button>` : '').join('')}
      <button class="btn sec chico" data-acc="fuecConductor" data-nombre="${esc(libre)}">${icono('mas')} ${libre ? `Añadir a ${esc(libre)}` : 'Añadir conductor'}</button></div>`)
    + paso(4, 'Recorrido', `${rs.length ? campo('Usar un recorrido guardado', `<select data-fuec="recorrido">${op('', 'Elegir…', '')}${rs.map(r => op(r.id, r.nombre, '')).join('')}</select>`) : ''}
      <div class="dos">${campo('Sale de', `<input data-fuec="origen" value="${esc(b.origen)}" placeholder="Ej: Bogotá, Colegio San José">`)}
      ${campo('Va a', `<input data-fuec="destino" value="${esc(b.destino)}" placeholder="Ej: Melgar, Tolima">`)}</div>
      <label class="casilla"><input type="checkbox" data-fuec="regreso"${b.regreso ? ' checked' : ''}><span>Ida y regreso</span></label>`)
    + paso(5, 'Fechas', `<div class="dos">${campo('Desde', `<input type="date" data-fuec="desde" value="${b.desde}">`)}${campo('Hasta', `<input type="date" data-fuec="hasta" value="${b.hasta}">`)}</div>
      <p class="ayuda">Son las fechas del contrato. Puede poner menos días, pero nunca más.</p>`) : ''}
  </div>
  ${k ? `<div id="fuec-revision">${revisionFuec(b)}</div>
  <button class="btn grande" data-acc="expedirFuec">${icono('check')} Ver cómo queda</button>` : ''}`;
}

function revisionFuec(b) {
  const l = revisarFuec(b), puedeE = puede('configurar');
  return `<h2 class="grupo">Revisión</h2>${l.length ? `<div class="filas">${l.map(x => `<div class="fila ${x.k}"><div class="texto"><b>${x.t}</b>
      ${x.acc === 'fuecEmpresa' && !puedeE ? '<span>Pídale al gerente que lo ponga.</span>' : ''}</div>
      ${x.acc && (x.acc !== 'fuecEmpresa' || puedeE) ? `<button class="btn sec chico" data-acc="${x.acc}" ${x.d}>${x.boton}</button>` : ''}</div>`).join('')}</div>`
    : '<div class="filas"><div class="fila ok"><div class="texto"><b>Todo está completo y los papeles están al día</b></div></div></div>'}`;
}

function vFuec(id) {
  const f = fuec(id);
  if (!f) return '<p class="nada">Ese FUEC no existe.</p>';
  const s = estadoFuec(f);
  return `<a class="volver" href="#/fuecs">${icono('atras')} Todos los FUEC</a>
  <div class="cabecera-carro">${placa(f.placa, true)}<div><h1>${esc(f.nombreContrato)}</h1><p><span class="badge ${s.k}">${s.t}</span></p></div></div>
  ${f.anulado ? `<div class="aviso-retirado">Anulado el ${fmtFecha(f.anulado.fecha)}: ${esc(f.anulado.motivo)}</div>` : `<div class="botones-grandes">
    <button class="btn grande" data-acc="compartirFuec" data-id="${f.id}">Mandar el PDF</button>
    <button class="btn grande sec" data-acc="imprimirFuec" data-id="${f.id}">Imprimir original y copia</button></div>
  <ol class="cartel entrega"><li>Imprímalo: por ahora el conductor lo debe llevar en papel.</li><li>El gerente lo firma.</li><li>El original va con el conductor y la copia se guarda en la empresa.</li></ol>`}
  <div class="hoja">${svgFuec(f)}</div>
  <div class="botonera"><button class="btn sec" data-acc="repetirFuec" data-id="${f.id}">Hacer otro igual</button>
    ${f.anulado ? '' : `<button class="btn peligro-sec" data-acc="anularFuec" data-id="${f.id}">Anular</button>`}</div>
  <p class="ayuda">Si cambia el carro, el conductor o las fechas, haga otro: un FUEC no se puede corregir ni tachar.</p>`;
}

// ---------- Formularios (cada dato se pone una sola vez) ----------
const leerLogo = async archivo => {
  const img = await createImageBitmap(archivo), z = Math.min(1, 700 / Math.max(img.width, img.height));
  const l = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * z), height: Math.round(img.height * z) }), x = l.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, l.width, l.height); x.drawImage(img, 0, 0, l.width, l.height);
  return { src: l.toDataURL('image/jpeg', .9), w: l.width, h: l.height };
};

function dlgEmpresaFuec() {
  const e = D.fuecEmpresa.ejemplo ? {} : D.fuecEmpresa;
  const logo = (n, t) => campo(t, `${e[n] ? `<img class="logo-puesto" src="${e[n].src}" alt="">` : ''}<input type="file" name="${n}" accept="image/*">`);
  const d = dialogo('Datos de la empresa para el FUEC', `
    <p>Se ponen una sola vez. Cópielos de un FUEC que ya hayan hecho.</p>
    ${campo('Número de ese FUEC', entrada('viejo', '', 'inputmode="numeric" autocomplete="off" placeholder="21 números"'), 'Al escribirlo completo se llenan solas la Dirección Territorial, la resolución y el año.')}
    ${campo('Razón social', entrada('razon', e.razon))}
    <div class="dos">
      ${campo('NIT', entrada('nit', e.nit))}
      ${campo('Nombre del gerente', entrada('gerente', e.gerente), 'Es quien firma cada FUEC.')}
      ${campo('Dirección', entrada('direccion', e.direccion))}
      ${campo('Teléfono', entrada('telefono', e.telefono, 'type="tel"'))}
      ${campo('Correo', entrada('correo', e.correo, 'type="email"'))}
      ${campo('Dirección Territorial', opciones('territorial', [['', 'Elija una'], ...TERRITORIALES.map(([k, t]) => [k, `${t} (${k})`])], e.territorial || ''), 'La que habilitó a la empresa.')}
      ${campo('Resolución de habilitación', entrada('resolucion', e.resolucion, 'inputmode="numeric"'), 'Solo el número.')}
      ${campo('Año de habilitación', entrada('anio', e.anio, 'inputmode="numeric" maxlength="4" placeholder="Ej: 2015"'))}
      ${logo('logo', 'Logo de la empresa')}
      ${logo('logoMin', 'Logos del Ministerio de Transporte')}
    </div>`,
    async (v, f) => {
      const anio = digitos(v.anio), res = digitos(v.resolucion);
      if (anio && ![2, 4].includes(anio.length)) return avisar('El año va con 4 números'), false;
      if (res.length > 4) return avisar('En el FUEC la resolución va con 4 números: póngala como sale en los que ya hicieron'), false;
      const n = { logo: e.logo, logoMin: e.logoMin };
      for (const x of ['razon', 'nit', 'gerente', 'direccion', 'telefono', 'correo', 'territorial']) n[x] = v[x].trim();
      Object.assign(n, { resolucion: res, anio });
      try { for (const x of ['logo', 'logoMin']) if (f[x].files[0]) n[x] = await leerLogo(f[x].files[0]); }
      catch { return avisar('No se pudo leer esa imagen. Pruebe con un JPG o PNG'), false; }
      D.fuecEmpresa = n;
      guardarYMostrar('Datos de la empresa guardados');
    });
  $('[name=viejo]', d).oninput = ev => {
    const n = digitos(ev.target.value);
    if (n.length !== 21 || !TERRITORIALES.some(([k]) => k === n.slice(0, 3))) return;
    $('[name=territorial]', d).value = n.slice(0, 3); $('[name=resolucion]', d).value = n.slice(3, 7); $('[name=anio]', d).value = n.slice(7, 9);
    avisar('✓ Listo: territorial, resolución y año');
  };
}

function dlgContratoFuec(k) {
  const q = k.fuec || { contratante: k.tipo === 'Viaje' ? '' : k.nombre, resp: k.contacto, respTel: k.telefono, ultimo: 0 };
  const expedidos = Math.max(0, ...fuecsDe(k).map(f => f.consecutivo)), sugeridos = [...new Set([OBJETOS[k.tipo] || OBJETOS[''], ...Object.values(OBJETOS)])];
  const d = dialogo(`FUEC de ${esc(k.nombre)}`, `
    <p>Escríbalos como están en el contrato. Sirven para todos sus FUEC.</p>
    <div class="dos">
      ${campo('Número del contrato', entrada('numero', q.numero, 'inputmode="numeric"'))}
      ${campo('¿Cuántos FUEC han hecho ya de este contrato?', entrada('ultimo', Math.max(+q.ultimo || 0, expedidos), 'inputmode="numeric"'), 'Contando los hechos por fuera de Flota. El próximo sigue esa cuenta.')}
      ${campo('Contratante', entrada('contratante', q.contratante))}
      ${campo('NIT o cédula del contratante', entrada('nit', q.nit))}
    </div>
    ${campo('Objeto del contrato', `<textarea name="objeto" rows="2">${esc(q.objeto)}</textarea>`, 'Si es una entidad pública con varios colegios, escriba el nombre de cada uno.')}
    <div class="chips sugeridos">${sugeridos.map(t => `<button type="button" class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <h2 class="grupo">Responsable del contratante</h2>
    <div class="dos">
      ${campo('Nombre y apellidos', entrada('resp', q.resp))}
      ${campo('Cédula', entrada('respCC', q.respCC, 'inputmode="numeric"'))}
      ${campo('Teléfono', entrada('respTel', q.respTel, 'type="tel"'))}
      ${campo('Dirección', entrada('respDir', q.respDir))}
    </div>
    ${casilla('total', q.total, 'El contrato pide el carro a disposición total')}
    <div class="solo-total">${campo('Zonas y municipios del servicio', entrada('zonas', q.zonas), 'Pasa con entidades públicas, de salud y de servicios públicos.')}</div>`,
    v => {
      if (+digitos(v.ultimo) < expedidos) return avisar(`En Flota ya va el FUEC ${expedidos} de este contrato`), false;
      const otro = D.contratos.find(x => x !== k && x.fuec?.numero && digitos(v.numero) && cuatro(x.fuec.numero) === cuatro(v.numero));
      if (otro) return avisar(`Ese número termina igual al de ${otro.nombre}`), false;
      const n = { ...q, total: !!v.total, ultimo: +digitos(v.ultimo), numero: digitos(v.numero) };
      for (const x of ['contratante', 'nit', 'objeto', 'resp', 'respCC', 'respTel', 'respDir', 'zonas']) n[x] = v[x].trim().replace(/\s+/g, ' ');
      k.fuec = n;
      guardarYMostrar();
    });
  d.querySelectorAll('.sugeridos .chip').forEach(b => b.onclick = () => { $('[name=objeto]', d).value = b.dataset.t; });
  const t = $('[name=total]', d), ver = () => $('.solo-total', d).hidden = !t.checked;
  t.onchange = ver; ver();
}

function dlgCarroFuec(c) {
  const q = c.fuec || {};
  dialogo(`FUEC de ${placa(c.placa)}`, `
    <p>Cópielos de la tarjeta de operación y de la licencia de tránsito.</p>
    <div class="dos">
      ${campo('Número de la tarjeta de operación', entrada('tarjeta', q.tarjeta))}
      ${campo('Número interno', entrada('interno', c.interno, 'inputmode="numeric"'))}
      ${campo('Clase', opciones('clase', [['', 'Elija una'], ...CLASES.map(x => [x, x])], claseDe(c)), 'Como sale en la licencia de tránsito.')}
      ${campo('Marca', entrada('marca', c.marca))}
      ${campo('Modelo (año)', entrada('modelo', c.modelo, 'type="number" min="1980" max="2100" inputmode="numeric"'))}
      ${campo('Convenio de colaboración con', entrada('convenio', q.convenio), enConvenio(c) ? 'Nombre de la otra empresa.' : 'Vacío si no hay convenio.')}
    </div>`,
    v => {
      Object.assign(c, { interno: v.interno.trim(), marca: v.marca.trim(), modelo: v.modelo });
      c.fuec = { tarjeta: v.tarjeta.trim(), clase: v.clase, convenio: v.convenio.trim() };
      guardarYMostrar();
    });
}

function dlgConductorFuec(p, nombre = '') {
  const nuevo = !p, c = carro(ui.fuec?.carro);
  p ??= { nombre, rol: 'conductor', telefono: c && mismoNombre(c.conductor, nombre) ? c.telConductor || '' : '', carro: c && mismoNombre(c.conductor, nombre) ? c.id : '' };
  dialogo(nuevo ? 'Añadir conductor' : esc(p.nombre), `
    ${campo('Nombres y apellidos', entrada('nombre', p.nombre, 'required'))}
    <div class="dos">
      ${campo('Cédula', entrada('cedula', p.cedula, 'inputmode="numeric"'))}
      ${campo('Número de la licencia de conducción', entrada('licencia', p.licencia), 'Cópielo de la licencia. Suele ser el mismo de la cédula.')}
      ${campo('La licencia vence el', `<input type="date" name="licenciaVence" value="${p.licenciaVence || ''}">`, 'La fecha del servicio público.')}
    </div>`,
    v => {
      Object.assign(p, { nombre: v.nombre.trim(), cedula: v.cedula.trim(), licencia: v.licencia.trim(), licenciaVence: v.licenciaVence });
      if (nuevo) {
        p = { id: uid(), ...p }; D.personas.push(p);
        if (ui.fuec) { const i = ui.fuec.conductores.indexOf(''); if (i >= 0) ui.fuec.conductores[i] = p.id; }
      }
      guardarYMostrar();
    });
}

// ---------- El documento ----------
// Se dibuja una sola vez (textos, rayas y cuadros en puntos, hoja carta de 612 × 792) y de ahí salen la vista y el PDF.
const HOJA = [612, 792];
const ANCHOS = { // Ancho de cada letra de Helvetica, del espacio a la ~
  n: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number),
  b: '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number),
};
const RAROS = { '°': 400, 'º': 365, 'ª': 370, '–': 556, '·': 278, 'í': 278 };
const limpiar = s => String(s ?? '').normalize('NFC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, '–').replace(/\s+/g, ' ').replace(/[^\x20-\x7e\xa1-\xff–]/g, '?');
const anchoTexto = (s, t, b) => [...s].reduce((n, x) => n + (RAROS[x] ?? ANCHOS[b ? 'b' : 'n'][x.normalize('NFD').charCodeAt(0) - 32] ?? 556), 0) * t / 1000;

function renglones(s, ancho, t, b) {
  const l = [''];
  for (let p of limpiar(s).split(' ')) {
    if (l.at(-1) && anchoTexto(l.at(-1) + ' ' + p, t, b) <= ancho) { l[l.length - 1] += ' ' + p; continue; }
    if (l.at(-1)) l.push('');
    while (p.length > 1 && anchoTexto(p, t, b) > ancho) { // Palabra más larga que la casilla: se parte
      let n = p.length; while (n > 1 && anchoTexto(p.slice(0, n), t, b) > ancho) n--;
      l[l.length - 1] = p.slice(0, n); l.push(''); p = p.slice(n);
    }
    l[l.length - 1] = p;
  }
  return l;
}

function dibujoFuec(f, sello = '', t = 10) {
  const X = 42, W = HOJA[0] - 2 * X, o = [], e = f.empresa, alto = 1.28;
  let y = 34;
  const texto = (s, x, y, t, { b = false, al = 'i', c = 0 } = {}) => { s = limpiar(s); const w = anchoTexto(s, t, b); if (s) o.push({ q: 't', s, x: al === 'c' ? x - w / 2 : al === 'd' ? x - w : x, y, t, b, c, w }); };
  const centro = (s, t, extra = {}) => { y += t * alto; texto(s, HOJA[0] / 2, y, t, { b: true, al: 'c', ...extra }); };
  // Casilla: rótulo chico arriba y el dato debajo
  const fila = (cols, { fondo = false, minimo = 0 } = {}) => {
    const cs = cols.map(([w, rotulo, dato, op = {}]) => ({ w: w * W, op, r: rotulo ? renglones(rotulo, w * W - 8, t - 2.5, true) : [], d: dato === undefined ? [] : renglones(dato, w * W - 8, t, op.b) }));
    const h = Math.max(minimo, ...cs.map(c => 6 + c.r.length * (t - 2.5) * alto + c.d.length * t * alto));
    let x = X;
    for (const c of cs) {
      o.push({ q: 'r', x, y, w: c.w, h, f: fondo || c.op.fondo ? .9 : null });
      let yy = y + 2;
      c.r.forEach(s => { yy += (t - 2.5) * alto; texto(s, c.op.al === 'c' ? x + c.w / 2 : x + 4, yy, t - 2.5, { b: true, al: c.op.al }); });
      c.d.forEach(s => { yy += t * alto; texto(s, c.op.al === 'c' ? x + c.w / 2 : x + 4, yy, t, { b: c.op.b, al: c.op.al }); });
      x += c.w;
    }
    y += h;
  };
  const dato = (rotulo, valor) => {
    const w = anchoTexto(rotulo + ' ', t, true), l = renglones(valor, W - w, t);
    l.forEach((s, i) => { y += t * alto + (i ? 0 : 3); if (!i) texto(rotulo, X, y, t, { b: true }); texto(s, X + w, y, t); });
  };
  const c = { al: 'c' }, cb = { al: 'c', b: true }, fecha = s => s ? s.split('-').reverse() : ['', '', ''];

  if (sello) o.push({ q: 'm', s: sello });
  const logo = (l, der) => { if (!l) return; const z = Math.min(200 / l.w, 46 / l.h), w = l.w * z, h = l.h * z; o.push({ q: 'i', l, x: der ? X + W - w : X, y: y + (46 - h) / 2, w, h }); };
  logo(D.fuecEmpresa.logoMin); logo(D.fuecEmpresa.logo, true);
  y += 52;
  centro('FORMATO ÚNICO DE EXTRACTO DEL CONTRATO DEL SERVICIO', 11);
  centro('PÚBLICO DE TRANSPORTE TERRESTRE AUTOMOTOR ESPECIAL', 11);
  y += 3; centro(`N° ${f.numero || 'sin asignar'}`, 13); y += 5;
  dato('RAZÓN SOCIAL DE LA EMPRESA DE TRANSPORTE ESPECIAL:', e.razon);
  dato('NIT:', e.nit);
  dato('CONTRATO N°:', f.numContrato);
  dato('CONTRATANTE:', f.contratante);
  dato('NIT/CC:', f.nitContratante);
  dato('OBJETO CONTRATO:', f.objeto);
  dato('ORIGEN-DESTINO:', f.recorrido);
  dato('CONVENIO DE COLABORACIÓN:', f.convenio ? `Sí, con ${f.convenio}` : 'No aplica');
  y += 6; centro('VIGENCIA DEL CONTRATO', t); y += 4;
  for (const [r, d] of [['FECHA INICIAL', f.desde], ['FECHA VENCIMIENTO', f.hasta]]) { const [dia, mes, anio] = fecha(d); fila([[.4, '', r, { b: true, fondo: true }], [.2, 'DÍA', dia, c], [.2, 'MES', mes, c], [.2, 'AÑO', anio, c]]); }
  y += 6; centro('CARACTERÍSTICAS DEL VEHÍCULO', t); y += 4;
  fila([[.25, 'PLACA', f.placa, cb], [.25, 'MODELO', f.modelo, c], [.25, 'MARCA', f.marca, c], [.25, 'CLASE', f.clase, c]]);
  fila([[.5, 'NÚMERO INTERNO', f.interno, c], [.5, 'NÚMERO TARJETA DE OPERACIÓN', f.tarjeta, c]]);
  y += 8;
  for (let i = 0; i < 3; i++) {
    const p = f.conductores[i], na = 'No aplica';
    fila([[.23, `DATOS DEL CONDUCTOR ${i + 1}`, undefined, { fondo: true }], [.27, 'NOMBRES Y APELLIDOS', p ? p.nombre : na], [.16, 'NÚMERO CÉDULA', p ? p.cedula : na],
      [.19, 'NÚMERO LICENCIA CONDUCCIÓN', p ? p.licencia : na], [.15, 'VIGENCIA', p ? fecha(p.vence).join('/') : na]]);
  }
  fila([[.23, 'RESPONSABLE DEL CONTRATANTE', undefined, { fondo: true }], [.27, 'NOMBRES Y APELLIDOS', f.resp.nombre], [.16, 'NÚMERO CÉDULA', f.resp.cedula], [.19, 'TELÉFONO', f.resp.telefono], [.15, 'DIRECCIÓN', f.resp.direccion]]);
  const base = y;
  fila([[.48, 'DIRECCIÓN, TELÉFONO Y CORREO ELECTRÓNICO DE LA EMPRESA', [e.direccion, e.telefono, e.correo].filter(Boolean).join(' · ')], [.52, 'FIRMA GERENTE EMPRESA']], { minimo: 92 });
  // La firma la pone el gerente: aquí solo van la raya y su nombre
  const fx = X + W * .48 + 14; o.push({ q: 'l', x: fx, y: base + 70, x2: X + W - 14 }); texto(e.gerente, fx, base + 82, t);
  if (y > HOJA[1] - 24 && t > 6) return dibujoFuec(f, sello, t - .5);
  return o;
}

const selloFuec = f => f.anulado ? 'ANULADO' : f.ejemplo ? 'EJEMPLO SIN VALIDEZ' : f.id ? '' : 'BORRADOR';
const tamSello = s => Math.min(110, 640 / (anchoTexto(s, 1, true)));

function svgFuec(f) {
  const n = x => +x.toFixed(2);
  return `<svg viewBox="0 0 ${HOJA.join(' ')}" role="img" aria-label="FUEC ${esc(f.numero)}" font-family="Helvetica, Arial, 'Liberation Sans', sans-serif"><rect width="612" height="792" fill="#fff"/>${dibujoFuec(f, selloFuec(f)).map(p => ({
    t: () => `<text x="${n(p.x)}" y="${n(p.y)}" font-size="${p.t}"${p.b ? ' font-weight="700"' : ''} textLength="${n(p.w)}" lengthAdjust="spacingAndGlyphs">${esc(p.s)}</text>`,
    r: () => `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" fill="${p.f ? '#e6e6e6' : 'none'}" stroke="#000" stroke-width=".7"/>`,
    l: () => `<path d="M${n(p.x)} ${n(p.y)}H${n(p.x2)}" stroke="#000" stroke-width=".7"/>`,
    i: () => `<image href="${p.l.src}" x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}"/>`,
    m: () => `<text x="306" y="430" text-anchor="middle" font-size="${n(tamSello(p.s))}" font-weight="700" fill="#f3b0b0" transform="rotate(-52 306 400)">${p.s}</text>`,
  }[p.q]())).join('')}</svg>`;
}

// PDF escrito a mano: una hoja, las dos letras Helvetica que trae todo lector y los logos en JPG
function pdfFuec(f) {
  const n = x => +x.toFixed(2), Y = y => n(HOJA[1] - y), bin = [];
  const letra = s => s.replace(/–/g, '\x96').replace(/[\\()]/g, '\\$&');
  const cos = Math.cos(52 * Math.PI / 180), sen = Math.sin(52 * Math.PI / 180), imagenes = [];
  const cuerpo = dibujoFuec(f, selloFuec(f)).map(p => ({
    t: () => `BT 0 g /F${p.b ? 2 : 1} ${p.t} Tf ${n(p.x)} ${Y(p.y)} Td (${letra(p.s)}) Tj ET`,
    r: () => `${p.f ? `.9 g ${n(p.x)} ${Y(p.y + p.h)} ${n(p.w)} ${n(p.h)} re f ` : ''}.7 w ${n(p.x)} ${Y(p.y + p.h)} ${n(p.w)} ${n(p.h)} re S`,
    l: () => `.7 w ${n(p.x)} ${Y(p.y)} m ${n(p.x2)} ${Y(p.y)} l S`,
    i: () => { imagenes.push(p.l); return `q ${n(p.w)} 0 0 ${n(p.h)} ${n(p.x)} ${Y(p.y + p.h)} cm /I${imagenes.length} Do Q`; },
    m: () => { const t = tamSello(p.s), w = anchoTexto(p.s, t, true) / 2; return `BT .95 .69 .69 rg /F2 ${n(t)} Tf ${n(cos)} ${n(sen)} ${n(-sen)} ${n(cos)} ${n(306 - w * cos + 30 * sen)} ${n(392 - w * sen - 30 * cos)} Tm (${p.s}) Tj ET`; },
  }[p.q]())).join('\n');
  const obj = [
    '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${HOJA.join(' ')}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>/XObject<<${imagenes.map((_, i) => `/I${i + 1} ${8 + i} 0 R`).join('')}>>>>>>`,
    `<</Length ${cuerpo.length}>>stream\n${cuerpo}\nendstream`,
    ...['Helvetica', 'Helvetica-Bold'].map(x => `<</Type/Font/Subtype/Type1/BaseFont/${x}/Encoding/WinAnsiEncoding>>`),
    `<</Title(FUEC ${f.numero})>>`,
    ...imagenes.map(l => { const d = atob(l.src.split(',')[1]); return `<</Type/XObject/Subtype/Image/Width ${l.w}/Height ${l.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${d.length}>>stream\n${d}\nendstream`; }),
  ];
  let s = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  obj.forEach((o, i) => { bin.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = s.length;
  s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${bin.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R/Info 7 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(s, x => x.charCodeAt(0));
}

const archivoFuec = f => new File([pdfFuec(f)], `FUEC-${f.placa.replace(/\W/g, '')}-${f.numero}.pdf`, { type: 'application/pdf' });

// ---------- Avisos: carros que se quedan sin FUEC mientras el contrato sigue ----------
const avisosSinFuec = avisosExtra;
avisosExtra = () => [...avisosSinFuec(), ...D.fuecs.filter(f => {
  const k = contrato(f.contrato), c = carro(f.carro);
  return !f.anulado && k && c && !c.retirado && enCurso(k) && k.carros.includes(c.id) && diasHasta(f.hasta) <= 3 && (!k.hasta || k.hasta > f.hasta)
    && !fuecsDe(k, c).some(o => !o.anulado && o.hasta > f.hasta);
}).map(f => ({ nivel: f.hasta < hoy() ? 'mal' : 'pronto', c: carro(f.carro), titulo: `FUEC de ${f.nombreContrato}`, texto: estadoFuec(f).t, ir: `#/fuec/${f.id}` }))];

// ---------- Botones ----------
Object.assign(ACC, {
  fuecTodos: ({ v }) => { ui.fuecTodos = !!v; render(); },
  fuecEmpresa: dlgEmpresaFuec,
  fuecContrato: ({ id }) => dlgContratoFuec(contrato(id)),
  fuecCarro: ({ id }) => dlgCarroFuec(carro(id)),
  fuecConductor: ({ id, nombre }) => dlgConductorFuec(persona(id), nombre),
  nuevoFuec: ({ contrato: k, carro: c }) => {
    ui.fuec = null;
    const b = borrador(), en = c && D.contratos.filter(k => enCurso(k) && k.carros.includes(c));
    if (!k && en?.length === 1) k = en[0].id;
    if (k) llenarContrato(b, k);
    if (c && k) llenarCarro(b, c);
    location.hash = '#/fuecs/nuevo'; render(); window.scrollTo(0, 0);
  },
  fuecOtro: () => { borrador().conductores.push(''); render(); },
  fuecQuitar: ({ i }) => { borrador().conductores.splice(+i, 1); render(); },
  expedirFuec: () => {
    const b = borrador(), l = revisarFuec(b), mal = l.filter(x => x.k === 'mal');
    const f = datosFuec(b), listo = !mal.length, ojo = l.filter(x => x.k === 'pronto');
    dialogo(listo ? 'Así queda' : 'Así va', `
      ${listo ? '' : `<div class="cartel"><p>Todavía no se puede expedir. ${mal.length === 1 ? 'Falta una cosa' : `Faltan ${mal.length} cosas`}:</p><ul>${mal.map(x => `<li>${x.t}</li>`).join('')}</ul></div>`}
      ${listo && ojo.length ? `<div class="cartel ojo"><p>Mire esto antes:</p><ul>${ojo.map(x => `<li>${x.t}</li>`).join('')}</ul></div>` : ''}
      <div class="hoja">${svgFuec(f)}</div>
      ${listo ? '<p class="ayuda">Al expedirlo queda con su número y ya no se puede cambiar.</p>' : ''}`,
      listo ? () => {
        const n = { id: uid(), creado: hoy(), anulado: null, ...datosFuec(borrador()) };
        if (D.fuecs.some(x => x.numero === n.numero)) return avisar('Ese número ya se usó. Revise el número del contrato'), false;
        D.fuecs.push(n); ui.fuec = null;
        location.hash = `#/fuec/${n.id}`;
        guardarYMostrar('FUEC expedido');
      } : null, { guardar: 'Expedir' });
  },
  compartirFuec: async ({ id }) => {
    const f = fuec(id), a = archivoFuec(f);
    if (navigator.canShare?.({ files: [a] })) {
      try { return await navigator.share({ files: [a], title: `FUEC ${f.placa}` }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    descargar(a, a.name, a.type); avisar('✓ PDF descargado');
  },
  imprimirFuec: ({ id }) => {
    document.querySelector('#impresion')?.remove();
    const hoja = `<div>${svgFuec(fuec(id))}</div>`;
    document.body.insertAdjacentHTML('beforeend', `<div id="impresion"><style>@page { size: letter; margin: 0; } @media print { body > :not(#impresion) { display: none !important; } }</style>${hoja}${hoja}</div>`);
    window.addEventListener('afterprint', () => document.querySelector('#impresion')?.remove(), { once: true });
    window.print();
  },
  repetirFuec: ({ id }) => {
    const f = fuec(id), k = contrato(f.contrato);
    ACC.nuevoFuec({ contrato: k && vigente(k) ? k.id : '', carro: k && vigente(k) && !carro(f.carro)?.retirado ? f.carro : '' });
    if (!k || !vigente(k)) return avisar('Ese contrato ya terminó: elija otro');
    const ps = f.conductores.map(p => conductores().find(x => x.cedula === p.cedula)?.id).filter(Boolean);
    Object.assign(borrador(), { origen: f.origen, destino: f.destino, regreso: f.regreso, ...(ps.length ? { conductores: ps } : {}) });
    render();
  },
  anularFuec: ({ id }) => dialogo('Anular este FUEC', `<p>Queda en la lista como anulado y su número no se vuelve a usar.</p>
    ${campo('¿Por qué?', entrada('motivo', '', 'required placeholder="Ej: se cambió el carro"'))}`,
    v => { fuec(id).anulado = { fecha: hoy(), motivo: v.motivo.trim() }; guardarYMostrar('FUEC anulado'); }, { guardar: 'Anular', peligro: true }),
});

// Lo que se escribe solo refresca la revisión, para no perder el cursor; lo que se elige vuelve a pintar la pantalla
document.addEventListener('input', e => {
  const t = e.target, q = t.dataset.fuec, b = borrador;
  if (!q || t.tagName === 'SELECT') return;
  b()[q] = t.type === 'checkbox' ? t.checked : t.value;
  $('#fuec-revision').innerHTML = revisionFuec(b());
});
document.addEventListener('change', e => {
  const t = e.target, q = t.dataset.fuec, b = q && borrador();
  if (!q || t.tagName !== 'SELECT') return;
  if (q === 'contrato') llenarContrato(b, t.value);
  else if (q === 'carro') llenarCarro(b, t.value);
  else if (q === 'conductor') b.conductores[+t.dataset.i] = t.value;
  else if (q === 'recorrido' && t.value) usarRecorrido(b, recorrido(t.value));
  render();
});

// ---------- Datos de ejemplo (inventados: todo FUEC que los use sale marcado) ----------
function cargarEjemploFuec() {
  if (!D.fuecEmpresa.razon) D.fuecEmpresa = { razon: 'Transportes de Ejemplo S.A.S.', nit: '900.000.000-0', direccion: 'Calle 1 # 2-3, Bogotá', telefono: '601 000 0000', correo: 'ejemplo@example.com',
    gerente: 'Nombre del Gerente', territorial: '425', resolucion: '0', anio: '2000', ejemplo: true };
  D.contratos.slice(-4).forEach((k, i) => { k.ejemplo = true; k.fuec = { numero: String(i + 1), ultimo: 0, contratante: k.tipo === 'Viaje' ? 'Cliente de Ejemplo' : k.nombre, nit: '800.000.000-0', objeto: OBJETOS[k.tipo] || OBJETOS[''],
    resp: 'Ana Ejemplo', respCC: '10.000.000', respTel: '300 000 0000', respDir: 'Carrera 4 # 5-6, Bogotá' }; });
  D.carros.slice(-6).forEach((c, i) => { c.ejemplo = true; c.fuec = { tarjeta: `00000${i + 1}`, clase: c.tipo === 'Van' ? 'Microbús' : c.tipo, convenio: enConvenio(c) ? 'Otra Empresa de Ejemplo S.A.S.' : '' }; });
  D.personas.filter(p => p.rol === 'conductor').slice(-2).forEach((p, i) => Object.assign(p, { ejemplo: true, cedula: `20.000.00${i + 1}`, licencia: `2000000${i + 1}`, licenciaVence: sumarDias(hoy(), 400 + i) }));
}
const ejemploSinFuec = ACC.ejemplo;
ACC.ejemplo = async (...a) => { const p = ejemploSinFuec(...a); cargarEjemploFuec(); guardar(); render(); await p; };
