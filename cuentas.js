'use strict';
// Cuentas: recibos (gastos) de cada carro, cuadro de gastos por carro y concepto,
// cuentas prepagadas en bombas y liquidación de viajes (anticipo del conductor contra sus recibos).

Object.assign(ui, { cMes: hoy().slice(0, 7), cModo: 'mes', cCarro: '', cuadro: null });

const sum = xs => xs.reduce((s, x) => s + (x || 0), 0);
const suma = rs => sum(rs.map(r => r.monto));
const columna = k => D.conceptos.includes(k) ? k : (D.conceptos.includes('Varios') ? 'Varios' : D.conceptos.at(-1));
const conceptosCon = k => !k || D.conceptos.includes(k) ? D.conceptos : [...D.conceptos, k];
const nombrePago = r => r.pago?.startsWith('bomba:') ? (D.bombas.find(b => 'bomba:' + b.id === r.pago)?.nombre || 'Bomba')
  : r.pago === 'conductor' ? 'Conductor (viaje)' : 'Empresa';
const viajesAbiertos = c => D.viajes.filter(v => v.carro === c.id && v.estado !== 'liquidado');
const opciones = (nombre, items, valor) => `<select name="${nombre}">${items.map(([k, t]) => `<option value="${esc(k)}"${k === valor ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

function descargar(texto, nombre, tipo) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([texto], { type: tipo })), download: nombre });
  a.click();
}

// ---------- Recibos ----------
function dlgRecibo(c, r, pre = {}) {
  const nuevo = !r, abierto = viajesAbiertos(c)[0];
  r ??= { fecha: hoy(), concepto: D.conceptos[0], monto: '', nota: '', foto: '', pago: abierto ? 'conductor' : 'empresa', viaje: abierto?.id || '', lleno: true, ...pre };
  const viajes = D.viajes.filter(v => v.carro === c.id && (v.estado !== 'liquidado' || v.id === r.viaje));
  // "El conductor" solo tiene sentido con un viaje: es la plata del anticipo que luego se liquida
  const pagos = [['empresa', 'La empresa'], ...(viajes.length || r.pago === 'conductor' ? [['conductor', 'El conductor, con la plata del viaje']] : []),
    ...D.bombas.map(b => ['bomba:' + b.id, `Cuenta en ${b.nombre}`])];
  const carros = D.carros.filter(x => !x.retirado || x === c).sort((a, b) => a.placa.localeCompare(b.placa));
  const d = dialogo(nuevo ? `Añadir gasto · ${placa(c.placa)}` : 'Editar gasto', `
    ${!nuevo && carros.length > 1 ? campo('Carro', opciones('carro', carros.map(x => [x.id, `${x.placa} · ${x.tipo}`]), c.id), 'Si el recibo quedó en el carro equivocado, cámbielo aquí.') : ''}
    <label class="subir-foto">${r.foto ? `<img data-foto="${r.foto}" alt="Foto del recibo">` : `${icono('camara')}<span>Tomar o elegir foto del recibo</span>`}
      <input type="file" name="archivo" accept="image/*"></label>
    <div class="dos">
      ${campo('Valor (pesos)', entrada('monto', r.monto ? miles(r.monto) : '', 'required inputmode="numeric" placeholder="Ej: 150.000"'))}
      ${campo('Fecha', `<input type="date" name="fecha" value="${r.fecha}" required>`)}</div>
    ${campo('¿En qué se gastó?', lista('concepto', conceptosCon(r.concepto), r.concepto))}
    <div class="solo comb dos">
      ${campo('Galones', entrada('galones', r.galones ? String(r.galones).replace('.', ',') : '', 'inputmode="decimal" placeholder="Ej: 12,5"'))}
      ${casilla('lleno', r.lleno, 'Se llenó el tanque')}</div>
    <div class="solo mant">${campo('¿Qué mantenimiento fue?', opciones('mant', [['', 'Otro / no aplica'], ...c.mant.map(m => [m.id, m.nombre])], r.mant || ''))}</div>
    <div class="solo comb mant">${campo('Kilometraje del tablero', entrada('km', r.km ? miles(r.km) : '', 'inputmode="numeric" placeholder="Ej: 85.300"'), 'Sirve para calcular cuánto rinde y cuándo toca cada mantenimiento.')}</div>
    ${campo('¿Quién pagó?', opciones('pago', pagos, r.pago))}
    ${viajes.length ? campo('¿Es de un viaje?', opciones('viaje', [['', 'No'], ...viajes.map(v => [v.id, `Viaje a ${v.destino} (${fmtFecha(v.salida)})`])], r.viaje)) : ''}
    ${campo('Nota', entrada('nota', r.nota))}`,
    async v => {
      const monto = entero(v.monto);
      if (!monto) return avisar('Escriba el valor'), false;
      if (v.pago === 'conductor' && !v.viaje) return avisar('Elija de qué viaje es, o ponga que pagó la empresa'), false;
      const destino = carro(v.carro) || c, movido = destino !== c;
      if (movido && v.viaje) return avisar('El viaje es de este carro: ponga "No" en viaje antes de pasar el recibo a otro carro'), false;
      if (v.archivo?.size) {
        const clave = r.foto || uid();
        await Fotos.poner(clave, await comprimir(v.archivo));
        r.foto = clave;
      }
      const comb = v.concepto === 'Combustible', mant = MANT_CONCEPTOS.includes(v.concepto);
      Object.assign(r, {
        fecha: v.fecha, concepto: v.concepto, monto, nota: v.nota.trim(), pago: v.pago, viaje: v.viaje || '',
        galones: comb ? numero(v.galones) : 0, lleno: comb && !!v.lleno, km: comb || mant ? entero(v.km) : 0, mant: mant && !movido ? v.mant : '',
      });
      const m = c.mant.find(x => x.id === r.mant);
      if (m && (!m.ultimaFecha || r.fecha >= m.ultimaFecha)) Object.assign(m, { ultimaFecha: r.fecha, ultimoKm: r.km || m.ultimoKm });
      if (nuevo) c.recibos.push({ id: uid(), ...r });
      else if (movido) { c.recibos = c.recibos.filter(x => x !== r); destino.recibos.push(r); }
      guardarYMostrar(movido ? `Recibo pasado a ${destino.placa}` : 'Gasto guardado');
    }, { guardar: nuevo ? 'Guardar gasto' : 'Guardar' });
  const concepto = $('select[name=concepto]', d);
  const mostrar = () => d.querySelectorAll('.solo').forEach(s => s.hidden =
    !(s.classList.contains('comb') && concepto.value === 'Combustible' || s.classList.contains('mant') && MANT_CONCEPTOS.includes(concepto.value)));
  concepto.addEventListener('change', mostrar);
  mostrar();
  cargarFotos();
  $('input[type=file]', d).addEventListener('change', e => {
    const f = e.target.files[0];
    if (f) $('.subir-foto', d).firstElementChild.outerHTML = `<img src="${URL.createObjectURL(f)}" alt="Foto del recibo">`;
  });
}

