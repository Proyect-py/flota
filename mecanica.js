'use strict';
// Mecánica y combustible de cada carro: kilometraje, mantenimientos por km o por tiempo
// (lo que llegue primero, como en cualquier plan de mantenimiento preventivo de flotas),
// tanqueos, rendimiento real (km por galón) y cuánto combustible le queda.

// [nombre, cada cuántos km, cada cuántos meses] — valores típicos; se cambian por carro
const MANT_BASE = [
  ['Cambio de aceite y filtro', 5000, 6], ['Filtro de aire', 10000, 12], ['Filtro de combustible', 20000, 12],
  ['Rotación de llantas', 10000, 0], ['Alineación y balanceo', 10000, 6], ['Revisión de frenos', 10000, 6],
  ['Líquido de frenos', 0, 24], ['Refrigerante', 40000, 24], ['Correa de repartición', 60000, 48],
  ['Batería (revisión)', 0, 12], ['Cambio de llantas', 50000, 0],
];
const MANT_CONCEPTOS = ['Mantenimiento', 'Repuestos', 'Llantas'];

const miles = n => Math.round(n).toLocaleString('es-CO');
const decimal = n => (Math.round(n * 10) / 10).toLocaleString('es-CO');
const sumarMeses = (s, n) => { const d = aFecha(s); d.setMonth(d.getMonth() + n); return iso(d); };
const tieneKm = m => m.ultimoKm !== '' && m.ultimoKm != null;

// Galones y rendimiento llevan decimales: "12,5" y "12.5" → 12.5; "12.345" (así sale en la bomba) → 12.345
function numero(v) {
  let s = String(v ?? '').trim().replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return Number(s) || 0;
}
// Pesos y kilómetros van sin decimales: "150.000", "150,000" y "$150000" → 150000
const entero = v => Number(String(v ?? '').trim().replace(/[.,]\d{1,2}$/, '').replace(/\D/g, '')) || 0;

// Completa los campos nuevos en carros guardados antes de que existieran
function normalizar() {
  for (const c of D.carros) {
    c.lecturas ??= []; c.combustible ??= 'ACPM'; c.tanque ??= ''; c.rendimientoManual ??= '';
    c.mant ??= MANT_BASE.map(([nombre, cadaKm, cadaMeses]) => ({ id: uid(), nombre, cadaKm, cadaMeses, ultimoKm: '', ultimaFecha: '' }));
    c.recibos.forEach(r => r.id ??= uid());
  }
  D.bombas.forEach(b => b.abonos.forEach(a => a.id ??= uid()));
}

// ---------- Kilometraje ----------
// Cada lectura del tablero y cada recibo con km es un punto (fecha, km)
const puntosKm = c => [...c.lecturas, ...c.recibos.filter(r => r.km)].map(p => ({ fecha: p.fecha, km: +p.km }))
  .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.km - b.km);
const kmActual = c => Math.max(0, ...puntosKm(c).map(p => p.km));

function kmPorDia(c) {
  const todos = puntosKm(c), recientes = todos.filter(p => p.fecha >= sumarDias(hoy(), -120));
  const ps = recientes.length >= 2 ? recientes : todos;
  if (ps.length < 2) return 0;
  const dias = diasHasta(ps.at(-1).fecha) - diasHasta(ps[0].fecha);
  return dias > 0 ? Math.max(0, (ps.at(-1).km - ps[0].km) / dias) : 0;
}

// Km recorridos entre dos fechas (incluidas): último km del periodo menos el último de antes
function kmEntre(c, desde, hasta) {
  const ps = puntosKm(c);
  const inicio = ps.filter(p => p.fecha < desde).at(-1) || ps.find(p => p.fecha >= desde && p.fecha <= hasta);
  const fin = ps.filter(p => p.fecha <= hasta).at(-1);
  return inicio && fin && fin.km > inicio.km ? fin.km - inicio.km : 0;
}

