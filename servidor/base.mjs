// La base de datos: un solo archivo (SQLite, viene con Node) y una carpeta con las fotos y los PDF.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import '../fuec-numero.js';
import { firmar, firmaBuena } from './firma.mjs';
import { revisar, revisarConductor, revisarFuec, vistaConductor, esId, Rechazo } from './permisos.mjs';
const { mezclar, igual, TIPOS } = globalThis.Comun, { prefijo, siguiente, armar, cuatro } = globalThis.NumeroFuec;

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS ajustes (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cosas (t TEXT NOT NULL, id TEXT NOT NULL, p TEXT NOT NULL DEFAULT '', j TEXT NOT NULL, rev INTEGER NOT NULL,
  o INTEGER NOT NULL, borrado INTEGER NOT NULL DEFAULT 0, autor TEXT NOT NULL, cuando INTEGER NOT NULL, PRIMARY KEY (t, id)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS cosas_rev ON cosas (rev);
CREATE INDEX IF NOT EXISTS cosas_p ON cosas (t, p);
CREATE TABLE IF NOT EXISTS historial (rev INTEGER PRIMARY KEY, t TEXT NOT NULL, id TEXT NOT NULL, cuenta TEXT NOT NULL, cuando INTEGER NOT NULL, antes TEXT);
CREATE TABLE IF NOT EXISTS archivos (clave TEXT PRIMARY KEY, hash TEXT NOT NULL, tipo TEXT NOT NULL, peso INTEGER NOT NULL, autor TEXT NOT NULL, cuando INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cuentas (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, celular TEXT NOT NULL UNIQUE, clave TEXT NOT NULL, rol TEXT NOT NULL CHECK (rol IN ('familia','conductor')),
  admin INTEGER NOT NULL DEFAULT 0, persona TEXT NOT NULL DEFAULT '', activa INTEGER NOT NULL DEFAULT 1, creada INTEGER NOT NULL, vista INTEGER);
CREATE TABLE IF NOT EXISTS sesiones (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL REFERENCES cuentas(id), creada INTEGER NOT NULL, vence INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS enlaces (tipo TEXT PRIMARY KEY, token TEXT NOT NULL, abierto INTEGER NOT NULL);
-- Las llaves con que firma el gerente. La privada va cifrada con su clave. Las viejas quedan, apagadas
CREATE TABLE IF NOT EXISTS llaves (publica TEXT PRIMARY KEY, cuenta TEXT NOT NULL REFERENCES cuentas(id), nombre TEXT NOT NULL, privada TEXT NOT NULL, activa INTEGER NOT NULL DEFAULT 1, creada INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cambios_clave (hash TEXT PRIMARY KEY, cuenta TEXT NOT NULL REFERENCES cuentas(id), vence INTEGER NOT NULL);`;

const DIA = 864e5;
export const huella = x => createHash('sha256').update(x).digest('hex');
export const azar = (n = 32) => randomBytes(n).toString('base64url');
export const nuevoId = () => Date.now().toString(36) + randomBytes(5).toString('hex');

export function abrirBase(carpeta) {
  fs.mkdirSync(path.join(carpeta, 'archivos'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(carpeta, 'copias'), { recursive: true, mode: 0o700 });
  fs.chmodSync(carpeta, 0o700);
  const ruta = path.join(carpeta, 'flota.db'), db = new DatabaseSync(ruta);
  // FULL: si se va la luz justo después de guardar, lo guardado queda
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(ESQUEMA);
  fs.chmodSync(ruta, 0o600);
  const sql = {}, q = s => sql[s] ??= db.prepare(s);
  const ajuste = (k, v) => v === undefined ? q('SELECT v FROM ajustes WHERE k = ?').get(k)?.v : q('INSERT INTO ajustes VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v').run(k, String(v));
  if (!ajuste('epoca')) { ajuste('epoca', azar(9)); ajuste('rev', 0); }
  // Dos links de registro distintos. El de conductores nace apagado.
  q('INSERT OR IGNORE INTO enlaces VALUES (?, ?, ?)').run('familia', azar(), 1);
  q('INSERT OR IGNORE INTO enlaces VALUES (?, ?, ?)').run('conductor', azar(), 0);

  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  const leer = f => f && { ...f, j: JSON.parse(f.j) };
  const bd = {
    db, q, tx, ajuste, carpeta,
    ficha: (t, id) => leer(id && q('SELECT * FROM cosas WHERE t = ? AND id = ? AND borrado = 0').get(t, id)),
    fichas: (t, p) => (p === undefined ? q('SELECT * FROM cosas WHERE t = ? AND borrado = 0 ORDER BY o').all(t)
      : q('SELECT * FROM cosas WHERE t = ? AND p = ? AND borrado = 0 ORDER BY o').all(t, p)).map(leer),
    archivo: k => q('SELECT * FROM archivos WHERE clave = ?').get(k),
    rutaArchivo: h => path.join(carpeta, 'archivos', h.slice(0, 2), h),
    cerrar: () => db.close(),
  };

  function escribir(cuenta, t, id, p, j, fila, borrado = 0) {
    const rev = +ajuste('rev') + 1, ya = Date.now();
    ajuste('rev', rev);
    q('INSERT INTO historial VALUES (?, ?, ?, ?, ?, ?)').run(rev, t, id, cuenta.id, ya, fila ? JSON.stringify({ p: fila.p, borrado: fila.borrado, j: fila.j }) : null);
    q(`INSERT INTO cosas VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (t, id) DO UPDATE SET p = excluded.p, j = excluded.j, rev = excluded.rev,
      borrado = excluded.borrado, autor = CASE WHEN cosas.borrado THEN excluded.autor ELSE cosas.autor END, cuando = excluded.cuando`)
      .run(t, id, p, JSON.stringify(j), rev, rev, borrado, cuenta.id, ya);
  }
  bd.escribir = escribir;

  // Aplica lo que mandó un celular. Cada cosa se acepta o se devuelve por separado, y dice por qué.
  bd.aplicar = (cuenta, ops) => tx(() => {
    const rechazos = []; let choques = 0;
    for (const x of ops) {
      const op = x && typeof x === 'object' ? x : {}, t = String(op.t), id = String(op.id);
      const cruda = TIPOS.includes(t) && leer(q('SELECT * FROM cosas WHERE t = ? AND id = ?').get(t, id)), fila = cruda && !cruda.borrado ? cruda : null;
      try {
        if (op.x) {
          if (cuenta.rol !== 'familia') revisarConductor(bd, cuenta, { t, id, p: fila?.p || '', borrar: true, fila, j: {} });
          if (fila && t === 'fuecs') revisarFuec(bd, { id, borrar: true, fila });
          if (fila) escribir(cuenta, t, id, fila.p, fila.j, fila, 1);
          continue;
        }
        let p, j;
        if (op.n) { p = String(op.p || ''); j = fila ? mezclar({}, fila.j, op.n) : op.n; }
        else {
          if (!op.c || typeof op.c !== 'object') throw new Rechazo('Los datos no tienen la forma esperada');
          if (!fila) throw new Rechazo('Otra persona ya lo borró');
          p = op.p === undefined ? fila.p : String(op.p); j = { ...fila.j };
          for (const [k, c] of Object.entries(op.c)) {
            if (k === '__proto__') throw new Rechazo('Los datos no tienen la forma esperada');
            const v = mezclar(c?.a, fila.j[k], c?.n, () => choques++, k);
            if (v === undefined) delete j[k]; else j[k] = v;
          }
        }
        j = revisar(t, id, p, j);
        if ((!fila || fila.p !== p) && p && t !== 'agenda' && !bd.ficha(t === 'abonos' ? 'bombas' : 'carros', p)) throw new Rechazo('Ese carro o esa bomba ya no existe');
        if (cuenta.rol !== 'familia') {
          const limpio = revisarConductor(bd, cuenta, { t, id, p, fila, j });
          j = fila ? { ...fila.j, ...limpio } : limpio;
        }
        if (t === 'fuecs') revisarFuec(bd, { id, fila, j });
        if (fila && fila.p === p && igual(fila.j, j)) continue;
        escribir(cuenta, t, id, p, j, cruda || null);
        // Un recibo de mantenimiento del conductor pone al día ese mantenimiento, igual que cuando lo anota la familia
        const m = cuenta.rol !== 'familia' && t === 'recibos' && j.mant && bd.ficha('mant', j.mant);
        if (m && j.fecha >= (m.j.ultimaFecha || '')) escribir(cuenta, 'mant', m.id, m.p, { ...m.j, ultimaFecha: j.fecha, ultimoKm: j.km || m.j.ultimoKm }, m);
      } catch (e) {
        if (!(e instanceof Rechazo)) throw e;
        rechazos.push({ t, id, motivo: e.message });
      }
    }
    return { rechazos, choques };
  });

  // ---------- FUEC: el número lo pone siempre el servidor, de a uno, para que dos celulares no saquen el mismo ----------
  // Cuentan también los borrados y los anulados
  // Con este código cualquiera comprueba el FUEC sin tener cuenta: al azar, sin letras que se confundan
  const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', codigoFuec = () => Array.from(randomBytes(10), b => LETRAS[b % 32]).join('');
  // ---------- La firma electrónica: solo la cuenta del gerente ----------
  // Quien administra dice cuál es esa cuenta, pero no puede firmar por ella: hace falta la clave del gerente
  bd.gerente = () => {
    const g = JSON.parse(ajuste('gerente') || 'null'), e = bd.ficha('cfg', 'fuecEmpresa')?.j.valor;
    return g && g.nombre === e?.gerente && q("SELECT 1 FROM cuentas WHERE id = ? AND activa = 1 AND rol = 'familia'").get(g.cuenta) ? g : null;
  };
  bd.ponerGerente = (quien, cuenta) => {
    const nombre = bd.ficha('cfg', 'fuecEmpresa')?.j.valor.gerente;
    if (cuenta && !nombre) throw new Rechazo('Primero ponga el nombre del gerente en los datos de la empresa para el FUEC');
    // Quien administra no se puede nombrar a sí mismo si no es el gerente
    const palabras = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(x => x.length > 2);
    if (cuenta && cuenta === quien && !palabras(q('SELECT nombre FROM cuentas WHERE id = ?').get(cuenta)?.nombre).some(x => palabras(nombre).includes(x))) throw new Rechazo(`Su cuenta no está a nombre de ${nombre}: elija la cuenta del gerente`);
    q('UPDATE llaves SET activa = 0').run();
    ajuste('gerente', JSON.stringify(cuenta ? { cuenta, nombre, puso: quien, cuando: new Date().toISOString() } : null));
  };
  // Si le cambian la clave con un link, la firma se apaga: hay que volver a decir que esa es la cuenta del gerente
  bd.apagarFirma = cuenta => { if (JSON.parse(ajuste('gerente') || 'null')?.cuenta === cuenta) bd.ponerGerente('', ''); };
  bd.llaveDe = cuenta => q('SELECT * FROM llaves WHERE cuenta = ? AND activa = 1').get(cuenta);
  bd.firmarFuec = (cuenta, id, llave, publica) => tx(() => {
    const mal = t => { throw new Rechazo(t); }, g = bd.gerente(), f = esId(id) && bd.ficha('fuecs', id);
    if (!g || g.cuenta !== cuenta.id || bd.llaveDe(cuenta.id)?.publica !== publica) mal('Solo el gerente puede firmar, desde su propia cuenta');
    if (!f?.j.hecho) mal('Ese FUEC no se expidió en Flota');
    if (f.j.firmaE) return { j: f.j };
    if (f.j.anulado) mal('Ese FUEC está anulado');
    if (f.j.hecho.empresa?.gerente !== g.nombre) mal('Ese FUEC está a nombre de otro gerente: haga otro');
    // El PDF sin firma ya no sirve: se vuelve a hacer con la firma puesta
    const j = { ...f.j, archivo: '', firma: 'electronica', firmado: '', firmaE: firmar(llave, publica, id, f.j, { nombre: g.nombre, cuenta: cuenta.id, usuario: cuenta.nombre, cuando: new Date().toISOString() }) };
    escribir(cuenta, 'fuecs', id, '', j, f);
    return { j };
  });

  // Lo que se le muestra a quien comprueba: nada de cédulas, teléfonos ni direcciones. De personas, solo el gerente que firmó
  bd.comprobarFuec = codigo => {
    const f = /^[A-Z2-9]{10}$/.test(codigo) && bd.fichas('fuecs').find(f => f.j.hecho?.codigo === codigo);
    if (!f) return null;
    const { j } = f, k = bd.ficha('contratos', j.contrato)?.j, hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), hasta = k?.hasta && k.hasta < j.hasta ? k.hasta : j.hasta;
    const firma = j.firmaE && { nombre: j.firmaE.nombre, cuando: j.firmaE.cuando, huella: j.firmaE.huella, bien: firmaBuena(f.id, j) && !!q('SELECT 1 FROM llaves WHERE publica = ? AND cuenta = ? AND nombre = ?').get(j.firmaE.llave, j.firmaE.cuenta, j.firmaE.nombre) };
    return { firma, numero: j.numero, empresa: j.hecho.empresa?.razon || '', placa: j.hecho.placa || '', desde: j.desde, hasta,
      estado: firma && !firma.bien ? 'cambiado' : j.hecho.ejemplo ? 'ejemplo' : j.anulado ? 'anulado' : k?.terminado || hasta < hoy ? 'vencido' : j.desde > hoy ? 'futuro' : 'vigente' };
  };
  bd.fuecsTodos = () => q("SELECT id, j FROM cosas WHERE t IN ('fuecs','fuecsViejos')").all().map(f => ({ ...JSON.parse(f.j), id: f.id }));
  bd.expedirFuec = (cuenta, { id, j }, sitio = '') => tx(() => {
    if (cuenta.rol !== 'familia') throw new Rechazo('Eso solo lo puede hacer la familia');
    const mal = t => { throw new Rechazo(t); };
    if (!esId(id) || !j?.hecho || typeof j.hecho !== 'object') mal('Los datos no tienen la forma esperada');
    // Si la señal se cayó antes de la respuesta, al repetir el pedido sale el mismo número y no otro
    const ya = leer(q("SELECT * FROM cosas WHERE t = 'fuecs' AND id = ?").get(id));
    if (ya) return ya.j.hecho && !ya.borrado ? { j: ya.j, repetido: true } : mal('Los datos no tienen la forma esperada');
    const e = bd.ficha('cfg', 'fuecEmpresa')?.j.valor, k = bd.ficha('contratos', j.contrato), c = bd.ficha('carros', j.carro), hoy = Date.now();
    if (!e?.razon || !e.territorial || !e.resolucion || !e.anio) mal('Faltan los datos de la empresa para el FUEC');
    if (!k) mal('Ese contrato ya no existe'); if (!c || c.j.retirado) mal('Ese carro ya no está activo');
    if (!k.j.fuec?.numero || cuatro(k.j.fuec.numero) !== cuatro(j.hecho.numContrato)) mal('Cambió el número del contrato. Revise y vuelva a intentar');
    if (![-1, 0, 1].some(d => new Date(hoy + d * DIA).toISOString().slice(0, 10) === j.creado)) mal('Revise la fecha del celular: está mal puesta');
    if (!(j.desde && j.hasta) || j.hasta < j.desde || k.j.terminado || (k.j.desde && j.desde < k.j.desde) || (k.j.hasta && j.hasta > k.j.hasta)) mal('Las fechas se salen del contrato');
    const pre = prefijo(e, k.j.fuec.numero, j.creado.slice(0, 4)), n = siguiente(pre, k.id, k.j.fuec.ultimo, bd.fuecsTodos());
    const bueno = revisar('fuecs', id, '', { ...j, numero: armar(pre, n), anulado: null, hecho: { ...j.hecho, n, codigo: codigoFuec(), sitio } });
    revisarFuec(bd, { id, fila: null, j: bueno });
    escribir(cuenta, 'fuecs', id, '', bueno, null);
    return { j: bueno };
  });

  // Lo que le falta a un celular. A la familia, lo que cambió desde su última vez; al conductor, siempre su parte completa.
  bd.novedades = (cuenta, { rev = 0, epoca = '', h = '' } = {}) => {
    const ep = ajuste('epoca');
    if (cuenta.rol !== 'familia') {
      const cosas = vistaConductor(bd, cuenta), nueva = huella(JSON.stringify(cosas)).slice(0, 24);
      return h === nueva && epoca === ep ? { epoca: ep, h } : { epoca: ep, h: nueva, completo: true, cosas };
    }
    const actual = +ajuste('rev'), completo = epoca !== ep || !(rev > 0) || rev > actual;
    const filas = completo ? q('SELECT * FROM cosas WHERE borrado = 0 ORDER BY o').all() : q('SELECT * FROM cosas WHERE rev > ? ORDER BY o').all(rev);
    return { epoca: ep, rev: actual, completo, cosas: filas.map(f => ({ t: f.t, id: f.id, p: f.p, o: f.o, j: f.borrado ? null : JSON.parse(f.j) })) };
  };

  // ---------- Archivos: se guardan por su contenido, así reemplazar una foto no borra la anterior de una vez ----------
  bd.guardarArchivo = (cuenta, k, tipo, datos) => {
    const h = huella(datos), ruta = bd.rutaArchivo(h);
    if (!fs.existsSync(ruta)) {
      fs.mkdirSync(path.dirname(ruta), { recursive: true, mode: 0o700 });
      const f = fs.openSync(ruta + '.tmp', 'w', 0o600);
      try { fs.writeSync(f, datos); fs.fsyncSync(f); } finally { fs.closeSync(f); }
      fs.renameSync(ruta + '.tmp', ruta);
    }
    q('INSERT INTO archivos VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (clave) DO UPDATE SET hash = excluded.hash, tipo = excluded.tipo, peso = excluded.peso, cuando = excluded.cuando')
      .run(k, h, tipo, datos.length, cuenta.id, Date.now());
  };

  // ---------- Copias y limpieza ----------
  // La copia sale sin sesiones ni links, y al restaurarla los celulares vuelven a pedir todo
  bd.copiarBase = destino => {
    fs.rmSync(destino, { force: true });
    q('VACUUM INTO ?').run(destino);
    fs.chmodSync(destino, 0o600);
    const c = new DatabaseSync(destino);
    c.exec("DELETE FROM sesiones; DELETE FROM cambios_clave; DELETE FROM enlaces WHERE tipo = 'dueño';");
    for (const t of ['familia', 'conductor']) c.prepare('UPDATE enlaces SET token = ? WHERE tipo = ?').run(azar(), t); // sigue cerrado si estaba cerrado
    c.prepare("UPDATE ajustes SET v = ? WHERE k = 'epoca'").run(azar(9));
    c.exec('VACUUM'); c.close();
  };
  bd.mantenimiento = () => {
    const ya = Date.now(), dir = path.join(carpeta, 'copias'), hoy = path.join(dir, `flota-${new Date().toISOString().slice(0, 10)}.db`);
    q('DELETE FROM sesiones WHERE vence < ?').run(ya); q('DELETE FROM cambios_clave WHERE vence < ?').run(ya);
    if (!fs.existsSync(hoy)) {
      bd.copiarBase(hoy + '.tmp'); fs.renameSync(hoy + '.tmp', hoy);
      const viejas = fs.readdirSync(dir).filter(f => /^flota-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -14);
      viejas.forEach(f => fs.rmSync(path.join(dir, f)));
    }
    q('DELETE FROM historial WHERE cuando < ?').run(ya - 365 * DIA);
    const usados = new Set(), logos = e => usados.add(e?.logo?.clave).add(e?.logoMin?.clave);
    logos(bd.ficha('cfg', 'fuecEmpresa')?.j.valor);
    for (const { j } of q("SELECT j FROM cosas WHERE t IN ('recibos','fuecs','fuecsViejos') AND (borrado = 0 OR cuando > ?)").all(ya - 90 * DIA)) { const x = JSON.parse(j); usados.add(x.foto).add(x.archivo).add(x.firmado); logos(x.hecho); }
    for (const a of q('SELECT * FROM archivos WHERE cuando < ?').all(ya - 90 * DIA)) if (!usados.has(a.clave)) q('DELETE FROM archivos WHERE clave = ?').run(a.clave);
    // Contenido que ya no usa ninguna clave: se borra a los 90 días
    const vivos = new Set(q('SELECT hash FROM archivos').all().map(a => a.hash)), raiz = path.join(carpeta, 'archivos');
    for (const d of fs.readdirSync(raiz)) for (const f of fs.readdirSync(path.join(raiz, d))) {
      const r = path.join(raiz, d, f);
      if (!vivos.has(f) && fs.statSync(r).mtimeMs < ya - 90 * DIA) fs.rmSync(r);
    }
  };
  return bd;
}