function dlgVerRecibo(c, r) {
  const v = D.viajes.find(x => x.id === r.viaje);
  const linea = (t, x) => x ? `<div><dt>${t}</dt><dd>${x}</dd></div>` : '';
  dialogo(`${pesos(r.monto)} · ${esc(r.concepto)}`, `
    ${r.foto ? `<img class="foto-grande" data-foto="${r.foto}" alt="Foto del recibo">` : ''}
    <dl class="datos">${linea('Carro', esc(c.placa))}${linea('Fecha', fmtFecha(r.fecha))}${linea('Pagó', esc(nombrePago(r)))}
      ${linea('Galones', r.galones ? decimal(r.galones) + (r.lleno ? ' (tanque lleno)' : '') : '')}${linea('Kilometraje', r.km ? miles(r.km) + ' km' : '')}
      ${linea('Viaje', v ? esc('A ' + v.destino) : '')}${linea('Nota', esc(r.nota))}</dl>`, null, {
    botones: [
      { texto: 'Editar', accion: () => dlgRecibo(c, r) },
      {
        texto: 'Borrar', clase: 'peligro-sec', accion: async () => {
          if (!await confirmar('¿Borrar este gasto y su foto?')) return false;
          if (r.foto) await Fotos.quitar(r.foto);
          c.recibos = c.recibos.filter(x => x !== r); guardarYMostrar('Borrado');
        }
      }]
  });
  cargarFotos();
}

const tablaGastos = (c, rs) => `<div class="tabla-simple"><table>
  <thead><tr><th>Fecha</th><th>Concepto</th><th>Pagó</th><th class="der">Valor</th><th><span class="oculto">Foto</span></th></tr></thead>
  <tbody>${rs.map(r => `<tr data-acc="verRecibo" data-id="${c.id}" data-r="${r.id}"><td>${fmtFecha(r.fecha)}</td>
    <td>${esc(r.concepto)}${r.galones ? ` · ${decimal(r.galones)} gal` : ''}</td><td>${esc(nombrePago(r))}</td>
    <td class="der">${pesos(r.monto)}</td><td>${r.foto ? icono('camara') : ''}</td></tr>`).join('')}</tbody></table></div>`;

// Pestaña "Gastos" del carro
function subRecibos(c) {
  const mes = hoy().slice(0, 7), porMes = {};
  c.recibos.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)).forEach(r => (porMes[r.fecha.slice(0, 7)] ??= []).push(r));
  const delMes = porMes[mes] || [];
  const porConcepto = D.conceptos.map(k => [k, suma(delMes.filter(r => columna(r.concepto) === k))]).filter(([, v]) => v);
  const nombreMes = m => mayus(aFecha(m + '-01').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }));
  return `<div class="totales">
      <div><span>Gastos de este mes</span><b>${pesos(suma(delMes))}</b></div>
      <div><span>Total de todos los gastos</span><b>${pesos(suma(c.recibos))}</b></div></div>
    ${porConcepto.length ? `<div class="leyenda">${porConcepto.map(([k, v]) => `<span class="pildora libre">${esc(k)}: <b>${pesos(v)}</b></span>`).join('')}</div>` : ''}
    <div class="botonera tope"><button class="btn grande" data-acc="recibo" data-id="${c.id}">${icono('camara')} Añadir gasto o recibo</button></div>
    ${Object.entries(porMes).map(([m, rs]) => `<h2 class="grupo">${nombreMes(m)} <small>${pesos(suma(rs))}</small></h2>${tablaGastos(c, rs)}`).join('')
    || '<p class="nada">Todavía no hay gastos. Toque "Añadir gasto" y tómele una foto al recibo.</p>'}`;
}