// ---------- Mantenimientos ----------
function estadoMant(c, m) {
  const km = kmActual(c), kpd = kmPorDia(c), ops = [];
  if (m.cadaKm && tieneKm(m)) {
    const falta = +m.ultimoKm + +m.cadaKm - km, dias = kpd > 0 ? Math.round(falta / kpd) : null;
    ops.push({
      k: falta <= 0 ? 'mal' : falta <= Math.max(500, m.cadaKm * .1) ? 'pronto' : 'ok', orden: dias ?? falta / 100,
      t: falta <= 0 ? `Toca ya: se pasó ${miles(-falta)} km` : `Faltan ${miles(falta)} km${dias !== null ? ` (unos ${plural(dias, 'día')})` : ''}`,
    });
  }
  if (m.cadaMeses && m.ultimaFecha) {
    const prox = sumarMeses(m.ultimaFecha, +m.cadaMeses), dias = diasHasta(prox);
    ops.push({ k: dias <= 0 ? 'mal' : dias <= 15 ? 'pronto' : 'ok', orden: dias, t: dias <= 0 ? `Toca ya: era para el ${fmtFecha(prox)}` : `Antes del ${fmtFecha(prox)}` });
  }
  if (!ops.length) return { k: 'sin', t: 'Falta anotar cuándo se hizo la última vez' };
  const peso = { mal: 0, pronto: 1, ok: 2 };
  return ops.sort((a, b) => peso[a.k] - peso[b.k] || a.orden - b.orden)[0];
}

// ---------- Combustible ----------
const tanqueos = c => c.recibos.filter(r => r.concepto === 'Combustible' && r.galones > 0)
  .sort((a, b) => (a.km || 0) - (b.km || 0) || a.fecha.localeCompare(b.fecha));

// Rendimiento real: km entre el primer y el último tanqueo a tanque lleno ÷ galones echados entre ellos
function rendimiento(c) {
  const ts = tanqueos(c).filter(t => t.km && t.fecha >= sumarDias(hoy(), -180));
  const llenos = ts.flatMap((t, i) => t.lleno ? [i] : []);
  if (llenos.length >= 2) {
    const a = llenos[0], b = llenos.at(-1);
    const gal = ts.slice(a + 1, b + 1).reduce((s, t) => s + t.galones, 0), km = ts[b].km - ts[a].km;
    if (gal > 0 && km > 0) return { valor: km / gal, real: true };
  }
  return c.rendimientoManual ? { valor: +c.rendimientoManual, real: false } : null;
}

// Combustible estimado: tanque lleno en el último "lleno", menos lo gastado por km, más lo echado después
function nivelCombustible(c) {
  const ts = tanqueos(c).filter(t => t.km), rend = rendimiento(c), tanque = +c.tanque;
  const i = ts.findLastIndex(t => t.lleno);
  if (!tanque || !rend || i < 0) return null;
  const echado = ts.slice(i + 1).reduce((s, t) => s + t.galones, 0);
  const gastado = (kmActual(c) - ts[i].km) / rend.valor;
  const gal = Math.min(tanque, Math.max(0, tanque - gastado + echado));
  const kpd = kmPorDia(c), km = gal * rend.valor;
  return { gal, pct: gal / tanque, km, dias: kpd ? km / kpd : null, desde: ts[i] };
}

function avisosMecanica() {
  const l = [];
  for (const c of activos()) {
    for (const m of c.mant) {
      const s = estadoMant(c, m);
      if (s.k === 'mal' || s.k === 'pronto') l.push({ nivel: s.k, c, titulo: m.nombre, texto: s.t, ir: `#/carro/${c.id}/mecanica` });
    }
    const n = nivelCombustible(c);
    if (n && n.pct < .25) l.push({ nivel: n.pct < .1 ? 'mal' : 'pronto', c, titulo: 'Toca tanquear', texto: `Le quedan unos ${decimal(n.gal)} galones (${Math.round(n.pct * 100)} %)`, ir: `#/carro/${c.id}/combustible` });
  }
  return l;
}

