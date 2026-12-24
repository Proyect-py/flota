'use strict';
// Datos de la app. Por ahora todo vive en este dispositivo:
// la información en localStorage y las fotos de recibos en IndexedDB.

const CLAVE = 'flota-v1';
const PAPELES_BASE = ['SOAT', 'Revisión técnico-mecánica', 'Tarjeta de operación', 'Póliza contractual',
  'Póliza extracontractual', 'Revisión preventiva', 'Licencia de tránsito'];
const TIPOS = ['Van', 'Buseta', 'Microbús', 'Bus', 'Camioneta', 'Automóvil', 'Otro'];
const CONCEPTOS = ['Combustible', 'Mantenimiento', 'Repuestos', 'Llantas', 'Peajes', 'Lavado', 'Papeles', 'Parqueadero', 'Otro'];
const MOTIVOS = ['Se vendió', 'Se desafilió', 'Terminó el convenio', 'Accidente', 'Otro'];
const ESTADOS = { ocupado: 'Ocupado', taller: 'En taller', nodisp: 'No disponible' };

const nuevoEstado = () => ({
  empresa: 'Horizontes', aviso: 30, letra: 'normal',
  vinculaciones: ['Afiliado', 'Convenio', 'Propio'],
  plantilla: PAPELES_BASE.slice(),
  tiposContrato: ['Colegio', 'Empresa', 'Viaje', 'Turismo', 'Salud', 'Otro'],
  carros: [], agenda: {}, contratos: [], recorridos: [],
  conceptos: ['Combustible', 'Peajes', 'Parqueadero', 'Aseo y lavado', 'Monitora', 'Conductor', 'Viáticos', 'Mantenimiento', 'Repuestos', 'Llantas', 'Papeles y seguros', 'Varios'],
  bombas: [], viajes: [], personas: [], pin: '',
  fuecs: [], fuecEmpresa: {}, // ver fuec.js y expedir.js
  guia: {}, // qué va en cada columna de gastos, solo lo que cambiaron: ver GUIA en cuentas.js
  avisosPapel: {}, // desde cuándo avisar cada papel en los carros nuevos: { SOAT: 7 }
});

let D = nuevoEstado();
function cargar() { try { Object.assign(D, JSON.parse(localStorage.getItem(CLAVE)) || {}); } catch { } }
function guardar() { localStorage.setItem(CLAVE, JSON.stringify(D)); }

// ---------- Fechas (siempre texto AAAA-MM-DD, en hora local) ----------
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoy = () => iso(new Date());
const aFecha = s => new Date(s + 'T00:00');
const sumarDias = (s, n) => { const d = aFecha(s); d.setDate(d.getDate() + n); return iso(d); };
const diasHasta = s => Math.round((aFecha(s) - aFecha(hoy())) / 864e5);
// Corta para que quepa: "22 dic", y con el año si no es el de hoy o si se pide
const fmtFecha = (s, conAnio = false) => s ? aFecha(s).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', ...conAnio || s.slice(0, 4) !== hoy().slice(0, 4) ? { year: 'numeric' } : {} }).replaceAll(' de ', ' ') : '';

// ---------- Consultas ----------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const carro = id => D.carros.find(c => c.id === id);
// Lo más nuevo primero; los del mismo día, del último anotado al primero (el id empieza por la hora)
const masNuevo = (a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id);
const activos = () => D.carros.filter(c => !c.retirado).sort((a, b) => a.placa.localeCompare(b.placa));
// Un contrato vigente no ha terminado; en curso = además ya empezó
const contrato = id => D.contratos.find(k => k.id === id);
const vigente = k => !k.terminado && (!k.hasta || k.hasta >= hoy());
const enCurso = k => vigente(k) && (!k.desde || k.desde <= hoy());
const contratosDe = c => D.contratos.filter(k => enCurso(k) && k.carros.includes(c.id));
const retirados = () => D.carros.filter(c => c.retirado).sort((a, b) => b.retirado.fecha.localeCompare(a.retirado.fecha));

function nuevoCarro(datos) {
  return {
    id: uid(), creado: hoy(), retirado: null, pendientes: [], recibos: [], ...datos,
    docs: D.plantilla.map(nombre => ({ id: uid(), nombre, vence: '', noVence: /licencia/i.test(nombre), falta: false, nota: '', avisa: D.avisosPapel[nombre] ?? '' })),
  };
}