// ---------- Pantalla Cuentas ----------
function vCuentas(sub) {
  const pest = [['cuadro', 'Cuadro de gastos'], ['viajes', 'Viajes y liquidaciones'], ['bombas', 'Combustible en bombas']].filter(([k]) => k !== 'cuadro' || puede('cuadro'));
  if (!pest.some(([k]) => k === sub)) sub = pest[0][0];
  return `<h1>Cuentas</h1>
  <nav class="pestanas tres" aria-label="Secciones de cuentas">${pest.map(([k, t]) => `<a href="#/cuentas/${k}"${k === sub ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  ${{ cuadro: subCuadro, viajes: subViajes, bombas: subBombas }[sub]()}`;
}

function subCuadro() {
  const [y, m] = ui.cMes.split('-').map(Number);
  const modos = [['mes', 'Un mes'], ['anio', 'Todo el año'], ['carro', 'Un carro mes a mes']];
  let filas, titulo;
  if (ui.cModo === 'carro') {
    const c = carro(ui.cCarro) || activos()[0];
    titulo = String(y);
    filas = c ? Array.from({ length: 12 }, (_, i) => ({ etq: mayus(new Date(y, i, 1).toLocaleDateString('es-CO', { month: 'long' })), c, desde: `${y}-${pad(i + 1)}-01`, hasta: iso(new Date(y, i + 1, 0)) })) : [];
  } else {
    const anual = ui.cModo === 'anio', desde = anual ? `${y}-01-01` : `${ui.cMes}-01`, hasta = anual ? `${y}-12-31` : iso(new Date(y, m, 0));
    titulo = anual ? String(y) : mayus(new Date(y, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }));
    filas = D.carros.filter(c => !c.retirado || c.recibos.some(r => r.fecha >= desde && r.fecha <= hasta))
      .sort((a, b) => a.placa.localeCompare(b.placa)).map(c => ({ etq: placa(c.placa), c, desde, hasta }));
  }
  const datos = filas.map(f => {
    const rs = f.c.recibos.filter(r => r.fecha >= f.desde && r.fecha <= f.hasta);
    const vals = D.conceptos.map(k => suma(rs.filter(r => columna(r.concepto) === k)));
    return { ...f, vals, total: sum(vals), km: kmEntre(f.c, f.desde, f.hasta) };
  });
  ui.cuadro = { titulo, datos };
  const totCol = D.conceptos.map((_, i) => sum(datos.map(d => d.vals[i])));
  const total = sum(datos.map(d => d.total)), km = sum(datos.map(d => d.km));
  const n = v => v ? miles(v) : '<span class="cero">–</span>';
  const porKm = (t, k) => k && t ? miles(t / k) : '<span class="cero">–</span>';
  return `<div class="barra">
      <div class="mes"><button class="btn sec" data-acc="cMes" data-n="-1" aria-label="Anterior">${icono('atras')}</button><h2>${titulo}</h2>
        <button class="btn sec voltear" data-acc="cMes" data-n="1" aria-label="Siguiente">${icono('atras')}</button></div>
      <div class="chips">${modos.map(([k, t]) => `<button class="chip" data-acc="cModo" data-v="${k}" aria-pressed="${ui.cModo === k}">${t}</button>`).join('')}</div></div>
    ${ui.cModo === 'carro' ? `<label class="sel-contrato">Carro <select data-ui="cCarro">${activos().map(c =>
      `<option value="${c.id}"${c === (carro(ui.cCarro) || activos()[0]) ? ' selected' : ''}>${esc(c.placa)}</option>`).join('')}</select></label>` : ''}
    <p class="ayuda">Valores en pesos. Toque una casilla para ver sus recibos o añadir uno.</p>
    <div class="tabla cuadro" tabindex="0" aria-label="Cuadro de gastos"><table>
      <thead><tr><th class="esquina">${ui.cModo === 'carro' ? 'Mes' : 'Carro'}</th>${D.conceptos.map(k => `<th>${esc(k)}</th>`).join('')}
        <th class="tot">Total</th><th>Km</th><th>Gasto por km</th></tr></thead>
      <tbody>${datos.map((d, i) => `<tr><th scope="row">${d.etq}</th>${d.vals.map((v, j) => `<td><button data-acc="celda" data-i="${i}" data-j="${j}">${n(v)}</button></td>`).join('')}
        <td class="tot">${n(d.total)}</td><td>${d.km ? miles(d.km) : '<span class="cero">–</span>'}</td><td>${porKm(d.total, d.km)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th>${totCol.map(v => `<td>${n(v)}</td>`).join('')}<td class="tot">${n(total)}</td>
        <td>${km ? miles(km) : '<span class="cero">–</span>'}</td><td>${porKm(total, km)}</td></tr></tfoot></table></div>
    <div class="botonera"><button class="btn sec" data-acc="csv">Descargar para Excel</button></div>`;
}

function dlgCelda(d, k) {
  const rs = d.c.recibos.filter(r => r.fecha >= d.desde && r.fecha <= d.hasta && columna(r.concepto) === k).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const fecha = hoy() >= d.desde && hoy() <= d.hasta ? hoy() : d.desde;
  dialogo(`${placa(d.c.placa)} ${esc(k)}`, rs.length ? `${tablaGastos(d.c, rs)}<p class="grande">Total: <b>${pesos(suma(rs))}</b></p>` : '<p class="nada">No hay gastos en esta casilla.</p>', null,
    { botones: [{ texto: `${icono('mas')} Añadir gasto`, clase: '', accion: () => dlgRecibo(d.c, null, { concepto: k, fecha }) }] });
}

// ---------- Bombas ----------
function saldoBomba(b) {
  const cargos = D.carros.flatMap(c => c.recibos.filter(r => r.pago === 'bomba:' + b.id).map(r => ({ ...r, c })));
  const saldo = sum(b.abonos.map(a => a.valor)) - suma(cargos);
  const porDia = suma(cargos.filter(r => r.fecha > sumarDias(hoy(), -30))) / 30;
  return { cargos, saldo, porDia, dias: porDia > 0 ? Math.max(0, saldo) / porDia : null };
}

function subBombas() {
  return `<p class="ayuda grande">Plata que se deja adelantada en una bomba para que los carros tanqueen. Cada tanqueo que se anote como pagado con esa cuenta se descuenta solo.</p>
  <div class="botonera tope"><button class="btn" data-acc="bomba">${icono('mas')} Nueva cuenta en bomba</button></div>
  <div class="tarjetas">${D.bombas.map(b => {
    const s = saldoBomba(b), k = s.saldo <= 0 ? 'mal' : s.dias !== null && s.dias < 7 ? 'pronto' : 'ok';
    return `<article class="tarjeta bomba ${k}"><h2>${esc(b.nombre)}</h2>
      <span class="fechas">Saldo</span><b class="saldo">${pesos(s.saldo)}</b>
      ${k !== 'ok' ? `<span class="badge ${k}">${s.saldo <= 0 ? 'Hay que abonar ya' : 'Abonar pronto'}</span>` : ''}
      <p>${s.porDia ? `Se gastan unos <b>${pesos(s.porDia)}</b> al día${s.saldo > 0 ? `: alcanza para unos <b>${plural(Math.floor(s.dias), 'día')}</b>` : ''}.` : 'Todavía no hay tanqueos con esta cuenta.'}</p>
      <div class="botonera"><button class="btn" data-acc="abonar" data-id="${b.id}">Abonar plata</button><button class="btn sec" data-acc="bomba" data-id="${b.id}">Editar</button></div>
      <details class="hechos"><summary>Ver movimientos</summary>${movimientosBomba(b, s)}</details></article>`;
  }).join('') || '<p class="nada">Todavía no hay cuentas en bombas.</p>'}</div>`;
}

function movimientosBomba(b, s) {
  const movs = [...b.abonos.map(a => ({ fecha: a.fecha, txt: a.nota || 'Abono', valor: a.valor })),
  ...s.cargos.map(r => ({ fecha: r.fecha, txt: `${r.c.placa} · ${r.galones ? decimal(r.galones) + ' galones' : r.concepto}`, valor: -r.monto }))]
    .sort((x, y) => x.fecha.localeCompare(y.fecha) || y.valor - x.valor);
  let saldo = 0;
  movs.forEach(m => m.saldo = saldo += m.valor);
  return `<div class="tabla-simple"><table><thead><tr><th>Fecha</th><th>Movimiento</th><th class="der">Valor</th><th class="der">Saldo</th></tr></thead>
    <tbody>${movs.reverse().map(m => `<tr><td>${fmtFecha(m.fecha)}</td><td>${esc(m.txt)}</td>
      <td class="der ${m.valor < 0 ? 'neg' : 'pos'}">${m.valor < 0 ? '−' : '+'} ${pesos(Math.abs(m.valor))}</td><td class="der">${pesos(m.saldo)}</td></tr>`).join('')}</tbody></table></div>`;
}

function dlgBomba(b) {
  const nuevo = !b;
  b ??= { nombre: '', nota: '', abonos: [] };
  dialogo(nuevo ? 'Nueva cuenta en bomba' : esc(b.nombre), `
    ${campo('Nombre de la bomba', entrada('nombre', b.nombre, 'required placeholder="Ej: Terpel Av. Boyacá"'))}
    ${nuevo ? campo('Plata que se deja ahora (opcional)', entrada('abono', '', 'inputmode="numeric" placeholder="Ej: 2.000.000"')) : ''}
    ${campo('Nota', entrada('nota', b.nota))}`,
    v => {
      Object.assign(b, { nombre: v.nombre.trim(), nota: v.nota.trim() });
      if (nuevo) {
        if (entero(v.abono)) b.abonos.push({ id: uid(), fecha: hoy(), valor: entero(v.abono), nota: 'Abono' });
        D.bombas.push({ id: uid(), ...b });
      }
      guardarYMostrar();
    }, {
    botones: nuevo || saldoBomba(b).cargos.length ? [] : [{
      texto: 'Borrar', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿Borrar la cuenta de ${esc(b.nombre)}?`)) return false;
        D.bombas = D.bombas.filter(x => x !== b); guardarYMostrar('Borrada');
      }
    }]
  });
}

function dlgAbono(b) {
  dialogo(`Abonar a ${esc(b.nombre)}`, `<div class="dos">
      ${campo('Valor (pesos)', entrada('valor', '', 'required inputmode="numeric" placeholder="Ej: 2.000.000"'))}
      ${campo('Fecha', `<input type="date" name="fecha" value="${hoy()}" required>`)}</div>
    ${campo('Nota', entrada('nota', '', 'placeholder="Ej: transferencia"'))}`,
    v => {
      if (!numero(v.valor)) return avisar('Escriba el valor'), false;
      b.abonos.push({ id: uid(), fecha: v.fecha, valor: numero(v.valor), nota: v.nota.trim() || 'Abono' });
      guardarYMostrar('Abono anotado');
    }, { guardar: 'Abonar' });
}

// ---------- Viajes y liquidaciones ----------
function cuentasViaje(v) {
  const c = carro(v.carro), gs = c ? c.recibos.filter(r => r.viaje === v.id).sort((a, b) => a.fecha.localeCompare(b.fecha)) : [];
  const delConductor = suma(gs.filter(r => r.pago === 'conductor')), otros = suma(gs.filter(r => r.pago !== 'conductor'));
  const costo = delConductor + otros, km = v.kmRegreso > v.kmSalida ? v.kmRegreso - v.kmSalida : 0;
  return { c, gs, delConductor, otros, costo, km, saldo: (v.anticipo || 0) - delConductor, utilidad: v.cobrado ? v.cobrado - costo : null };
}

function subViajes() {
  const abiertos = D.viajes.filter(v => v.estado !== 'liquidado').sort((a, b) => a.salida.localeCompare(b.salida));
  const cerrados = D.viajes.filter(v => v.estado === 'liquidado').sort((a, b) => b.salida.localeCompare(a.salida));
  const tarjeta = v => {
    const k = cuentasViaje(v);
    return `<a class="tarjeta contrato" href="#/viaje/${v.id}">
      <span class="etq ${v.estado === 'liquidado' ? '' : 'contrato'}">${v.estado === 'liquidado' ? 'Liquidado' : 'En viaje'}</span>
      <b class="nombre">Viaje a ${esc(v.destino)}</b>
      <span class="fechas">${fmtFecha(v.salida)}${v.regreso ? ' al ' + fmtFecha(v.regreso) : ''}${v.conductor ? ' · ' + esc(v.conductor) : ''}</span>
      <div class="placas">${k.c ? placa(k.c.placa) : ''}<span class="fechas">Anticipo ${pesos(v.anticipo)} · Gastado ${pesos(k.delConductor)}</span></div></a>`;
  };
  return `<p class="ayuda grande">Cuando un conductor sale de viaje se le entrega una plata (anticipo). Los recibos que suba durante el viaje se descuentan, y al volver la app dice cuánto debe devolver o cuánto se le debe.</p>
  <div class="botonera tope"><button class="btn" data-acc="viaje">${icono('mas')} Nuevo viaje</button></div>
  <h2 class="grupo">En viaje <small>${abiertos.length}</small></h2>
  ${abiertos.length ? `<div class="tarjetas">${abiertos.map(tarjeta).join('')}</div>` : '<p class="nada">No hay carros de viaje.</p>'}
  ${cerrados.length ? `<h2 class="grupo">Liquidados <small>${cerrados.length}</small></h2><div class="tarjetas">${cerrados.slice(0, 30).map(tarjeta).join('')}</div>` : ''}`;
}

function vViaje(id) {
  const v = D.viajes.find(x => x.id === id);
  if (!v) return '<p class="nada">Ese viaje no existe.</p>';
  const k = cuentasViaje(v), abierto = v.estado !== 'liquidado', gerencia = puede('liquidar');
  const fila = (t, x, cls = '') => `<tr class="${cls}"><td>${t}</td><td class="der">${x}</td></tr>`;
  const porConcepto = [...new Set(k.gs.map(r => r.concepto))].map(c => [c, suma(k.gs.filter(r => r.concepto === c))]);
  return `<a class="volver" href="#/cuentas/viajes">${icono('atras')} Viajes</a>
  <div class="cabecera-contrato"><span class="etq ${abierto ? 'contrato' : ''}">${abierto ? 'En viaje' : `Liquidado el ${fmtFecha(v.liquidadoEl)}`}</span>
    <h1>Viaje a ${esc(v.destino)}</h1>
    <p>${k.c ? placa(k.c.placa) : ''} ${v.conductor ? `· Conductor: ${esc(v.conductor)}` : ''} · Salió el ${fmtFecha(v.salida)}${v.regreso ? ` · ${abierto ? 'Regresa' : 'Regresó'} el ${fmtFecha(v.regreso)}` : ''}</p></div>
  <section class="tarjeta liquidacion">
    <h2>Liquidación del conductor</h2>
    <table class="cuentas-viaje">
      ${fila('Plata que se le entregó (anticipo)', pesos(v.anticipo))}
      ${fila('Gastos que pagó el conductor, con recibo', '− ' + pesos(k.delConductor))}
      ${fila(k.saldo >= 0 ? (abierto ? 'Le queda de la plata del viaje' : 'El conductor debe devolver') : 'La empresa le debe al conductor', pesos(Math.abs(k.saldo)), 'resultado ' + (k.saldo >= 0 ? 'ok' : 'mal'))}
    </table>
    ${gerencia ? `<h2>Cuánto costó el viaje</h2><table class="cuentas-viaje">
      ${porConcepto.map(([c, x]) => fila(esc(c), pesos(x))).join('')}
      ${fila('Costo total del viaje', pesos(k.costo), 'resultado')}
      ${v.cobrado ? fila('Valor cobrado al cliente', pesos(v.cobrado)) + fila(k.utilidad >= 0 ? 'Ganancia del viaje' : 'Pérdida del viaje', pesos(Math.abs(k.utilidad)), 'resultado ' + (k.utilidad >= 0 ? 'ok' : 'mal')) : ''}
      ${k.km ? fila('Kilómetros recorridos', miles(k.km) + ' km') + fila('Costo por km', pesos(k.costo / k.km)) : ''}</table>` : ''}
  </section>
  <h2 class="grupo">Gastos del viaje <small>${k.gs.length}</small></h2>
  ${k.gs.length ? tablaGastos(k.c, k.gs) : '<p class="nada">Todavía no hay recibos de este viaje.</p>'}
  <div class="botonera no-imprimir">
    ${k.c ? `<button class="btn" data-acc="gastoViaje" data-id="${v.id}">${icono('camara')} Añadir gasto del viaje</button>` : ''}
    ${gerencia && abierto ? `<button class="btn sec" data-acc="liquidar" data-id="${v.id}">${icono('check')} Liquidar y cerrar</button>` : ''}
    <button class="btn sec" data-acc="imprimir">Imprimir</button>
    ${gerencia ? `<button class="btn sec" data-acc="viaje" data-id="${v.id}">Editar datos</button>
      <button class="btn peligro-sec" data-acc="borrarViaje" data-id="${v.id}">Borrar</button>` : ''}</div>`;
}

function dlgViaje(v) {
  const nuevo = !v;
  v ??= { carro: activos()[0]?.id, conductor: '', destino: '', contrato: '', salida: hoy(), regreso: '', kmSalida: '', anticipo: '', cobrado: '', nota: '' };
  const conductores = D.personas.filter(p => p.rol === 'conductor').map(p => p.nombre);
  dialogo(nuevo ? 'Nuevo viaje' : 'Editar viaje', `
    ${campo('¿A dónde va?', entrada('destino', v.destino, 'required placeholder="Ej: Melgar"'))}
    <div class="dos">
      ${campo('Carro', opciones('carro', activos().map(c => [c.id, `${c.placa} · ${c.tipo}`]), v.carro))}
      ${campo('Conductor', entrada('conductor', v.conductor, 'list="lista-conductores" placeholder="Vacío = el del carro"'))}
      ${campo('Sale el', `<input type="date" name="salida" value="${v.salida}" required>`)}
      ${campo('Regresa el', `<input type="date" name="regreso" value="${v.regreso || ''}">`)}
      ${campo('Plata que se le entrega al conductor', entrada('anticipo', v.anticipo ? miles(v.anticipo) : '', 'inputmode="numeric" placeholder="Ej: 800.000"'))}
      ${campo('Valor cobrado al cliente', entrada('cobrado', v.cobrado ? miles(v.cobrado) : '', 'inputmode="numeric" placeholder="Opcional"'))}
      ${campo('Kilometraje al salir', entrada('kmSalida', v.kmSalida ? miles(v.kmSalida) : '', 'inputmode="numeric" placeholder="Vacío = el último anotado"'))}
      ${campo('Contrato', opciones('contrato', [['', 'Ninguno'], ...D.contratos.filter(k => vigente(k) || k.id === v.contrato).map(k => [k.id, k.nombre])], v.contrato))}</div>
    <datalist id="lista-conductores">${conductores.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${nuevo ? casilla('calendario', true, 'Anotar el carro como ocupado en el calendario esos días') : ''}
    ${campo('Nota', entrada('nota', v.nota))}`,
    x => {
      const c = carro(x.carro);
      if (x.regreso && x.regreso < x.salida) return avisar('"Regresa" tiene que ser después de "Sale"'), false;
      Object.assign(v, {
        destino: x.destino.trim(), carro: x.carro, conductor: x.conductor.trim() || c?.conductor || '', salida: x.salida, regreso: x.regreso,
        anticipo: entero(x.anticipo), cobrado: entero(x.cobrado), kmSalida: entero(x.kmSalida) || (c ? kmActual(c) : 0), contrato: x.contrato, nota: x.nota.trim(),
      });
      if (!nuevo) return guardarYMostrar();
      Object.assign(v, { id: uid(), estado: 'abierto', kmRegreso: 0, liquidadoEl: '' });
      D.viajes.push(v);
      if (x.calendario && c) for (let d = v.salida; d <= (v.regreso || v.salida) && diasHasta(d) - diasHasta(v.salida) < 60; d = sumarDias(d, 1))
        D.agenda[c.id + '|' + d] ??= { estado: 'ocupado', que: 'Viaje a ' + v.destino, conductor: v.conductor, nota: '', contrato: v.contrato || undefined };
      location.hash = `#/viaje/${v.id}`;
      guardarYMostrar('Viaje creado');
    }, { guardar: nuevo ? 'Crear viaje' : 'Guardar' });
}

function dlgLiquidar(v) {
  const k = cuentasViaje(v);
  dialogo(`Liquidar viaje a ${esc(v.destino)}`, `
    <p class="grande">${k.saldo >= 0 ? `El conductor debe devolver <b>${pesos(k.saldo)}</b>.` : `La empresa le debe al conductor <b>${pesos(-k.saldo)}</b>.`}</p>
    <p class="ayuda">Revise que estén todos los recibos del viaje antes de cerrar.</p>
    <div class="dos">
      ${campo('Kilometraje al regresar', entrada('km', '', `inputmode="numeric" placeholder="${v.kmSalida ? 'Salió con ' + miles(v.kmSalida) : 'Ej: 86.000'}"`))}
      ${campo('Fecha de regreso', `<input type="date" name="regreso" value="${v.regreso && v.regreso <= hoy() ? v.regreso : hoy()}" required>`)}</div>`,
    x => {
      const km = entero(x.km);
      if (km && v.kmSalida && km < v.kmSalida) return avisar('El kilometraje de regreso es menor que el de salida'), false;
      Object.assign(v, { estado: 'liquidado', liquidadoEl: hoy(), regreso: x.regreso, kmRegreso: km });
      if (km && k.c && km > kmActual(k.c)) k.c.lecturas.push({ fecha: x.regreso, km, nota: 'Regreso del viaje a ' + v.destino });
      guardarYMostrar('Viaje liquidado');
    }, { guardar: 'Liquidar y cerrar' });
}

function avisosExtra() {
  const l = avisosMecanica();
  for (const b of D.bombas) {
    const s = saldoBomba(b);
    if (s.saldo <= 0 || (s.dias !== null && s.dias < 7)) l.push({
      nivel: s.saldo <= 0 ? 'mal' : 'pronto', etq: 'Bomba', titulo: `Saldo en ${b.nombre}`,
      texto: s.saldo <= 0 ? `Sin saldo (${pesos(s.saldo)})` : `Quedan ${pesos(s.saldo)}: alcanza para unos ${plural(Math.floor(s.dias), 'día')}`, ir: '#/cuentas/bombas',
    });
  }
  for (const v of D.viajes) if (v.estado !== 'liquidado' && v.regreso && v.regreso < hoy())
    l.push({ nivel: 'pronto', c: carro(v.carro), etq: 'Viaje', titulo: `Liquidar el viaje a ${v.destino}`, texto: `Regresó el ${fmtFecha(v.regreso)}`, ir: `#/viaje/${v.id}` });
  return l;
}

Object.assign(ACC, {
  recibo: ({ id }) => dlgRecibo(carro(id)),
  verRecibo: ({ id, r }) => { const c = carro(id); dlgVerRecibo(c, c.recibos.find(x => x.id === r)); },
  cMes: ({ n }) => {
    const [y, m] = ui.cMes.split('-').map(Number), anual = ui.cModo !== 'mes';
    ui.cMes = anual ? `${y + +n}-${pad(m)}` : iso(new Date(y, m - 1 + +n, 1)).slice(0, 7);
    render();
  },
  cModo: ({ v }) => { ui.cModo = v; render(); },
  celda: ({ i, j }) => dlgCelda(ui.cuadro.datos[i], D.conceptos[j]),
  csv: () => {
    const { titulo, datos } = ui.cuadro, cols = D.conceptos, limpio = s => s.replace(/<[^>]+>/g, '');
    const filas = [['', ...cols, 'Total', 'Km', 'Gasto por km'],
    ...datos.map(d => [limpio(d.etq), ...d.vals, d.total, d.km || '', d.km ? Math.round(d.total / d.km) : '']),
    ['Total', ...cols.map((_, i) => sum(datos.map(d => d.vals[i]))), sum(datos.map(d => d.total)), sum(datos.map(d => d.km)) || '', '']];
    descargar('\ufeff' + filas.map(f => f.map(x => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\r\n'), `cuentas-${titulo.toLowerCase().replace(/\s+/g, '-')}.csv`, 'text/csv');
    avisar('✓ Descargado: se abre con Excel');
  },
  bomba: ({ id }) => dlgBomba(D.bombas.find(b => b.id === id)),
  abonar: ({ id }) => dlgAbono(D.bombas.find(b => b.id === id)),
  viaje: ({ id }) => dlgViaje(D.viajes.find(v => v.id === id)),
  gastoViaje: ({ id }) => { const v = D.viajes.find(x => x.id === id); dlgRecibo(carro(v.carro), null, { viaje: v.id, pago: 'conductor' }); },
  liquidar: ({ id }) => dlgLiquidar(D.viajes.find(v => v.id === id)),
  imprimir: () => window.print(),
  borrarViaje: async ({ id }) => {
    const v = D.viajes.find(x => x.id === id);
    if (!await confirmar(`¿Borrar el viaje a ${esc(v.destino)}? Sus recibos se quedan en el carro.`)) return;
    D.carros.forEach(c => c.recibos.forEach(r => { if (r.viaje === id) r.viaje = ''; }));
    D.viajes = D.viajes.filter(x => x !== v); location.hash = '#/cuentas/viajes'; guardarYMostrar('Borrado');
  },
});

// ---------- Ejemplo: 90 días de tanqueos, gastos, bombas y viajes ----------
function cargarEjemploCuentas() {
  normalizar();
  const azar = (a, b) => a + Math.floor(Math.random() * (b - a));
  const rec = (fecha, concepto, monto, extra = {}) => ({ id: uid(), fecha, concepto, monto, nota: '', foto: '', pago: 'empresa', viaje: '', galones: 0, km: 0, lleno: false, mant: '', ...extra });
  const bomba = (nombre, recarga) => { const b = { id: uid(), nombre, nota: '', abonos: [] }; D.bombas.push(b); return { b, recarga, saldo: 0 }; };
  const terpel = bomba('Terpel Av. Boyacá', 2000000), primax = bomba('Primax Calle 80', 1000000);
  const PERFIL = { Van: [20, 32], Buseta: [30, 20], 'Microbús': [26, 22], Bus: [50, 13], Camioneta: [18, 30] }; // [galones del tanque, km por galón]
  const precio = 11800; // ACPM por galón, aproximado
  const flota = activos().map((c, i) => {
    const [tanque, rend] = PERFIL[c.tipo] || [20, 28];
    Object.assign(c, { tanque, combustible: 'ACPM' });
    return { c, rend, km: azar(60000, 180000), nivel: tanque * .7, cuenta: i % 2 ? primax : terpel, colegio: contratosDe(c).some(k => k.tipo === 'Colegio') };
  });
  for (let d = -90; d <= 0; d++) {
    const fecha = sumarDias(hoy(), d), dia = aFecha(fecha).getDay();
    for (const e of flota) {
      const { c } = e, kmDia = dia === 0 || (e.colegio && dia === 6) ? 0 : azar(50, 130);
      e.km += kmDia; e.nivel -= kmDia / e.rend;
      if (e.nivel < c.tanque * .3) {
        const galones = Math.round((c.tanque - e.nivel) * 10) / 10, monto = Math.round(galones * precio / 100) * 100;
        if (e.cuenta.saldo < monto) { e.cuenta.b.abonos.push({ id: uid(), fecha, valor: e.cuenta.recarga, nota: 'Abono' }); e.cuenta.saldo += e.cuenta.recarga; }
        e.cuenta.saldo -= monto;
        c.recibos.push(rec(fecha, 'Combustible', monto, { galones, km: e.km, lleno: true, pago: 'bomba:' + e.cuenta.b.id }));
        e.nivel = c.tanque;
      }
      if (kmDia && Math.random() < .3) c.recibos.push(rec(fecha, 'Peajes', [11800, 13500, 21000][azar(0, 3)]));
      if (dia === 1 && Math.random() < .6) c.recibos.push(rec(fecha, 'Aseo y lavado', 25000));
      if (fecha.endsWith('-05')) {
        c.recibos.push(rec(fecha, 'Parqueadero', 180000));
        if (e.colegio) c.recibos.push(rec(fecha, 'Monitora', 1300000));
      }
      if (d % 15 === 0) c.lecturas.push({ fecha, km: e.km, nota: '' });
    }
  }
  for (const { c, km } of flota) {
    const m = n => c.mant.find(x => x.nombre.startsWith(n));
    Object.assign(m('Cambio de aceite'), { ultimoKm: km - azar(1500, 5600), ultimaFecha: sumarDias(hoy(), -azar(20, 100)) });
    Object.assign(m('Filtro de aire'), { ultimoKm: km - azar(2000, 9900), ultimaFecha: sumarDias(hoy(), -azar(30, 300)) });
    Object.assign(m('Alineación'), { ultimoKm: km - azar(1000, 10400), ultimaFecha: sumarDias(hoy(), -azar(20, 170)) });
    Object.assign(m('Revisión de frenos'), { ultimoKm: km - azar(1000, 9000), ultimaFecha: sumarDias(hoy(), -azar(20, 160)) });
    m('Cambio de aceite').ultimoKm > km - 2500 && c.recibos.push(rec(m('Cambio de aceite').ultimaFecha, 'Mantenimiento', 320000, { mant: m('Cambio de aceite').id, nota: 'Aceite 15W40 y filtro' }));
  }
  // Un viaje en curso y uno ya liquidado (anticipo 700.000 − gastos 612.000 = devuelve 88.000)
  const porPlaca = p => D.carros.find(c => c.placa === p);
  const [tkl, tpa] = [porPlaca('TKL 905'), porPlaca('TPA 873')];
  const viaje = (c, destino, salida, regreso, anticipo, cobrado, extra) => {
    const v = { id: uid(), carro: c.id, conductor: c.conductor, destino, contrato: '', salida, regreso, kmSalida: 0, kmRegreso: 0, anticipo, cobrado, nota: '', estado: 'abierto', liquidadoEl: '', ...extra };
    D.viajes.push(v); return v;
  };
  if (tkl) {
    const v = viaje(tkl, 'Melgar', sumarDias(hoy(), -1), sumarDias(hoy(), 3), 800000, 3200000, { contrato: D.contratos.find(k => k.nombre === 'Viaje a Melgar')?.id || '' });
    v.kmSalida = kmActual(tkl) - 150;
    tkl.recibos.push(rec(v.salida, 'Peajes', 21000, { pago: 'conductor', viaje: v.id }), rec(v.salida, 'Peajes', 21000, { pago: 'conductor', viaje: v.id }),
      rec(hoy(), 'Viáticos', 120000, { pago: 'conductor', viaje: v.id, nota: 'Almuerzos' }), rec(hoy(), 'Parqueadero', 15000, { pago: 'conductor', viaje: v.id }));
  }
  if (tpa) {
    const v = viaje(tpa, 'Villa de Leyva', sumarDias(hoy(), -25), sumarDias(hoy(), -23), 700000, 2600000, { estado: 'liquidado', liquidadoEl: sumarDias(hoy(), -22), kmSalida: 95000, kmRegreso: 95360 });
    const g = (dia, concepto, monto, nota = '') => tpa.recibos.push(rec(sumarDias(v.salida, dia), concepto, monto, { pago: 'conductor', viaje: v.id, nota }));
    g(0, 'Peajes', 18000); g(0, 'Peajes', 18000); g(2, 'Peajes', 18000); g(2, 'Peajes', 18000);
    g(1, 'Combustible', 330000, 'Tanqueo en carretera'); g(1, 'Viáticos', 180000, 'Comida y hospedaje'); g(1, 'Parqueadero', 30000);
  }
  D.personas.push(
    { id: uid(), nombre: 'Carlos Pérez', rol: 'conductor', telefono: '', carro: porPlaca('WMK 214')?.id || '' },
    { id: uid(), nombre: 'Sandra Díaz', rol: 'monitora', telefono: '', carro: porPlaca('WMK 214')?.id || '' },
    { id: uid(), nombre: 'Jorge Ramírez', rol: 'conductor', telefono: '', carro: tpa?.id || '' },
    { id: uid(), nombre: 'Paula Gómez', rol: 'empleado', telefono: '', carro: '' });
}

const ejemploSinCuentas = ACC.ejemplo;
ACC.ejemplo = (...a) => { const listo = ejemploSinCuentas(...a); cargarEjemploCuentas(); guardar(); render(); return listo; };
