'use strict';
// Cuentas: recibos (gastos) de cada carro, cuadro de gastos por carro y concepto,
// cuentas prepagadas en bombas y liquidación de viajes (anticipo del conductor contra sus recibos).

Object.assign(ui, { cMes: hoy().slice(0, 7), cModo: 'mes', cCarro: '', cuadro: null, gMes: '', viajesDe: '', abiertos: new Set() }); // gMes: '2026-12' un mes, '2026' el año, '' el que toque

const sum = xs => xs.reduce((s, x) => s + (x || 0), 0);
// Lo marcado `fuera` está anotado pero no se suma hasta que alguien lo acepte
const suma = rs => sum(rs.map(r => r.fuera ? 0 : r.monto));
const columna = k => D.conceptos.includes(k) ? k : (D.conceptos.includes('Varios') ? 'Varios' : D.conceptos.at(-1));
const varios = () => columna('');
const conceptosCon = k => !k || D.conceptos.includes(k) ? D.conceptos : [...D.conceptos, k];
const nombrePago = r => r.pago?.startsWith('bomba:') ? (D.bombas.find(b => 'bomba:' + b.id === r.pago)?.nombre || 'Bomba')
  : r.pago === 'conductor' ? 'Conductor (viaje)' : 'Empresa';
// Quién puso la plata: 'empresa', 'conductor' o 'bomba:…'. Cada recibo cae en uno solo.
const clavePago = r => r.pago === 'conductor' || r.pago?.startsWith('bomba:') ? r.pago : 'empresa';
const nombreMes = m => mayus(aFecha(m + '-01').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }).replace(' de ', ' '));
const liquidado = r => D.viajes.find(v => v.id === r.viaje)?.estado === 'liquidado';
const viajesAbiertos = c => D.viajes.filter(v => v.carro === c.id && v.estado !== 'liquidado');
const opciones = (nombre, items, valor) => `<select name="${nombre}">${items.map(([k, t]) => `<option value="${esc(k)}"${k === valor ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;

function descargar(texto, nombre, tipo) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([texto], { type: tipo })), download: nombre });
  a.click();
}

// Excel en español separa las columnas con punto y coma; el texto que empieza por = + - @ lo tomaría como fórmula
function descargarCsv(filas, nombre) {
  const celda = x => `"${(typeof x === 'string' ? x.replace(/^(?=[=+\-@])/, "'") : String(x)).replace(/"/g, '""')}"`;
  descargar('\ufeff' + filas.map(f => f.map(celda).join(';')).join('\r\n'), `${nombre.toLowerCase().replace(/\s+/g, '-')}.csv`, 'text/csv');
  avisar('✓ Descargado: se abre con Excel');
}

// ---------- Marcas: lo raro (amarillo) y lo que no se suma (rojo) ----------
// r.ojo dice qué le pasa; al resolverlo queda '' y no se vuelve a marcar. r.ojoDe = 'km': la duda es solo del kilometraje.
const marca = r => !r.ojo ? '' : r.fuera ? 'fuera' : r.ojoDe === 'km' ? 'km' : 'raro';
const MARCAS = {
  fuera: ['!', 'No se está sumando', 'Alguien tiene que decir si va o no. Mientras tanto no entra en los totales.'],
  raro: ['?', 'Raro, pero sí se suma', 'Ya está en los totales. Mire si está bien o corríjalo.'],
  km: ['?', 'Kilometraje que no cuadra', 'La plata está bien; lo que no cuadra es el kilometraje, y no se usó.'],
};
const signo = k => k ? `<span class="signo ${k}" aria-hidden="true">${MARCAS[k][0]}</span>` : '';
const porRevisar = cs => cs.flatMap(c => c.recibos.filter(marca).map(r => ({ c, r })));
const cuantasMarcas = rs => ['fuera', 'raro', 'km'].map(k => [k, rs.filter(r => marca(r) === k).length]).filter(([, n]) => n);
// Los kilometrajes salen aparte: no cambian ninguna cuenta
const faltanRevisar = () => porRevisar(D.carros).filter(x => marca(x.r) !== 'km').length + D.carros.filter(c => c.ojo && !c.retirado).length;
const listo = (r, x = {}) => Object.assign(r, { ojo: '' }, x);

function vRevisar() {
  const todos = porRevisar(D.carros), dudas = D.carros.filter(c => c.ojo && !c.retirado);
  const fila = ({ c, r }) => `<button type="button" class="gasto ${marca(r)}" data-acc="verRecibo" data-id="${c.id}" data-r="${r.id}">${signo(marca(r))}
    <span class="que"><b>${esc(c.placa)} · ${fmtFecha(r.fecha)}</b><small>${juntar([esc(r.concepto), esc(r.nota)])}</small></span><b class="valor">${pesos(r.monto)}</b></button>`;
  const boton = (k, t, accion, texto, sec = true) => `<button class="btn chico${sec ? ' sec' : ''}" data-acc="marcas" data-k="${k}" data-t="${esc(t)}" data-que="${accion}">${texto}</button>`;
  return `<a class="volver" href="#/cuentas/cuadro">${icono('atras')} Cuadro de cuentas</a>
  <h1>Por revisar <small>${faltanRevisar()}</small></h1>
  ${todos.length + dudas.length ? '<p class="ayuda">Toque cada uno para verlo, corregirlo o decir que está bien.</p>' : `<div class="vacio">${icono('check')}<h2>Todo está revisado</h2></div>`}
  ${['fuera', 'raro', 'km'].map(k => {
    const xs = todos.filter(x => marca(x.r) === k), g = new Map();
    xs.forEach(x => g.set(x.r.ojo, [...(g.get(x.r.ojo) || []), x]));
    return xs.length ? `<h2 class="grupo">${signo(k)} ${MARCAS[k][1]} <small>${xs.length}${k === 'km' ? '' : ' · ' + pesos(sum(xs.map(x => x.r.monto)))}</small></h2><p class="ayuda">${MARCAS[k][2]}</p>
    ${[...g].map(([t, l]) => `<details class="carpeta" data-grupo="ojo:${esc(t)}"${l.length < 4 || ui.abiertos.has('ojo:' + t) ? ' open' : ''}><summary>${icono('atras')}<span class="que"><b>${esc(t)}</b><small>${plural(l.length, 'gasto')}</small></span></summary>
      <div class="gastos">${l.sort((a, b) => a.c.placa.localeCompare(b.c.placa) || a.r.fecha.localeCompare(b.r.fecha)).map(fila).join('')}</div>
      ${l.length > 1 ? `<div class="botonera">${k === 'fuera' ? boton(k, t, 'sumar', 'Sumarlos todos', false) + boton(k, t, 'descartar', 'Descartarlos todos') : boton(k, t, 'bien', 'Todos están bien')}</div>` : ''}</details>`).join('')}` : '';
  }).join('')}
  ${dudas.length ? `<h2 class="grupo">${signo('raro')} Carros con algo por aclarar <small>${dudas.length}</small></h2>${dudas.map(c => ojoCarro(c, true)).join('')}` : ''}`;
}
const ojoCarro = (c, conPlaca) => c.ojo && puede('liquidar') ? `<div class="cartel ojo"><p>${conPlaca ? `<a href="#/carro/${c.id}/recibos">${esc(c.placa)}</a>: ` : ''}${esc(c.ojo)}</p><button class="btn sec chico" data-acc="carroBien" data-id="${c.id}">Ya está aclarado</button></div>` : '';
const leyenda = rs => (ks => ks.length ? `<p class="leyenda">${ks.map(([k]) => `<span>${signo(k)} ${MARCAS[k][1]}</span>`).join('')}</p>` : '')(cuantasMarcas(rs));

// Un valor muy distinto de lo que ese carro suele gastar: casi siempre es un número de más o de menos
function fueraDeLoNormal(c, concepto, monto, menos) {
  const xs = c.recibos.filter(r => r !== menos && r.concepto === concepto && !r.fuera && r.monto).map(r => r.monto).sort((a, b) => a - b);
  if (xs.length < 5) return 0;
  const medio = xs[Math.floor(xs.length / 2)], comb = concepto === 'Combustible';
  return monto > 3 * (comb ? medio : xs[xs.length - 1]) || (comb && monto < medio / 10) ? medio : 0;
}

// ---------- Qué va en cada columna ----------
// Una sola lista para todo: la leen las personas, la usa Flota para acomodar lo que se escribe, y es la que
// debe seguir la lectura de recibos. D.guia guarda lo que cambien; lo que no reconoce va a "Varios".
const GUIA = {
  Combustible: 'ACPM, diésel, gasolina, combustible, tanqueo, galones, gas vehicular, urea',
  Peajes: 'peaje, Flypass, Facilpass',
  Parqueadero: 'parqueadero, parqueo, garaje',
  'Aseo y lavado': 'lavada, lavado, lavar, limpiavidrios, aseo, enjuague, juagada, estopa, cera, bolsas, ambientador, brillar',
  Monitora: 'monitora, moni, sueldo monitora, sueldo moni',
  Conductor: 'conductor, condu, piloto, salario, sueldo, sobresueldo, seguridad social, porcentaje, recorrido, relevo, comisión, bono de aseo',
  'Viáticos': 'viáticos, almuerzo, comida, desayuno, cena, refrigerio, hotel, hospedaje',
  Mantenimiento: 'mantenimiento, aceite, engrase, frenos, filtro, eléctrico, latonería, pintura, muelle, motor, turbo, batería, aire acondicionado, mano de obra, mecánico, arreglo, graduar, soldar, soldadura, instalación, correa, buje, embrague, cardán, amortiguador, retenedor, rodamiento, válvula, manguera, guaya, radiador, refrigerante, bandas, bombillo, luces, pito, corneta, plumilla, limpiabrisas, parabrisas, vigía, silletería, forro, tornillo',
  Repuestos: 'repuesto, compra de repuestos',
  Llantas: 'llanta, despinche, despinchada, montallantas, montaje de llanta, montaje, regrabada, alineación, balanceo',
  'Papeles y seguros': 'SOAT, tecnomecánica, preventiva, póliza, seguro, todo riesgo, FUEC, impuesto',
  Varios: 'multa, comparendo, extintor, botiquín, avisos, calcomanía, cortinas, polarizado, accesorios, celular, transporte, administración, y todo lo que no sea claro',
};
const guiaDe = k => D.guia[k] ?? GUIA[k] ?? '';
// La columna de un gasto por su nombre: gana la palabra más larga ("bono de aseo" antes que "aseo"). '' = no se reconoce
function conceptoDe(texto) {
  const t = ' ' + nombrePlano(texto).replace(/[^a-z0-9ñ]+/g, ' '); let mejor = '', largo = 0;
  for (const k of D.conceptos) for (const p of [k, ...guiaDe(k).split(/[,;\n]/)]) {
    const x = nombrePlano(p).replace(/[^a-z0-9ñ]+/g, ' ').trim();
    if (x.length > largo && t.includes(' ' + x)) { mejor = k; largo = x.length; }
  }
  return mejor;
}
function dlgColumnas() {
  const cambiar = puede('configurar');
  dialogo('Qué va en cada columna', `<p>Cada gasto va en una sola columna, y por eso nada se suma dos veces. Al escribir el nombre de un gasto en un viaje, Flota busca estas palabras y escoge la columna. Siempre se puede cambiar a mano.</p>
    <dl class="datos columnas">${D.conceptos.map(k => `<div><dt>${esc(k)}</dt><dd>${esc(guiaDe(k)) || 'Sin palabras: solo se escoge a mano'}</dd></div>`).join('')}</dl>`, null, {
    botones: !cambiar ? [] : [{
      texto: 'Cambiar las palabras', accion: () => {
        dialogo('Cambiar las palabras', `<p class="ayuda">Separadas por coma. Para añadir o quitar columnas: Ajustes, "Listas".</p>${D.conceptos.map((k, i) => campo(esc(k), `<textarea name="g${i}" rows="2">${esc(guiaDe(k))}</textarea>`)).join('')}`,
          v => { D.guia = { ...D.guia, ...Object.fromEntries(D.conceptos.map((k, i) => [k, v['g' + i].trim()]).filter(([k, x]) => x !== guiaDe(k))) }; guardarYMostrar(); });
      }
    }]
  });
}

