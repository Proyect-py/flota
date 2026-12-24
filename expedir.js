'use strict';
// Expedir el FUEC (Formato Único de Extracto del Contrato) desde Flota.
// Norma: Resolución 6652 de 2019 del Ministerio de Transporte (contenido art. 3, número art. 4, firma arts. 7 y 8, ficha técnica).
// Va impreso y firmado por el gerente de la empresa habilitada, y no puede durar más que el contrato.
// El código QR sirve para comprobar el FUEC en la página pública del servidor (/comprobar). No es una firma.
// Flota nunca firma sola. El gerente firma a mano, o desde su cuenta con su clave (firma electrónica, servidor/firma.mjs),
// o sube el PDF que firmó con su certificado (firma digital).
// Cuando el Ministerio ponga a funcionar el FUEC electrónico del RUNT, desde aquí ya no se podrán expedir.

Object.assign(ui, { fuec: null, hojaGrande: false });

// Código de la Dirección Territorial que habilitó a la empresa (art. 4, literal a)
const TERRITORIALES = [['305', 'Antioquia-Chocó'], ['208', 'Atlántico'], ['213', 'Bolívar-San Andrés y Providencia'], ['415', 'Boyacá-Casanare'], ['317', 'Caldas'],
  ['319', 'Cauca'], ['220', 'Cesar'], ['223', 'Córdoba-Sucre'], ['425', 'Cundinamarca'], ['241', 'Guajira'], ['441', 'Huila-Caquetá'], ['247', 'Magdalena'],
  ['550', 'Meta-Vaupés-Vichada'], ['352', 'Nariño-Putumayo'], ['454', 'Norte de Santander-Arauca'], ['363', 'Quindío'], ['366', 'Risaralda'], ['468', 'Santander'],
  ['473', 'Tolima'], ['376', 'Valle del Cauca']];
const CLASES = ['Automóvil', 'Bus', 'Buseta', 'Camioneta', 'Campero', 'Microbús'];
const OBJETOS = { Colegio: 'Transporte de estudiantes', Empresa: 'Transporte de empleados', Turismo: 'Transporte de turistas', Salud: 'Transporte de usuarios del servicio de salud', '': 'Transporte de un grupo específico de usuarios' };
const tipoDeObjeto = o => Object.keys(OBJETOS).find(k => k && OBJETOS[k] === o && D.tiposContrato.includes(k)) || (D.tiposContrato.includes('Otro') ? 'Otro' : D.tiposContrato[0]);
// Papeles sin los que el carro no puede prestar el servicio
const EXIGIDOS = [['el SOAT', /soat/i], ['la revisión técnico-mecánica', /t[eé]cnico|tecnomec/i], ['la revisión preventiva', /preventiv/i], ['la tarjeta de operación', /tarjeta de operaci/i],
  ['la póliza contractual', /^(?!.*extra).*contractual/i], ['la póliza extracontractual', /extra\s*contractual/i]];

const { digitos, cuatro } = NumeroFuec;
const conductores = () => D.personas.filter(p => p.rol === 'conductor').sort((a, b) => a.nombre.localeCompare(b.nombre));
const claseDe = c => c.fuec?.clase || (CLASES.includes(c.tipo) ? c.tipo : '');
const enConvenio = c => /convenio/i.test(c.vinculacion || '');
const docTarjeta = c => c.docs.find(d => /tarjeta de operaci/i.test(d.nombre));
const tarjetaDe = c => docTarjeta(c)?.numero || c.fuec?.tarjeta || '';
// En las licencias de ahora el número es el mismo de la cédula. Se usa mientras alguien la revisa y la guarda aparte
const cedulaDe = p => p.cedula || (/^[\d. ]{6,13}$/.test(p.documento || '') ? p.documento : '');
const fuecsDe = (k, c) => fuecsVivos().filter(f => f.contrato === k.id && (!c || f.carro === c.id));
const prefijoDe = (k, anio = hoy().slice(0, 4)) => NumeroFuec.prefijo(D.fuecEmpresa, k.fuec?.numero, anio);
const siguienteFuec = k => NumeroFuec.siguiente(prefijoDe(k), k.id, k.fuec?.ultimo, [...D.fuecs, ...(D.fuecsViejos || [])]);
const verNumero = n => [n.slice(0, 3), n.slice(3, 7), n.slice(7, 9), n.slice(9, 13), n.slice(13, 17), n.slice(17)].join(' ');

// Sin servidor el número sale de este aparato. Con cuentas, nube.js lo cambia por el del servidor, que nunca lo repite
let gerenteFlota = null, firmarElectronica = null; // los pone nube.js: { hay, soy } y la ventana para firmar
let pedirNumeroFuec = async f => {
  const k = contrato(f.contrato), n = siguienteFuec(k), numero = NumeroFuec.armar(prefijoDe(k), n);
  if (D.fuecs.some(x => digitos(x.numero) === numero)) throw new Error('Ese número ya se usó. Revise el número del contrato');
  return { f: { ...f, numero, hecho: { ...f.hecho, n } } };
};

// ---------- Qué falta ----------
const faltan = (o, campos) => campos.filter(([k]) => !String(o?.[k] ?? '').trim()).map(([, t]) => t);
const faltaEmpresa = e => faltan(e, [['razon', 'razón social'], ['nit', 'NIT'], ['direccion', 'dirección'], ['telefono', 'teléfono'], ['correo', 'correo'], ['gerente', 'nombre del gerente'],
  ['territorial', 'Dirección Territorial'], ['resolucion', 'resolución de habilitación'], ['anio', 'año de habilitación']]);
const faltaContrato = k => faltan(k.fuec, [['numero', 'número'], ['contratante', 'contratante'], ['nit', 'NIT o cédula del contratante'], ['objeto', 'objeto'],
  ['resp', 'nombre del responsable'], ['respCC', 'cédula del responsable'], ['respTel', 'teléfono del responsable'], ['respDir', 'dirección del responsable']])
  .concat(k.fuec?.total && !k.fuec.zonas ? ['zonas y municipios del servicio'] : []);
const faltaCarro = c => [...faltan(c, [['placa', 'placa'], ['modelo', 'modelo'], ['marca', 'marca'], ['interno', 'número interno']]),
  ...(claseDe(c) ? [] : ['clase']), ...(tarjetaDe(c) ? [] : ['número de la tarjeta de operación']), ...(enConvenio(c) && !c.fuec?.convenio ? ['empresa con la que hay convenio'] : [])];
const faltaConductor = p => [...(cedulaDe(p) ? [] : ['cédula']), ...faltan(p, [['documento', 'número de la licencia'], ['licVence', 'vencimiento de la licencia']])];
const faltaDeEmpresa = () => {
  const e = D.fuecEmpresa || {}, faltan = faltaEmpresa(e);
  if (!faltan.length && !e.ejemplo) return '';
  return `<div class="cartel"><p>${e.ejemplo ? 'La empresa que está puesta es inventada: los FUEC salen marcados como EJEMPLO.' : faltan.length > 5 ? 'Para sacar los FUEC aquí, ponga una sola vez los datos de la empresa.' : `A la empresa le falta: ${faltan.join(', ')}.`}</p>
    ${puede('configurar') ? '<button class="btn" data-acc="fuecEmpresa">Poner los datos de la empresa</button>' : '<p>Pídale al gerente que los ponga.</p>'}</div>`;
};