// Desde cuántos días antes avisa cada cosa que se renueva; vacío = lo normal para esa clase de cosa
const AVISAR = [[0, 'El mismo día'], [3, '3 días antes'], [7, 'Una semana antes'], [15, '15 días antes'], [30, '30 días antes'], [45, '45 días antes'], [60, '2 meses antes'], [90, '3 meses antes']];
const diasAviso = (x, normal) => x.avisa === '' || x.avisa == null ? normal : +x.avisa;

// Estado de un papel: k = ok | pronto | mal, t = texto para mostrar
function estadoDoc(d) {
  if (d.falta) return { k: 'mal', t: 'Pendiente: todavía no lo tenemos' };
  if (d.noVence) return { k: 'ok', t: 'No vence' };
  if (!d.vence) return { k: 'pronto', t: 'Falta poner la fecha' };
  const n = diasHasta(d.vence), s = Math.abs(n) === 1 ? '' : 's';
  if (n < 0) return { k: 'mal', t: `Vencido hace ${-n} día${s}` };
  if (n === 0) return { k: 'mal', t: 'Vence hoy' };
  if (n <= diasAviso(d, D.aviso)) return { k: 'pronto', t: `Vence en ${n} día${s} (${fmtFecha(d.vence)})` };
  return { k: 'ok', t: `Al día · vence el ${fmtFecha(d.vence)}` };
}

// Todo lo que necesita atención, del más urgente al menos
function avisos() {
  const lista = [];
  for (const c of activos()) {
    for (const d of c.docs) {
      const s = estadoDoc(d);
      if (s.k !== 'ok') lista.push({ nivel: s.k, c, titulo: d.nombre, texto: s.t, ir: `#/carro/${c.id}/papeles` });
    }
    for (const p of c.pendientes.filter(p => !p.hecho)) {
      const n = p.fecha ? diasHasta(p.fecha) : null;
      const nivel = n !== null && n < 0 ? 'mal' : n !== null && n <= diasAviso(p, 7) ? 'pronto' : 'info';
      const texto = n === null ? 'Pendiente' : n < 0 ? `Atrasado desde el ${fmtFecha(p.fecha)}` : `Para el ${fmtFecha(p.fecha)}`;
      lista.push({ nivel, c, titulo: p.texto, texto, ir: `#/carro/${c.id}/pendientes` });
    }
  }
  if (typeof avisosExtra === 'function') lista.push(...avisosExtra());
  const orden = { mal: 0, pronto: 1, info: 2 };
  return lista.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}