// ---------- Pestaña Mecánica ----------
function subMecanica(c) {
  const km = kmActual(c), kpd = kmPorDia(c), peso = { mal: 0, pronto: 1, sin: 2, ok: 3 };
  const items = c.mant.map(m => ({ m, s: estadoMant(c, m) })).sort((a, b) => peso[a.s.k] - peso[b.s.k]);
  const hayRutas = D.recorridos.some(r => r.km && (!r.carro || r.carro === c.id));
  const cada = m => [m.cadaKm ? `Cada ${miles(m.cadaKm)} km` : '', m.cadaMeses ? `cada ${plural(+m.cadaMeses, 'mes', 'meses')}` : ''].filter(Boolean).join(' o ');
  const ultima = m => [m.ultimaFecha && fmtFecha(m.ultimaFecha), tieneKm(m) && `${miles(m.ultimoKm)} km`].filter(Boolean).join(', ');
  return `<div class="totales">
      <div><span>Kilometraje actual</span><b>${km ? miles(km) + ' km' : 'Sin anotar'}</b></div>
      <div><span>Recorre en promedio</span><b>${kpd ? miles(kpd) + ' km al día' : '—'}</b></div></div>
    <div class="botonera tope">
      <button class="btn" data-acc="lectura" data-id="${c.id}">Anotar kilometraje</button>
      ${hayRutas ? `<button class="btn sec" data-acc="sumarRecorrido" data-id="${c.id}">${icono('recorridos')} Sumar un recorrido hecho</button>` : ''}</div>
    <h2 class="grupo">Mantenimientos</h2>
    <p class="ayuda">Cada uno se hace cada tantos kilómetros o meses, lo que llegue primero. Al guardar un recibo de mantenimiento se actualiza solo.</p>
    <div class="filas">${items.map(({ m, s }) => `<div class="fila ${s.k}">
      <div class="texto"><b>${esc(m.nombre)}</b><span class="badge ${s.k}">${s.t}</span>
        <small>${cada(m)}${ultima(m) ? ` · Última vez: ${ultima(m)}` : ''}</small></div>
      <div class="mover"><button class="btn chico" data-acc="mantHecho" data-id="${c.id}" data-m="${m.id}">Ya se hizo</button>
        <button class="btn sec chico" data-acc="mant" data-id="${c.id}" data-m="${m.id}">Cambiar</button></div></div>`).join('')}</div>
    <button class="btn sec" data-acc="mant" data-id="${c.id}">${icono('mas')} Añadir otro mantenimiento</button>
    ${c.lecturas.length ? `<details class="hechos"><summary>Kilometrajes anotados (${c.lecturas.length})</summary><ul class="proximos">${c.lecturas.slice()
      .sort((a, b) => b.fecha.localeCompare(a.fecha)).map(l => `<li><b>${fmtFecha(l.fecha)}</b> ${miles(l.km)} km${l.nota ? ' · ' + esc(l.nota) : ''}</li>`).join('')}</ul></details>` : ''}`;
}