// Lo que impide expedir (nivel "mal") y lo que solo conviene mirar (nivel "pronto")
function revisarFuec(b) {
  const l = [], e = D.fuecEmpresa, k = contrato(b.contrato), c = carro(b.carro), ps = b.conductores.map(persona).filter(Boolean);
  const mal = (t, acc, d = '', boton = 'Completar') => l.push({ k: 'mal', t, acc, d, boton }), ojo = (t, acc, d = '', boton = 'Completar') => l.push({ k: 'pronto', t, acc, d, boton });
  const pedir = (de, xs, acc, d) => xs.length && mal(`Falta ${de}: ${xs.join(', ')}`, acc, d);
  pedir('de la empresa', faltaEmpresa(e), 'fuecEmpresa');
  if (!c) mal('Falta elegir el carro');
  else {
    pedir('del carro', faltaCarro(c), 'fuecCarro', `data-id="${c.id}"`);
    if (k && !k.carros.includes(c.id)) ojo('Ese carro no está en la lista de carros del contrato', 'fuecSumarCarro', `data-id="${k.id}" data-carro="${c.id}"`, 'Añadirlo');
    for (const [nombre, re] of EXIGIDOS) {
      const d = c.docs.find(d => re.test(d.nombre)), en = d && `data-id="${c.id}" data-d="${d.id}"`;
      if (!d) { ojo(`En ${esc(c.placa)} no está anotada ${nombre}`.replace('anotada el', 'anotado el'), 'doc', `data-id="${c.id}"`, 'Añadir'); continue; }
      if (d.noVence && !d.falta) continue;
      const corto = esc(d.nombre);
      if (d.falta) mal(`${corto}: está como pendiente`, 'doc', en, 'Cambiar');
      else if (!d.vence) mal(`${corto}: falta la fecha en que vence${/t[eé]cnico/i.test(corto) ? '. Si el carro es nuevo y todavía no le toca, marque que no vence' : ''}`, 'doc', en, 'Poner fecha');
      else if (d.vence < hoy()) mal(`${corto}: se venció el ${fmtFecha(d.vence)}`, 'doc', en, 'Ya se renovó');
      else if (b.hasta && d.vence < b.hasta) ojo(`${corto}: vence el ${fmtFecha(d.vence)}, antes que este FUEC`, 'doc', en, 'Cambiar');
    }
  }
  if (!k) mal('Falta elegir el contrato');
  else {
    pedir('del contrato', faltaContrato(k), 'fuecContrato', `data-id="${k.id}"`);
    if (!vigente(k)) mal('Ese contrato ya terminó: con él no se puede sacar', 'fuecContrato', `data-id="${k.id}"`, 'Ver fechas');
  }
  if (!ps.length) mal('Falta elegir el conductor');
  for (const p of ps) {
    const en = `data-id="${p.id}"`;
    pedir(`de ${esc(p.nombre)}`, faltaConductor(p), 'fuecConductor', en);
    if (!p.cedula && cedulaDe(p) && p.documento) ojo(`La cédula de ${esc(p.nombre)} sale con el número de su licencia: ${esc(p.documento)}`, 'fuecConductor', en, 'Revisar');
    if (p.licVence && p.licVence < hoy()) mal(`La licencia de ${esc(p.nombre)} se venció el ${fmtFecha(p.licVence)}`, 'fuecConductor', en, 'Ya se renovó');
    else if (p.licVence && b.hasta && p.licVence < b.hasta) ojo(`La licencia de ${esc(p.nombre)} vence el ${fmtFecha(p.licVence)}, antes que este FUEC`, 'fuecConductor', en, 'Cambiar');
  }
  if (!b.origen.trim() || !b.destino.trim()) mal('Falta escribir de dónde sale y a dónde va');
  if (!b.desde || !b.hasta) mal('Faltan las fechas');
  else if (b.hasta < b.desde) mal('La fecha final está antes de la inicial');
  else if (b.hasta < hoy()) mal('La fecha final ya pasó');
  else if (k && (k.desde && b.desde < k.desde || k.hasta && b.hasta > k.hasta)) mal(`Las fechas se salen del contrato (${rangoTexto(k).toLowerCase()})`, 'fuecContrato', `data-id="${k.id}"`, 'Ver contrato');
  if (k && c && b.desde && b.hasta) {
    const otro = fuecsDe(k, c).find(f => finFuec(f) >= hoy() && f.desde <= b.hasta && f.hasta >= b.desde);
    if (otro) ojo(`${esc(c.placa)} ya tiene un FUEC de este contrato que sirve hasta el ${fmtFecha(finFuec(otro))}`);
  }
  if (!faltaEmpresa(e).length) {
    const sin = [!e.logoMin && 'el logo del Ministerio de Transporte', !e.logo && 'el logo de la empresa'].filter(Boolean);
    if (sin.length) mal(`El formato lleva arriba ${sin.join(' y ')}, y falta${sin.length > 1 ? 'n' : ''}`, 'fuecEmpresa', '', 'Subir');
  }
  return l.sort((x, y) => (x.k === 'pronto') - (y.k === 'pronto'));
}

// ---------- Borrador: al elegir el carro, lo demás se llena solo ----------
const borrador = () => ui.fuec ??= { id: uid(), carro: '', contrato: '', conductores: [''], origen: '', destino: '', regreso: true, desde: '', hasta: '' };

function llenarCarro(b, id, deContrato = '') {
  const c = carro(id), ks = c ? contratosFuec(c) : [], xs = c ? conductoresDe(c).filter(x => x.p) : [];
  Object.assign(b, { carro: c ? id : '', conductores: [(xs.find(x => x.activo) || (xs.length === 1 ? xs[0] : null))?.p.id || ''] });
  llenarContrato(b, deContrato || (ks.length === 1 ? ks[0].id : ks.some(k => k.id === b.contrato) ? b.contrato : ''));
}

function llenarContrato(b, id) {
  const k = contrato(id), c = carro(b.carro);
  Object.assign(b, { contrato: k ? id : '', origen: '', destino: '', regreso: true, desde: '', hasta: '' });
  if (!k) return;
  // Empieza hoy, o al otro día del que todavía sirve
  const fin = c && fuecsDe(k, c).map(finFuec).filter(x => x >= hoy()).sort().at(-1), sigue = fin && (!k.hasta || fin < k.hasta) ? sumarDias(fin, 1) : hoy();
  b.desde = k.desde > sigue ? k.desde : sigue; b.hasta = k.hasta || '';
  // El recorrido de la última vez en ese contrato; si no, las puntas del recorrido guardado
  const de = D.fuecs.filter(f => f.hecho && f.contrato === k.id).reverse(), f = de.find(f => f.carro === b.carro) || de[0];
  const rs = D.recorridos.filter(r => r.contrato === k.id && r.paradas.length > 1), r = rs.find(r => r.carro === b.carro) || (rs.length === 1 ? rs[0] : null);
  if (f) Object.assign(b, { origen: f.hecho.origen, destino: f.hecho.destino, regreso: f.hecho.regreso });
  else if (r) usarRecorrido(b, r);
  const p = r?.conductor && r.carro === b.carro && conductorLlamado(r.conductor);
  if (p && !b.conductores[0]) b.conductores = [p.id];
}
const usarRecorrido = (b, r) => Object.assign(b, { origen: r.paradas[0].nombre, destino: r.paradas.at(-1).nombre });

// Todo lo que se imprime queda copiado en `hecho`: si mañana cambia el conductor o el contrato, el FUEC ya expedido no cambia
function datosFuec(b) {
  const e = D.fuecEmpresa || {}, k = contrato(b.contrato), c = carro(b.carro), q = k?.fuec || {}, ps = b.conductores.map(persona).filter(Boolean);
  const origen = b.origen.trim().replace(/\s+/g, ' '), destino = b.destino.trim().replace(/\s+/g, ' ');
  return {
    id: b.id, creado: hoy(), carro: b.carro, contrato: b.contrato, desde: b.desde, hasta: b.hasta, conductor: ps.map(p => p.nombre).join(', '), nota: '', archivo: '', tipo: 'pdf',
    avisa: D.avisosPapel.FUEC ?? '', numero: k && q.numero && !faltaEmpresa(e).length ? NumeroFuec.armar(prefijoDe(k), siguienteFuec(k)) : '',
    hecho: {
      ejemplo: !!(e.ejemplo || k?.ejemplo || c?.ejemplo || ps.some(p => p.ejemplo)), logo: e.logo || null, logoMin: e.logoMin || null,
      empresa: { razon: e.razon, nit: e.nit, direccion: e.direccion, telefono: e.telefono, correo: e.correo, gerente: e.gerente },
      nombreContrato: k?.nombre || '', numContrato: q.numero || '', contratante: q.contratante || '', nitContratante: q.nit || '',
      objeto: (q.objeto || '') + (q.total ? ` · Disposición total del vehículo en: ${q.zonas || ''}` : ''),
      origen, destino, regreso: !!b.regreso, recorrido: origen || destino ? `${origen} – ${destino}${b.regreso ? ' (ida y regreso)' : ''}` : '',
      convenio: c?.fuec?.convenio || '', placa: c?.placa || '', modelo: c?.modelo || '', marca: c?.marca || '', clase: c ? claseDe(c) : '', interno: c?.interno || '', tarjeta: c ? tarjetaDe(c) : '',
      conductores: ps.map(p => ({ nombre: p.nombre, cedula: cedulaDe(p), licencia: p.documento || '', vence: p.licVence || '' })),
      resp: { nombre: q.resp || '', cedula: q.respCC || '', telefono: q.respTel || '', direccion: q.respDir || '' },
    },
  };
}

