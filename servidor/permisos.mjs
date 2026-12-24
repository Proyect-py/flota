// Quién puede ver y cambiar qué. Todo pasa por aquí, en el servidor: la pantalla solo esconde botones.
import './comun.js';
const { TIPOS, CONFIG, DE_CARRO, carrosDe } = globalThis.Comun;

export class Rechazo extends Error { }
const no = t => { throw new Rechazo(t); };

// ---------- Forma de los datos ----------
const ID = /^[a-z0-9]{5,40}$/, FECHA = /^\d{4}-\d\d-\d\d$/, PROHIBIDO = new Set(['__proto__', 'constructor', 'prototype']);
export const esId = x => typeof x === 'string' && ID.test(x);
const fechas = new Set(['fecha', 'desde', 'hasta', 'salida', 'regreso', 'vence', 'ultimaFecha', 'creado', 'liquidadoEl', 'licVence', 'licDesde', 'afiliacion', 'matricula']);
const refs = new Set(['foto', 'archivo', 'firmado', 'carro', 'contrato', 'viaje', 'mant']);
const numeros = new Set(['monto', 'km', 'galones', 'anticipo', 'cobrado', 'kmSalida', 'kmRegreso', 'puestos', 'tanque', 'rendimientoManual', 'cadaKm', 'cadaMeses', 'ultimoKm', 'min', 'lat', 'lng', 'modelo']);
const listas = { carros: 'ids', etiquetas: 'textos', vinculaciones: 'textos', plantilla: 'textos', tiposContrato: 'textos', conceptos: 'textos' };
const fijos = { rol: ['gerente', 'empleado', 'conductor', 'monitora'] };

function valor(t, k, v, nivel = 0) {
  if (v === null || typeof v === 'boolean') return v;
  if (refs.has(k) && nivel === 0) return v === '' || esId(v) ? v : no(`"${k}" no es válido`);
  if (fechas.has(k)) return v === '' || (typeof v === 'string' && FECHA.test(v)) ? v : no('Hay una fecha mal escrita');
  if (numeros.has(k)) {
    if (v === '') return v;
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
    return typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e13 ? n : no(`"${k}" tiene que ser un número`);
  }
  if (k === 'pago') return v === '' || v === 'empresa' || v === 'conductor' || (typeof v === 'string' && v.startsWith('bomba:') && esId(v.slice(6))) ? v : no('No se entiende quién pagó');
  if (k === 'hora') return v === '' || /^\d\d:\d\d$/.test(v) ? v : no('Hay una hora mal escrita');
  if (fijos[k] && !fijos[k].includes(v)) no(`"${k}" no es válido`);
  if (t === 'agenda' && k === 'estado' && !['ocupado', 'taller', 'nodisp'].includes(v)) no('Ese estado del día no existe');
  if (typeof v === 'number') return Number.isFinite(v) ? v : no('Hay un número mal escrito');
  if (typeof v === 'string') return v.length <= 5000 ? v : no('Hay un texto demasiado largo');
  if (nivel > 5) no('Los datos no tienen la forma esperada');
  if (Array.isArray(v)) {
    if (v.length > 20000) no('Hay una lista demasiado larga');
    if (listas[k] === 'ids' && !v.every(esId)) no('Hay un carro que no es válido');
    if (listas[k] === 'textos' && !v.every(x => typeof x === 'string' && x.length <= 200)) no('Hay un texto demasiado largo');
    return v.map(x => valor(t, '', x, nivel + 1));
  }
  if (typeof v === 'object') {
    const r = {};
    for (const [f, x] of Object.entries(v)) { if (PROHIBIDO.has(f) || f.length > 200) no('Los datos no tienen la forma esperada'); r[f] = valor(t, f, x, nivel + 1); }
    return r;
  }
  no('Los datos no tienen la forma esperada');
}