// ---------- Fotos de recibos (IndexedDB) ----------
const Fotos = (() => {
  let abierta;
  const db = () => abierta ??= new Promise((ok, mal) => {
    const r = indexedDB.open('flota-fotos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('f');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  const pedir = async (modo, fn) => {
    const almacen = (await db()).transaction('f', modo).objectStore('f');
    return new Promise((ok, mal) => { const r = fn(almacen); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  };
  return {
    poner: (k, blob) => pedir('readwrite', s => s.put(blob, k)),
    leer: k => pedir('readonly', s => s.get(k)),
    quitar: k => pedir('readwrite', s => s.delete(k)),
    // Se vacía en vez de borrar la base: borrarla queda en espera y luego se lleva las fotos nuevas
    vaciar: () => pedir('readwrite', s => s.clear()),
  };
})();

// Achica la foto para que no ocupe tanto (máx. 1600 px, JPG)
async function comprimir(archivo, max = 1600) {
  const img = await createImageBitmap(archivo);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const lienzo = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
  return new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', 0.82));
}

// ---------- Copia de seguridad (incluye fotos) ----------
const blobATexto = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });

async function exportar() {
  const fotos = {};
  for (const c of D.carros) for (const r of c.recibos) {
    if (r.foto) { const b = await Fotos.leer(r.foto); if (b) fotos[r.foto] = await blobATexto(b); }
  }
  const delFuec = f => [f.archivo, f.firmado, f.hecho?.logo?.clave, f.hecho?.logoMin?.clave];
  for (const k of new Set([...D.fuecs.flatMap(delFuec), D.fuecEmpresa.logo?.clave, D.fuecEmpresa.logoMin?.clave])) if (k) { const b = await Fotos.leer(k); if (b) fotos[k] = await blobATexto(b); }
  return JSON.stringify({ app: 'flota', fecha: hoy(), datos: D, fotos });
}

async function importar(texto) {
  const copia = JSON.parse(texto);
  if (copia.app !== 'flota') throw new Error('Ese archivo no es una copia de esta app');
  for (const [k, url] of Object.entries(copia.fotos || {})) await Fotos.poner(k, await (await fetch(url)).blob());
  D = Object.assign(nuevoEstado(), copia.datos);
  guardar();
}

// ---------- Datos de ejemplo para probar ----------
function cargarEjemplo() {
  const muestra = [
    ['WMK 214', 'Van', 'Renault', 'Master', 2021, 16, 'Afiliado', 'Carlos Pérez'],
    ['TPA 873', 'Buseta', 'Chevrolet', 'NPR', 2019, 28, 'Convenio', 'Jorge Ramírez'],
    ['SXR 512', 'Microbús', 'Hyundai', 'County', 2020, 19, 'Propio', 'Luis Gómez'],
    ['WFN 330', 'Van', 'Mercedes-Benz', 'Sprinter', 2022, 19, 'Afiliado', 'Andrés Rojas'],
    ['TKL 905', 'Camioneta', 'Toyota', 'Hiace', 2018, 12, 'Convenio', 'Miguel Torres'],
    ['SNB 147', 'Bus', 'Hino', 'AK', 2017, 40, 'Afiliado', 'Fabio Castro'],
  ];
  const azar = (a, b) => a + Math.floor(Math.random() * (b - a));
  for (const [placa, tipo, marca, linea, modelo, puestos, vinculacion, conductor] of muestra) {
    const c = nuevoCarro({ placa, tipo, marca, linea, modelo, puestos, vinculacion, conductor, interno: String(azar(100, 999)), propietario: '', telPropietario: '', telConductor: '', color: 'Blanco', etiquetas: [], notas: '' });
    c.docs.forEach(d => { if (!d.noVence) d.vence = sumarDias(hoy(), azar(-8, 220)); });
    if (Math.random() < .5) c.pendientes.push({ id: uid(), texto: 'Cambiar llantas traseras', fecha: sumarDias(hoy(), azar(-3, 20)), hecho: false });
    D.carros.push(c);
    for (let i = 0; i < 6; i++) {
      const dia = sumarDias(hoy(), azar(-10, 20)), estado = Math.random() < .8 ? 'ocupado' : 'taller';
      D.agenda[c.id + '|' + dia] = { estado, que: estado === 'ocupado' ? ['Colegio San José', 'Viaje Melgar', 'Turismo Villa de Leyva', 'Empresa Alpina'][azar(0, 4)] : 'Revisión frenos', conductor, nota: '' };
    }
  }
  const [a, b, c, d, e] = D.carros.slice(-6).map(x => x.id);
  const k = (nombre, tipo, desde, hasta, carros, contacto = '') => D.contratos.push({ id: uid(), nombre, tipo, desde, hasta, carros, contacto, telefono: '', valor: 0, nota: '', terminado: false });
  k('Colegio San José', 'Colegio', sumarDias(hoy(), -60), sumarDias(hoy(), 180), [a, b], 'Rectoría');
  k('Gimnasio Los Andes', 'Colegio', sumarDias(hoy(), -60), sumarDias(hoy(), 180), [c]);
  k('Fondo Nacional del Ahorro', 'Empresa', sumarDias(hoy(), -200), '', [d], 'Oficina de servicios generales');
  k('Viaje a Melgar', 'Viaje', sumarDias(hoy(), -1), sumarDias(hoy(), 3), [e]);
  const idK = n => D.contratos.find(x => x.nombre === n).id;
  const ruta = (nombre, contrato, carro, horario, paradas) => D.recorridos.push({ id: uid(), nombre, contrato, carro, conductor: '', horario, nota: '',
    linea: [], km: 0, min: 0, paradas: paradas.map(([nombre, lat, lng, hora]) => ({ nombre, lat, lng, hora })) });
  ruta('Ruta Suba – mañana', idK('Colegio San José'), a, 'Lunes a viernes', [['Carrera 91 con Calle 145', 4.744, -74.09, '05:50'],
    ['Avenida Suba con Calle 127', 4.713, -74.071, '06:10'], ['Calle 100 con Autopista Norte', 4.686, -74.056, '06:25'], ['Colegio San José', 4.67, -74.05, '06:45']]);
  ruta('Ruta Kennedy – personal FNA', idK('Fondo Nacional del Ahorro'), d, 'Lunes a viernes, 6:30 a. m.', [['Portal Américas', 4.6295, -74.172, '06:30'],
    ['Avenida Boyacá con Américas', 4.63, -74.135, '06:50'], ['Fondo Nacional del Ahorro', 4.629, -74.111, '07:10']]);
  guardar();
}