// ---------- Pantallas ----------
function vNuevoFuec() {
  const b = borrador(), c = carro(b.carro), k = contrato(b.contrato), suyos = c ? conductoresDe(c).filter(x => x.p).map(x => x.p) : [];
  const op = (id, t, v) => `<option value="${esc(id)}"${id === v ? ' selected' : ''}>${esc(t)}</option>`, grupoOp = (t, xs) => xs.length ? `<optgroup label="${t}">${xs.join('')}</optgroup>` : '';
  const ks = D.contratos.filter(x => vigente(x) || x === k).sort((x, y) => x.nombre.localeCompare(y.nombre)), de = c ? ks.filter(x => x.carros.includes(c.id)) : [];
  const rs = D.recorridos.filter(r => r.contrato === b.contrato && r.paradas.length > 1), libre = c?.conductor && !conductorLlamado(c.conductor) ? c.conductor : '';
  const paso = (n, t, listo, cuerpo) => `<section class="tarjeta paso${listo ? ' listo' : ''}"><h2><span class="num-paso">${listo ? '✓' : n}</span>${t}</h2>${cuerpo}</section>`;
  const opK = k => op(k.id, k.nombre + (k.fuec?.numero ? ` · Nº ${k.fuec.numero}` : ''), b.contrato), elegidos = b.conductores.filter(Boolean);
  const otros = conductores().filter(p => !suyos.includes(p)), opP = id => p => p.id === id || !b.conductores.includes(p.id) ? op(p.id, p.nombre, id) : '';
  return `<a class="volver" href="#/fuecs">${icono('atras')} Todos los FUEC</a>
  <h1>Sacar un FUEC</h1>
  ${faltaDeEmpresa()}
  <div class="pasos">
  ${paso(1, 'Carro', !!c && !faltaCarro(c).length, `<select data-fuec="carro" aria-label="Carro">${op('', 'Elija el carro', b.carro)}${activos().map(c => op(c.id, [c.placa, c.interno && `Nº ${c.interno}`, c.conductor || c.tipo].filter(Boolean).join(' · '), b.carro)).join('')}</select>
    ${c ? `<div class="botonera sin-margen"><button class="btn sec chico" data-acc="fuecCarro" data-id="${c.id}">Datos del carro</button></div>` : ''}`)}
  ${c ? paso(2, 'Contrato', !!k && !faltaContrato(k).length && vigente(k), `${ks.length ? `<select data-fuec="contrato" aria-label="Contrato">${op('', 'Elija el contrato', b.contrato)}${de.length ? grupoOp('De este carro', de.map(opK)) + grupoOp('Otros contratos', ks.filter(x => !de.includes(x)).map(opK)) : ks.map(opK).join('')}</select>` : '<p class="ayuda">Todavía no hay contratos. Cree el primero: sirve para todos sus FUEC.</p>'}
      <div class="botonera sin-margen">${k ? `<button class="btn sec chico" data-acc="fuecContrato" data-id="${k.id}">Datos del contrato</button>` : ''}
      <button class="btn ${k ? 'sec ' : ''}chico" data-acc="fuecContrato">${icono('mas')} Crear contrato</button></div>`)
    + paso(3, 'Conductor', elegidos.length > 0 && elegidos.every(id => persona(id) && !faltaConductor(persona(id)).length), `${b.conductores.map((id, i) => `<div class="con-quitar"><select data-fuec="conductor" data-i="${i}" aria-label="Conductor ${i + 1}">${op('', i ? `Conductor ${i + 1}` : 'Elija el conductor', id)}
        ${grupoOp('De este carro', suyos.map(opP(id)))}${grupoOp('Otros conductores', otros.map(opP(id)))}</select>
        ${i ? `<button class="btn peligro-sec chico" data-acc="fuecQuitar" data-i="${i}" aria-label="Quitar conductor ${i + 1}">✕</button>` : ''}</div>`).join('')}
      <div class="botonera sin-margen">${elegidos.map(persona).map(p => p ? `<button class="btn sec chico" data-acc="fuecConductor" data-id="${p.id}">Datos de ${esc(p.nombre.split(' ')[0])}</button>` : '').join('')}
      ${b.conductores.length < 3 && b.conductores.every(Boolean) ? '<button class="btn sec chico" data-acc="fuecOtro">Otro conductor</button>' : ''}
      <button class="btn sec chico" data-acc="fuecConductor" data-nombre="${esc(libre)}">${icono('mas')} ${libre ? `Crear a ${esc(libre)}` : 'Crear conductor'}</button></div>`) : ''}
  ${c && k ? paso(4, 'Recorrido', !!(b.origen.trim() && b.destino.trim()), `${rs.length ? campo('Usar un recorrido guardado', `<select data-fuec="recorrido">${op('', 'Elegir…', '')}${rs.map(r => op(r.id, r.nombre, '')).join('')}</select>`) : ''}
      <div class="dos">${campo('Sale de', `<input data-fuec="origen" value="${esc(b.origen)}" placeholder="Ej: Bogotá, Colegio San José">`)}
      ${campo('Va a', `<input data-fuec="destino" value="${esc(b.destino)}" placeholder="Ej: Melgar, Tolima">`)}</div>
      <label class="casilla"><input type="checkbox" data-fuec="regreso"${b.regreso ? ' checked' : ''}><span>Ida y regreso</span></label>`)
    + paso(5, 'Fechas', !!(b.desde && b.hasta && b.desde <= b.hasta), `<div class="dos">${campo('Desde', `<input type="date" data-fuec="desde" value="${b.desde}">`)}${campo('Hasta', `<input type="date" data-fuec="hasta" value="${b.hasta}">`)}</div>
      <div class="chips sugeridos"><button type="button" class="chip" data-acc="fuecDias" data-h="dia">Solo ese día</button><button type="button" class="chip" data-acc="fuecDias" data-h="mes">Un mes</button>${k.hasta ? '<button type="button" class="chip" data-acc="fuecDias" data-h="contrato">Hasta el fin del contrato</button>' : ''}</div>
      <p class="ayuda">${k.hasta ? `Puede durar hasta el ${fmtFecha(k.hasta, true)}, cuando termina el contrato.` : 'Este contrato no tiene fecha de fin en Flota: el FUEC no puede durar más que él.'}</p>`) : ''}
  </div>
  ${c && k ? `<div id="fuec-revision">${revisionFuec(b)}</div>
  <button class="btn grande" data-acc="expedirFuec">Ver cómo queda</button>` : ''}`;
}

function revisionFuec(b) {
  const l = revisarFuec(b), puedeE = puede('configurar');
  return `<h2 class="grupo">Revisión</h2>${l.length ? `<div class="filas">${l.map(x => `<div class="fila ${x.k}"><div class="texto"><b>${x.t}</b>
      ${x.acc === 'fuecEmpresa' && !puedeE ? '<span>Pídale al gerente que lo ponga.</span>' : ''}</div>
      ${x.acc && (x.acc !== 'fuecEmpresa' || puedeE) ? `<button class="btn sec chico" data-acc="${x.acc}" ${x.d}>${x.boton}</button>` : ''}</div>`).join('')}</div>`
    : '<div class="filas"><div class="fila ok"><div class="texto"><b>Todo está completo y los papeles están al día</b></div></div></div>'}`;
}

const verificar = f => f.hecho.codigo && f.hecho.sitio ? `${f.hecho.sitio}/comprobar?c=${f.hecho.codigo}` : '';
const hojaFuec = f => `<div class="hoja-fuec${ui.hojaGrande ? ' grande' : ''}" data-hoja="${f.id}">${svgFuec(f)}</div>
  <button class="btn sec chico" data-acc="acercarHoja">${ui.hojaGrande ? 'Ver la hoja completa' : 'Acercar'}</button>`;
// Los logos están guardados aparte: cuando llegan se vuelve a dibujar la hoja
const pintarHoja = f => logosDe(f).then(faltaba => { if (faltaba) document.querySelectorAll(`[data-hoja="${f.id}"]`).forEach(h => { h.innerHTML = svgFuec(f); }); }).catch(() => { });