export function revisar(t, id, p, j) {
  if (!TIPOS.includes(t)) no('Los datos no tienen la forma esperada');
  if (t === 'cfg') {
    if (!CONFIG.includes(id) || !j || Object.keys(j).join() !== 'valor') no('Ese ajuste no existe');
    const v = j.valor, texto = ['empresa'].includes(id), lista = !!listas[id];
    if (texto ? typeof v !== 'string' : lista ? !Array.isArray(v) || !v.length : id === 'aviso' ? !Number.isInteger(v) || v < 0 || v > 400 : typeof v !== 'object' || !v || Array.isArray(v)) no('Ese ajuste no es válido');
    return { valor: valor(t, id, v) };
  }
  if (t === 'agenda') { const [c, f, ...x] = id.split('|'); if (!esId(c) || !FECHA.test(f || '') || x.length || p !== c) no('Ese día no es válido'); }
  else if (!esId(id)) no('Los datos no tienen la forma esperada');
  if ((DE_CARRO.includes(t) || t === 'abonos') !== !!p && t !== 'agenda') no('Falta decir de qué carro es');
  if (p && !esId(p)) no('Ese carro no es válido');
  if (!j || typeof j !== 'object' || Array.isArray(j)) no('Los datos no tienen la forma esperada');
  const r = {};
  for (const [k, v] of Object.entries(j)) {
    if (PROHIBIDO.has(k) || !/^[a-zA-Z]\w{0,40}$/.test(k) || k === 'id') no('Los datos no tienen la forma esperada');
    r[k] = valor(t, k, v);
  }
  if (JSON.stringify(r).length > 600_000) no('Es demasiado grande');
  return r;
}

// ---------- Lo que ve un conductor ----------
const tomar = (j, ks) => Object.fromEntries(ks.filter(k => j[k] !== undefined).map(k => [k, j[k]]));
const VE = {
  carros: ['placa', 'interno', 'tipo', 'puestos', 'color', 'marca', 'linea', 'modelo', 'conductor', 'creado', 'combustible', 'tanque', 'rendimientoManual'],
  contratos: ['nombre', 'tipo', 'desde', 'hasta', 'terminado'],
  viajes: ['carro', 'conductor', 'destino', 'contrato', 'salida', 'regreso', 'kmSalida', 'kmRegreso', 'anticipo', 'estado', 'liquidadoEl'],
  agenda: ['estado', 'que', 'conductor', 'contrato'],
  personas: ['nombre', 'rol', 'telefono', 'licVence', 'licDesde', 'licCat'],
};
const nombre = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Los carros del conductor los decide su ficha en "Personas", que solo cambia la familia, sea el activo o un ocasional.
// Retirados o sin asignar = ninguno.
export function carrosDeCuenta(bd, cuenta) {
  const per = bd.ficha('personas', cuenta.persona);
  return { per, carros: per ? carrosDe(per.j).map(id => bd.ficha('carros', id)).filter(c => c && !c.j.retirado) : [] };
}

// Un viaje sin nombre es del activo: los ocasionales no ven esa plata
export function viajeSuyo(v, per, carros) {
  const c = v && carros.find(c => c.id === v.j.carro), de = nombre(v?.j.conductor) || nombre(c?.j.conductor);
  return !!c && (!de || de === nombre(per.j.nombre));
}

export function vistaConductor(bd, cuenta) {
  const { per, carros } = carrosDeCuenta(bd, cuenta), r = [], suyos = new Set(carros.map(c => c.id)), ids = [...suyos];
  const dar = (f, j) => r.push({ t: f.t, id: f.id, p: f.p, j, o: f.o });
  for (const k of ['empresa', 'aviso', 'conceptos']) { const f = bd.ficha('cfg', k); if (f) dar(f, f.j); }
  if (!per) return r;
  dar(per, { ...tomar(per.j, VE.personas), rol: 'conductor', carro: ids[0] || '', carros: ids });
  if (!ids.length) return r;
  for (const c of carros) dar(c, { ...tomar(c.j, VE.carros), retirado: null, vinculacion: '', etiquetas: [] });
  for (const t of ['docs', 'mant', 'lecturas', 'agenda']) for (const id of ids) for (const f of bd.fichas(t, id)) dar(f, VE[t] ? tomar(f.j, VE[t]) : f.j);
  for (const f of bd.fichas('contratos')) { const cs = (f.j.carros || []).filter(id => suyos.has(id)); if (cs.length) dar(f, { ...tomar(f.j, VE.contratos), carros: cs }); }
  for (const t of ['recorridos', 'fuecs']) for (const f of bd.fichas(t)) if (suyos.has(f.j.carro)) dar(f, f.j);
  for (const f of bd.fichas('bombas')) dar(f, { nombre: f.j.nombre });
  const viajes = new Set();
  for (const f of bd.fichas('viajes')) if (viajeSuyo(f, per, carros)) { viajes.add(f.id); dar(f, tomar(f.j, VE.viajes)); }
  // Sus recibos: los que él subió y los que la oficina anotó con la plata de su viaje
  for (const id of ids) for (const f of bd.fichas('recibos', id)) if (f.autor === cuenta.id || (viajes.has(f.j.viaje) && f.j.pago === 'conductor')) dar(f, f.j);
  return r;
}