// ---------- Recibos ----------
const reciboNuevo = x => ({ id: uid(), fecha: hoy(), concepto: varios(), monto: 0, nota: '', foto: '', pago: 'empresa', viaje: '', galones: 0, lleno: false, km: 0, mant: '', ...x });
async function borrarRecibo(c, r) {
  if (!await confirmar(`¿Borrar este gasto${r.monto ? ` de ${pesos(r.monto)}` : ''}${r.foto ? ' y su foto' : ''}?`)) return false;
  if (r.foto) await Fotos.quitar(r.foto);
  c.recibos = c.recibos.filter(x => x !== r); guardarYMostrar('Borrado');
}
function dlgRecibo(c, r, pre = {}) {
  // Si el carro andaba de viaje en esa fecha, se propone como gasto del viaje
  const nuevo = !r, abierto = viajesAbiertos(c).find(v => v.salida <= (pre.fecha || hoy()));
  r ??= { fecha: hoy(), concepto: D.conceptos[0], monto: '', nota: '', foto: '', pago: abierto ? 'conductor' : 'empresa', viaje: abierto?.id || '', lleno: true, ...pre };
  const viajes = D.viajes.filter(v => v.id === r.viaje || v.carro === c.id && v.estado !== 'liquidado');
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
    ${campo('Nota', entrada('nota', r.nota))}
    ${r.fuera ? casilla('sumar', !!r.ojo, 'Sumarlo en las cuentas') : r.ojo ? casilla('revisado', true, 'Ya está revisado: quitar la marca') : ''}`,
    async v => {
      const monto = entero(v.monto);
      if (!monto) return avisar('Escriba el valor'), false;
      if (v.pago === 'conductor' && !v.viaje) return avisar('Elija de qué viaje es, o ponga que pagó la empresa'), false;
      const destino = carro(v.carro) || c, movido = destino !== c;
      const suele = (nuevo || monto !== r.monto) && fueraDeLoNormal(c, v.concepto, monto, r);
      if (suele && !await confirmar(`¿Son ${pesos(monto)}? En este carro, ${esc(v.concepto.toLowerCase())} suele ser de unos ${pesos(suele)}.`, 'Sí, está bien')) return false;
      if (movido && v.viaje && D.viajes.find(x => x.id === v.viaje)?.carro !== destino.id) return avisar('El viaje es de este carro: ponga "No" en viaje antes de pasar el recibo a otro carro'), false;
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
      if (v.sumar) listo(r, { fuera: false }); else if (v.revisado) listo(r);
      const m = c.mant.find(x => x.id === r.mant);
      if (m && (!m.ultimaFecha || r.fecha >= m.ultimaFecha)) Object.assign(m, { ultimaFecha: r.fecha, ultimoKm: r.km || m.ultimoKm });
      if (nuevo) c.recibos.push({ id: uid(), ...r });
      else if (movido) { c.recibos = c.recibos.filter(x => x !== r); destino.recibos.push(r); }
      ui.gMes = r.fecha.slice(0, 7);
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
  const v = D.viajes.find(x => x.id === r.viaje), cerrado = liquidado(r);
  const linea = (t, x) => x ? `<div><dt>${t}</dt><dd>${x}</dd></div>` : '';
  const k = marca(r), boton = (que, t, sec) => `<button type="button" class="btn chico${sec ? ' sec' : ''}" data-acc="marca" data-id="${c.id}" data-r="${r.id}" data-que="${que}">${t}</button>`;
  const cartel = !k && !r.fuera ? '' : `<div class="cartel marca ${k || 'sin'}"><p>${signo(k)} ${k ? MARCAS[k][1] : 'Descartado: no se suma'}</p>${k ? `<p class="porque">${esc(r.ojo)}</p>` : ''}
    ${cerrado || !puede('liquidar') ? '' : `<div class="botonera">${r.fuera ? boton('sumar', 'Sumarlo') + (k ? boton('corregir', 'Corregir', 1) + boton('descartar', 'Descartar', 1) : '') : boton('bien', 'Está bien así') + boton('corregir', 'Corregir', 1)}</div>`}</div>`;
  dialogo(`${pesos(r.monto)} · ${esc(r.concepto)}`, `${cartel}
    ${r.foto ? `<div class="visor"><img class="foto-grande" data-foto="${r.foto}" data-acc="zoom" alt="Foto del recibo. Toque para acercar"></div><p class="ayuda centro">Toque la foto para acercarla.</p>`
      : `<p class="cartel sin-recibo">${delExcel(r) ? 'Viene del Excel de la empresa, sin foto del recibo.' : 'Este gasto no tiene foto del recibo.'}</p>`}
    <dl class="datos">${linea('Carro', esc(c.placa))}${linea('Fecha', fmtFecha(r.fecha))}${linea('Pagó', esc(nombrePago(r)))}
      ${linea('Galones', r.galones ? decimal(r.galones) + (r.lleno ? ' (tanque lleno)' : '') : '')}${linea('Kilometraje', r.km ? miles(r.km) + ' km' : '')}
      ${linea('Viaje', v ? esc('A ' + v.destino) : '')}${linea('Nota', esc(r.nota))}${linea('Llegó por', { whatsapp: 'WhatsApp', excel: 'El Excel de la empresa' }[r.origen] || '')}</dl>
    ${cerrado ? '<p class="ayuda">El viaje ya está liquidado. Para cambiar este gasto, primero hay que volver a abrir el viaje.</p>' : ''}`, null, {
    botones: cerrado ? [] : [
      { texto: r.foto ? 'Editar' : 'Editar o añadir foto', accion: () => dlgRecibo(c, r) },
      ...!puede('borrarRecibo') ? [] : [{
        texto: 'Borrar', clase: 'peligro-sec', accion: () => borrarRecibo(c, r) }]]
  });
  cargarFotos();
}

// ---------- Lista de gastos: cada uno con la foto de su recibo; al tocarlo se abre en grande ----------
// Los gastos de antes de Flota llegaron de los Excel de la empresa: nunca tuvieron foto aquí y no cuentan como pendientes
const delExcel = r => r.origen === 'excel' && !r.foto;
const mini = r => `<span class="mini">${r.foto ? `<img data-foto="${r.foto}" alt="Foto del recibo">` : `<span class="falta-foto">${delExcel(r) ? 'Del Excel' : 'Sin foto'}</span>`}</span>`;
const juntar = xs => xs.filter(Boolean).join(' · ');

// Dentro de un grupo de concepto sobra repetir el concepto (el título es la fecha), y dentro de un viaje, el viaje
function filaGasto(c, r, conFecha, enViaje) {
  const v = !enViaje && D.viajes.find(x => x.id === r.viaje);
  const k = marca(r);
  return `<button type="button" class="gasto ${k || (r.fuera ? 'sin' : '')}" data-acc="verRecibo" data-id="${c.id}" data-r="${r.id}">${mini(r)}
    <span class="que"><b>${conFecha ? fmtFecha(r.fecha) : esc(r.concepto)}</b>
      <small>${juntar([!conFecha && fmtFecha(r.fecha), conFecha && columna(r.concepto) !== r.concepto && esc(r.concepto), esc(nombrePago(r)), v && 'Viaje a ' + esc(v.destino)])}</small>
      ${r.galones || r.km || r.nota ? `<small>${juntar([r.galones && decimal(r.galones) + ' gal' + (r.lleno ? ' (lleno)' : ''), r.km && miles(r.km) + ' km', esc(r.nota)])}</small>` : ''}
      ${k || r.fuera ? `<small class="estado">${signo(k)} ${k ? MARCAS[k][1] : 'Descartado: no se suma'}</small>` : ''}</span>
    <b class="valor">${pesos(r.monto)}</b></button>`;
}
// Sin carro (viajes), cada recibo busca el suyo
const listaGastos = (c, rs, conFecha = false) => `<div class="gastos">${rs.map(r => filaGasto(c || D.carros.find(x => x.recibos.includes(r)), r, conFecha, !c)).join('')}</div>`;

// ---------- Pestaña "Gastos" del carro: una hoja por mes, un renglón por día y una columna por tipo de gasto ----------
// Es la misma forma del Excel de la empresa. Se escribe en la casilla; lo que tiene varios gastos o una marca abre su lista.
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
function hojaDe(c) {
  if (ui.gMes) return ui.gMes;
  const meses = c.recibos.map(r => r.fecha.slice(0, 7)).filter(m => m <= hoy().slice(0, 7)).sort();
  return meses.at(-1) || hoy().slice(0, 7); // si este mes no tiene nada, abre en el último que sí
}
const gastosVistos = c => c.recibos.filter(r => r.fecha.startsWith(hojaDe(c))).sort(masNuevo);
const gastosDe = (c, f, k) => c.recibos.filter(r => r.fecha === f && columna(r.concepto) === k).sort(masNuevo);
// Cuentas de un carro entre dos fechas, columna por columna
function cuentasDe(c, desde, hasta) {
  const rs = c.recibos.filter(r => r.fecha >= desde && r.fecha <= hasta), cols = D.conceptos.map(k => rs.filter(r => columna(r.concepto) === k)), vals = cols.map(suma);
  return { rs, cols, vals, marcas: cols.map(x => cuantasMarcas(x).map(([m]) => m)), total: sum(vals) };
}
const cifra = v => v ? miles(v) : '<span class="cero">–</span>';

function subRecibos(c) {
  const hoja = hojaDe(c), anual = hoja.length === 4, y = hoja.slice(0, 4), rs = gastosVistos(c), escribe = puede('liquidar'), h = hoy();
  const sinFoto = rs.filter(r => !r.foto && !delExcel(r)).length, afuera = sum(rs.filter(r => r.fuera && r.ojo).map(r => r.monto)), dudas = porRevisar([c]);
  const anios = [...new Set([y, h.slice(0, 4), ...c.recibos.map(r => r.fecha.slice(0, 4))])].sort(), con = new Set(c.recibos.map(r => r.fecha.slice(0, 7)));
  const filas = anual ? MESES.map((_, i) => { const m = `${y}-${pad(i + 1)}`; return { m, ...cuentasDe(c, m + '-01', m + '-31'), km: kmEntre(c, m + '-01', m + '-31') }; })
    : Array.from({ length: new Date(y, hoja.slice(5), 0).getDate() }, (_, i) => { const f = `${hoja}-${pad(i + 1)}`; return { f, ...cuentasDe(c, f, f), km: Math.max(0, ...puntosKm(c).filter(p => p.fecha === f).map(p => p.km)) }; });
  const casillaDe = (d, k, j) => {
    const m = d.marcas[j].filter(x => x !== 'km'), xs = d.cols[j], tachado = !d.vals[j] && sum(xs.map(r => r.monto));
    const notas = xs.map(r => r.nota).filter(Boolean).join(', ');
    return `<td class="${m[0] || ''}"><button data-acc="${anual ? 'hoja' : 'casilla'}" ${anual ? `data-m="${d.m}"` : `data-id="${c.id}" data-f="${d.f}" data-j="${j}"`} class="${m.length ? 'con' : ''}${notas && !anual ? ' con-nota' : ''}"${notas && !anual ? ` title="${esc(notas)}"` : ''}><span class="signos">${m.map(signo).join('')}</span>${xs.length > 1 && !anual ? `<small class="veces">${xs.length}×</small>` : ''}${!anual && xs.some(r => r.foto) ? icono('camara') : ''}${tachado ? `<s>${miles(tachado)}</s>` : cifra(d.vals[j])}</button></td>`;
  };
  const cabeza = d => {
    if (anual) return `<a href="#/carro/${c.id}/recibos" data-acc="hoja" data-m="${d.m}">${mayus(aFecha(d.m + '-01').toLocaleDateString('es-CO', { month: 'long' }))}</a>`;
    return `<span class="dia"><b>${+d.f.slice(8)}</b> ${aFecha(d.f).toLocaleDateString('es-CO', { weekday: 'short' }).replace('.', '')}</span>`;
  };
  const detalle = d => juntar([...new Set(d.rs.map(r => r.nota).filter(Boolean))].map(esc));
  const totales = D.conceptos.map((_, j) => sum(filas.map(d => d.vals[j]))), km = sum(filas.map(d => d.km));
  despues.push(() => {
    const t = $('.hojas [aria-pressed=true]'), caja = $('.hojas');
    if (t) caja.scrollLeft = t.offsetLeft - caja.offsetLeft - caja.clientWidth / 2 + t.offsetWidth / 2;
    const dia = $('.hoja tr.hoy'), tabla = $('.hoja'); // hoy queda a la vista, menos si ya venían mirando otra parte
    if (dia && !tabla.scrollTop) tabla.scrollTop = dia.offsetTop - tabla.clientHeight / 2;
  });
  return `${ojoCarro(c)}
    <div class="hojas" role="group" aria-label="Mes">${anios.length > 1 ? `<select data-ui="gMes" aria-label="Año">${anios.map(a => `<option value="${a}${anual ? '' : hoja.slice(4)}"${a === y ? ' selected' : ''}>${a}</option>`).join('')}</select>` : ''}
      <button class="chip" data-acc="hoja" data-m="${y}" aria-pressed="${anual}">Todo ${y}</button>${MESES.map((t, i) => { const m = `${y}-${pad(i + 1)}`; return `<button class="chip${con.has(m) ? '' : ' vacia'}" data-acc="hoja" data-m="${m}" aria-pressed="${m === hoja}">${t}</button>`; }).join('')}</div>
    <div class="totales una"><div><span>Gastos de ${anual ? y : nombreMes(hoja).toLowerCase()}</span><b>${pesos(suma(rs))}</b>
      <small>${plural(rs.length, 'gasto')}${sinFoto ? ` · ${sinFoto} sin foto del recibo` : ''}${afuera ? ` · Sin sumar: ${pesos(afuera)}` : ''}</small></div>
      <button class="btn" data-acc="recibo" data-id="${c.id}">${icono('camara')} Con foto</button></div>
    <p class="ayuda">${anual ? 'Toque un mes para ver sus días.' : escribe ? 'Toque una casilla y escriba.' : 'Toque una casilla para ver sus recibos.'} <button class="enlace" data-acc="columnas">¿Qué va en cada columna?</button></p>
    ${leyenda(rs)}
    <div class="tabla cuadro hoja" data-guarda="${c.id}/${hoja}" tabindex="0" aria-label="Gastos de ${esc(c.placa)}"><table>
      <thead><tr><th class="esquina">${anual ? 'Mes' : 'Día'}</th><th class="tot">Total</th>${D.conceptos.map(k => `<th>${esc(k)}</th>`).join('')}<th>${anual ? 'Km recorridos' : 'Kilometraje'}</th>${anual ? '' : '<th>Detalle</th>'}</tr></thead>
      <tbody>${filas.map(d => `<tr class="${anual ? '' : (d.f === h ? 'hoy ' : '') + ([0, 6].includes(aFecha(d.f).getDay()) ? 'finde' : '')}"><th scope="row">${cabeza(d)}</th><td class="tot">${cifra(d.total)}</td>${D.conceptos.map((k, j) => casillaDe(d, k, j)).join('')}
        <td>${d.rs.some(r => marca(r) === 'km') ? signo('km') : ''}${cifra(d.km)}</td>${anual ? '' : `<td class="detalle">${d.rs.length ? `<button data-acc="gastosDia" data-id="${c.id}" data-f="${d.f}">${detalle(d) || 'Ver'}</button>` : ''}</td>`}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td class="tot">${cifra(sum(totales))}</td>${totales.map(v => `<td>${cifra(v)}</td>`).join('')}<td>${anual ? cifra(km) : ''}</td>${anual ? '' : '<td></td>'}</tr></tfoot></table></div>
    ${dudas.length && escribe ? `<details class="carpeta" data-grupo="ojo-carro"${ui.abiertos.has('ojo-carro') ? ' open' : ''}><summary>${icono('atras')}<span class="que"><b>${cuantasMarcas(dudas.map(x => x.r)).map(([k]) => signo(k)).join('')} Por revisar en este carro</b><small>${plural(dudas.length, 'gasto')}, de todos los meses</small></span></summary>${listaGastos(c, dudas.map(x => x.r).sort(masNuevo), true)}</details>` : ''}
    <div class="botonera"><button class="btn sec" data-acc="csvCarro" data-id="${c.id}">Descargar para Excel</button></div>`;
}

// ---------- Escribir en una casilla ----------
let escrita = null; // la que se está escribiendo: { c, f, j, k, r, valor, nota, viaje }
function abrirCasilla(c, f, j, otro) { // otro: un gasto más del mismo tipo y día
  cerrarCasilla();
  const k = D.conceptos[j], xs = otro ? [] : gastosDe(c, f, k), r = xs[0], b = $(`.hoja [data-f="${f}"][data-j="${j}"]`);
  if (!b) return;
  if (!puede('liquidar') || xs.length > 1 || (r && (marca(r) || r.fuera || liquidado(r) || r.concepto !== k))) return xs.length === 1 ? dlgVerRecibo(c, r) : dlgCelda({ c, desde: f, hasta: f }, k);
  const v = !r && viajesAbiertos(c).find(v => v.salida <= f && (v.regreso || f) >= f), td = b.closest('td');
  td.classList.add('escribe');
  td.innerHTML = `<input inputmode="numeric" autocomplete="off" enterkeyhint="done" value="${r?.monto ? miles(r.monto) : ''}" aria-label="${esc(k)}, ${fmtFecha(f)}">`;
  const barra = Object.assign(document.createElement('div'), { className: 'barra-casilla' });
  barra.innerHTML = `<p><b>${otro ? 'Otro gasto de ' : ''}${esc(k)}</b> · ${fmtFecha(f)}${r ? ` · Pagó: ${esc(nombrePago(r))}` : ''}</p>
    ${v ? casilla('delViaje', true, `Se pagó con la plata del viaje a ${esc(v.destino)}`) : ''}
    <input name="nota" value="${esc(r?.nota)}" placeholder="¿Qué fue? (opcional)" aria-label="¿Qué fue?" autocomplete="off">
    <div class="botonera">${r ? `<button type="button" class="btn sec" data-acc="casillaOtro">${icono('mas')} Otro gasto</button>` : ''}<button type="button" class="btn sec" data-acc="casillaMas">${icono('camara')} ${r?.foto ? 'Ver recibo' : 'Foto y más'}</button><button type="button" class="btn" data-acc="casillaLista">Listo</button></div>`;
  $('#main').append(barra);
  escrita = { c, f, j, k, r, valor: $('input', td), nota: $('[name=nota]', barra), viaje: $('[name=delViaje]', barra), v };
  escrita.valor.focus(); escrita.valor.select();
  td.scrollIntoView?.({ block: 'center', inline: 'center' });
}
function cerrarCasilla(guardarla = true) {
  if (!escrita) return;
  const { c, f, k, r, v, ...x } = escrita, monto = entero(x.valor.value), nota = x.nota.value.trim();
  escrita = null; ui.gMes = f.slice(0, 7);
  if (!guardarla || (r ? monto === r.monto && nota === (r.nota || '') : !monto)) { render(); if (guardarla && nota && !monto) avisar('No se guardó: falta el valor'); return; }
  if (r && !monto) { render(); return puede('borrarRecibo') ? void borrarRecibo(c, r) : undefined; }
  const suele = monto !== r?.monto && fueraDeLoNormal(c, k, monto, r);
  const g = r || reciboNuevo({ fecha: f, concepto: k, ...(x.viaje?.checked && { pago: 'conductor', viaje: v.id }) });
  Object.assign(g, { monto, nota });
  if (suele) g.ojo = `Es muy distinto de lo normal en este carro: ${k.toLowerCase()} suele ser de unos ${pesos(suele)}.`;
  if (!r) c.recibos.push(g);
  guardar(); render();
  if (suele) avisar(`Guardado en amarillo: suele ser de unos ${pesos(suele)}`);
}
// Tocar cualquier otra cosa guarda lo escrito, como en Excel
document.addEventListener('click', e => { if (escrita && !e.target.closest('.escribe, .barra-casilla, .toast')) cerrarCasilla(); }, true);
window.addEventListener('hashchange', () => cerrarCasilla());
window.addEventListener('pagehide', () => cerrarCasilla());
document.addEventListener('keydown', e => {
  if (!escrita || !e.target.closest('.escribe, .barra-casilla') || !['Enter', 'Escape', 'Tab'].includes(e.key) || e.target.closest('button')) return;
  const { c, f, j } = escrita, computador = window.matchMedia?.('(pointer: fine)').matches;
  if (e.key === 'Tab' && (!computador || !e.target.closest('.escribe'))) return;
  e.preventDefault();
  if (e.key === 'Escape') return cerrarCasilla(false);
  cerrarCasilla();
  // En el computador, Enter baja al día siguiente y Tab pasa a la columna del lado
  const [f2, j2] = e.key === 'Tab' ? [f, j + (e.shiftKey ? -1 : 1)] : [sumarDias(f, 1), j];
  if (computador && !$('dialog[open]') && f2.slice(0, 7) === f.slice(0, 7) && D.conceptos[j2] && gastosDe(c, f2, D.conceptos[j2]).length < 2) abrirCasilla(c, f2, j2);
});

// ---------- Pantalla Cuentas ----------
function vCuentas(sub) {
  const pest = [['cuadro', 'Cuadro', ' de gastos'], ['viajes', 'Viajes', ' y liquidaciones'], ['bombas', 'Bombas', ' de combustible']].filter(([k]) => k !== 'cuadro' || puede('cuadro'));
  if (sub === 'revisar' && puede('cuadro')) return vRevisar();
  if (!pest.some(([k]) => k === sub)) sub = pest[0][0];
  return `<h1 class="sobra">Cuentas</h1>
  <nav class="pestanas tres" aria-label="Secciones de cuentas">${pest.map(([k, t, resto]) => `<a href="#/cuentas/${k}"${k === sub ? ' aria-current="page"' : ''}><span>${t}<span class="solo-pc">${resto}</span></span></a>`).join('')}</nav>
  ${{ cuadro: subCuadro, viajes: subViajes, bombas: subBombas }[sub]()}`;
}

function subCuadro() {
  const [y, m] = ui.cMes.split('-').map(Number);
  const modos = [['mes', 'Un mes'], ['anio', 'Todo el año'], ['carro', 'Un carro<span class="solo-pc"> mes a mes</span>']];
  // Los retirados siguen aquí mientras tengan recibos
  const conCuentas = [...activos(), ...retirados().filter(c => c.recibos.length)];
  let filas, titulo;
  if (ui.cModo === 'carro') {
    const c = carro(ui.cCarro) || conCuentas[0];
    titulo = String(y);
    filas = c ? Array.from({ length: 12 }, (_, i) => ({ etq: mayus(new Date(y, i, 1).toLocaleDateString('es-CO', { month: 'long' })), c, desde: `${y}-${pad(i + 1)}-01`, hasta: iso(new Date(y, i + 1, 0)) })) : [];
  } else {
    const anual = ui.cModo === 'anio', desde = anual ? `${y}-01-01` : `${ui.cMes}-01`, hasta = anual ? `${y}-12-31` : iso(new Date(y, m, 0));
    titulo = anual ? String(y) : nombreMes(ui.cMes);
    filas = D.carros.filter(c => !c.retirado || c.recibos.some(r => r.fecha >= desde && r.fecha <= hasta))
      .sort((a, b) => a.placa.localeCompare(b.placa)).map(c => ({ etq: placa(c.placa) + (c.retirado ? ' <small>retirado</small>' : ''), c, desde, hasta }));
  }
  const datos = filas.map(f => ({ ...f, ...cuentasDe(f.c, f.desde, f.hasta), km: kmEntre(f.c, f.desde, f.hasta) }));
  ui.cuadro = { titulo, datos };
  const totCol = D.conceptos.map((_, i) => sum(datos.map(d => d.vals[i])));
  const total = sum(datos.map(d => d.total)), km = sum(datos.map(d => d.km));
  const n = cifra;
  const porKm = (t, k) => k && t ? miles(t / k) : '<span class="cero">–</span>';
  const celda = (d, v, i, j) => { const m = d.marcas[j].filter(k => k !== 'km'); return `<td class="${m[0] || ''}"><button data-acc="celda" data-i="${i}" data-j="${j}"${m.length ? ` class="con" title="${m.map(k => MARCAS[k][1]).join('. ')}"` : ''}><span class="signos">${m.map(signo).join('')}</span>${n(v)}</button></td>`; };
  const celdaKm = (d, i) => { const hay = d.rs.some(r => marca(r) === 'km'), t = d.km ? miles(d.km) : '<span class="cero">–</span>'; return `<td>${hay ? `<button class="con" data-acc="celdaKm" data-i="${i}" title="${MARCAS.km[1]}"><span class="signos">${signo('km')}</span>${t}</button>` : t}</td>`; };
  return `<div class="barra">
      <div class="mes"><button class="btn sec" data-acc="cMes" data-n="-1" aria-label="Anterior">${icono('atras')}</button><h2>${titulo}</h2>
        <button class="btn sec voltear" data-acc="cMes" data-n="1" aria-label="Siguiente">${icono('atras')}</button></div>
      <div class="chips">${modos.map(([k, t]) => `<button class="chip" data-acc="cModo" data-v="${k}" aria-pressed="${ui.cModo === k}">${t}</button>`).join('')}</div></div>
    ${ui.cModo === 'carro' ? `<label class="sel-contrato">Carro <select data-ui="cCarro">${conCuentas.map(c =>
      `<option value="${c.id}"${c === (carro(ui.cCarro) || conCuentas[0]) ? ' selected' : ''}>${esc(c.placa)}${c.retirado ? ' (retirado)' : ''}</option>`).join('')}</select></label>` : ''}
    ${(n => n ? `<a class="tira pronto siempre" href="#/cuentas/revisar">${icono('avisos')}<b>${plural(n, 'cosa')} por revisar</b><span>Ver</span>${icono('atras')}</a>` : '')(faltanRevisar())}
    <p class="ayuda">Valores en pesos. Toque una casilla para ver sus recibos o añadir uno, o ${{ mes: 'la placa para ver las cuentas de ese carro', anio: 'la placa para ver ese carro mes a mes', carro: 'el mes para ver sus cuentas completas' }[ui.cModo]}.</p>
    ${leyenda(datos.flatMap(d => d.rs))}
    <div class="tabla cuadro" tabindex="0" aria-label="Cuadro de gastos"><table>
      <thead><tr><th class="esquina">${ui.cModo === 'carro' ? 'Mes' : 'Carro'}</th><th class="tot solo-cel">Total</th>${D.conceptos.map(k => `<th>${esc(k)}</th>`).join('')}
        <th class="tot solo-pc">Total</th><th>Km</th><th>Gasto por km</th></tr></thead>
      <tbody>${datos.map((d, i) => `<tr><th scope="row"><a href="#/carro/${d.c.id}/recibos" data-acc="cuentasCarro" data-i="${i}">${d.etq}</a>${ui.cModo !== 'carro' && d.c.ojo ? signo('raro') : ''}</th><td class="tot solo-cel">${n(d.total)}</td>${d.vals.map((v, j) => celda(d, v, i, j)).join('')}
        <td class="tot solo-pc">${n(d.total)}</td>${celdaKm(d, i)}<td>${porKm(d.total, d.km)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td class="tot solo-cel">${n(total)}</td>${totCol.map(v => `<td>${n(v)}</td>`).join('')}<td class="tot solo-pc">${n(total)}</td>
        <td>${km ? miles(km) : '<span class="cero">–</span>'}</td><td>${porKm(total, km)}</td></tr></tfoot></table></div>
    <div class="botonera"><button class="btn sec" data-acc="csv">Descargar para Excel</button></div>`;
}

function dlgCelda(d, k) {
  const rs = d.c.recibos.filter(r => r.fecha >= d.desde && r.fecha <= d.hasta && columna(r.concepto) === k).sort(masNuevo);
  const fecha = hoy() >= d.desde && hoy() <= d.hasta ? hoy() : d.desde;
  dialogo(`${placa(d.c.placa)} ${esc(k)}`, rs.length ? `${listaGastos(d.c, rs, true)}<p class="grande">Total: <b>${pesos(suma(rs))}</b>${(x => x ? `<br><small>Sin sumar: ${pesos(x)}</small>` : '')(sum(rs.filter(r => r.fuera && r.ojo).map(r => r.monto)))}</p>` : '<p class="nada">No hay gastos en esta casilla.</p>', null,
    { botones: [{ texto: `${icono('mas')} Agregar otro gasto`, clase: '', accion: () => dlgRecibo(d.c, null, { concepto: k, fecha }) }] });
}

// ---------- Bombas ----------
function saldoBomba(b) {
  const cargos = D.carros.flatMap(c => c.recibos.filter(r => r.pago === 'bomba:' + b.id && !r.fuera).map(r => ({ ...r, c })));
  const saldo = sum(b.abonos.map(a => a.valor)) - suma(cargos);
  const porDia = suma(cargos.filter(r => r.fecha > sumarDias(hoy(), -30))) / 30;
  return { cargos, saldo, porDia, dias: porDia > 0 ? Math.max(0, saldo) / porDia : null };
}

function subBombas() {
  return `<p class="ayuda grande${D.bombas.length ? ' solo-pc' : ''}">Plata que se deja adelantada en una bomba para que los carros tanqueen. Cada tanqueo que se anote como pagado con esa cuenta se descuenta solo.</p>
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
  // Del más viejo al más nuevo para llevar el saldo; en un mismo día, primero los abonos
  const movs = [...b.abonos.map(a => ({ id: a.id, fecha: a.fecha, txt: a.nota || 'Abono', valor: a.valor, mini: `<span class="mini abono">${icono('mas')}</span>`, abre: `data-acc="abonar" data-id="${b.id}" data-a="${a.id}"` })),
  ...s.cargos.map(r => ({ id: r.id, fecha: r.fecha, txt: `${r.c.placa} · ${r.galones ? decimal(r.galones) + ' galones' : r.concepto}`, valor: -r.monto, mini: mini(r), abre: `data-acc="verRecibo" data-id="${r.c.id}" data-r="${r.id}"` }))]
    .sort((x, y) => x.fecha.localeCompare(y.fecha) || (y.valor > 0) - (x.valor > 0) || x.id.localeCompare(y.id));
  let saldo = 0;
  movs.forEach(m => m.saldo = saldo += m.valor);
  return `<p class="ayuda">Toque un abono para corregirlo o borrarlo, o un tanqueo para ver su recibo.</p>
    <div class="gastos">${movs.reverse().map(m => `<button type="button" class="gasto" ${m.abre}>${m.mini}
      <span class="que"><b>${esc(m.txt)}</b><small>${fmtFecha(m.fecha)}</small></span>
      <span class="valor"><b class="${m.valor < 0 ? 'neg' : 'pos'}">${m.valor < 0 ? '−' : '+'} ${pesos(Math.abs(m.valor))}</b><small>Saldo ${pesos(m.saldo)}</small></span></button>`).join('')}</div>`;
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

function dlgAbono(b, a) {
  const nuevo = !a;
  a ??= { fecha: hoy(), valor: '', nota: '' };
  dialogo(`${nuevo ? 'Abonar a' : 'Corregir abono a'} ${esc(b.nombre)}`, `<div class="dos">
      ${campo('Valor (pesos)', entrada('valor', a.valor ? miles(a.valor) : '', 'required inputmode="numeric" placeholder="Ej: 2.000.000"'))}
      ${campo('Fecha', `<input type="date" name="fecha" value="${a.fecha}" required>`)}</div>
    ${campo('Nota', entrada('nota', a.nota, 'placeholder="Ej: transferencia"'))}`,
    v => {
      if (!entero(v.valor)) return avisar('Escriba el valor'), false;
      Object.assign(a, { fecha: v.fecha, valor: entero(v.valor), nota: v.nota.trim() || 'Abono' });
      if (nuevo) b.abonos.push({ id: uid(), ...a });
      guardarYMostrar(nuevo ? 'Abono anotado' : 'Abono corregido');
    }, {
    guardar: nuevo ? 'Abonar' : 'Guardar', botones: nuevo ? [] : [{
      texto: 'Borrar', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿Borrar el abono de ${pesos(a.valor)} del ${fmtFecha(a.fecha)}?`)) return false;
        b.abonos = b.abonos.filter(x => x !== a); guardarYMostrar('Abono borrado');
      }
    }]
  });
}

// ---------- Viajes y liquidaciones ----------
function cuentasViaje(v) {
  // Se buscan en todos los carros: antes se podía cambiar el carro del viaje y dejar los recibos en el otro
  const c = carro(v.carro), gs = D.carros.flatMap(x => x.recibos.filter(r => r.viaje === v.id)).sort(masNuevo);
  const delConductor = suma(gs.filter(r => r.pago === 'conductor')), otros = suma(gs.filter(r => r.pago !== 'conductor'));
  const costo = delConductor + otros, km = v.kmRegreso > v.kmSalida ? v.kmRegreso - v.kmSalida : 0;
  return { c, gs, delConductor, otros, costo, km, saldo: (v.anticipo || 0) - delConductor, utilidad: v.cobrado ? v.cobrado - costo : null };
}

const estadoViaje = v => v.estado === 'liquidado' ? 'Liquidado' : v.salida > hoy() ? 'Por salir' : v.regreso && v.regreso < hoy() ? 'Falta liquidar' : 'En viaje';
// Lo que pasó con la plata que se le dio: sobra, falta o quedó justa
const sobroFalto = (v, k) => k.saldo < 0 ? 'Faltó: la empresa se la debe al conductor' : !k.saldo ? 'Quedó justo' : ['En viaje', 'Por salir'].includes(estadoViaje(v)) ? 'Le queda de esa plata' : 'Sobró: el conductor la devuelve';

function subViajes() {
  ui.viajesDe = '';
  const abiertos = D.viajes.filter(v => v.estado !== 'liquidado').sort((a, b) => a.salida.localeCompare(b.salida));
  const cerrados = D.viajes.filter(v => v.estado === 'liquidado').sort((a, b) => b.salida.localeCompare(a.salida));
  const tarjeta = v => {
    const k = cuentasViaje(v);
    return `<a class="tarjeta contrato" href="#/viaje/${v.id}">
      <span class="etq repetida ${v.estado === 'liquidado' ? '' : 'contrato'}">${estadoViaje(v)}</span>
      <b class="nombre">Viaje a ${esc(v.destino)}</b>
      <span class="fechas">${fmtFecha(v.salida)}${v.regreso ? ' al ' + fmtFecha(v.regreso) : ''}${v.conductor ? ' · ' + esc(v.conductor) : ''}</span>
      <div class="placas">${k.c ? placa(k.c.placa) : ''}<span class="fechas">Anticipo ${pesos(v.anticipo)} · Gastado ${pesos(k.delConductor)}</span></div></a>`;
  };
  return `<p class="ayuda grande${D.viajes.length ? ' solo-pc' : ''}">Cuando un conductor sale de viaje se le entrega una plata (anticipo). Los recibos que suba durante el viaje se descuentan, y al volver la app dice cuánto debe devolver o cuánto se le debe.</p>
  <div class="botonera tope"><button class="btn" data-acc="viaje">${icono('mas')} Nuevo viaje</button></div>
  <h2 class="grupo">Abiertos <small>${abiertos.length}</small></h2>
  ${abiertos.length ? `<div class="tarjetas">${abiertos.map(tarjeta).join('')}</div>` : '<p class="nada">No hay viajes abiertos.</p>'}
  ${cerrados.length ? `<h2 class="grupo">Liquidados <small>${cerrados.length}</small></h2><div class="tarjetas">${cerrados.slice(0, 30).map(tarjeta).join('')}</div>` : ''}`;
}

// Pestaña "Viajes" del carro
function subViajesCarro(c) {
  ui.viajesDe = c.id;
  const vs = D.viajes.filter(v => v.carro === c.id).sort((a, b) => b.salida.localeCompare(a.salida)).map(v => ({ v, k: cuentasViaje(v) })), plata = puede('liquidar');
  return `${plata ? `<div class="botonera tope"><button class="btn" data-acc="viaje" data-c="${c.id}">${icono('mas')} Nuevo viaje</button></div>` : ''}
    <p class="ayuda">Un viaje se puede crear antes o después de hacerlo. Lo que se gasta en él también sale en "Gastos" de este carro, y se suma una sola vez.</p>
    ${vs.length ? `<div class="tabla cuadro viajes-carro" data-guarda="viajes/${c.id}" tabindex="0" aria-label="Viajes de ${esc(c.placa)}"><table>
      <thead><tr><th class="esquina">Viaje</th><th>Se le dio</th><th>Gastó de eso</th><th>Sobró o faltó</th>${plata ? '<th>Costó en total</th><th>Se cobró</th>' : ''}<th>Estado</th></tr></thead>
      <tbody>${vs.map(({ v, k }) => `<tr><th scope="row"><a href="#/viaje/${v.id}">${esc(v.destino)}<small>${fmtFecha(v.salida)}${v.regreso && v.regreso !== v.salida ? ' al ' + fmtFecha(v.regreso) : ''}</small></a></th>
        <td>${cifra(v.anticipo)}</td><td>${cifra(k.delConductor)}</td><td class="${k.saldo < 0 ? 'neg' : 'pos'}">${k.saldo < 0 ? 'Faltó ' + miles(-k.saldo) : k.saldo ? 'Sobró ' + miles(k.saldo) : 'Justo'}</td>${plata ? `<td>${cifra(k.costo)}</td><td>${cifra(v.cobrado)}</td>` : ''}<td>${estadoViaje(v)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="nada">Este carro todavía no tiene viajes.</p>'}`;
}

// Quién pagó un gasto de viaje
const pagosViaje = r => [['conductor', 'La plata del viaje'], ['empresa', 'La empresa'], ...D.bombas.map(b => ['bomba:' + b.id, b.nombre])];
const conFoto = r => r.foto ? `<img data-foto="${r.foto}" alt="Foto del recibo">` : icono('camara');
// Un renglón de la cuadrícula del viaje; sin recibo es un renglón vacío, que no se guarda ni cuenta hasta escribirle algo
function renglonViaje(v, r) {
  const g = r || { fecha: diaDeViaje(v), concepto: varios(), pago: 'conductor' }, n = r ? esc(r.nota || r.concepto) : 'gasto nuevo';
  return `<tr data-r="${r?.id || ''}" class="${r ? marca(r) || (r.fuera ? 'sin' : '') : 'nuevo'}">
    <td class="nombre-gasto"><input data-g="nota" value="${esc(r ? r.nota || (r.monto ? r.concepto : '') : '')}" placeholder="${r ? '¿Qué fue?' : 'Escriba un gasto'}" aria-label="Nombre de ${n}" autocomplete="off" enterkeyhint="enter"></td>
    <td><input data-g="monto" class="der" inputmode="numeric" value="${r?.monto ? miles(r.monto) : ''}" placeholder="0" aria-label="Valor de ${n}" autocomplete="off" enterkeyhint="enter"></td>
    <td><button class="mini" data-acc="respaldo" aria-label="Recibo de ${n}">${r ? conFoto(r) : icono('camara')}</button></td>
    <td><input type="date" data-g="fecha" value="${g.fecha}" aria-label="Fecha de ${n}"></td>
    <td><select data-g="concepto" aria-label="Columna de ${n}">${conceptosCon(g.concepto).map(k => `<option${k === g.concepto ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></td>
    <td><select data-g="pago" aria-label="Quién pagó ${n}">${pagosViaje(g).map(([k, x]) => `<option value="${k}"${k === (g.pago || 'empresa') ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></td>
    <td><button class="quitar" data-acc="quitarDelViaje" aria-label="Quitar ${n}">✕</button></td></tr>`;
}
const diaDeViaje = v => hoy() >= v.salida && (!v.regreso || hoy() <= v.regreso) ? hoy() : v.salida;
const datoViaje = (v, k, t) => `<input data-dato="${k}" inputmode="numeric" class="der" value="${v[k] ? miles(v[k]) : ''}" placeholder="0" aria-label="${t}" autocomplete="off">`;
const filaCuenta = (t, x, cls = '') => `<tr class="${cls}"><td>${t}</td><td class="der">${x}</td></tr>`;
function saldoViaje(v, k) {
  return filaCuenta('Gastos pagados con esa plata', '− ' + pesos(k.delConductor)) + filaCuenta(sobroFalto(v, k), pesos(Math.abs(k.saldo)), 'resultado ' + (k.saldo >= 0 ? 'ok' : 'mal'));
}
const costoViaje = k => (k.otros ? filaCuenta('Gastos que pagó la empresa', pesos(k.otros)) : '') + filaCuenta('Costo total del viaje', pesos(k.costo), 'resultado')
  + (k.km ? filaCuenta('Kilómetros recorridos', miles(k.km) + ' km') + filaCuenta('Costo por km', pesos(k.costo / k.km)) : '');
const gananciaViaje = (v, k) => v.cobrado ? filaCuenta(k.utilidad >= 0 ? 'Ganancia del viaje' : 'Pérdida del viaje', pesos(Math.abs(k.utilidad)), 'resultado ' + (k.utilidad >= 0 ? 'ok' : 'mal')) : '';
// Recibos del carro de esos días que todavía no son de ningún viaje
const sueltosDe = (c, v) => !c ? [] : c.recibos.filter(r => !r.viaje && !r.fuera);
const enFechas = (v, r) => r.fecha >= v.salida && r.fecha <= (v.regreso || (v.salida > hoy() ? v.salida : hoy()));

function vViaje(id) {
  const v = D.viajes.find(x => x.id === id);
  if (!v) return '<p class="nada">Ese viaje no existe.</p>';
  const k = cuentasViaje(v), abierto = v.estado !== 'liquidado', gerencia = puede('liquidar'), escribe = gerencia && abierto && k.c;
  const deCarro = carro(ui.viajesDe), cerca = escribe ? sueltosDe(k.c, v).filter(r => enFechas(v, r) && !delExcel(r)).length : 0;
  const gs = k.gs.slice().sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));
  return `<a class="volver" href="${grupo() === 'trabajador' ? '#/inicio' : deCarro ? `#/carro/${deCarro.id}/viajes` : '#/cuentas/viajes'}">${icono('atras')} ${grupo() === 'trabajador' ? 'Inicio' : deCarro ? `Viajes de ${esc(deCarro.placa)}` : 'Viajes'}</a>
  <div class="cabecera-contrato"><span class="etq ${abierto ? 'contrato' : ''}">${abierto ? estadoViaje(v) : `Liquidado el ${fmtFecha(v.liquidadoEl, true)}`}</span>
    <h1>Viaje a ${esc(v.destino)}</h1>
    <p>${k.c ? placa(k.c.placa) : ''} ${v.conductor ? `· Conductor: ${esc(v.conductor)}` : ''} · ${v.salida > hoy() ? 'Sale' : 'Salió'} el ${fmtFecha(v.salida, true)}${v.regreso ? ` · ${v.regreso >= hoy() && abierto ? 'Regresa' : 'Regresó'} el ${fmtFecha(v.regreso, true)}` : ''}</p>${v.nota ? `<p>${esc(v.nota)}</p>` : ''}</div>
  <section class="tarjeta liquidacion" data-viaje="${v.id}">
    <h2>La plata del viaje</h2>
    <table class="cuentas-viaje"><tbody>${filaCuenta('Plata que se le dio al conductor', escribe ? datoViaje(v, 'anticipo', 'Plata que se le dio al conductor') : pesos(v.anticipo))}</tbody><tbody id="saldo-viaje">${saldoViaje(v, k)}</tbody></table>
  </section>
  <h2 class="grupo">Gastos del viaje <small id="cuantos-viaje">${k.gs.length}</small></h2>
  ${escribe ? `${cerca ? `<div class="cartel"><p>${cerca === 1 ? 'Hay un gasto' : `Hay ${cerca} gastos`} de ${esc(k.c.placa)} en esas fechas que no ${cerca === 1 ? 'está' : 'están'} en ningún viaje.</p><button class="btn chico" data-acc="elegirRecibos" data-id="${v.id}">Ver cuáles son de este viaje</button></div>` : ''}
    <p class="ayuda no-imprimir">Un gasto en cada renglón: escriba el nombre y el valor. La cámara le pone su recibo. La columna se escoge sola por el nombre y se puede cambiar. <button class="enlace" data-acc="columnas">¿Qué va en cada columna?</button></p>
    <div class="tabla libro" data-viaje="${v.id}" data-guarda="viaje/${v.id}"><table><thead><tr><th>¿Qué fue?</th><th>Valor</th><th>Recibo</th><th>Fecha</th><th>Columna</th><th>Se pagó con</th><th><span class="oculto">Quitar</span></th></tr></thead>
      <tbody>${gs.map(r => renglonViaje(v, r)).join('')}${renglonViaje(v).repeat(VACIOS)}</tbody></table></div>`
    : k.gs.length ? listaGastos(null, k.gs) : '<p class="nada">Todavía no hay gastos en este viaje.</p>'}
  <div class="botonera no-imprimir">
    ${escribe ? `<button class="btn" data-acc="otroGasto">${icono('mas')} Agregar gasto</button>` : ''}
    ${k.c && abierto ? `<button class="btn${escribe ? ' sec' : ''}" data-acc="gastoViaje" data-id="${v.id}">${icono('camara')} Agregar con foto</button>` : ''}
    ${escribe ? `<button class="btn sec" data-acc="elegirRecibos" data-id="${v.id}">Elegir recibos guardados</button>` : ''}</div>
  ${gerencia ? `<section class="tarjeta liquidacion" data-viaje="${v.id}"><h2>Cuánto costó y cuánto quedó</h2><table class="cuentas-viaje">
      <tbody id="costo-viaje">${costoViaje(k)}</tbody><tbody>${filaCuenta('Valor cobrado al cliente', escribe ? datoViaje(v, 'cobrado', 'Valor cobrado al cliente') : pesos(v.cobrado))}</tbody><tbody id="ganancia-viaje">${gananciaViaje(v, k)}</tbody></table></section>` : ''}
  <div class="botonera no-imprimir">
    ${gerencia && abierto ? `<button class="btn" data-acc="liquidar" data-id="${v.id}">${icono('check')} Liquidar y cerrar</button>` : ''}
    <button class="btn sec" data-acc="imprimir">Imprimir</button>
    ${gerencia ? `${abierto ? `<button class="btn sec" data-acc="viaje" data-id="${v.id}">Cambiar fechas y datos</button>`
      : `<button class="btn sec" data-acc="reabrir" data-id="${v.id}">Volver a abrir</button>`}
      <button class="btn peligro-sec" data-acc="borrarViaje" data-id="${v.id}">Borrar</button>` : ''}</div>`;
}

// Lo que se escribe en el viaje se guarda al salir de cada casilla, sin volver a pintar la tabla para no perder el teclado
const reciboDe = id => { for (const c of D.carros) { const r = id && c.recibos.find(x => x.id === id); if (r) return { c, r }; } return {}; };
function refrescarViaje(v) {
  const k = cuentasViaje(v), poner = (id, html) => { const x = $('#' + id); if (x) x.innerHTML = html; };
  poner('saldo-viaje', saldoViaje(v, k)); poner('costo-viaje', costoViaje(k)); poner('ganancia-viaje', gananciaViaje(v, k)); poner('cuantos-viaje', k.gs.length);
}
// Siempre quedan renglones vacíos de sobra, como en el Excel: apenas se empieza uno, aparece otro abajo
const VACIOS = 4;
const estaVacio = tr => !tr.dataset.r && !$('[data-g=nota]', tr).value.trim() && !$('[data-g=monto]', tr).value.trim();
function renglonesDeSobra(v, cuerpo) {
  for (let n = [...cuerpo.rows].filter(estaVacio).length; n < VACIOS; n++) cuerpo.insertAdjacentHTML('beforeend', renglonViaje(v));
}
let sinGuardar = null; // la casilla del viaje que se está escribiendo
document.addEventListener('input', e => {
  const t = e.target, v = D.viajes.find(x => x.id === t.closest('[data-viaje]')?.dataset.viaje);
  if (!v || !(t.dataset.g || t.dataset.dato)) return;
  sinGuardar = t;
  if (t.dataset.g) renglonesDeSobra(v, t.closest('tbody'));
});
// Si salen de la pantalla sin tocar otra casilla, lo escrito también queda guardado
const guardarPendiente = () => { const t = sinGuardar; if (t) { guardarDelViaje(t); return true; } };
window.addEventListener('hashchange', () => { if (guardarPendiente()) render(); });
window.addEventListener('pagehide', guardarPendiente);
document.addEventListener('visibilitychange', () => { if (document.hidden) guardarPendiente(); });
// Enter (la flecha del teclado del celular) pasa del nombre al valor, y del valor al renglón siguiente
document.addEventListener('keydown', e => {
  const t = e.target, tr = e.key === 'Enter' && t.matches?.('.libro input') && t.closest('tr');
  if (!tr) return;
  e.preventDefault();
  if (t === sinGuardar) guardarDelViaje(t);
  irA(t.dataset.g === 'nota' ? $('[data-g=monto]', tr) : $('[data-g=nota]', tr.nextElementSibling || tr));
});
function irA(x) { x.focus(); x.scrollIntoView?.({ block: 'center', inline: 'nearest' }); }
document.addEventListener('change', e => guardarDelViaje(e.target));
function guardarDelViaje(t) {
  if (t === sinGuardar) sinGuardar = null;
  const v = D.viajes.find(x => x.id === t.closest('[data-viaje]')?.dataset.viaje);
  if (!v || v.estado === 'liquidado') return;
  if (t.dataset.dato) { v[t.dataset.dato] = entero(t.value); t.value = v[t.dataset.dato] ? miles(v[t.dataset.dato]) : ''; guardar(); return refrescarViaje(v); }
  if (!t.dataset.g) return;
  const tr = t.closest('tr'), c = carro(v.carro), q = k => $(`[data-g=${k}]`, tr), campo = t.dataset.g;
  let { c: suyo, r } = reciboDe(tr.dataset.r);
  if (!r) {
    if (!t.value.trim() || !['nota', 'monto'].includes(campo)) return; // el renglón nace con el nombre o el valor
    r = reciboNuevo({ fecha: q('fecha').value || diaDeViaje(v), concepto: q('concepto').value, pago: q('pago').value, viaje: v.id });
    (suyo = c).recibos.push(r);
    tr.dataset.r = r.id; tr.className = '';
  }
  if (campo === 'nota') {
    // Si la columna la puso Flota (o nadie la ha tocado), sigue al nombre; si la escogieron a mano, se queda
    const sola = r.concepto === (conceptoDe(r.nota) || varios());
    r.nota = t.value.trim();
    if (sola) q('concepto').value = r.concepto = conceptoDe(r.nota) || varios();
  } else if (campo === 'monto') { r.monto = entero(t.value); t.value = r.monto ? miles(r.monto) : ''; if (r.ojo) { listo(r, { fuera: false }); tr.className = ''; } }
  else if (campo === 'fecha') { if (t.value) r.fecha = t.value; else t.value = r.fecha; }
  else r[campo] = t.value;
  if (!r.nota && !r.monto && !r.foto) { suyo.recibos = suyo.recibos.filter(x => x !== r); tr.dataset.r = ''; tr.className = 'nuevo'; }
  renglonesDeSobra(v, tr.parentElement);
  guardar(); refrescarViaje(v);
}

// Ponerle su recibo a un gasto: foto nueva, o uno ya guardado de ese carro (también los que lleguen por WhatsApp)
function dlgRespaldo(c, r) {
  const dias = x => Math.abs(diasHasta(x.fecha) - diasHasta(r.fecha));
  const otros = c.recibos.filter(x => x !== r && x.foto && !x.viaje && !x.fuera).sort((a, b) => (b.monto === r.monto) - (a.monto === r.monto) || dias(a) - dias(b)).slice(0, 40);
  const d = dialogo(`Recibo de ${esc(r.nota || r.concepto)}`, `<label class="subir-foto">${icono('camara')}<span>Tomar o elegir foto</span><input type="file" name="archivo" accept="image/*"></label>
    <h3>O elija uno ya guardado de ${esc(c.placa)}</h3>
    ${otros.length ? `<div class="gastos">${otros.map(x => filaElegir(x, `data-acc="respaldar" data-id="${c.id}" data-r="${r.id}" data-x="${x.id}"`)).join('')}</div>` : '<p class="nada">Este carro no tiene recibos con foto por fuera de viajes.</p>'}`);
  $('input[type=file]', d).addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const clave = uid(); await Fotos.poner(clave, await comprimir(f)); r.foto = clave; guardarYMostrar('Recibo guardado');
  });
  cargarFotos();
}
const filaElegir = (x, extra, antes = '') => `<${extra ? 'button type="button"' : 'label'} class="gasto" ${extra}>${antes}${mini(x)}<span class="que"><b>${esc(x.nota || x.concepto)}</b>
  <small>${juntar([fmtFecha(x.fecha), x.nota && esc(x.concepto), esc(nombrePago(x)), x.origen === 'whatsapp' && 'WhatsApp'])}</small></span><b class="valor">${pesos(x.monto)}</b></${extra ? 'button' : 'label'}>`;

function dlgElegirRecibos(v) {
  const c = carro(v.carro), lejos = r => enFechas(v, r) ? 0 : Math.min(Math.abs(diasHasta(r.fecha) - diasHasta(v.salida)), Math.abs(diasHasta(r.fecha) - diasHasta(v.regreso || v.salida)));
  const todos = sueltosDe(c, v).sort((a, b) => lejos(a) - lejos(b) || masNuevo(a, b)).slice(0, 80), dentro = todos.filter(r => !lejos(r)), fuera = todos.filter(lejos);
  const lista = xs => `<div class="gastos">${xs.map(r => filaElegir(r, '', `<input type="checkbox" name="r" value="${r.id}">`)).join('')}</div>`;
  dialogo('Elegir recibos guardados', todos.length ? `<p class="ayuda">Los que marque pasan a este viaje. Siguen siendo el mismo gasto de ${esc(c.placa)}, así que no se suman dos veces.</p>
    ${campo('¿Con qué se pagaron?', opciones('pago', [['conductor', 'Con la plata del viaje'], ['', 'Dejar como está anotado']], 'conductor'), 'Los que se cargaron a la cuenta de una bomba se quedan ahí.')}
    ${dentro.length ? `<h3>En las fechas del viaje</h3>${lista(dentro)}` : ''}${fuera.length ? `<h3>De otras fechas</h3>${lista(fuera)}` : ''}` : `<p class="nada">${esc(c.placa)} no tiene gastos por fuera de viajes.</p>`,
    !todos.length ? null : (x, f) => {
      const ids = [...f.querySelectorAll('[name=r]:checked')].map(i => i.value);
      if (!ids.length) return avisar('Marque al menos uno'), false;
      c.recibos.filter(r => ids.includes(r.id)).forEach(r => { r.viaje = v.id; if (x.pago && !r.pago?.startsWith('bomba:')) r.pago = x.pago; });
      guardarYMostrar(plural(ids.length, 'gasto añadido', 'gastos añadidos'));
    }, { guardar: 'Poner en el viaje' });
  cargarFotos();
}

function dlgViaje(v, deCarro) {
  const nuevo = !v;
  v ??= { carro: deCarro || activos()[0]?.id, conductor: '', destino: '', contrato: '', salida: hoy(), regreso: '', kmSalida: '', anticipo: '', cobrado: '', nota: '' };
  const conductores = D.personas.filter(p => p.rol === 'conductor').map(p => p.nombre);
  const dlg = dialogo(nuevo ? 'Nuevo viaje' : 'Fechas y datos del viaje', `
    ${nuevo ? '<p class="ayuda">Sirve antes o después del viaje. Con el destino y la fecha basta: los gastos y lo demás se anotan luego dentro del viaje.</p>' : ''}
    ${campo('¿A dónde va?', entrada('destino', v.destino, 'required placeholder="Ej: Melgar"'))}
    <div class="dos">
      ${campo('Carro', opciones('carro', D.carros.filter(c => !c.retirado || c.id === v.carro).sort((a, b) => a.placa.localeCompare(b.placa)).map(c => [c.id, `${c.placa} · ${c.tipo}`]), v.carro))}
      ${campo('Conductor', entrada('conductor', v.conductor, 'list="lista-conductores" placeholder="Vacío = el activo del carro"'))}${sugerirConductor(carro(v.carro))}
      ${campo('Sale el', `<input type="date" name="salida" value="${v.salida}" required>`)}
      ${campo('Regresa el', `<input type="date" name="regreso" value="${v.regreso || ''}">`)}
      ${campo('Plata que se le entrega al conductor', entrada('anticipo', v.anticipo ? miles(v.anticipo) : '', 'inputmode="numeric" placeholder="Ej: 800.000"'))}
      ${campo('Valor cobrado al cliente', entrada('cobrado', v.cobrado ? miles(v.cobrado) : '', 'inputmode="numeric" placeholder="Opcional"'))}
      ${campo('Kilometraje al salir', entrada('kmSalida', v.kmSalida ? miles(v.kmSalida) : '', 'inputmode="numeric" placeholder="Vacío = el último anotado"'))}
      ${campo('Contrato', opciones('contrato', [['', 'Ninguno'], ...D.contratos.filter(k => vigente(k) || k.id === v.contrato).map(k => [k.id, k.nombre])], v.contrato))}</div>
    <datalist id="lista-conductores">${conductores.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${nuevo ? casilla('calendario', true, 'Anotar el carro como ocupado en el calendario esos días') : ''}
    ${campo('Nota', entrada('nota', v.nota))}`,
    async x => {
      // Un viaje que ya pasó salió con el kilometraje de ese día, no con el de hoy
      const kmHasta = (c, f) => Math.max(0, ...puntosKm(c).filter(p => p.fecha <= f).map(p => p.km));
      const c = carro(x.carro), cambia = !nuevo && x.carro !== v.carro;
      if (x.regreso && x.regreso < x.salida) return avisar('"Regresa" tiene que ser después de "Sale"'), false;
      if (cambia) {
        const { gs } = cuentasViaje(v);
        if (gs.length && !await confirmar(`${gs.length === 1 ? 'El recibo' : `Los ${gs.length} recibos`} de este viaje también ${gs.length === 1 ? 'pasa' : 'pasan'} a ${esc(c.placa)}, para que la liquidación siga completa.`, 'Sí, pasar')) return false;
        // El kilometraje de salida era del otro carro, a menos que lo hayan cambiado aquí mismo
        if (entero(x.kmSalida) === v.kmSalida) x.kmSalida = '';
      }
      Object.assign(v, {
        destino: x.destino.trim(), carro: x.carro, conductor: x.conductor.trim() || c?.conductor || '', salida: x.salida, regreso: x.regreso,
        anticipo: entero(x.anticipo), cobrado: entero(x.cobrado), kmSalida: entero(x.kmSalida) || (c ? kmHasta(c, x.salida) : 0), contrato: x.contrato, nota: x.nota.trim(),
      });
      if (cambia) {
        const gs = cuentasViaje(v).gs.filter(r => !c.recibos.includes(r));
        D.carros.forEach(o => o.recibos = o.recibos.filter(r => !gs.includes(r)));
        gs.forEach(r => r.mant = ''); // los mantenimientos son de cada carro
        c.recibos.push(...gs);
      }
      if (!nuevo) return guardarYMostrar(cambia ? `Viaje pasado a ${c.placa}` : undefined);
      Object.assign(v, { id: uid(), estado: 'abierto', kmRegreso: 0, liquidadoEl: '' });
      D.viajes.push(v);
      if (x.calendario && c) for (let d = v.salida; d <= (v.regreso || v.salida) && diasHasta(d) - diasHasta(v.salida) < 60; d = sumarDias(d, 1))
        D.agenda[c.id + '|' + d] ??= { estado: 'ocupado', que: 'Viaje a ' + v.destino, conductor: v.conductor, nota: '', contrato: v.contrato || undefined };
      location.hash = `#/viaje/${v.id}`;
      guardarYMostrar('Viaje creado');
    }, { guardar: nuevo ? 'Crear viaje' : 'Guardar' });
  $('[name=carro]', dlg).onchange = e => { $('.conductores', dlg).innerHTML = botonesConductor(carro(e.target.value)); };
}

function dlgLiquidar(v) {
  const k = cuentasViaje(v);
  dialogo(`Liquidar viaje a ${esc(v.destino)}`, `
    <p class="grande">${k.saldo >= 0 ? `El conductor debe devolver <b>${pesos(k.saldo)}</b>.` : `La empresa le debe al conductor <b>${pesos(-k.saldo)}</b>.`}</p>
    <p class="ayuda">Revise que estén todos los recibos del viaje antes de cerrar.</p>
    <div class="dos">
      ${campo('Kilometraje al regresar', entrada('km', v.kmRegreso ? miles(v.kmRegreso) : '', `inputmode="numeric" placeholder="${v.kmSalida ? 'Salió con ' + miles(v.kmSalida) : 'Ej: 86.000'}"`))}
      ${campo('Fecha de regreso', `<input type="date" name="regreso" value="${v.regreso && v.regreso <= hoy() ? v.regreso : hoy()}" required>`)}</div>`,
    x => {
      const km = entero(x.km);
      if (x.regreso < v.salida) return avisar(`El viaje salió el ${fmtFecha(v.salida)}: la fecha de regreso no puede ser antes`), false;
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
  for (const k of D.contratos) if (!k.terminado && k.hasta && diasAviso(k, null) !== null) {
    const n = diasHasta(k.hasta);
    if (n <= +k.avisa) l.push({
      nivel: n < 0 ? 'mal' : 'pronto', etq: 'Contrato', titulo: `Renovar o cerrar ${k.nombre}`,
      texto: n < 0 ? `Terminó el ${fmtFecha(k.hasta)}` : n ? `Termina en ${plural(n, 'día')} (${fmtFecha(k.hasta)})` : 'Termina hoy', ir: `#/contrato/${k.id}`,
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
  // Del cuadro a las cuentas de un carro: del año a sus meses, y del mes a sus recibos
  cuentasCarro: ({ i }) => {
    const d = ui.cuadro.datos[i];
    if (ui.cModo === 'anio') { Object.assign(ui, { cModo: 'carro', cCarro: d.c.id }); return render(); }
    ui.gMes = d.desde.slice(0, 7);
    location.hash = `#/carro/${d.c.id}/recibos`;
  },
  hoja: ({ m }) => { ui.gMes = m; render(); },
  columnas: () => dlgColumnas(),
  casilla: ({ id, f, j }) => abrirCasilla(carro(id), f, +j),
  casillaLista: () => cerrarCasilla(),
  casillaOtro: () => { const { c, f, j } = escrita; cerrarCasilla(); if (!$('dialog[open]')) abrirCasilla(c, f, j, true); },
  // Con recibo ya guardado muestra la foto; si no, pasa lo escrito al formulario completo
  casillaMas: () => {
    const { c, f, k, r, valor, nota, viaje } = escrita, pre = { concepto: k, fecha: f, monto: entero(valor.value) || '', nota: nota.value.trim(), ...(viaje && !viaje.checked && { pago: 'empresa', viaje: '' }) };
    cerrarCasilla(!!r);
    if (!r) dlgRecibo(c, null, pre); else if (c.recibos.includes(r) && !$('dialog[open]')) r.foto ? dlgVerRecibo(c, r) : dlgRecibo(c, r);
  },
  gastosDia: ({ id, f }) => { const c = carro(id), rs = c.recibos.filter(r => r.fecha === f).sort(masNuevo); dialogo(`${placa(c.placa)} ${fmtFecha(f)}`, `${listaGastos(c, rs)}<p class="grande">Total: <b>${pesos(suma(rs))}</b></p>`); cargarFotos(); },
  zoom: (_, img) => { const v = img.closest('.visor'); v.classList.toggle('cerca'); v.scrollLeft = (v.scrollWidth - v.clientWidth) / 2; },
  csvCarro: ({ id }) => {
    const c = carro(id), rs = gastosVistos(c).reverse(), coma = n => n ? String(n).replace('.', ',') : '';
    descargarCsv([['Fecha', 'Carro', 'Concepto', 'Valor', 'Quién pagó', 'Viaje', 'Galones', 'Kilometraje', 'Nota', 'Sin sumar', 'Por revisar'],
      ...rs.map(r => [r.fecha, c.placa, r.concepto, r.fuera ? '' : r.monto, nombrePago(r), D.viajes.find(v => v.id === r.viaje)?.destino || '', coma(r.galones), r.km || '', r.nota || '', r.fuera ? r.monto : '', r.ojo || '']),
      ['Total', '', '', suma(rs), '', '', '', '', '', '', '']], `gastos-${c.placa}-${hojaDe(c)}`);
  },
  celda: ({ i, j }) => dlgCelda(ui.cuadro.datos[i], D.conceptos[j]),
  celdaKm: ({ i }) => { const d = ui.cuadro.datos[i]; dialogo(`${placa(d.c.placa)} Kilometraje`, `<p>${MARCAS.km[2]}</p>${listaGastos(d.c, d.rs.filter(r => marca(r) === 'km').sort(masNuevo), true)}`); },
  marca: ({ id, r: k, que }) => {
    const c = carro(id), r = c.recibos.find(x => x.id === k);
    if (que === 'corregir') { document.querySelectorAll('dialog[open]').forEach(d => d.close()); return dlgRecibo(c, r); }
    listo(r, que === 'sumar' ? { fuera: false } : {});
    guardarYMostrar({ sumar: 'Ya se suma', descartar: 'Descartado: no se suma', bien: 'Marca quitada' }[que]);
  },
  marcas: async ({ k, t, que }) => {
    const rs = porRevisar(D.carros).map(x => x.r).filter(r => marca(r) === k && r.ojo === t), cuales = `los ${plural(rs.length, 'gasto')} (${pesos(sum(rs.map(r => r.monto)))})`;
    if (!await confirmar({ sumar: `¿Sumar ${cuales} en las cuentas?`, descartar: `¿Descartar ${cuales}? Quedan anotados, sin sumarse.`, bien: `¿Están bien ${cuales}? Se les quita la marca.` }[que], { sumar: 'Sí, sumarlos', descartar: 'Sí, descartarlos', bien: 'Sí, están bien' }[que])) return;
    rs.forEach(r => listo(r, que === 'sumar' ? { fuera: false } : {})); guardarYMostrar();
  },
  carroBien: ({ id }) => { carro(id).ojo = ''; guardarYMostrar('Aclarado'); },
  csv: () => {
    const { titulo, datos } = ui.cuadro, cols = D.conceptos, limpio = s => s.replace(/<[^>]+>/g, '');
    const filas = [['', ...cols, 'Total', 'Km', 'Gasto por km'],
    ...datos.map(d => [limpio(d.etq), ...d.vals, d.total, d.km || '', d.km ? Math.round(d.total / d.km) : '']),
    ['Total', ...cols.map((_, i) => sum(datos.map(d => d.vals[i]))), sum(datos.map(d => d.total)), sum(datos.map(d => d.km)) || '', '']];
    descargarCsv(filas, `cuentas-${ui.cModo === 'carro' && datos[0] ? datos[0].c.placa + '-' : ''}${titulo}`);
  },
  bomba: ({ id }) => dlgBomba(D.bombas.find(b => b.id === id)),
  abonar: ({ id, a }) => { const b = D.bombas.find(b => b.id === id); dlgAbono(b, b.abonos.find(x => x.id === a)); },
  viaje: ({ id, c }) => dlgViaje(D.viajes.find(v => v.id === id), c),
  elegirRecibos: ({ id }) => dlgElegirRecibos(D.viajes.find(v => v.id === id)),
  otroGasto: () => irA($('[data-g=nota]', [...$('.libro tbody').rows].find(estaVacio))),
  respaldo: (_, b) => {
    const v = D.viajes.find(x => x.id === b.closest('[data-viaje]').dataset.viaje), { c, r } = reciboDe(b.closest('tr').dataset.r);
    if (!r) return ACC.gastoViaje({ id: v.id });
    r.foto ? dlgVerRecibo(c, r) : dlgRespaldo(c, r);
  },
  // El gasto escrito a mano y el recibo guardado eran dos anotaciones de lo mismo: quedan en una sola
  respaldar: async ({ id, r: k, x: otro }) => {
    const c = carro(id), r = c.recibos.find(x => x.id === k), x = c.recibos.find(x => x.id === otro);
    if (r.monto && x.monto !== r.monto && !await confirmar(`Aquí dice ${pesos(r.monto)} y el recibo es de ${pesos(x.monto)}. ¿Queda el valor del recibo?`, 'Sí, el del recibo')) return;
    Object.assign(r, { foto: x.foto, monto: x.monto, fecha: x.fecha, nota: r.nota || x.nota, galones: x.galones || r.galones, km: x.km || r.km, lleno: x.lleno || r.lleno, mant: x.mant || r.mant });
    if (x.origen) r.origen = x.origen;
    if (x.pago?.startsWith('bomba:')) r.pago = x.pago;
    if (r.concepto === varios()) r.concepto = x.concepto;
    c.recibos = c.recibos.filter(o => o !== x);
    guardarYMostrar('Recibo puesto: se suma una sola vez');
  },
  quitarDelViaje: (_, b) => {
    const { c, r } = reciboDe(b.closest('tr').dataset.r);
    if (!r) return;
    dialogo(`${esc(r.nota || r.concepto)} ${r.monto ? pesos(r.monto) : ''}`, '<p class="grande">¿Lo borra, o solo lo saca de este viaje y lo deja en los gastos del carro?</p>', null, {
      botones: [{ texto: 'Sacarlo del viaje', accion: () => { r.viaje = ''; if (r.pago === 'conductor') r.pago = 'empresa'; guardarYMostrar('Fuera del viaje'); } },
        { texto: 'Borrarlo', clase: 'peligro-sec', accion: () => borrarRecibo(c, r) }]
    });
  },
  gastoViaje: ({ id }) => { const v = D.viajes.find(x => x.id === id); dlgRecibo(carro(v.carro), null, { viaje: v.id, pago: 'conductor' }); },
  liquidar: ({ id }) => dlgLiquidar(D.viajes.find(v => v.id === id)),
  reabrir: async ({ id }) => {
    const v = D.viajes.find(x => x.id === id);
    if (!await confirmar(`¿Volver a abrir el viaje a ${esc(v.destino)}? Se podrán cambiar sus gastos y habrá que liquidarlo otra vez.`, 'Sí, abrir')) return;
    Object.assign(v, { estado: 'abierto', liquidadoEl: '' }); guardarYMostrar('Viaje abierto otra vez');
  },
  imprimir: () => window.print(),
  borrarViaje: async ({ id }) => {
    const v = D.viajes.find(x => x.id === id);
    if (!await confirmar(`¿Borrar el viaje a ${esc(v.destino)}? Sus recibos se quedan en el carro.`)) return;
    D.carros.forEach(c => c.recibos.forEach(r => { if (r.viaje === id) { r.viaje = ''; if (r.pago === 'conductor') r.pago = 'empresa'; } }));
    D.viajes = D.viajes.filter(x => x !== v); location.hash = carro(ui.viajesDe) ? `#/carro/${ui.viajesDe}/viajes` : '#/cuentas/viajes'; guardarYMostrar('Borrado');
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
ACC.ejemplo = async (...a) => { ejemploSinCuentas(...a); cargarEjemploCuentas(); guardar(); render(); await fotosEjemplo(); guardar(); render(); };

// Fotos inventadas para los recibos de ejemplo de los últimos 40 días; algunos se dejan sin foto
async function fotosEjemplo() {
  for (const c of activos()) for (const [i, r] of c.recibos.filter(r => r.fecha >= sumarDias(hoy(), -40)).entries()) {
    if (i % 6 === 5) continue;
    const lienzo = Object.assign(document.createElement('canvas'), { width: 480, height: 640 }), x = lienzo.getContext('2d');
    const renglon = (t, y, letra = '24px monospace') => { x.font = letra; x.fillText(t, 240, y, 400); };
    x.fillStyle = '#8d99a6'; x.fillRect(0, 0, 480, 640);
    x.translate(240, 320); x.rotate((i % 5 - 2) * .012); x.translate(-240, -320);
    x.fillStyle = '#fffef8'; x.fillRect(35, 25, 410, 590);
    x.fillStyle = '#222'; x.textAlign = 'center';
    renglon('RECIBO DE EJEMPLO', 85, 'bold 30px monospace'); renglon('(inventado)', 115);
    renglon(r.pago.startsWith('bomba:') ? nombrePago(r) : r.concepto, 175, 'bold 26px monospace');
    renglon(fmtFecha(r.fecha), 220); renglon('Placa ' + c.placa, 255); renglon('- - - - - - - - - - - - -', 300);
    if (r.galones) { renglon(`${decimal(r.galones)} galones`, 345); renglon(`${miles(r.km)} km`, 380); } else renglon(r.nota || r.concepto, 345);
    renglon('- - - - - - - - - - - - -', 425); renglon('TOTAL', 475); renglon(pesos(r.monto), 525, 'bold 44px monospace');
    const clave = uid();
    await Fotos.poner(clave, await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', .7)));
    r.foto = clave;
  }
}