// Un FUEC expedido en Flota
function vFuecHecho(f) {
  const s = estadoFuec(f), c = carro(f.carro), k = contrato(f.contrato), u = c && !c.retirado && !f.anulado && unidades(c).find(u => u.f === f && u.avisar);
  despues.push(() => { pintarHoja(f); if (!f.archivo) guardarPdf(f).then(guardar).catch(() => { }); }); // si se cayó la señal al expedir o al firmar, el PDF se hace ahora
  return `<a class="volver" href="#/fuecs">${icono('atras')} Todos los FUEC</a>
  <div class="cabecera-carro">${placa(f.hecho.placa, true)}<div><h1>${esc(k?.nombre || f.hecho.nombreContrato)}</h1><p><span class="badge ${s.k}">${s.t}</span></p></div></div>
  ${f.anulado ? `<div class="aviso-retirado">Anulado el ${fmtFecha(f.anulado.fecha)}: ${esc(f.anulado.motivo)}</div>` : ''}
  ${u ? `<div class="cartel ojo"><p>Toca sacar otro.</p><div class="botonera sin-margen"><button class="btn" data-acc="repetirFuec" data-id="${f.id}">Sacar otro</button>
    <button class="btn sec" data-acc="cerrarFuec" data-id="${f.id}">Ya no necesita otro</button></div></div>` : f.cerrado ? `<div class="botonera"><button class="btn sec" data-acc="cerrarFuec" data-id="${f.id}">Volver a avisar</button></div>` : ''}
  ${f.anulado ? '' : `${firmaFuec(f)}
  <div class="botones-grandes"><button class="btn grande" data-acc="imprimirFuec" data-id="${f.id}">Imprimir original y copia</button>
    <button class="btn grande sec" data-acc="mandarFuec" data-id="${f.id}">${f.firmado ? 'Mandar el firmado' : 'Mandar el PDF'}</button></div>
  <p class="ayuda">Son dos hojas por juego: el FUEC y cómo se arma su número. Se pueden imprimir por las dos caras.</p>`}
  ${hojaFuec(f)}
  <dl class="datos"><div><dt>Número</dt><dd>${verNumero(f.numero)}</dd></div><div><dt>Expedido el</dt><dd>${fmtFecha(f.creado, true)}</dd></div>${f.hecho.codigo ? `<div><dt>Código para comprobarlo</dt><dd>${esc(f.hecho.codigo)}</dd></div>` : ''}</dl>
  ${verificar(f) ? `<p><a href="${esc(verificar(f))}" target="_blank" rel="noopener">Ver lo que sale al escanear el código QR</a></p>` : ''}
  <details class="hechos"><summary>Hoja 2: cómo se arma el número</summary><div class="hoja-fuec">${svgInstructivo(f)}</div></details>
  <div class="botonera"><button class="btn sec" data-acc="repetirFuec" data-id="${f.id}">Hacer otro igual</button>
    ${f.anulado ? '' : `<button class="btn peligro-sec" data-acc="anularFuec" data-id="${f.id}">Anular</button>`}</div>
  <p class="ayuda">Un FUEC no se puede corregir ni tachar. Si cambia el carro, el conductor o las fechas, haga otro.</p>`;
}

// ---------- La firma: siempre la pone el gerente, nunca Flota ----------
const fechaHora = s => new Date(s).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' }).replace(/[\u202f\u00a0]/g, ' ');
const huellaCorta = h => h.slice(0, 16).toUpperCase().match(/.{4}/g).join(' ');
function firmaFuec(f) {
  const quitar = `<button class="btn sec chico" data-acc="firmaFuec" data-id="${f.id}" data-v="">Quitar</button>`;
  if (f.firmaE) return `<div class="cartel firmado"><p>✓ Firmado electrónicamente por ${esc(f.firmaE.nombre)}</p><p class="porque">${fechaHora(f.firmaE.cuando)}, desde la cuenta de ${esc(f.firmaE.usuario)}. Imprímalo: el conductor lo lleva en papel.</p></div>`;
  if (f.firma === 'digital') return `<div class="cartel firmado"><p>✓ Trae firma digital</p><p class="porque">Imprímalo para el carro. Si quiere comprobar el certificado, abra el PDF en Adobe Reader.</p><div class="botonera sin-margen"><button class="btn sec chico" data-acc="verFirmado" data-id="${f.id}">Abrir el firmado</button>${quitar}</div></div>`;
  if (f.firma === 'mano') return `<div class="cartel firmado"><p>✓ Firmado a mano por el gerente</p><p class="porque">El original va en el carro y la copia se guarda en la empresa.</p><div class="botonera sin-margen">${f.firmado ? `<button class="btn sec chico" data-acc="verFirmado" data-id="${f.id}">Ver la copia firmada</button>` : ''}${quitar}</div></div>`;
  return `<div class="cartel ojo"><p>Falta la firma de ${esc(f.hecho.empresa.gerente || 'el gerente')}</p>
    <div class="botonera sin-margen"><button class="btn" data-acc="firmarFuec" data-id="${f.id}" data-v="mano">Firma a mano</button>
    ${firmarElectronica ? `<button class="btn sec" data-acc="firmarFuec" data-id="${f.id}" data-v="electronica">Firma electrónica</button>` : ''}
    <button class="btn sec" data-acc="firmarFuec" data-id="${f.id}" data-v="digital">PDF con certificado</button></div></div>`;
}

// Un PDF firmado trae la firma en un campo /Sig con su /ByteRange. Aquí solo se ve si la trae, no si el certificado es bueno
async function mirarPdf(archivo, numero) {
  const t = new TextDecoder('latin1').decode(await archivo.arrayBuffer());
  return { esPdf: t.startsWith('%PDF-'), firma: /\/ByteRange\s*\[/.test(t) && /\/(Type|FT)\s*\/Sig\b/.test(t), mismo: t.includes(numero) };
}

function dlgFirma(f, como) {
  const mano = como === 'mano';
  dialogo(mano ? 'Firma a mano' : 'PDF con certificado digital', mano ? `
    <ol class="entrega"><li>Imprima el original y la copia.</li><li>El gerente firma los dos.</li><li>El original va en el carro. La copia se guarda en la empresa.</li></ol>
    <div class="botonera"><button type="button" class="btn sec" data-acc="imprimirFuec" data-id="${f.id}">Imprimir</button></div>
    <label class="subir-foto">${icono('camara')}<span class="nombre-archivo">Foto de la copia firmada (opcional)</span><input type="file" name="archivo" accept="image/*,application/pdf"></label>` : `
    <ol class="entrega"><li>Mándele este PDF al gerente.</li><li>El gerente lo firma con su certificado de firma digital, en el programa de la entidad que se lo dio.</li><li>Suba aquí el PDF firmado.</li></ol>
    <p class="ayuda">Una foto o imagen de la firma no sirve como firma digital.</p>
    <div class="botonera"><button type="button" class="btn sec" data-acc="mandarFuec" data-id="${f.id}">Mandar el PDF</button></div>
    <label class="subir-foto">${icono('camara')}<span class="nombre-archivo">Subir el PDF firmado</span><input type="file" name="archivo" accept="application/pdf"></label>`,
    async v => {
      const a = v.archivo?.size ? v.archivo : null; let clave = '';
      if (!a && !mano) return avisar('Suba el PDF firmado'), false;
      if (a) {
        const m = await mirarPdf(a, f.numero);
        if (!mano && !m.esPdf) return avisar('Tiene que ser el PDF firmado, no una foto'), false;
        if (!mano && !m.firma) return avisar('Ese PDF no trae firma digital'), false;
        if (!mano && !m.mismo && !await confirmar('No encontré el número de este FUEC en ese PDF. ¿Seguro que es el correcto?', 'Sí, es ese')) return false;
        clave = uid();
        try { await Fotos.poner(clave, m.esPdf ? new Blob([a], { type: 'application/pdf' }) : await comprimir(a, 2400)); } catch { return avisar('No se pudo guardar ese archivo'), false; }
      }
      const x = fuec(f.id); Object.assign(x, { firma: como, firmado: clave });
      guardarYMostrar(mano ? 'Quedó como firmado' : 'PDF firmado guardado');
    }, { guardar: mano ? 'Ya está firmado' : 'Guardar' })
    .querySelector('[name=archivo]').onchange = e => { if (e.target.files[0]) e.target.previousElementSibling.textContent = '✓ ' + e.target.files[0].name; };
}

// ---------- Formularios (cada dato se pone una sola vez) ----------
const leerLogo = async archivo => {
  const img = await createImageBitmap(archivo), z = Math.min(1, 700 / Math.max(img.width, img.height));
  const l = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * z), height: Math.round(img.height * z) }), x = l.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, l.width, l.height); x.drawImage(img, 0, 0, l.width, l.height);
  const clave = uid(); await Fotos.poner(clave, await new Promise(ok => l.toBlob(ok, 'image/jpeg', .9)));
  return { clave, w: l.width, h: l.height };
};