// Un archivo se le muestra si lo subió él, o si está en algo que ve y que no escribió él
// (así no sirve anotar un recibo propio con la clave de la foto de otro carro).
export function puedeLeerArchivo(bd, cuenta, archivo) {
  if (cuenta.rol === 'familia' || archivo.autor === cuenta.id) return true;
  return vistaConductor(bd, cuenta).some(f => [f.j.foto, f.j.archivo, f.j.firmado].includes(archivo.clave) && bd.ficha(f.t, f.id).autor !== cuenta.id);
}
export const puedeCambiarArchivo = (cuenta, archivo) => !archivo || cuenta.rol === 'familia' || archivo.autor === cuenta.id;

// ---------- Lo que puede escribir ----------
const RECIBO = ['fecha', 'concepto', 'monto', 'nota', 'foto', 'pago', 'viaje', 'galones', 'lleno', 'km', 'mant'];
// `fila` es lo que hay guardado (o nada) y `j` como quedaría. Devuelve lo que de verdad se guarda.
export function revisarConductor(bd, cuenta, { t, id, p, borrar, fila, j }) {
  const { per, carros } = carrosDeCuenta(bd, cuenta), suyo = id => carros.some(c => c.id === id);
  if (!carros.length) no('Todavía no tiene un carro asignado');
  if (borrar) no('Solo la familia puede borrar');
  if (!['recibos', 'lecturas'].includes(t) || !suyo(p) || (fila && !suyo(fila.p))) no('Eso solo lo cambia la familia');
  if (t === 'lecturas') {
    if (fila) no('Ese kilometraje ya está anotado');
    if (!FECHA.test(j.fecha || '') || !(j.km > 0)) no('Falta el kilometraje o la fecha');
    return tomar(j, ['fecha', 'km', 'nota']);
  }
  if (fila && fila.autor !== cuenta.id) no('Ese recibo lo anotó la oficina');
  const abierto = v => viajeSuyo(v, per, carros) && v.j.estado !== 'liquidado';
  if (fila?.j.viaje && !abierto(bd.ficha('viajes', fila.j.viaje))) no('Ese viaje ya está liquidado');
  const r = tomar(j, RECIBO);
  if (!FECHA.test(r.fecha || '') || !(r.monto > 0) || typeof r.concepto !== 'string') no('Falta el valor o la fecha del recibo');
  if (r.viaje && (!abierto(bd.ficha('viajes', r.viaje)) || bd.ficha('viajes', r.viaje).j.carro !== p)) no('Ese viaje no es suyo o ya está liquidado');
  if (r.pago === 'conductor' && !r.viaje) no('Falta decir de qué viaje es');
  if (r.pago?.startsWith('bomba:') && !bd.ficha('bombas', r.pago.slice(6))) no('Esa bomba no existe');
  if (r.mant && bd.ficha('mant', r.mant)?.p !== p) no('Ese mantenimiento no es de su carro');
  if (r.foto) { const a = bd.archivo(r.foto); if (a && a.autor !== cuenta.id && r.foto !== fila?.j.foto) no('Esa foto no es suya'); }
  return r;
}

// ---------- FUEC expedidos en Flota ----------
// Un FUEC ya expedido no se corrige ni se borra (Resolución 6652 de 2019, art. 10): se anula y se hace otro. Y ningún número sale dos veces.
export function revisarFuec(bd, { id, borrar, fila, j }) {
  const { FIJO, digitos } = globalThis.NumeroFuec;
  // La firma electrónica solo entra por la puerta del gerente (bd.firmarFuec), y una vez puesta no se quita
  if (j && (!globalThis.Comun.igual(fila?.j.firmaE, j.firmaE) || (j.firma === 'electronica') !== !!j.firmaE || (j.firmaE && j.firmado))) no('La firma electrónica solo la pone el gerente, desde su cuenta');
  if (!fila?.j.hecho && !j?.hecho) return;
  if (borrar) no('Un FUEC expedido no se borra: se anula');
  if (fila) {
    if (!!fila.j.hecho !== !!j.hecho || FIJO.some(k => !globalThis.Comun.igual(fila.j[k], j[k]))) no('Un FUEC expedido no se cambia: anúlelo y haga otro');
    if (fila.j.anulado && !globalThis.Comun.igual(fila.j.anulado, j.anulado)) no('Un FUEC anulado se queda anulado');
    return;
  }
  const n = digitos(j.numero);
  if (n.length !== 21) no('El número del FUEC no está completo');
  if (bd.fuecsTodos().some(f => f.id !== id && digitos(f.numero) === n)) no(`El número ${n} de FUEC ya se usó`);
}