// ---------- Pestaña Combustible ----------
function subCombustible(c) {
  const n = nivelCombustible(c), r = rendimiento(c), ts = tanqueos(c).sort(masNuevo);
  const mes = hoy().slice(0, 7), delMes = ts.filter(t => t.fecha.startsWith(mes));
  const kmMes = kmEntre(c, mes + '-01', hoy()), valorMes = delMes.reduce((s, t) => s + t.monto, 0);
  const k = n && (n.pct < .1 ? 'mal' : n.pct < .25 ? 'pronto' : 'ok');
  return `${n ? `<div class="tanque ${k}">
      <div class="medidor" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(n.pct * 100)}" aria-label="Combustible estimado"><span style="width:${Math.round(n.pct * 100)}%"></span></div>
      <p class="grande"><b>${k !== 'ok' ? 'Toca tanquear. ' : ''}Le quedan unos ${decimal(n.gal)} galones</b> (${Math.round(n.pct * 100)} % del tanque)</p>
      <p>Alcanza para unos <b>${miles(n.km)} km</b>${n.dias !== null ? `, más o menos <b>${plural(Math.max(0, Math.round(n.dias)), 'día')}</b> de trabajo normal` : ''}.</p>
      <small>Es un cálculo: parte del último tanqueo a tanque lleno (${fmtFecha(n.desde.fecha)}, ${miles(n.desde.km)} km) y del kilometraje anotado después.</small></div>`
    : `<div class="cartel"><p>Para calcular cuánto combustible le queda, la app necesita:</p><ul>
      ${!+c.tanque ? '<li>El tamaño del tanque (botón "Datos del combustible").</li>' : ''}
      ${!r ? '<li>Dos tanqueos a tanque lleno con el kilometraje, o cuánto rinde (botón "Datos del combustible").</li>' : ''}
      ${tanqueos(c).some(t => t.lleno && t.km) ? '' : '<li>Al menos un tanqueo a tanque lleno con el kilometraje.</li>'}</ul></div>`}
    <div class="totales">
      <div><span>Rinde</span><b>${r ? `${decimal(r.valor)} km por galón` : '—'}</b><small>${r ? (r.real ? 'Calculado con los tanqueos' : 'Aproximado (lo puso usted)') : ''}</small></div>
      <div><span>Combustible este mes</span><b>${pesos(valorMes)}</b><small>${decimal(delMes.reduce((s, t) => s + t.galones, 0))} galones</small></div>
      <div><span>Combustible por km este mes</span><b>${kmMes && valorMes ? pesos(valorMes / kmMes) : '—'}</b><small>${kmMes ? miles(kmMes) + ' km recorridos' : ''}</small></div></div>
    <div class="botonera tope"><button class="btn" data-acc="tanqueo" data-id="${c.id}">${icono('mas')} Anotar tanqueo</button>
      <button class="btn sec" data-acc="datosComb" data-id="${c.id}">Datos del combustible</button></div>
    <h2 class="grupo">Tanqueos</h2>
    ${ts.length ? `<div class="tabla-simple"><table><thead><tr><th>Fecha</th><th class="der">Galones</th><th class="der">Valor</th><th class="der">Km</th><th>Lleno</th><th>Pagó</th></tr></thead>
      <tbody>${ts.map(t => `<tr data-acc="verRecibo" data-id="${c.id}" data-r="${t.id}"><td>${fmtFecha(t.fecha)}</td><td class="der">${decimal(t.galones)}</td><td class="der">${pesos(t.monto)}</td>
        <td class="der">${t.km ? miles(t.km) : '—'}</td><td>${t.lleno ? 'Sí' : 'No'}</td><td>${esc(nombrePago(t))}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="nada">Todavía no hay tanqueos anotados.</p>'}`;
}

// ---------- Ventanas ----------
function dlgLectura(c) {
  const actual = kmActual(c);
  dialogo(`Kilometraje de ${placa(c.placa)}`, `
    ${campo('¿Cuántos kilómetros marca el tablero?', entrada('km', '', `required inputmode="numeric" placeholder="${actual ? miles(actual) : 'Ej: 85.300'}"`), actual ? `El último anotado fue ${miles(actual)} km.` : '')}
    ${campo('Fecha', `<input type="date" name="fecha" value="${hoy()}" required>`)}
    ${campo('Nota', entrada('nota'))}`,
    v => {
      const km = entero(v.km);
      if (!km) return avisar('Escriba el kilometraje'), false;
      if (km < actual && v.fecha >= hoy()) return avisar(`Es menos que el último (${miles(actual)} km). Revise el número.`), false;
      c.lecturas.push({ fecha: v.fecha, km, nota: v.nota.trim() });
      guardarYMostrar('Kilometraje anotado');
    });
}

function dlgSumarRecorrido(c) {
  const rs = D.recorridos.filter(r => r.km && (!r.carro || r.carro === c.id)), actual = kmActual(c);
  dialogo('Sumar un recorrido hecho', `<p>Se le suman al carro los kilómetros del recorrido. Así la app calcula cuánto combustible le queda.</p>
    ${campo('Recorrido', `<select name="r">${rs.map(r => `<option value="${r.id}">${esc(r.nombre)} · ${decimal(r.km)} km</option>`).join('')}</select>`)}
    ${campo('¿Cuántas veces lo hizo?', entrada('veces', '1', 'type="number" min="1" max="60" inputmode="numeric"'), 'Ej: 2 si hizo la ruta de la mañana y la de la tarde.')}`,
    v => {
      if (!actual) return avisar('Primero anote una vez el kilometraje del carro'), false;
      const r = recorrido(v.r), veces = Math.max(1, +v.veces || 1), km = Math.round(actual + r.km * veces);
      c.lecturas.push({ fecha: hoy(), km, nota: `${r.nombre} × ${veces}` });
      guardarYMostrar(`Ahora va en ${miles(km)} km`);
    }, { guardar: 'Sumar' });
}

function dlgMant(c, m) {
  const nuevo = !m;
  m ??= { nombre: '', cadaKm: '', cadaMeses: '', ultimoKm: '', ultimaFecha: '' };
  dialogo(nuevo ? 'Añadir mantenimiento' : esc(m.nombre), `
    ${campo('Nombre', entrada('nombre', m.nombre, 'required placeholder="Ej: Cambio de aceite"'))}
    <div class="dos">
      ${campo('Cada cuántos km', entrada('cadaKm', m.cadaKm ? miles(m.cadaKm) : '', 'inputmode="numeric" placeholder="Ej: 5.000"'))}
      ${campo('Cada cuántos meses', entrada('cadaMeses', m.cadaMeses || '', 'type="number" min="0" inputmode="numeric"'))}
      ${campo('Última vez: kilometraje', entrada('ultimoKm', tieneKm(m) ? miles(m.ultimoKm) : '', 'inputmode="numeric"'))}
      ${campo('Última vez: fecha', `<input type="date" name="ultimaFecha" value="${m.ultimaFecha || ''}">`)}</div>
    <p class="ayuda">Deje vacío lo que no aplique. Por ejemplo, el líquido de frenos va solo por meses.</p>`,
    v => {
      Object.assign(m, { nombre: v.nombre.trim(), cadaKm: entero(v.cadaKm), cadaMeses: entero(v.cadaMeses), ultimoKm: v.ultimoKm.trim() ? entero(v.ultimoKm) : '', ultimaFecha: v.ultimaFecha });
      if (nuevo) c.mant.push({ id: uid(), ...m });
      guardarYMostrar();
    }, {
    botones: nuevo ? [] : [{
      texto: 'Quitar', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿Quitar "${esc(m.nombre)}" de este carro?`, 'Sí, quitar')) return false;
        c.mant = c.mant.filter(x => x !== m); guardarYMostrar('Quitado');
      }
    }]
  });
}

function dlgMantHecho(c, m) {
  const actual = kmActual(c);
  dialogo(`${esc(m.nombre)}: ya se hizo`, `<div class="dos">
      ${campo('Fecha', `<input type="date" name="fecha" value="${hoy()}" required>`)}
      ${campo('Kilometraje', entrada('km', actual ? miles(actual) : '', 'inputmode="numeric"'))}</div>
    <p class="ayuda">Si tiene el recibo, súbalo en Gastos como "Mantenimiento": queda la plata anotada y esto se actualiza solo.</p>`,
    v => {
      const km = entero(v.km);
      Object.assign(m, { ultimaFecha: v.fecha, ultimoKm: km || m.ultimoKm });
      if (km > actual) c.lecturas.push({ fecha: v.fecha, km, nota: m.nombre });
      guardarYMostrar('Anotado');
    });
}

function dlgDatosComb(c) {
  const coma = x => x ? String(x).replace('.', ',') : '';
  dialogo('Datos del combustible', `
    ${campo('Tipo de combustible', lista('combustible', ['ACPM', 'Gasolina', 'Gas', 'Eléctrico'], c.combustible))}
    <div class="dos">
      ${campo('Tamaño del tanque (galones)', entrada('tanque', coma(c.tanque), 'inputmode="decimal" placeholder="Ej: 20"'), 'Está en el manual. Una van suele tener de 18 a 25.')}
      ${campo('Rinde (km por galón)', entrada('rend', coma(c.rendimientoManual), 'inputmode="decimal" placeholder="Ej: 30"'), 'Solo mientras la app lo calcula con los tanqueos.')}</div>`,
    v => { Object.assign(c, { combustible: v.combustible, tanque: numero(v.tanque) || '', rendimientoManual: numero(v.rend) || '' }); guardarYMostrar(); });
}

Object.assign(ACC, {
  lectura: ({ id }) => dlgLectura(carro(id)),
  sumarRecorrido: ({ id }) => dlgSumarRecorrido(carro(id)),
  mant: ({ id, m }) => { const c = carro(id); dlgMant(c, c.mant.find(x => x.id === m)); },
  mantHecho: ({ id, m }) => { const c = carro(id); dlgMantHecho(c, c.mant.find(x => x.id === m)); },
  tanqueo: ({ id }) => dlgRecibo(carro(id), null, { concepto: 'Combustible' }),
  datosComb: ({ id }) => dlgDatosComb(carro(id)),
});
