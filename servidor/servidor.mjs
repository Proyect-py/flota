// El programa que comparte Flota: sirve la app, las cuentas, los datos y las fotos. Sin nada que instalar aparte de Node.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { abrirBase, huella, azar, nuevoId } from './base.mjs';
import { abrirLlave, crearLlaves, cambiarClave } from './firma.mjs';
import { cifrar, comprobar, claveFloja, celularLimpio, Limite } from './contrasenas.mjs';
import { puedeLeerArchivo, puedeCambiarArchivo, esId, carrosDeCuenta, Rechazo } from './permisos.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), APP = path.dirname(AQUI);
const DIA = 864e5, SESION = 180 * DIA, MIN = 6e4;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data: https://tile.openstreetmap.org", "font-src 'self'",
  "connect-src 'self' data: blob: https://nominatim.openstreetmap.org https://router.project-osrm.org", "manifest-src 'self'", "worker-src 'self'", "object-src 'self' blob:", "frame-src 'self' blob:",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

class Falla extends Error { constructor(codigo, texto, extra = {}) { super(texto); Object.assign(this, { codigo, extra }); } }
const falla = (c, t, x) => { throw new Falla(c, t, x); };

// ---------- Archivos de la app ----------
// Solo lo que la app necesita: nada de copias, notas ni la carpeta del servidor
function archivosApp() {
  const m = new Map(), meter = (url, ruta) => {
    const datos = fs.readFileSync(ruta), ext = path.extname(ruta);
    m.set(url, { datos, tipo: TIPOS[ext], texto: /text|json|svg|javascript/.test(TIPOS[ext]) });
  };
  for (const f of fs.readdirSync(APP)) if (/^[a-z0-9-]+\.(js|css|svg|png|woff2)$/i.test(f) || f === 'manifest.json') meter('/' + f, path.join(APP, f));
  const bajar = d => { for (const f of fs.readdirSync(path.join(APP, d), { withFileTypes: true })) if (!f.name.startsWith('.')) f.isDirectory() ? bajar(d + '/' + f.name) : TIPOS[path.extname(f.name)] && meter(`/${d}/${f.name}`, path.join(APP, d, f.name)); };
  if (fs.existsSync(path.join(APP, 'vendor'))) bajar('vendor');
  for (const f of ['comun.js', 'siroco.js', 'nube.js', 'nube.css']) meter('/nube/' + f, path.join(AQUI, f));
  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8')
    .replace('</head>', '  <meta name="robots" content="noindex">\n  <link rel="stylesheet" href="nube/nube.css">\n</head>')
    .replace('</body>', '  <script src="nube/comun.js"></script>\n  <script src="nube/siroco.js"></script>\n  <script src="nube/nube.js"></script>\n</body>')
    // Cada archivo lleva su propia marca: ningún celular mezcla unos viejos con otros nuevos
    .replace(/(src|href)="([^"#:?]+)(?:\?[^"]*)?"/g, (todo, a, x) => m.has('/' + x) && !x.endsWith('manifest.json') ? `${a}="${x}?v=${huella(m.get('/' + x).datos).slice(0, 10)}"` : todo);
  m.set('/', { datos: Buffer.from(html), tipo: TIPOS['.html'], texto: true });
  const locales = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(x => x[1]).filter(x => m.has('/' + x.split('?')[0]));
  const version = huella([...m].map(([u, a]) => u + huella(a.datos)).join()).slice(0, 12);
  // Guarda la app para abrir sin señal. Lo de /api nunca pasa por aquí.
  const sw = `const VERSION = 'flota-nube-${version}', ARCHIVOS = ${JSON.stringify(['./', ...new Set(locales)])};
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/') || u.pathname === '/comprobar') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('notificationclick', e => { e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws => ws.length ? ws[0].focus().then(w => w.navigate('./#/avisos')) : self.clients.openWindow('./#/avisos'))); });
`;
  m.set('/sw.js', { datos: Buffer.from(sw), tipo: TIPOS['.js'], texto: true });
  for (const a of m.values()) { a.etag = `"${huella(a.datos).slice(0, 20)}"`; if (a.texto) a.gz = zlib.gzipSync(a.datos); }
  m.set('/index.html', m.get('/'));
  return m;
}

// ---------- Copia completa en un .tar: la base y todos los archivos ----------
function* tar(entradas) {
  for (const [nombre, ruta] of entradas) {
    const peso = fs.statSync(ruta).size, c = Buffer.alloc(512), oct = (n, l) => n.toString(8).padStart(l - 1, '0') + '\0';
    c.write(nombre, 0); c.write(oct(0o600, 8), 100); c.write(oct(0, 8), 108); c.write(oct(0, 8), 116); c.write(oct(peso, 12), 124);
    c.write(oct(Math.floor(Date.now() / 1000), 12), 136); c.write('        ', 148); c.write('0', 156); c.write('ustar\0' + '00', 257);
    c.write(oct(c.reduce((s, b) => s + b, 0), 7) + ' ', 148);
    yield c;
    const f = fs.openSync(ruta, 'r');
    try { let queda = peso; while (queda > 0) { const b = Buffer.alloc(Math.min(queda, 1 << 18)), n = fs.readSync(f, b); if (!n) throw new Error('El archivo cambió'); yield b.subarray(0, n); queda -= n; } } finally { fs.closeSync(f); }
    if (peso % 512) yield Buffer.alloc(512 - peso % 512);
  }
  yield Buffer.alloc(1024);
}
export function entradasCopia(bd, tmp) {
  bd.copiarBase(tmp);
  return [['flota.db', tmp], ...bd.q('SELECT DISTINCT hash FROM archivos').all().map(a => [`archivos/${a.hash.slice(0, 2)}/${a.hash}`, bd.rutaArchivo(a.hash)]).filter(([, r]) => fs.existsSync(r))];
}
export function escribirCopia(bd, destino) {
  const tmp = path.join(bd.carpeta, `copia-${azar(6)}.tmp`), f = fs.openSync(destino, 'wx', 0o600);
  try { for (const b of tar(entradasCopia(bd, tmp))) fs.writeSync(f, b); } finally { fs.closeSync(f); fs.rmSync(tmp, { force: true }); }
}

const firma = b => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'image/jpeg' : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'image/png'
  : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : b.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : '';

// ---------- Página pública para comprobar un FUEC ----------
const limpio = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fechaLarga = s => new Date(s + 'T12:00Z').toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fechaHora = s => new Date(s).toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Bogota' });
const huellaCorta = h => h.slice(0, 16).toUpperCase().match(/.{4}/g).join(' ');
const COMPROBAR = { vigente: ['bien', 'Este FUEC es auténtico y está vigente'], futuro: ['ojo', 'Este FUEC es auténtico, pero todavía no empieza'], vencido: ['mal', 'Este FUEC es auténtico, pero ya se venció'],
  cambiado: ['mal', 'Cuidado: los datos no coinciden con lo que firmó el gerente. No acepte este FUEC'],
  anulado: ['mal', 'Este FUEC fue anulado por la empresa: no sirve'], ejemplo: ['mal', 'Este FUEC es un ejemplo: no sirve'], nada: ['mal', 'Ningún FUEC tiene ese código'], espere: ['ojo', 'Demasiados intentos. Espere unos minutos y vuelva a probar'] };
function paginaComprobar(codigo, f, espere) {
  const [clase, texto] = COMPROBAR[espere ? 'espere' : f ? f.estado : 'nada'], num = f && [[0, 3], [3, 7], [7, 9], [9, 13], [13, 17], [17]].map(x => f.numero.slice(...x)).join(' ');
  const dato = (t, v) => `<div><dt>${t}</dt><dd>${limpio(v)}</dd></div>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Comprobar un FUEC</title>
<style>body{margin:0;background:#f1f3f7;color:#111827;font:18px/1.45 system-ui,sans-serif}main{max-width:32rem;margin:0 auto;padding:1.2rem}h1{font-size:1.4rem}p.e{padding:1rem;border-radius:12px;font-size:1.25rem;font-weight:700}.bien{background:#dcfce7;color:#166534}.ojo{background:#fef3c7;color:#854d0e}.mal{background:#fee2e2;color:#b91c1c}
dl{background:#fff;border-radius:12px;padding:.4rem 1rem;margin:1rem 0}dl div{padding:.55rem 0;border-bottom:1px solid #e5e7eb}dl div:last-child{border:0}dt{color:#4b5563;font-size:.9rem}dd{margin:0;font-weight:650}label{display:block;font-weight:650}input,button{font:inherit;width:100%;box-sizing:border-box;padding:.75rem;border-radius:10px;border:1px solid #94a3b8;margin:.4rem 0}input{text-transform:uppercase}button{background:#16305c;color:#fff;border:0;font-weight:700}</style></head>
<body><main><h1>Comprobar un FUEC</h1>${codigo ? `<p class="e ${clase}">${texto}</p>` : ''}
${f ? `<dl>${dato('Número', num)}${dato('Empresa', f.empresa)}${dato('Placa', f.placa)}${dato('Sirve desde', fechaLarga(f.desde))}${dato('Hasta', fechaLarga(f.hasta))}${f.firma?.bien ? dato('Firmado electrónicamente por', f.firma.nombre) + dato('Fecha de la firma', fechaHora(f.firma.cuando)) + dato('Huella de lo firmado', huellaCorta(f.firma.huella)) : f.firma ? '' : dato('Firma', 'No tiene firma electrónica. En el papel debe ir la firma del gerente')}</dl><p>Compare estos datos con los del papel. Si alguno no es igual, el papel fue cambiado.</p>` : ''}
<form action="/comprobar" method="get"><label>${f ? 'Comprobar otro' : 'Código que trae el FUEC'}<input name="c" maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="10 letras y números" required></label><button>Comprobar</button></form></main></body></html>`;
}

export function crearServidor({ carpeta, avisar = console.log, sitio = '' }) {
  const bd = abrirBase(carpeta), { q, tx, ajuste } = bd, estaticos = archivosApp();
  for (const f of fs.readdirSync(carpeta)) if (/^copia-.*\.tmp$/.test(f)) fs.rmSync(path.join(carpeta, f)); // de una copia que se cortó
  bd.mantenimiento();
  const reloj = setInterval(() => { try { bd.mantenimiento(); } catch (e) { avisar('No se pudo hacer la copia del día: ' + e.message); } }, 6 * 36e5);
  reloj.unref();

  const lim = {
    ip: new Limite(40, 15 * MIN), cuentaIp: new Limite(8, 15 * MIN), cuenta: new Limite(60, 60 * MIN), token: new Limite(60, 15 * MIN),
    comprobar: new Limite(30, 15 * MIN), registro: new Limite(20, 60 * MIN), registros: new Limite(150, 24 * 60 * MIN), cambios: new Limite(240, MIN), subir: new Limite(150, 24 * 60 * MIN), clave: new Limite(10, 60 * MIN),
  };
  const DEMASIADO = 'Demasiados intentos. Espere unos minutos y vuelva a probar';

  // Detrás de Tailscale Funnel la conexión llega de este mismo equipo y la dirección real viene en la cabecera
  const ipDe = r => { const a = r.socket.remoteAddress || ''; return /^(::ffff:)?127\.|^::1$/.test(a) ? String(r.headers['x-forwarded-for'] || a).split(',').at(-1).trim() : a; };

  async function cuerpo(req, max) {
    if (+req.headers['content-length'] > max) falla(413, 'Es demasiado grande');
    const partes = []; let n = 0;
    for await (const b of req) { n += b.length; if (n > max) falla(413, 'Es demasiado grande'); partes.push(b); }
    return Buffer.concat(partes);
  }
  async function json(req, max = 20_000) {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) falla(415, 'Pedido no válido');
    let d; try { d = JSON.parse(await cuerpo(req, max)); } catch (e) { if (e instanceof Falla) throw e; falla(400, 'Pedido no válido'); }
    return d && typeof d === 'object' && !Array.isArray(d) ? d : falla(400, 'Pedido no válido');
  }

  // ---------- Sesiones ----------
  const galleta = (t, seg) => `__Host-flota=${t}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seg}`;
  function abrirSesion(res, cuenta) {
    const t = azar(), ya = Date.now();
    q('INSERT INTO sesiones VALUES (?, ?, ?, ?)').run(huella(t), cuenta, ya, ya + SESION);
    q('UPDATE cuentas SET vista = ? WHERE id = ?').run(ya, cuenta);
    res.setHeader('Set-Cookie', galleta(t, SESION / 1000));
  }
  const tokenDe = req => /(?:^|;\s*)__Host-flota=([\w-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  function sesion(req, res) {
    const t = tokenDe(req), h = t && huella(t), s = h && q('SELECT * FROM sesiones WHERE hash = ?').get(h), ya = Date.now();
    if (!s || s.vence < ya) falla(401, 'Vuelva a entrar con su celular y su clave');
    const c = q('SELECT * FROM cuentas WHERE id = ?').get(s.cuenta);
    if (!c.activa) falla(403, 'Su cuenta ya no tiene acceso a Flota', { sinAcceso: true });
    if (s.vence - ya < SESION - 7 * DIA) { q('UPDATE sesiones SET vence = ? WHERE hash = ?').run(ya + SESION, h); res.setHeader('Set-Cookie', galleta(t, SESION / 1000)); }
    if (ya - (c.vista || 0) > 10 * MIN) q('UPDATE cuentas SET vista = ? WHERE id = ?').run(ya, c.id);
    return Object.assign(c, { sesion: h });
  }
  const publica = c => ({ id: c.id, nombre: c.nombre, celular: c.celular, rol: c.rol, admin: !!c.admin, persona: c.persona });
  const familia = c => c.rol === 'familia' || falla(403, 'Eso solo lo puede hacer la familia');
  const admin = c => (c.rol === 'familia' && c.admin) || falla(403, 'Eso solo lo puede hacer quien administra Flota');

  // ---------- Links ----------
  function leerToken(req, token) {
    const ip = ipDe(req);
    if (lim.token.lleno(ip)) falla(429, DEMASIADO);
    const t = typeof token === 'string' && /^[\w-]{43}$/.test(token) ? token : '';
    const e = t && q('SELECT * FROM enlaces').all().find(x => huella(x.token) === huella(t));
    if (e) return e.abierto ? { tipo: e.tipo } : falla(410, 'El registro ya está cerrado. Si ya tiene cuenta, entre con su celular y su clave');
    const r = t && q('SELECT c.* FROM cambios_clave x JOIN cuentas c ON c.id = x.cuenta WHERE x.hash = ? AND x.vence > ? AND c.activa = 1').get(huella(t), Date.now());
    if (r) return { tipo: 'clave', cuenta: r };
    lim.token.sumar(ip);
    falla(404, 'Ese link no sirve o ya se venció. Pida uno nuevo a la familia');
  }
  function crearCambioClave(cuenta) {
    const t = azar();
    q('DELETE FROM cambios_clave WHERE cuenta = ?').run(cuenta);
    q('INSERT INTO cambios_clave VALUES (?, ?, ?)').run(huella(t), cuenta, Date.now() + 2 * DIA);
    return t;
  }

  const rutas = {
    'GET /api/salud': () => ({ ok: true }),
    'POST /api/entrar': async (req, res) => {
      const d = await json(req), ip = ipDe(req), cel = celularLimpio(d.celular), k = cel + '|' + ip;
      if (lim.ip.lleno(ip) || lim.cuentaIp.lleno(k) || lim.cuenta.lleno(cel)) falla(429, DEMASIADO);
      [[lim.ip, ip], [lim.cuentaIp, k], [lim.cuenta, cel]].forEach(([l, x]) => l.sumar(x)); // se cuenta antes de calcular: intentos en paralelo no se cuelan
      const c = cel && q('SELECT * FROM cuentas WHERE celular = ?').get(cel);
      const bien = await comprobar(typeof d.clave === 'string' ? d.clave.slice(0, 200) : '', c?.clave);
      if (!bien) falla(401, 'El celular o la clave no coinciden');
      if (!q('SELECT activa FROM cuentas WHERE id = ?').get(c.id).activa) falla(403, 'Su cuenta ya no tiene acceso a Flota', { sinAcceso: true });
      lim.cuentaIp.quitar(k);
      abrirSesion(res, c.id);
      return { cuenta: publica(c) };
    },
    'POST /api/enlace': async req => { const e = leerToken(req, (await json(req)).token); return { tipo: e.tipo, nombre: e.cuenta?.nombre, celular: e.cuenta?.celular }; },
    'POST /api/registro': async (req, res) => {
      const d = await json(req), ip = ipDe(req), { tipo } = leerToken(req, d.token);
      if (tipo === 'clave') falla(400, 'Ese link es para cambiar una clave');
      const nombre = String(d.nombre ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim(), celular = celularLimpio(d.celular);
      if (nombre.length < 2 || nombre.length > 60) falla(400, 'Escriba su nombre');
      if (!celular) falla(400, 'Escriba su número de celular');
      const mal = claveFloja(d.clave, celular, nombre); if (mal) falla(400, mal);
      if (!lim.registro.pasa(ip) || !lim.registros.pasa('')) falla(429, DEMASIADO);
      const cifrada = await cifrar(d.clave), id = nuevoId();
      tx(() => {
        if (tipo !== 'dueño' ? !q('SELECT abierto FROM enlaces WHERE tipo = ?').get(tipo)?.abierto : !q("SELECT 1 FROM enlaces WHERE tipo = 'dueño'").get()) falla(410, 'El registro ya está cerrado');
        if (q('SELECT 1 FROM cuentas WHERE celular = ?').get(celular)) falla(409, 'Ese celular ya tiene cuenta. Entre con su clave', { yaTiene: true });
        const rol = tipo === 'conductor' ? 'conductor' : 'familia', persona = rol === 'conductor' ? nuevoId() : '';
        q('INSERT INTO cuentas VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, NULL)').run(id, nombre, celular, cifrada, rol, tipo === 'dueño' ? 1 : 0, persona, Date.now());
        if (persona) bd.escribir({ id }, 'personas', persona, '', { nombre, rol: 'conductor', telefono: celular, carro: '' }, null);
        if (tipo === 'dueño') q("DELETE FROM enlaces WHERE tipo = 'dueño'").run();
      });
      abrirSesion(res, id);
      return { cuenta: publica(q('SELECT * FROM cuentas WHERE id = ?').get(id)) };
    },
    'POST /api/nueva-clave': async (req, res) => {
      const d = await json(req), { tipo, cuenta: c } = leerToken(req, d.token);
      if (tipo !== 'clave') falla(400, 'Ese link no es para cambiar la clave');
      const mal = claveFloja(d.clave, c.celular, c.nombre); if (mal) falla(400, mal);
      const cifrada = await cifrar(d.clave);
      tx(() => {
        if (!q('DELETE FROM cambios_clave WHERE hash = ?').run(huella(d.token)).changes) falla(410, 'Ese link ya se usó');
        q('UPDATE cuentas SET clave = ? WHERE id = ?').run(cifrada, c.id);
        q('DELETE FROM sesiones WHERE cuenta = ?').run(c.id);
        bd.apagarFirma(c.id);
      });
      abrirSesion(res, c.id);
      return { cuenta: publica(c) };
    },
    'POST /api/salir': (req, res) => { const t = tokenDe(req); if (t) q('DELETE FROM sesiones WHERE hash = ?').run(huella(t)); res.setHeader('Set-Cookie', galleta('', 0)); return {}; },
    'GET /api/yo': (req, res) => ({ cuenta: publica(sesion(req, res)) }),
    'POST /api/clave': async (req, res) => {
      const c = sesion(req, res), d = await json(req);
      if (!lim.clave.pasa(c.id)) falla(429, DEMASIADO);
      if (!await comprobar(String(d.actual ?? '').slice(0, 200), c.clave)) falla(400, 'La clave actual no es esa');
      const mal = claveFloja(d.clave, c.celular, c.nombre); if (mal) falla(400, mal);
      const cifrada = await cifrar(d.clave), ll = bd.llaveDe(c.id), privada = ll && await cambiarClave(ll.privada, String(d.actual), d.clave);
      tx(() => { if (ll) q('UPDATE llaves SET privada = ? WHERE publica = ?').run(privada, ll.publica); q('UPDATE cuentas SET clave = ? WHERE id = ?').run(cifrada, c.id); q('DELETE FROM sesiones WHERE cuenta = ? AND hash <> ?').run(c.id, c.sesion); q('DELETE FROM cambios_clave WHERE cuenta = ?').run(c.id); });
      return {};
    },
    'POST /api/cambios': async (req, res) => {
      const c = sesion(req, res);
      if (!lim.cambios.pasa(c.id)) falla(429, DEMASIADO);
      const d = await json(req, 6_000_000), ops = d.ops || [];
      if (!Array.isArray(ops) || ops.length > 1000) falla(400, 'Pedido no válido');
      // Mientras llegaba el pedido pudieron quitarle el acceso
      const ahora = sesion(req, res), r = ops.length ? bd.aplicar(ahora, ops) : { rechazos: [], choques: 0 };
      const g = ahora.rol === 'familia' ? bd.gerente() : null;
      return { ...r, ...(ahora.rol === 'familia' && { gerente: { hay: !!g, soy: g?.cuenta === ahora.id } }), ...bd.novedades(ahora, { rev: +d.rev || 0, epoca: String(d.epoca || ''), h: String(d.h || '') }) };
    },
    'POST /api/fuec': async (req, res) => {
      const c = sesion(req, res); familia(c);
      if (!lim.cambios.pasa(c.id)) falla(429, DEMASIADO);
      const d = await json(req, 100_000), ahora = sesion(req, res); familia(ahora);
      // La dirección que va en el QR: la pública de Flota, o la que está usando quien lo expide
      const de = String(req.headers.origin || ''), publico = [sitio, de].find(x => /^https:\/\/[\w.-]+(:\d+)?$/.test(x)) || '';
      try { return bd.expedirFuec(ahora, d, publico); } catch (e) { if (e instanceof Rechazo) falla(409, e.message); throw e; }
    },
    // Firma el gerente, desde su cuenta y escribiendo su clave otra vez. La primera vez se crean sus llaves
    'POST /api/fuec/firmar': async (req, res) => {
      const c = sesion(req, res); familia(c);
      const d = await json(req), clave = String(d.clave ?? '').slice(0, 200), NO = 'Solo el gerente puede firmar, desde su propia cuenta';
      if (bd.gerente()?.cuenta !== c.id) falla(403, NO);
      if (!lim.clave.pasa(c.id)) falla(429, DEMASIADO);
      if (!await comprobar(clave, c.clave)) falla(400, 'Esa no es su clave');
      lim.clave.quitar(c.id);
      let ll = bd.llaveDe(c.id);
      if (!ll) {
        const n = await crearLlaves(clave);
        tx(() => { const g = bd.gerente(); if (g?.cuenta === c.id && !bd.llaveDe(c.id)) q('INSERT INTO llaves VALUES (?, ?, ?, ?, 1, ?)').run(n.publica, c.id, g.nombre, n.privada, Date.now()); });
        ll = bd.llaveDe(c.id) || falla(403, NO);
      }
      const llave = await abrirLlave(ll.privada, clave), ahora = sesion(req, res); familia(ahora);
      if (ahora.clave !== c.clave) falla(401, 'Cambió la clave. Vuelva a intentar');
      try { return bd.firmarFuec(ahora, String(d.id), llave, ll.publica); } catch (e) { if (e instanceof Rechazo) falla(409, e.message); throw e; }
    },
    // ---------- Quién puede entrar ----------
    'GET /api/cuentas': (req, res) => {
      const c = sesion(req, res); familia(c);
      return {
        cuentas: q('SELECT * FROM cuentas ORDER BY rol DESC, creada').all().map(x => ({ ...publica(x), activa: !!x.activa, creada: x.creada, vista: x.vista, placa: x.rol === 'conductor' ? carrosDeCuenta(bd, x).carros.map(c => c.j.placa).join(', ') : undefined })),
        registro: Object.fromEntries(q("SELECT * FROM enlaces WHERE tipo <> 'dueño'").all().map(e => [e.tipo, { abierto: !!e.abierto, ...(c.admin && { token: e.token }) }])),
        ...(c.admin && { copia: +ajuste('copia') || 0 }), gerente: bd.gerente()?.cuenta || '',
      };
    },
    'POST /api/cuentas': async (req, res) => {
      const yo = sesion(req, res); familia(yo);
      const d = await json(req), c = q('SELECT * FROM cuentas WHERE id = ?').get(String(d.id)) || falla(404, 'Esa cuenta no existe');
      if (d.accion === 'nueva-clave') { // cualquiera de la familia ayuda a cualquiera, menos a quien administra
        if (c.admin && !yo.admin) falla(403, 'La clave de quien administra solo la cambia quien administra');
        if (!c.activa) falla(400, 'Esa cuenta no tiene acceso');
        return { token: crearCambioClave(c.id) };
      }
      admin(yo);
      const otros = q('SELECT COUNT(*) n FROM cuentas WHERE admin = 1 AND activa = 1 AND id <> ?').get(c.id).n;
      if (d.accion === 'quitar') { if (c.id === yo.id) falla(400, 'No puede quitarse el acceso a usted mismo'); q('UPDATE cuentas SET activa = 0 WHERE id = ?').run(c.id); q('DELETE FROM cambios_clave WHERE cuenta = ?').run(c.id); }
      else if (d.accion === 'devolver') q('UPDATE cuentas SET activa = 1 WHERE id = ?').run(c.id);
      else if (d.accion === 'admin') { if (c.rol !== 'familia' || !c.activa) falla(400, 'Solo alguien de la familia puede administrar'); q('UPDATE cuentas SET admin = 1 WHERE id = ?').run(c.id); }
      else if (d.accion === 'no-admin') { if (!otros) falla(400, 'Tiene que quedar alguien que administre'); q('UPDATE cuentas SET admin = 0 WHERE id = ?').run(c.id); }
      else if (d.accion === 'gerente') { if (c.rol !== 'familia' || !c.activa) falla(400, 'Tiene que ser una cuenta de la familia con acceso'); try { tx(() => bd.ponerGerente(yo.id, c.id)); } catch (e) { if (e instanceof Rechazo) falla(400, e.message); throw e; } }
      else if (d.accion === 'no-gerente') tx(() => bd.apagarFirma(c.id));
      else falla(400, 'Pedido no válido');
      return {};
    },
    'POST /api/registro/abrir': async (req, res) => {
      admin(sesion(req, res)); const d = await json(req);
      if (!['familia', 'conductor'].includes(d.tipo)) falla(400, 'Pedido no válido');
      // Al volver a abrir sale un link nuevo: el viejo pudo quedar en algún chat
      if (d.abierto) q('UPDATE enlaces SET abierto = 1, token = ? WHERE tipo = ?').run(azar(), d.tipo); else q('UPDATE enlaces SET abierto = 0 WHERE tipo = ?').run(d.tipo);
      return {};
    },
    // El cierre que pidió JP: se marcan las cuentas que quedan; las demás pierden el acceso y nadie más se registra
    'POST /api/registro/cerrar': async (req, res) => {
      const yo = sesion(req, res); admin(yo);
      const d = await json(req, 100_000);
      if (!Array.isArray(d.quedan)) falla(400, 'Pedido no válido');
      const quedan = new Set([...d.quedan.map(String), yo.id]);
      q('UPDATE enlaces SET abierto = 0').run();
      tx(() => {
        // Si alguien se registró mientras se marcaba, no queda por dentro ni por fuera sin que lo vean
        const vistas = new Set((d.vistas || []).map(String)), nuevas = q('SELECT id FROM cuentas').all().filter(c => !vistas.has(c.id));
        if (nuevas.length) falla(409, 'El registro ya quedó cerrado, pero alguien alcanzó a registrarse. Revise la lista otra vez');
        for (const c of q('SELECT id FROM cuentas WHERE activa = 1').all()) if (!quedan.has(c.id)) q('UPDATE cuentas SET activa = 0 WHERE id = ?').run(c.id);
      });
      return {};
    },
    'GET /api/copia': (req, res) => {
      admin(sesion(req, res));
      const tmp = path.join(carpeta, `copia-${azar(6)}.tmp`), g = tar(entradasCopia(bd, tmp));
      ajuste('copia', Date.now());
      res.writeHead(200, { 'Content-Type': 'application/x-tar', 'Content-Disposition': `attachment; filename="flota-copia-${new Date().toISOString().slice(0, 10)}.tar"` });
      const fin = () => fs.rmSync(tmp, { force: true });
      const seguir = () => { try { for (; ;) { const { value, done } = g.next(); if (done) return res.end(); if (!res.write(value)) return res.once('drain', seguir); } } catch { res.destroy(); } };
      res.on('close', () => { g.return(); fin(); });
      seguir();
    },
  };

  async function archivo(req, res, k) {
    const c = sesion(req, res);
    if (!esId(k)) falla(404, 'No existe');
    const a = bd.archivo(k);
    if (req.method === 'GET') {
      if (!a || !puedeLeerArchivo(bd, c, a)) falla(404, 'No existe'); // igual para el que no existe y el que no es suyo
      const etag = `"${a.hash}"`, ruta = bd.rutaArchivo(a.hash);
      res.setHeader('ETag', etag); res.setHeader('Cache-Control', 'private, no-cache');
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      if (!fs.existsSync(ruta)) falla(404, 'No existe');
      res.writeHead(200, { 'Content-Type': a.tipo, 'Content-Length': a.peso, 'Content-Disposition': 'inline', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
      return fs.createReadStream(ruta).on('error', () => res.destroy()).pipe(res);
    }
    if (req.method !== 'PUT') falla(405, 'Pedido no válido');
    if (!puedeCambiarArchivo(c, a)) falla(403, 'Esa foto no es suya');
    if (c.rol !== 'familia' && !lim.subir.pasa(c.id)) falla(429, 'Hoy ya subió demasiadas fotos');
    const datos = await cuerpo(req, 12_000_000), tipo = firma(datos), cuenta = sesion(req, res);
    if (!tipo) falla(415, 'Solo se pueden guardar fotos o PDF');
    if (!puedeCambiarArchivo(cuenta, bd.archivo(k))) falla(403, 'Esa foto no es suya');
    bd.guardarArchivo(cuenta, k, tipo, datos);
    return {};
  }

  const servidor = http.createServer(async (req, res) => {
    const enviar = (codigo, d) => { if (res.headersSent) return res.destroy(); const b = Buffer.from(JSON.stringify(d)), gz = b.length > 1500 && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const c = gz ? zlib.gzipSync(b) : b; res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': c.length, ...(gz && { 'Content-Encoding': 'gzip' }) }); res.end(c); };
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('Content-Security-Policy', CSP);
    res.setHeader('Strict-Transport-Security', 'max-age=31536000'); res.setHeader('Cross-Origin-Opener-Policy', 'same-origin'); res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()'); res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('Cache-Control', 'no-store');
    try {
      let url; try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { falla(400, 'Pedido no válido'); }
      if (url.startsWith('/api/')) {
        // Solo la propia app puede pedir cambios: otra página no puede poner esta cabecera
        if (req.method !== 'GET' && (req.headers['x-flota'] !== '1' || !['same-origin', undefined].includes(req.headers['sec-fetch-site']))) falla(403, 'Pedido no válido');
        const k = /^\/api\/archivos\/([^/]+)$/.exec(url)?.[1];
        const r = k ? await archivo(req, res, k) : Object.hasOwn(rutas, `${req.method} ${url}`) ? await rutas[`${req.method} ${url}`](req, res) : falla(404, 'No existe');
        return r === undefined || res.headersSent || k && req.method === 'GET' ? undefined : enviar(200, r);
      }
      // Sin cuenta: quien tenga el papel en la mano mira si es de verdad. Solo se cuentan los códigos que no existen
      if (url === '/comprobar') {
        if (!['GET', 'HEAD'].includes(req.method)) falla(405, 'Pedido no válido');
        const c = String(new URL(req.url, 'http://x').searchParams.get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), ip = ipDe(req), espere = !!c && lim.comprobar.lleno(ip), f = c && !espere ? bd.comprobarFuec(c) : null;
        if (c && !f && !espere) lim.comprobar.sumar(ip);
        const b = Buffer.from(paginaComprobar(c, f, espere));
        res.writeHead(espere ? 429 : c && !f ? 404 : 200, { 'Content-Type': TIPOS['.html'], 'Content-Length': b.length });
        return res.end(req.method === 'HEAD' ? undefined : b);
      }
      const a = estaticos.get(url);
      if (!a || !['GET', 'HEAD'].includes(req.method)) falla(404, 'No existe');
      res.setHeader('ETag', a.etag); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vary', 'Accept-Encoding');
      if (req.headers['if-none-match'] === a.etag) { res.writeHead(304); return res.end(); }
      const gz = a.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), d = gz ? a.gz : a.datos;
      res.writeHead(200, { 'Content-Type': a.tipo, 'Content-Length': d.length, ...(gz && { 'Content-Encoding': 'gzip' }) });
      res.end(req.method === 'HEAD' ? undefined : d);
    } catch (e) {
      if (e instanceof Falla) { if (e.codigo === 413) res.setHeader('Connection', 'close'); return enviar(e.codigo, { error: e.message, ...e.extra }); }
      if (e.ocupado) return enviar(503, { error: 'Hay mucha gente entrando. Pruebe en un momento' });
      if (req.destroyed && !res.writable) return;
      avisar(`Error en ${req.method} ${String(req.url).split('?')[0].replace(/archivos\/.*/, 'archivos/…')}: ${e.stack || e}`);
      enviar(500, { error: 'Algo falló en Flota. Pruebe otra vez' });
    }
  });
  servidor.requestTimeout = 300_000; servidor.headersTimeout = 20_000; servidor.maxHeadersCount = 60;
  return { servidor, bd, crearCambioClave, cerrar: () => new Promise(ok => { clearInterval(reloj); servidor.closeAllConnections(); servidor.close(() => { bd.cerrar(); ok(); }); }) };
}