function dlgEmpresaFuec() {
  const e = D.fuecEmpresa?.ejemplo ? {} : D.fuecEmpresa || {};
  const logo = (n, t, ayuda) => campo(t, `${e[n] ? `<img class="logo-puesto" data-logo="${n}" alt="Logo que ya está puesto">` : ''}<input type="file" name="${n}" accept="image/*">`, ayuda);
  const d = dialogo('Datos de la empresa para el FUEC', `
    <p>Se ponen una sola vez. Cópielos de un FUEC que ya hayan hecho en SIROCO.</p>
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
      ${logo('logoMin', 'Logo del Ministerio de Transporte', 'Va arriba a la izquierda.')}
      ${logo('logo', 'Logo de la empresa', 'Va arriba a la derecha.')}
    </div>`,
    async (v, f) => {
      const anio = digitos(v.anio), res = digitos(v.resolucion);
      if (anio && ![2, 4].includes(anio.length)) return avisar('El año va con 4 números'), false;
      if (res.length > 4) return avisar('En el FUEC la resolución va con 4 números: póngala como sale en los que ya hicieron'), false;
      const n = { logo: e.logo || null, logoMin: e.logoMin || null };
      for (const x of ['razon', 'nit', 'gerente', 'direccion', 'telefono', 'correo', 'territorial']) n[x] = v[x].trim();
      Object.assign(n, { resolucion: res, anio });
      try { for (const x of ['logo', 'logoMin']) if (f[x].files[0]) n[x] = await leerLogo(f[x].files[0]); }
      catch { return avisar('No se pudo leer esa imagen. Pruebe con un JPG o PNG'), false; }
      D.fuecEmpresa = n;
      guardarYMostrar('Datos de la empresa guardados');
    });
  logosDe({ hecho: e }).then(() => d.querySelectorAll('[data-logo]').forEach(i => { const s = srcLogo(e[i.dataset.logo]); if (s) i.src = s; })).catch(() => { });
  $('[name=viejo]', d).oninput = ev => {
    const n = digitos(ev.target.value);
    if (n.length !== 21 || !TERRITORIALES.some(([k]) => k === n.slice(0, 3))) return;
    $('[name=territorial]', d).value = n.slice(0, 3); $('[name=resolucion]', d).value = n.slice(3, 7); $('[name=anio]', d).value = n.slice(7, 9);
    avisar('✓ Listo: territorial, resolución y año');
  };
}

// Sin contrato: lo crea y lo deja puesto en el FUEC que se está haciendo
function dlgContratoFuec(k) {
  const nuevo = !k, con = carro(ui.fuec?.carro), numeros = D.contratos.map(x => +digitos(x.fuec?.numero)).filter(Boolean);
  k ??= { nombre: '', tipo: '', desde: hoy(), hasta: '', carros: con ? [con.id] : [] };
  const q = k.fuec || { contratante: nuevo || k.tipo === 'Viaje' ? '' : k.nombre, resp: k.contacto, respTel: k.telefono, objeto: nuevo ? '' : OBJETOS[k.tipo] || '', numero: '', ultimo: 0 };
  const van = nuevo ? 0 : siguienteFuec({ ...k, fuec: { ...q, ultimo: 0 } }) - 1, clientes = D.contratos.filter(x => x !== k && x.fuec?.contratante);
  const d = dialogo(nuevo ? 'Crear contrato' : `Contrato: ${esc(k.nombre)}`, `
    <p>Escríbalo como está en el contrato firmado. Se pone una vez y sirve para todos sus FUEC.</p>
    ${campo('Contratante', entrada('contratante', q.contratante, 'required list="contratantes" autocomplete="off" placeholder="Colegio, empresa o persona"'))}
    <datalist id="contratantes">${[...new Set(clientes.map(x => x.fuec.contratante))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="dos">
      ${campo('NIT o cédula del contratante', entrada('nit', q.nit))}
      ${campo('Número del contrato', entrada('numero', q.numero, 'inputmode="numeric"'), numeros.length ? `El más alto en Flota es el ${Math.max(...numeros)}.` : 'Siga la cuenta que llevan en SIROCO.')}
      ${campo('Empieza el', `<input type="date" name="desde" value="${k.desde || ''}">`)}
      ${campo('Termina el', `<input type="date" name="hasta" value="${k.hasta || ''}">`)}
    </div>
    ${campo('Objeto del contrato', `<textarea name="objeto" rows="2">${esc(q.objeto)}</textarea>`, 'Si es una entidad pública con varios colegios, escriba el nombre de cada uno.')}
    <div class="chips sugeridos">${Object.values(OBJETOS).map(t => `<button type="button" class="chip" data-t="${esc(t)}">${esc(t.replace(/^Transporte de (un |usuarios del )?/, '').replace(/^./, x => x.toUpperCase()))}</button>`).join('')}</div>
    ${campo('¿Cuántos FUEC de este contrato ya se hicieron en SIROCO?', entrada('ultimo', +q.ultimo || '', 'inputmode="numeric" placeholder="0"'), `Son los 4 últimos números del último FUEC. El próximo sigue esa cuenta${van ? `; en Flota ya va el ${van}` : ''}.`)}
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
      if (v.desde && v.hasta && v.hasta < v.desde) return avisar('La fecha en que termina está antes de la que empieza'), false;
      const otro = digitos(v.numero) && D.contratos.find(x => x !== k && x.fuec?.numero && cuatro(x.fuec.numero) === cuatro(v.numero));
      if (otro) return avisar(`Ese número ya es el de ${otro.nombre}`), false;
      const n = { ...q, total: !!v.total, ultimo: +digitos(v.ultimo) || 0, numero: digitos(v.numero) };
      for (const x of ['contratante', 'nit', 'objeto', 'resp', 'respCC', 'respTel', 'respDir', 'zonas']) n[x] = v[x].trim().replace(/\s+/g, ' ');
      Object.assign(k, { desde: v.desde, hasta: v.hasta, fuec: n });
      if (nuevo) { Object.assign(k, { id: uid(), nombre: n.contratante, tipo: tipoDeObjeto(n.objeto), contacto: n.resp, telefono: n.respTel, valor: 0, nota: '', avisa: '', terminado: false }); D.contratos.push(k); }
      const b = ui.fuec;
      if (b && nuevo) llenarContrato(b, k.id);
      else if (b?.contrato === k.id) { if (k.hasta && (!b.hasta || b.hasta > k.hasta)) b.hasta = k.hasta; if (k.desde && b.desde < k.desde) b.desde = k.desde; }
      guardarYMostrar(nuevo ? 'Contrato creado' : 'Contrato guardado');
    }, { guardar: nuevo ? 'Crear contrato' : 'Guardar' });
  const poner = (n, v) => { const i = $(`[name=${n}]`, d); if (!i.value && v) i.value = v; };
  $('[name=contratante]', d).onchange = e => { const x = clientes.filter(x => mismoNombre(x.fuec.contratante, e.target.value)).at(-1)?.fuec; if (x) for (const c of ['nit', 'objeto', 'resp', 'respCC', 'respTel', 'respDir']) poner(c, x[c]); };
  d.querySelectorAll('.sugeridos .chip').forEach(b => b.onclick = () => { $('[name=objeto]', d).value = b.dataset.t; });
  const t = $('[name=total]', d), ver = () => $('.solo-total', d).hidden = !t.checked;
  t.onchange = ver; ver();
}

function dlgCarroFuec(c) {
  const q = c.fuec || {};
  dialogo(`FUEC de ${placa(c.placa)}`, `
    <p>Cópielos de la tarjeta de operación y de la licencia de tránsito.</p>
    <div class="dos">
      ${campo('Número de la tarjeta de operación', entrada('tarjeta', tarjetaDe(c)))}
      ${campo('Número interno', entrada('interno', c.interno, 'inputmode="numeric"'))}
      ${campo('Clase', opciones('clase', [['', 'Elija una'], ...CLASES.map(x => [x, x])], claseDe(c)), 'Como sale en la licencia de tránsito.')}
      ${campo('Marca', entrada('marca', c.marca))}
      ${campo('Modelo (año)', entrada('modelo', c.modelo, 'type="number" min="1980" max="2100" inputmode="numeric"'))}
      ${campo('Convenio de colaboración con', entrada('convenio', q.convenio), enConvenio(c) ? 'Nombre de la otra empresa.' : 'Vacío si no hay convenio.')}
    </div>`,
    v => {
      const tarjeta = v.tarjeta.trim(), d = docTarjeta(c);
      Object.assign(c, { interno: v.interno.trim(), marca: v.marca.trim(), modelo: +v.modelo || '' });
      if (d) d.numero = tarjeta; else if (tarjeta) c.docs.push({ id: uid(), nombre: 'Tarjeta de operación', numero: tarjeta, vence: '', noVence: false, falta: false, nota: '', avisa: '' });
      c.fuec = { clase: v.clase, convenio: v.convenio.trim() };
      guardarYMostrar();
    });
}

function dlgConductorFuec(p, nombre = '') {
  const nuevo = !p, c = carro(ui.fuec?.carro);
  dialogo(nuevo ? 'Crear conductor' : esc(p.nombre), `
    ${campo('Nombres y apellidos', entrada('nombre', p?.nombre || nombre, 'required maxlength="80"'))}
    <div class="dos">
      ${campo('Cédula', entrada('cedula', p ? cedulaDe(p) : '', 'inputmode="numeric"'))}
      ${campo('Número de la licencia de conducción', entrada('documento', p?.documento), 'Suele ser el mismo de la cédula.')}
      ${campo('La licencia vence el', `<input type="date" name="licVence" value="${p?.licVence || ''}">`, 'La fecha del servicio público.')}
      ${campo('Teléfono', entrada('telefono', p?.telefono || (nuevo && c && mismoNombre(c.conductor, nombre) ? c.telConductor : ''), 'type="tel"'))}
    </div>`,
    v => {
      const n = v.nombre.trim().replace(/\s+/g, ' '), otro = conductorLlamado(n);
      if (!n) return avisar('Escriba el nombre'), false;
      if (otro && otro !== p) return avisar('Ya hay un conductor con ese nombre: elíjalo en la lista'), false;
      if (nuevo) {
        p = { id: uid(), nombre: n, rol: 'conductor', telefono: '', carro: '', carros: [] }; D.personas.push(p);
        if (c) { ponerCarros(p, [c.id]); if (!c.conductor) ponerActivo(c, p); }
        const b = ui.fuec, i = b ? b.conductores.indexOf('') : -1;
        if (i >= 0) b.conductores[i] = p.id;
      } else renombrar(p, n);
      Object.assign(p, { cedula: v.cedula.trim(), documento: v.documento.trim() || v.cedula.trim(), licVence: v.licVence, telefono: v.telefono.trim() });
      guardarYMostrar(nuevo ? 'Conductor creado' : 'Guardado');
    }, { guardar: nuevo ? 'Crear conductor' : 'Guardar' });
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

// Los logos ya leídos: clave → imagen lista para la hoja y para el PDF
const logosListos = new Map();
const srcLogo = l => l && logosListos.get(l.clave);
async function logosDe({ hecho }) {
  let nuevos = false;
  for (const l of [hecho.logo, hecho.logoMin]) if (l?.clave && !logosListos.has(l.clave)) {
    const b = await Fotos.leer(l.clave);
    if (!b) throw new Error('No se pudo abrir uno de los logos. Revise la señal');
    logosListos.set(l.clave, await blobATexto(b)); nuevos = true;
  }
  return nuevos;
}

function dibujoFuec(fuec, sello = '', t = 10) {
  const f = { ...fuec.hecho, numero: fuec.numero, desde: fuec.desde, hasta: fuec.hasta };
  const X = 42, W = HOJA[0] - 2 * X, o = [], e = f.empresa, alto = 1.28;
  let y = 34;
  const texto = (s, x, y, t, { b = false, al = 'i', c = 0 } = {}) => { s = limpiar(s); const w = anchoTexto(s, t, b); if (s) o.push({ q: 't', s, x: al === 'c' ? x - w / 2 : al === 'd' ? x - w : x, y, t, b, c, w }); };
  const centro = (s, t, extra = {}) => { y += t * alto; texto(s, HOJA[0] / 2, y, t, { b: true, al: 'c', ...extra }); };
  // Casilla: rótulo chico arriba y el dato debajo
  const fila = (cols, { fondo = false, minimo = 0 } = {}) => {
    const cs = cols.map(([w, rotulo, dato, op = {}]) => ({ w: w * W, op, r: rotulo ? renglones(rotulo, w * W - 8 - (op.hueco || 0), t - 2.5, true) : [], d: dato === undefined ? [] : renglones(dato, w * W - 8 - (op.hueco || 0), t, op.b) }));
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
  const logo = (l, der) => { if (!srcLogo(l)) return; const z = Math.min(200 / l.w, 46 / l.h), w = l.w * z, h = l.h * z; o.push({ q: 'i', l, x: der ? X + W - w : X, y: y + (46 - h) / 2, w, h }); };
  logo(f.logoMin); logo(f.logo, true);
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
  fila([[.48, 'DIRECCIÓN, TELÉFONO Y CORREO ELECTRÓNICO DE LA EMPRESA', [e.direccion, e.telefono, e.correo].filter(Boolean).join(' · '), { hueco: verificar(fuec) ? 82 : 0 }], [.52, 'FIRMA GERENTE EMPRESA']], { minimo: 92 });
  // El QR va dentro de la casilla de la empresa, para que el formato conserve sus dos casillas
  const enlace = verificar(fuec), qr = enlace && codigoQr(enlace);
  if (qr) { o.push({ q: 'k', x: X + W * .48 - 82, y: base + 6, w: 76, m: qr }); }
  // La firma la pone el gerente: aquí solo van la raya y su nombre
  const fx = X + W * .48 + 14; o.push({ q: 'l', x: fx, y: base + 70, x2: X + W - 14 }); texto(e.gerente, fx, base + 82, t);
  const s = fuec.firmaE;
  if (s) {
    let yy = base + 21;
    for (const [d, z, b] of [[`Firmado electrónicamente por ${s.nombre}`, 8.5, true], [`${fechaHora(s.cuando)} · Huella ${huellaCorta(s.huella)}`, 7], ['Ley 527 de 1999 y Decreto 1074 de 2015, arts. 2.2.2.47.1 y siguientes', 6.5]])
      for (const l of renglones(d, W * .52 - 28, z, b)) { texto(l, fx, yy, z, { b }); yy += z * 1.3; }
  }
  if (qr) { y += 10; texto(`Para comprobar este FUEC escanee el código QR, o entre a ${f.sitio}/comprobar y escriba ${f.codigo}`, HOJA[0] / 2, y, 7, { al: 'c' }); }
  if (y > HOJA[1] - 24 && t > 6) return dibujoFuec(fuec, sello, t - .5);
  return o;
}

const selloFuec = f => f.anulado ? 'ANULADO' : f.hecho.ejemplo ? 'EJEMPLO SIN VALIDEZ' : f.hecho.n ? '' : 'BORRADOR';
const tamSello = s => Math.min(110, 640 / (anchoTexto(s, 1, true)));

// Segunda hoja: cómo se arma el número, con el texto del art. 4 de la Resolución 6652 de 2019. La ficha no la exige
function dibujoInstructivo(f) {
  const X = 42, W = HOJA[0] - 2 * X, o = []; let y = 62;
  const linea = (s, x, t, b) => { const l = limpiar(s); o.push({ q: 't', s: l, x, y, t, b, c: 0, w: anchoTexto(l, t, b) }); };
  const parrafo = (s, t = 10, b = false) => { for (const l of renglones(s, W, t, b)) { y += t * 1.35; linea(l, X, t, b); } y += 9; };
  const centro = (s, t) => { y += t * 1.35; const w = anchoTexto(limpiar(s), t, true); linea(s, (HOJA[0] - w) / 2, t, true); };
  centro('INSTRUCTIVO PARA LA DETERMINACIÓN DEL NÚMERO CONSECUTIVO DEL FUEC', 12); centro('Resolución 6652 de 2019 del Ministerio de Transporte, artículo 4', 10); y += 16;
  parrafo('La identificación del Formato Único de Extracto del Contrato (FUEC) estará constituida por los siguientes números:');
  parrafo('a) Los tres primeros dígitos de izquierda a derecha corresponderán al código de la Dirección Territorial que otorgó la habilitación o de aquella a la cual se hubiese trasladado la empresa de Servicio Público de Transporte Terrestre Automotor Especial.');
  for (let i = 0; i < 10; i++) {
    let x = X; const [a, b] = [TERRITORIALES[i], TERRITORIALES[i + 10]];
    for (const [s, w, c] of [[a[1], W * .38], [a[0], W * .12, 1], [b[1], W * .38], [b[0], W * .12, 1]]) { o.push({ q: 'r', x, y, w, h: 16, f: null }); const w2 = anchoTexto(limpiar(s), 9, false); y += 11.5; linea(s, c ? x + (w - w2) / 2 : x + 5, 9, false); y -= 11.5; x += w; }
    y += 16;
  }
  y += 8;
  parrafo('b) Los cuatro dígitos siguientes señalarán el número de resolución mediante la cual se otorgó la habilitación de la empresa. En caso de que la resolución no tenga estos dígitos, los faltantes serán completados con ceros a la izquierda.');
  parrafo('c) Los dos siguientes dígitos corresponderán a los dos últimos del año en que la empresa fue habilitada.');
  parrafo('d) A continuación, cuatro dígitos que corresponderán al año en el que se expide el extracto del contrato.');
  parrafo('e) Posteriormente, cuatro dígitos que identifican el número del contrato. La numeración debe ser consecutiva, establecida por cada empresa y continuará con la numeración dada a los contratos de prestación del servicio celebrados con anterioridad a la expedición de la presente resolución para el transporte de estudiantes, empleados, turistas, usuarios del servicio de salud y grupo específico de usuarios. En el evento en que el número consecutivo del contrato de la empresa supere los cuatro dígitos, se tomarán los últimos cuatro dígitos del consecutivo.');
  parrafo('f) Finalmente, los cuatro últimos dígitos corresponderán a los cuatro dígitos del número consecutivo del extracto de contrato de la empresa que se expida para la ejecución de cada contrato. En el evento en que el número consecutivo del extracto de contrato de la empresa supere los cuatro dígitos, se tomarán los últimos cuatro dígitos del consecutivo.');
  if (f.numero) { y += 6; parrafo(`En este FUEC: ${verNumero(f.numero)}`, 11, true); }
  return o;
}

const svgFuec = f => svgHoja(dibujoFuec(f, selloFuec(f)), `FUEC ${f.numero}`);
const svgInstructivo = f => svgHoja(dibujoInstructivo(f), 'Instructivo del número del FUEC');
// Los cuadros negros de un QR, uniendo los que van seguidos: [x, y, ancho, alto]
const barrasQr = p => { const z = p.w / p.m.length, r = []; p.m.forEach((f, i) => { for (let c = 0; c < f.length; c++) if (f[c]) { const de = c; while (f[c + 1]) c++; r.push([p.x + de * z, p.y + i * z, (c - de + 1) * z, z]); } }); return r; };
function svgHoja(dibujo, nombre) {
  const n = x => +x.toFixed(2);
  return `<svg viewBox="0 0 ${HOJA.join(' ')}" role="img" aria-label="${esc(nombre)}" font-family="Helvetica, Arial, 'Liberation Sans', sans-serif"><rect width="612" height="792" fill="#fff"/>${dibujo.map(p => ({
    k: () => `<path fill="#000" shape-rendering="crispEdges" d="${barrasQr(p).map(([x, y, w, h]) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`).join('')}"/>`,
    t: () => `<text x="${n(p.x)}" y="${n(p.y)}" font-size="${p.t}"${p.b ? ' font-weight="700"' : ''} textLength="${n(p.w)}" lengthAdjust="spacingAndGlyphs">${esc(p.s)}</text>`,
    r: () => `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" fill="${p.f ? '#e6e6e6' : 'none'}" stroke="#000" stroke-width=".7"/>`,
    l: () => `<path d="M${n(p.x)} ${n(p.y)}H${n(p.x2)}" stroke="#000" stroke-width=".7"/>`,
    i: () => `<image href="${srcLogo(p.l)}" x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}"/>`,
    m: () => `<text x="306" y="430" text-anchor="middle" font-size="${n(tamSello(p.s))}" font-weight="700" fill="#f3b0b0" transform="rotate(-52 306 400)">${p.s}</text>`,
  }[p.q]())).join('')}</svg>`;
}

// PDF escrito a mano: dos hojas, las dos letras Helvetica que trae todo lector y los logos en JPG
function pdfFuec(f) {
  const n = x => +x.toFixed(2), Y = y => n(HOJA[1] - y), bin = [];
  const letra = s => s.replace(/–/g, '\x96').replace(/[\\()]/g, '\\$&');
  const cos = Math.cos(52 * Math.PI / 180), sen = Math.sin(52 * Math.PI / 180), imagenes = [];
  const cuerpo = dibujo => dibujo.map(p => ({
    k: () => `0 g ${barrasQr(p).map(([x, y, w, h]) => `${n(x)} ${Y(y + h)} ${n(w)} ${n(h)} re`).join(' ')} f`,
    t: () => `BT 0 g /F${p.b ? 2 : 1} ${p.t} Tf ${n(p.x)} ${Y(p.y)} Td (${letra(p.s)}) Tj ET`,
    r: () => `${p.f ? `.9 g ${n(p.x)} ${Y(p.y + p.h)} ${n(p.w)} ${n(p.h)} re f ` : ''}.7 w ${n(p.x)} ${Y(p.y + p.h)} ${n(p.w)} ${n(p.h)} re S`,
    l: () => `.7 w ${n(p.x)} ${Y(p.y)} m ${n(p.x2)} ${Y(p.y)} l S`,
    i: () => { imagenes.push(p.l); return `q ${n(p.w)} 0 0 ${n(p.h)} ${n(p.x)} ${Y(p.y + p.h)} cm /I${imagenes.length} Do Q`; },
    m: () => { const t = tamSello(p.s), w = anchoTexto(p.s, t, true) / 2; return `BT .95 .69 .69 rg /F2 ${n(t)} Tf ${n(cos)} ${n(sen)} ${n(-sen)} ${n(cos)} ${n(306 - w * cos + 30 * sen)} ${n(392 - w * sen - 30 * cos)} Tm (${p.s}) Tj ET`; },
  }[p.q]())).join('\n');
  const hojas = [cuerpo(dibujoFuec(f, selloFuec(f))), cuerpo(dibujoInstructivo(f))], flujo = s => `<</Length ${s.length}>>stream\n${s}\nendstream`;
  const obj = [
    '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 8 0 R]/Count 2>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${HOJA.join(' ')}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>/XObject<<${imagenes.map((_, i) => `/I${i + 1} ${10 + i} 0 R`).join('')}>>>>>>`,
    flujo(hojas[0]),
    ...['Helvetica', 'Helvetica-Bold'].map(x => `<</Type/Font/Subtype/Type1/BaseFont/${x}/Encoding/WinAnsiEncoding>>`),
    `<</Title(FUEC ${f.numero})>>`,
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${HOJA.join(' ')}]/Contents 9 0 R/Resources<</Font<</F1 5 0 R/F2 6 0 R>>>>>>`, flujo(hojas[1]),
    ...imagenes.map(l => { const d = atob(srcLogo(l).split(',')[1]); return `<</Type/XObject/Subtype/Image/Width ${l.w}/Height ${l.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${d.length}>>stream\n${d}\nendstream`; }),
  ];
  let s = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  obj.forEach((o, i) => { bin.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = s.length;
  s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${bin.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R/Info 7 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(s, x => x.charCodeAt(0));
}

// El PDF de un FUEC expedido. Si no quedó guardado (se cayó la señal), sale igual de lo que quedó impreso
async function pdfDe(f) { await logosDe(f); return new Blob([pdfFuec(f)], { type: 'application/pdf' }); }
const archivoFuec = async f => (f.firmado || f.archivo) && await Fotos.leer(f.firmado || f.archivo) || (f.hecho && grupo() !== 'trabajador' ? pdfDe(f) : null);
async function guardarPdf(f) { const clave = uid(); await Fotos.poner(clave, await pdfDe(f)); f.archivo = clave; }

// ---------- Botones ----------
Object.assign(ACC, {
  fuecEmpresa: dlgEmpresaFuec,
  fuecContrato: ({ id }) => dlgContratoFuec(contrato(id)),
  fuecCarro: ({ id }) => dlgCarroFuec(carro(id)),
  fuecConductor: ({ id, nombre }) => dlgConductorFuec(persona(id), nombre),
  fuecSumarCarro: ({ id, carro: c }) => { contrato(id).carros.push(c); guardarYMostrar('Carro añadido al contrato'); },
  nuevoFuec: ({ contrato: k, carro: c }) => {
    ui.fuec = null;
    const b = borrador();
    if (c) llenarCarro(b, c, contrato(k) && vigente(contrato(k)) ? k : '');
    location.hash = '#/fuecs/nuevo'; render(); window.scrollTo(0, 0);
  },
  fuecOtro: () => { borrador().conductores.push(''); render(); },
  fuecQuitar: ({ i }) => { borrador().conductores.splice(+i, 1); render(); },
  fuecDias: ({ h }) => {
    const b = borrador(), k = contrato(b.contrato), desde = b.desde || hoy(), fin = { dia: desde, mes: sumarDias(sumarMeses(desde, 1), -1), contrato: k.hasta }[h];
    Object.assign(b, { desde, hasta: k.hasta && fin > k.hasta ? k.hasta : fin }); render();
  },
  acercarHoja: (_, b) => {
    ui.hojaGrande = !ui.hojaGrande;
    b.previousElementSibling.classList.toggle('grande', ui.hojaGrande); b.textContent = ui.hojaGrande ? 'Ver la hoja completa' : 'Acercar';
  },
  // Vista previa: se ve la hoja completa sin gastar número. El número sale solo al tocar "Expedir"
  expedirFuec: () => {
    const b = borrador(), l = revisarFuec(b), mal = l.filter(x => x.k === 'mal'), ojo = l.filter(x => x.k === 'pronto'), f = datosFuec(b), listo = !mal.length;
    ui.hojaGrande = false;
    dialogo(listo ? 'Así queda' : 'Así va', `
      ${listo ? '' : `<div class="cartel"><p>Todavía no se puede expedir. ${mal.length === 1 ? 'Falta una cosa' : `Faltan ${mal.length} cosas`}:</p><ul>${mal.map(x => `<li>${x.t}</li>`).join('')}</ul></div>`}
      ${listo && ojo.length ? `<div class="cartel ojo"><p>Mire esto antes:</p><ul>${ojo.map(x => `<li>${x.t}</li>`).join('')}</ul></div>` : ''}
      ${hojaFuec(f)}
      ${listo ? '<p class="ayuda">Todavía no está expedido. Al expedirlo queda con su número y ya no se puede cambiar. La firma va después.</p>' : ''}`,
      listo ? async (_, form) => {
        const boton = form.querySelector('footer .btn:not(.sec)');
        if (boton.disabled) return false; // dos toques seguidos no sacan dos
        boton.disabled = true; boton.textContent = 'Expidiendo…';
        try {
          const pedido = datosFuec(borrador());
          await logosDe(pedido);
          const { f: n, repetido } = await pedirNumeroFuec(pedido);
          if (!fuec(n.id)) D.fuecs.push(n);
          const x = fuec(n.id);
          ui.fuec = null; guardar();
          if (!x.archivo) await guardarPdf(x).catch(() => { });
          location.hash = `#/fuec/${n.id}`;
          guardarYMostrar('FUEC expedido');
          if (repetido && JSON.stringify([n.desde, n.hasta, n.conductor, n.hecho.recorrido]) !== JSON.stringify([pedido.desde, pedido.hasta, pedido.conductor, pedido.hecho.recorrido]))
            dialogo('Revíselo', '<p class="grande">Este FUEC ya había quedado expedido en el intento anterior, con los datos de ese momento. Si cambió algo, anúlelo y haga otro.</p>');
        } catch (e) { avisar(e.message); boton.disabled = false; boton.textContent = 'Expedir'; return false; }
      } : null, { guardar: 'Expedir' });
    pintarHoja(f);
  },
  firmarFuec: ({ id, v }) => v === 'electronica' ? firmarElectronica(fuec(id)) : dlgFirma(fuec(id), v),
  firmaFuec: async ({ id }) => { if (!await confirmar('¿Quitar la marca de firmado? El FUEC no se borra.', 'Sí, quitar')) return; Object.assign(fuec(id), { firma: '', firmado: '' }); guardarYMostrar('Quitada'); },
  verFirmado: async ({ id }) => {
    const v = window.open('', '_blank'), b = await Fotos.leer(fuec(id).firmado).catch(() => null);
    if (!b) { v?.close(); return avisar('No se pudo abrir el archivo. Revise la señal'); }
    const url = URL.createObjectURL(b); if (v) v.location = url; else location.href = url;
  },
  imprimirFuec: async ({ id }) => {
    const f = fuec(id);
    // El que ya trae firma digital se imprime tal como lo firmaron
    if (f.firma === 'digital') { avisar('Imprima desde el PDF firmado'); return ACC.verFirmado({ id }); }
    try { await logosDe(f); } catch (e) { return avisar(e.message); }
    document.querySelector('#impresion')?.remove();
    const hoja = `<div>${svgFuec(f)}</div><div>${svgInstructivo(f)}</div>`;
    document.body.insertAdjacentHTML('beforeend', `<div id="impresion"><style>@page { size: letter; margin: 0; } @media print { body > :not(#impresion) { display: none !important; } }</style>${hoja}${hoja}</div>`);
    window.addEventListener('afterprint', () => document.querySelector('#impresion')?.remove(), { once: true });
    window.print();
  },
  repetirFuec: ({ id }) => {
    const f = fuec(id), k = contrato(f.contrato), sirve = k && vigente(k);
    ACC.nuevoFuec({ carro: carro(f.carro) && !carro(f.carro).retirado ? f.carro : '', contrato: sirve ? k.id : '' });
    if (!sirve) return avisar('Ese contrato ya terminó: elija otro');
    const ps = f.hecho.conductores.map(p => conductorLlamado(p.nombre)?.id).filter(Boolean);
    Object.assign(borrador(), { origen: f.hecho.origen, destino: f.hecho.destino, regreso: f.hecho.regreso, ...(ps.length ? { conductores: ps } : {}) });
    render();
  },
  anularFuec: ({ id }) => dialogo('Anular este FUEC', `<p>Queda en la lista como anulado y su número no se vuelve a usar. Recoja el papel que tenga el conductor.</p>
    ${campo('¿Por qué?', entrada('motivo', '', 'required placeholder="Ej: se cambió el carro"'))}`,
    v => { fuec(id).anulado = { fecha: hoy(), motivo: v.motivo.trim() }; guardarYMostrar('FUEC anulado'); }, { guardar: 'Anular', peligro: true }),
  csvFuecs: () => descargarCsv([['Número', 'Placa', 'Contrato', 'Conductor', 'Desde', 'Hasta', 'Estado', 'Hecho en', 'Expedido el', 'Firma'],
    ...D.fuecs.slice().sort(porFecha).map(f => ["'" + (f.numero || ''), carro(f.carro)?.placa || f.hecho?.placa || '', contrato(f.contrato)?.nombre || f.hecho?.nombreContrato || '', f.conductor, f.desde, f.hasta, estadoFuec(f).t,
      f.hecho ? 'Flota' : 'SIROCO', f.hecho ? f.creado : '', { mano: 'A mano', electronica: 'Electrónica', digital: 'Digital' }[f.firma] || ''])], `fuec-${hoy()}`),
});

// Lo que se escribe solo refresca la revisión, para no perder el cursor; lo que se elige vuelve a pintar la pantalla
document.addEventListener('input', e => {
  const t = e.target, q = t.dataset.fuec;
  if (!q || t.tagName === 'SELECT') return;
  borrador()[q] = t.type === 'checkbox' ? t.checked : t.value;
  $('#fuec-revision').innerHTML = revisionFuec(borrador());
});
document.addEventListener('change', e => {
  const t = e.target, q = t.dataset.fuec, b = q && borrador();
  if (!q || t.tagName !== 'SELECT') return;
  if (q === 'contrato') llenarContrato(b, t.value);
  else if (q === 'carro') llenarCarro(b, t.value);
  else if (q === 'conductor') b.conductores[+t.dataset.i] = t.value;
  else if (q === 'recorrido' && t.value) usarRecorrido(b, D.recorridos.find(r => r.id === t.value));
  t.blur(); render();
});

// ---------- Datos de ejemplo (inventados: todo FUEC que los use sale marcado) ----------
const ejemploSinExpedir = ACC.ejemplo;
ACC.ejemplo = async (...a) => {
  const p = ejemploSinExpedir(...a);
  if (!D.fuecEmpresa.razon) {
    const letrero = async (t, color) => {
      const l = Object.assign(document.createElement('canvas'), { width: 600, height: 150 }), x = l.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 150); x.fillStyle = color; x.font = 'bold 42px sans-serif'; x.textAlign = 'center'; x.fillText(t, 300, 90);
      return leerLogo(await new Promise(ok => l.toBlob(ok, 'image/png')));
    };
    D.fuecEmpresa = { razon: 'Transportes de Ejemplo S.A.S.', nit: '900.000.000-0', direccion: 'Calle 1 # 2-3, Bogotá', telefono: '601 000 0000', correo: 'ejemplo@example.com',
      gerente: 'Nombre del Gerente', territorial: '425', resolucion: '0', anio: '2000', ejemplo: true };
    const [logoMin, logo] = [await letrero('Logo del Ministerio', '#777'), await letrero('Logo de la empresa', '#246')];
    if (D.fuecEmpresa.ejemplo) Object.assign(D.fuecEmpresa, { logoMin, logo });
  }
  D.contratos.slice(-4).forEach((k, i) => { k.ejemplo = true; k.fuec = { numero: String(i + 1), ultimo: 0, contratante: k.tipo === 'Viaje' ? 'Cliente de Ejemplo' : k.nombre, nit: '800.000.000-0', objeto: OBJETOS[k.tipo] || OBJETOS[''],
    resp: 'Ana Ejemplo', respCC: '10.000.000', respTel: '300 000 0000', respDir: 'Carrera 4 # 5-6, Bogotá' }; });
  D.carros.slice(-6).forEach((c, i) => { c.ejemplo = true; docTarjeta(c).numero = `00000${i + 1}`; c.fuec = { clase: c.tipo === 'Van' ? 'Microbús' : c.tipo, convenio: enConvenio(c) ? 'Otra Empresa de Ejemplo S.A.S.' : '' }; });
  D.personas.filter(p => p.rol === 'conductor').forEach((p, i) => Object.assign(p, { ejemplo: true, cedula: `20.000.0${pad(i + 1)}`, documento: `200000${pad(i + 1)}`, licVence: sumarDias(hoy(), 400 + i) }));
  guardar(); render(); await p;
};
