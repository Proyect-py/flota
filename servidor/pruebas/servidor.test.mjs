// Pruebas contra el servidor de verdad, con datos inventados. Las de conductor piden las cosas directamente, sin la app.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { crearServidor } from '../servidor.mjs';
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-')), CLAVE = 'mesa verde lluvia'; let S, URL_;
const prender = async () => { S = crearServidor({ carpeta }); await new Promise(o => S.servidor.listen(0, '127.0.0.1', o)); URL_ = `http://127.0.0.1:${S.servidor.address().port}`; };
class Celular {
  constructor(ip = '10.0.0.' + Math.floor(Math.random() * 250)) { this.ip = ip; this.cursor = {}; }
  async pedir(m, ruta, d, cab = {}) {
    const crudo = d instanceof Uint8Array, r = await fetch(URL_ + ruta, { method: m, headers: { 'X-Flota': '1', 'X-Forwarded-For': this.ip, ...(this.galleta && { Cookie: this.galleta }), ...(d && !crudo && { 'Content-Type': 'application/json' }), ...cab }, body: d && (crudo ? d : JSON.stringify(d)) });
    const g = r.headers.get('set-cookie'); if (g) { this.cabGalleta = g; this.galleta = g.split(';')[0]; }
    const b = Buffer.from(await r.arrayBuffer()); let j; try { j = JSON.parse(b); } catch { } return { s: r.status, j, b, h: r.headers };
  }
  api(ruta, d) { return this.pedir('POST', '/api/' + ruta, d); }
  async mandar(...ops) { const r = await this.api('cambios', { ops }); return r.j; }
  async registrar(token, nombre, celular, clave = CLAVE) { const r = await this.api('registro', { token, nombre, celular, clave }); this.cuenta = r.j?.cuenta; return r; }
}
const tk = t => S.bd.q('SELECT token FROM enlaces WHERE tipo = ?').get(t)?.token;
const mama = new Celular(), papa = new Celular(), c1 = new Celular(), c2 = new Celular(), JPG = n => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('foto inventada ' + n)]);
const carro = (id, placa) => ({ t: 'carros', id, n: { placa, tipo: 'Van', propietario: 'Dueño Secreto ' + placa, telPropietario: '3000000000', notas: 'nota interna ' + placa, retirado: null } });
const rec = (id, p, x = {}) => ({ t: 'recibos', id, p, n: { fecha: '2026-12-20', concepto: 'Peajes', monto: 1000, nota: '', foto: '', pago: 'empresa', viaje: '', galones: 0, lleno: false, km: 0, mant: '', ...x } });
before(async () => {
  await prender();
  S.bd.q("INSERT INTO enlaces VALUES ('dueño', ?, 1)").run('d'.repeat(43));
  assert.equal((await mama.registrar('d'.repeat(43), 'Marta Prueba', '300 111 2233')).s, 200); assert.equal(mama.cuenta.admin, true);
});
after(async () => { await S.cerrar(); fs.rmSync(carpeta, { recursive: true }); });

test('registro: solo con link; el de conductores nace apagado; el de dueño sirve una vez', async () => {
  const x = new Celular();
  assert.equal((await x.registrar('d'.repeat(43), 'Otro', '3009998877')).s, 404);
  assert.equal((await x.registrar('', 'Otro', '3009998877')).s, 404); assert.equal((await x.registrar(undefined, 'Otro', '3009998877')).s, 404);
  assert.equal((await x.registrar(tk('conductor'), 'Otro', '3009998877')).s, 410);
  assert.equal((await papa.registrar(tk('familia'), 'Pedro Prueba', '+57 300 111 4455')).s, 200); assert.equal(papa.cuenta.admin, false);
  assert.equal((await x.registrar(tk('familia'), 'Otro', '3001112233')).s, 409);
  for (const c of ['corta', '12345678', 'aaaaaaaaaa', '3001119999xx', 'Lucía2026']) assert.equal((await x.registrar(tk('familia'), 'Lucía Prueba', '3001119999', c)).s, 400, c);
  assert.notEqual(tk('familia'), tk('conductor')); assert.ok(tk('familia').length >= 43);
});
test('entrar: clave cifrada, galleta segura, mismo mensaje, límite de intentos', async () => {
  const g = S.bd.q('SELECT clave FROM cuentas WHERE id = ?').get(mama.cuenta.id).clave; assert.match(g, /^scrypt\$32768\$8\$3\$/); assert.ok(!g.includes(CLAVE));
  assert.match(mama.cabGalleta, /^__Host-flota=.*Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=15552000$/);
  assert.equal(S.bd.q('SELECT COUNT(*) n FROM sesiones WHERE hash = ?').get(mama.galleta.split('=')[1]).n, 0, 'en la base no queda el token');
  const x = new Celular('10.9.9.9'), a = await x.api('entrar', { celular: '3001112233', clave: 'mala mala mala' }), b = await x.api('entrar', { celular: '3999999999', clave: 'mala mala mala' });
  assert.equal(a.s, 401); assert.deepEqual(a.j, b.j);
  const rs = await Promise.all(Array.from({ length: 12 }, () => x.api('entrar', { celular: '3001112233', clave: 'mala mala mala' }))); assert.ok(rs.filter(r => r.s === 429).length >= 5);
  assert.equal((await x.api('entrar', { celular: '3001112233', clave: CLAVE })).s, 429, 'ni con la buena desde ahí');
  assert.equal((await new Celular('10.9.9.8').api('entrar', { celular: '300 1112233', clave: CLAVE })).s, 200, 'desde su propio celular sí entra');
});
test('sin cuenta no se ve nada', async () => {
  const x = new Celular();
  for (const [m, r] of [['GET', 'yo'], ['POST', 'cambios'], ['GET', 'cuentas'], ['GET', 'copia'], ['GET', 'archivos/foto1'], ['PUT', 'archivos/foto1'], ['POST', 'cuentas'], ['POST', 'registro/abrir'], ['POST', 'registro/cerrar'], ['POST', 'clave']]) assert.equal((await x.pedir(m, '/api/' + r, m === 'POST' ? {} : m === 'PUT' ? JPG(1) : undefined)).s, 401, r);
  for (const u of ['/servidor/base.mjs', '/REVISION.md', '/.git/config', '/..%2f..%2fetc/passwd', '/flota-datos', '/flota-copia-2026-12-22.json', '/servidor/', '/.gitignore', '/%']) assert.ok([404, 400].includes((await x.pedir('GET', u)).s), u);
  const i = await x.pedir('GET', '/'); assert.equal(i.s, 200); assert.match(String(i.b), /nube\/nube\.js/); assert.match(i.h.get('content-security-policy'), /script-src 'self';/); assert.ok(!String(i.b).includes(tk('familia')));
});
test('otra página no puede pedir cambios a nombre de alguien', async () => {
  assert.equal((await mama.pedir('POST', '/api/salir', {}, { 'X-Flota': '' })).s, 403);
  assert.equal((await mama.pedir('POST', '/api/salir', {}, { 'Sec-Fetch-Site': 'cross-site' })).s, 403);
  assert.equal((await mama.pedir('GET', '/api/yo')).s, 200);
});
test('la familia comparte todo y dos a la vez no se pisan', async () => {
  let r = await mama.mandar(carro('carro1', 'AAA 111'), carro('carro2', 'BBB 222'), rec('reci1', 'carro1'), rec('reci2', 'carro2', { foto: 'foto2' }), { t: 'docs', id: 'docu1', p: 'carro1', n: { nombre: 'SOAT', vence: '2027-01-01' } }, { t: 'docs', id: 'docu2', p: 'carro2', n: { nombre: 'SOAT', vence: '2027-02-02' } },
    { t: 'contratos', id: 'cont1', n: { nombre: 'Colegio Uno', valor: 99000000, contacto: 'Rectora', telefono: '601', nota: 'secreto', desde: '2026-01-01', hasta: '', carros: ['carro1', 'carro2'] } }, { t: 'contratos', id: 'cont2', n: { nombre: 'Empresa Dos', valor: 1, desde: '', hasta: '', carros: ['carro2'] } },
    { t: 'bombas', id: 'bomb1', n: { nombre: 'Terpel', nota: 'n' } }, { t: 'abonos', id: 'abon1', p: 'bomb1', n: { fecha: '2026-12-01', valor: 2000000 } }, { t: 'mant', id: 'mant1', p: 'carro1', n: { nombre: 'Aceite', cadaKm: 5000, ultimoKm: 1, ultimaFecha: '2026-01-01' } }, { t: 'mant', id: 'mant2', p: 'carro2', n: { nombre: 'Aceite' } },
    { t: 'agenda', id: 'carro1|2026-12-24', p: 'carro1', n: { estado: 'ocupado', que: 'Colegio Uno', nota: 'interna' } }, { t: 'agenda', id: 'carro2|2026-12-24', p: 'carro2', n: { estado: 'taller' } },
    { t: 'fuecs', id: 'fuec1', n: { carro: 'carro1', desde: '2026-12-01', hasta: '2026-12-31', archivo: 'arch1', contrato: 'cont1' } }, { t: 'fuecs', id: 'fuec2', n: { carro: 'carro2', desde: '2026-12-01', hasta: '2026-12-31', archivo: 'arch2', contrato: 'cont2' } });
  assert.deepEqual(r.rechazos, []);
  const v = await papa.mandar(); assert.equal(v.completo, true); assert.equal(v.cosas.filter(c => c.t === 'recibos').length, 2);
  // Los dos parten de lo mismo: uno cambia el color, el otro la marca, y cada uno mete un carro al contrato
  await Promise.all([mama.mandar({ t: 'carros', id: 'carro1', c: { color: { n: 'Rojo' } } }, { t: 'contratos', id: 'cont2', c: { carros: { a: ['carro2'], n: ['carro2', 'carro1'] } } }),
    papa.mandar({ t: 'carros', id: 'carro1', c: { marca: { n: 'Renault' } } }, rec('reci3', 'carro1'), rec('reci4', 'carro1'))]);
  const f = S.bd.ficha('carros', 'carro1').j; assert.equal(f.color, 'Rojo'); assert.equal(f.marca, 'Renault'); assert.equal(f.placa, 'AAA 111');
  r = await papa.mandar({ t: 'recibos', id: 'reci1', c: { monto: { a: 1000, n: 1500 } } }); assert.equal(r.choques, 0);
  r = await mama.mandar({ t: 'recibos', id: 'reci1', c: { monto: { a: 1000, n: 1700 } } }); assert.equal(r.choques, 1);
  assert.equal(JSON.parse(S.bd.q("SELECT antes FROM historial WHERE id = 'reci1' ORDER BY rev DESC").get().antes).j.monto, 1500, 'lo que había queda en el historial');
  const rev = (await papa.mandar()).rev; r = (await mama.mandar({ t: 'recibos', id: 'reci4', x: 1 }));
  const n = (await papa.api('cambios', { rev, epoca: r.epoca, ops: [] })).j; assert.deepEqual(n.cosas.map(c => [c.id, c.j]), [['reci4', null]]);
  r = await papa.mandar({ t: 'recibos', id: 'reci4', c: { monto: { a: 1000, n: 5 } } }); assert.match(r.rechazos[0].motivo, /borró/);
  await mama.mandar({ t: 'contratos', id: 'cont2', c: { carros: { a: ['carro2', 'carro1'], n: ['carro2'] } } });
});
test('datos mal formados o con trampas se rechazan', async () => {
  const mal = [{ t: 'recibos', id: '"><img src=x>', p: 'carro1', n: {} }, rec('malo1', 'carro1', { fecha: '"><script>' }), rec('malo2', 'carro1', { monto: 'mucho' }), rec('malo3', 'carro1', { foto: '../../x' }), rec('malo4', 'noexiste'), { t: 'otra', id: 'aaaaa', n: {} },
    { t: 'cfg', id: 'pin', n: { valor: '1234' } }, { t: 'carros', id: 'malo5', n: JSON.parse('{"__proto__":{"x":1}}') }, { t: 'agenda', id: 'carro1|ayer', p: 'carro1', n: { estado: 'ocupado' } }, { t: 'personas', id: 'malo6', n: { nombre: 'x', rol: 'dueño' } }, { t: 'recibos', id: 'malo7', n: {} }, null, 7, { t: 'carros', id: 'carro1', c: 'x' }];
  const r = await mama.mandar(...mal); assert.equal(r.rechazos.length, mal.length); assert.equal({}.x, undefined);
  assert.equal((await mama.pedir('POST', '/api/cambios', Buffer.from('{'), { 'Content-Type': 'application/json' })).s, 400);
  assert.equal((await mama.pedir('POST', '/api/cambios', Buffer.alloc(7_000_000, 32), { 'Content-Type': 'application/json' })).s, 413);
});
test('archivos: solo fotos y PDF, y la familia los ve', async () => {
  for (const k of ['foto2', 'arch1', 'arch2']) assert.equal((await mama.pedir('PUT', '/api/archivos/' + k, JPG(k))).s, 200);
  assert.equal((await mama.pedir('PUT', '/api/archivos/malo1', Buffer.from('<html><script>'))).s, 415);
  const r = await papa.pedir('GET', '/api/archivos/foto2'); assert.deepEqual(r.b, JPG('foto2')); assert.equal(r.h.get('content-type'), 'image/jpeg'); assert.equal(r.h.get('x-content-type-options'), 'nosniff');
  assert.equal((await papa.pedir('GET', '/api/archivos/foto2', undefined, { 'If-None-Match': r.h.get('etag') })).s, 304);
});

test('CONDUCTOR: no ve ni cambia nada de otro carro, aunque lo pida directo', async t => {
  assert.equal((await papa.api('registro/abrir', { tipo: 'conductor', abierto: true })).s, 403, 'solo quien administra');
  await mama.api('registro/abrir', { tipo: 'conductor', abierto: true });
  const tok = (await mama.pedir('GET', '/api/cuentas')).j.registro.conductor.token;
  assert.equal((await c1.registrar(tok, 'Carlos Uno', '3101110001')).s, 200); assert.equal((await c2.registrar(tok, 'Diego Dos', '3101110002')).s, 200); assert.equal(c1.cuenta.rol, 'conductor');
  await t.test('sin carro asignado no ve ninguno', async () => {
    const v = await c1.mandar(); assert.deepEqual([...new Set(v.cosas.map(c => c.t))].sort(), ['personas']); assert.ok(!JSON.stringify(v).includes('AAA 111'));
    assert.equal((await c1.mandar(rec('intento', 'carro1'))).rechazos.length, 1); assert.equal((await c1.pedir('GET', '/api/archivos/arch1')).s, 404);
  });
  const asignar = (c, id) => mama.mandar({ t: 'personas', id: c.cuenta.persona, c: { carro: { a: S.bd.ficha('personas', c.cuenta.persona).j.carro, n: id } } });
  await asignar(c1, 'carro1'); await asignar(c2, 'carro2');
  await mama.mandar({ t: 'viajes', id: 'viaj1', n: { carro: 'carro1', conductor: 'Carlos Uno', destino: 'Melgar', salida: '2026-12-19', anticipo: 500000, cobrado: 7654321, estado: 'abierto' } }, { t: 'viajes', id: 'viaj2', n: { carro: 'carro2', conductor: 'Diego Dos', destino: 'Tunja', salida: '2026-12-19', anticipo: 1, estado: 'abierto' } },
    { t: 'viajes', id: 'viaj3', n: { carro: 'carro1', conductor: 'Otra Persona', destino: 'Cali', salida: '2026-12-10', anticipo: 3, estado: 'abierto' } }, rec('ofic1', 'carro1', { pago: 'conductor', viaje: 'viaj1', nota: 'lo anotó la oficina' }));
  await t.test('ve su carro, sus papeles y sus recibos, y nada más', async () => {
    const v = await c1.mandar(), s = JSON.stringify(v), de = x => v.cosas.filter(c => c.t === x).map(c => c.id);
    assert.deepEqual(de('carros'), ['carro1']); assert.deepEqual(de('docs'), ['docu1']); assert.deepEqual(de('fuecs'), ['fuec1']); assert.deepEqual(de('recibos'), ['ofic1']); assert.deepEqual(de('viajes'), ['viaj1']); assert.deepEqual(de('contratos'), ['cont1']); assert.deepEqual(de('agenda'), ['carro1|2026-12-24']); assert.deepEqual(de('personas'), [c1.cuenta.persona]); assert.deepEqual(de('abonos'), []);
    for (const x of ['BBB 222', 'carro2', 'Secreto', '3000000000', 'nota interna', '99000000', 'Rectora', 'secreto', '7654321', 'interna', 'Diego', 'Empresa Dos', '2000000']) assert.ok(!s.includes(x), 'no debe salir: ' + x);
  });
  await t.test('fotos: solo las suyas, ni con el truco de anotar un recibo con la clave ajena', async () => {
    assert.equal((await c1.pedir('GET', '/api/archivos/arch1')).s, 200, 'el FUEC de su carro');
    for (const k of ['foto2', 'arch2', 'noexiste']) assert.equal((await c1.pedir('GET', '/api/archivos/' + k)).s, 404);
    assert.match((await c1.mandar(rec('truco1', 'carro1', { foto: 'foto2' }))).rechazos[0].motivo, /no es suya/);
    assert.deepEqual((await c1.mandar(rec('truco2', 'carro1', { foto: 'futura1' }))).rechazos, []); await mama.pedir('PUT', '/api/archivos/futura1', JPG('ajena')); assert.equal((await c1.pedir('GET', '/api/archivos/futura1')).s, 404);
    assert.equal((await c1.pedir('PUT', '/api/archivos/foto2', JPG('pisada'))).s, 403); assert.equal((await c1.pedir('PUT', '/api/archivos/arch1', JPG('pisada'))).s, 403); assert.deepEqual((await mama.pedir('GET', '/api/archivos/foto2')).b, JPG('foto2'));
    assert.equal((await c1.pedir('PUT', '/api/archivos/mifoto1', JPG('mía'))).s, 200); assert.equal((await c2.pedir('GET', '/api/archivos/mifoto1')).s, 404);
    assert.deepEqual((await c1.mandar(rec('suyo1', 'carro1', { foto: 'mifoto1' }))).rechazos, []); assert.equal((await c1.pedir('GET', '/api/archivos/mifoto1')).s, 200); assert.equal((await mama.pedir('GET', '/api/archivos/mifoto1')).s, 200);
  });
  await t.test('escribir: solo recibos suyos y kilometrajes de su carro', async () => {
    const antes = S.bd.q('SELECT v FROM ajustes WHERE k = ?').get('rev').v;
    const ops = [rec('ajeno1', 'carro2'), { t: 'recibos', id: 'reci2', c: { monto: { a: 1000, n: 1 } } }, { t: 'recibos', id: 'reci2', x: 1 }, { t: 'recibos', id: 'reci1', c: { monto: { a: 1700, n: 1 } } }, { t: 'recibos', id: 'ofic1', c: { monto: { a: 1000, n: 1 } } }, { t: 'recibos', id: 'suyo1', x: 1 }, { t: 'recibos', id: 'suyo1', p: 'carro2', c: {} },
      { t: 'carros', id: 'carro1', c: { placa: { a: 'AAA 111', n: 'X' } } }, carro('nuevo1', 'ZZZ 999'), { t: 'personas', id: c1.cuenta.persona, c: { carro: { a: 'carro1', n: 'carro2' } } }, { t: 'docs', id: 'docu1', c: { vence: { n: '2030-01-01' } } }, { t: 'cfg', id: 'empresa', n: { valor: 'Hackeada' } }, { t: 'viajes', id: 'viaj1', c: { anticipo: { a: 500000, n: 9 } } },
      { t: 'mant', id: 'mant1', c: { cadaKm: { n: 1 } } }, { t: 'fuecs', id: 'fuec1', x: 1 }, { t: 'lecturas', id: 'lect2', p: 'carro2', n: { fecha: '2026-12-20', km: 9 } }, rec('viaaj', 'carro1', { pago: 'conductor', viaje: 'viaj2' }), rec('viaa3', 'carro1', { pago: 'conductor', viaje: 'viaj3' }), rec('mantx', 'carro1', { mant: 'mant2' }), rec('bombx', 'carro1', { pago: 'bomba:nohay' })];
    const r = await c1.mandar(...ops); assert.equal(r.rechazos.length, ops.length); assert.equal(S.bd.q('SELECT v FROM ajustes WHERE k = ?').get('rev').v, antes, 'nada cambió');
    const ok = await c1.mandar({ t: 'recibos', id: 'suyo1', c: { monto: { a: 1000, n: 2500 }, autor: { n: mama.cuenta.id }, origen: { n: 'x' } } }, { t: 'lecturas', id: 'lect1', p: 'carro1', n: { fecha: '2026-12-20', km: 90000 } }, rec('mante', 'carro1', { concepto: 'Mantenimiento', mant: 'mant1', km: 91000 }));
    assert.deepEqual(ok.rechazos, []); assert.equal(S.bd.ficha('recibos', 'suyo1').j.monto, 2500); assert.equal(S.bd.ficha('recibos', 'suyo1').j.origen, undefined); assert.equal(S.bd.ficha('mant', 'mant1').j.ultimoKm, 91000);
  });
  await t.test('viaje liquidado: ya no lo toca', async () => {
    await c1.mandar(rec('dviaj', 'carro1', { pago: 'conductor', viaje: 'viaj1' })); await mama.mandar({ t: 'viajes', id: 'viaj1', c: { estado: { a: 'abierto', n: 'liquidado' } } });
    assert.equal((await c1.mandar({ t: 'recibos', id: 'dviaj', c: { monto: { a: 1000, n: 9 } } }, { t: 'recibos', id: 'dviaj', c: { viaje: { a: 'viaj1', n: '' }, pago: { a: 'conductor', n: 'empresa' } } }, rec('tarde', 'carro1', { viaje: 'viaj1' }))).rechazos.length, 3);
  });
  await t.test('no maneja cuentas, registro ni copias', async () => {
    for (const [m, r, d] of [['GET', 'cuentas'], ['GET', 'copia'], ['POST', 'cuentas', { id: mama.cuenta.id, accion: 'nueva-clave' }], ['POST', 'registro/abrir', { tipo: 'familia', abierto: true }], ['POST', 'registro/cerrar', { quedan: [] }]]) assert.equal((await c1.pedir(m, '/api/' + r, d)).s, 403, r);
  });
  await t.test('si le cambian o le quitan el carro, deja de ver el anterior', async () => {
    await asignar(c1, 'carro2'); let v = await c1.mandar(); assert.deepEqual(v.cosas.filter(c => c.t === 'carros').map(c => c.id), ['carro2']); assert.ok(!JSON.stringify(v).includes('AAA 111')); assert.equal((await c1.pedir('GET', '/api/archivos/arch1')).s, 404);
    await asignar(c1, ''); v = await c1.mandar(); assert.deepEqual(v.cosas.filter(c => c.t === 'carros'), []); assert.equal((await c1.mandar({ t: 'recibos', id: 'suyo1', c: { monto: { a: 2500, n: 1 } } })).rechazos.length, 1);
    await asignar(c1, 'carro1'); await mama.mandar({ t: 'carros', id: 'carro1', c: { retirado: { a: null, n: { fecha: '2026-12-22', motivo: 'Otro', detalle: '', notas: [] } } } }); assert.deepEqual((await c1.mandar()).cosas.filter(c => c.t === 'carros'), []);
  });
});
test('CONDUCTOR en varios carros: activo en uno y ocasional en otro', async () => {
  const f = c => S.bd.ficha('personas', c.cuenta.persona).j, poner = (c, ids) => mama.mandar({ t: 'personas', id: c.cuenta.persona, c: { carros: { a: f(c).carros, n: ids } } });
  await mama.mandar(carro('carro3', 'DDD 444'), carro('carro4', 'EEE 555'), carro('carro5', 'FFF 666'), rec('re3aa', 'carro3'), { t: 'carros', id: 'carro3', c: { conductor: { n: 'Carlos Uno' } } }, { t: 'carros', id: 'carro4', c: { conductor: { n: 'Diego Dos' } } },
    { t: 'viajes', id: 'vsinn', n: { carro: 'carro4', conductor: '', destino: 'Honda', salida: '2026-12-20', anticipo: 4, estado: 'abierto' } }, { t: 'viajes', id: 'vdiez', n: { carro: 'carro4', conductor: 'Diego Dos', destino: 'Girardot', salida: '2026-12-20', anticipo: 5, estado: 'abierto' } }, { t: 'viajes', id: 'vcarl', n: { carro: 'carro4', conductor: 'Carlos Uno', destino: 'Neiva', salida: '2026-12-20', anticipo: 6, estado: 'abierto' } },
    { t: 'contratos', id: 'cont3', n: { nombre: 'Tres', desde: '', hasta: '', carros: ['carro3', 'carro4', 'carro5'] } });
  assert.deepEqual((await poner(c1, ['carro3', 'carro4'])).rechazos, []); await poner(c2, ['carro4']);
  const v = await c1.mandar(), de = t => v.cosas.filter(c => c.t === t);
  assert.deepEqual(de('carros').map(c => c.id).sort(), ['carro3', 'carro4']); assert.deepEqual(de('viajes').map(c => c.id), ['vcarl'], 'ni el de Diego ni el que no dice de quién'); assert.deepEqual(de('contratos').find(c => c.id === 'cont3').j.carros, ['carro3', 'carro4']); assert.deepEqual(de('personas').map(c => c.id), [c1.cuenta.persona]); assert.ok(!JSON.stringify(v).includes('FFF 666'));
  assert.equal(v.cosas.some(c => c.id === 'suyo1'), false, 'del carro que ya no maneja, nada');
  let r = await c1.mandar(rec('en3aa', 'carro3'), rec('en4aa', 'carro4', { pago: 'conductor', viaje: 'vcarl' }), rec('en5aa', 'carro5'), rec('cruza', 'carro3', { pago: 'conductor', viaje: 'vcarl' })); assert.deepEqual(r.rechazos.map(x => x.id), ['en5aa', 'cruza']);
  assert.deepEqual((await c1.mandar({ t: 'recibos', id: 'en3aa', p: 'carro4', c: {} })).rechazos, [], 'puede pasar un recibo suyo entre sus carros'); assert.equal((await c1.mandar({ t: 'recibos', id: 'en3aa', p: 'carro5', c: {} })).rechazos.length, 1);
  assert.equal((await c1.mandar({ t: 'personas', id: c1.cuenta.persona, c: { carros: { a: ['carro3', 'carro4'], n: ['carro5'] } } })).rechazos.length, 1);
  assert.equal((await mama.pedir('GET', '/api/cuentas')).j.cuentas.find(c => c.id === c1.cuenta.id).placa, 'DDD 444, EEE 555');
  await mama.mandar({ t: 'personas', id: c1.cuenta.persona, c: { carro: { a: f(c1).carro, n: 'carro5' } } }); assert.ok(!JSON.stringify(await c1.mandar()).includes('FFF 666'), 'si hay lista, el campo de antes no da acceso');
  await poner(c1, ['carro4']); assert.deepEqual((await c1.mandar()).cosas.filter(c => c.t === 'carros').map(c => c.id), ['carro4']); await poner(c1, []); assert.deepEqual((await c1.mandar()).cosas.filter(c => c.t === 'carros'), []);
});
test('clave nueva por link: la familia ayuda, una sola vez, y saca los demás aparatos', async () => {
  assert.equal((await papa.api('cuentas', { id: mama.cuenta.id, accion: 'nueva-clave' })).s, 403, 'a quien administra no');
  const { token } = (await papa.api('cuentas', { id: c2.cuenta.id, accion: 'nueva-clave' })).j, n = new Celular();
  assert.equal((await n.api('enlace', { token })).j.nombre, 'Diego Dos'); assert.equal((await n.api('registro', { token, nombre: 'Xxx', celular: '3200000000', clave: CLAVE })).s, 400);
  assert.equal((await n.api('nueva-clave', { token, clave: 'otra clave larga' })).s, 200); assert.equal((await n.pedir('GET', '/api/yo')).j.cuenta.id, c2.cuenta.id);
  assert.equal((await c2.pedir('GET', '/api/yo')).s, 401); assert.equal((await new Celular().api('nueva-clave', { token, clave: 'otra clave larga' })).s, 404); assert.equal((await new Celular().api('entrar', { celular: '3101110002', clave: CLAVE })).s, 401);
  assert.equal((await n.api('clave', { actual: 'no es esta', clave: 'una mas nueva' })).s, 400);
});
test('cierre: quedan solo las marcadas, nadie más se registra y el link viejo no revive', async () => {
  const intruso = new Celular(), viejo = tk('familia'); await intruso.registrar(viejo, 'Intruso Prueba', '3205550000');
  assert.equal((await papa.api('registro/cerrar', { quedan: [] })).s, 403);
  const todas = (await mama.pedir('GET', '/api/cuentas')).j.cuentas.map(c => c.id), quedan = todas.filter(i => i !== intruso.cuenta.id);
  assert.equal((await mama.api('registro/cerrar', { quedan, vistas: quedan })).s, 409, 'si alguien se coló, avisa'); assert.equal((await mama.api('registro/cerrar', { quedan, vistas: todas })).s, 200);
  const r = await intruso.pedir('POST', '/api/cambios', {}); assert.equal(r.s, 403); assert.equal(r.j.sinAcceso, true); assert.equal((await intruso.pedir('GET', '/api/archivos/foto2')).s, 403); assert.equal((await intruso.api('entrar', { celular: '3205550000', clave: CLAVE })).s, 403);
  assert.equal((await papa.pedir('GET', '/api/yo')).s, 200); assert.equal((await new Celular().registrar(viejo, 'Tarde Prueba', '3205550001')).s, 410);
  assert.equal((await mama.api('cuentas', { id: mama.cuenta.id, accion: 'quitar' })).s, 400); assert.equal((await mama.api('cuentas', { id: mama.cuenta.id, accion: 'no-admin' })).s, 400);
  await mama.api('registro/abrir', { tipo: 'familia', abierto: true }); assert.notEqual(tk('familia'), viejo); assert.equal((await new Celular().registrar(viejo, 'Tarde Prueba', '3205550001')).s, 404); await mama.api('registro/abrir', { tipo: 'familia', abierto: false });
});
test('copia completa y restaurar: vuelven datos, fotos y claves; sesiones no, y el registro sigue cerrado', async () => {
  assert.equal((await papa.pedir('GET', '/api/copia')).s, 403);
  const { s, b } = await mama.pedir('GET', '/api/copia'); assert.equal(s, 200); const tar = path.join(os.tmpdir(), `copia-${process.pid}.tar`), dest = fs.mkdtempSync(path.join(os.tmpdir(), 'rest-')); fs.writeFileSync(tar, b);
  const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../flota.mjs'), 'restaurar', tar], { env: { ...process.env, FLOTA_DATOS: path.join(dest, 'd'), FLOTA_PUERTO: '1' }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  const recibos = S.bd.fichas('recibos', 'carro1').length, S1 = S, U1 = URL_, k = tk('familia'); S = crearServidor({ carpeta: path.join(dest, 'd') }); await new Promise(o => S.servidor.listen(0, '127.0.0.1', o)); URL_ = `http://127.0.0.1:${S.servidor.address().port}`;
  assert.equal(S.bd.fichas('recibos', 'carro1').length, recibos); assert.equal((await mama.pedir('GET', '/api/yo')).s, 401); assert.notEqual(tk('familia'), k); assert.equal(S.bd.q("SELECT abierto FROM enlaces WHERE tipo='familia'").get().abierto, 0);
  const x = new Celular(); assert.equal((await x.api('entrar', { celular: '3001112233', clave: CLAVE })).s, 200); assert.deepEqual((await x.pedir('GET', '/api/archivos/foto2')).b, JPG('foto2')); assert.equal((await x.api('cambios', { rev: 3, epoca: S1.bd.ajuste('epoca'), ops: [] })).j.completo, true);
  await S.cerrar(); S = S1; URL_ = U1; fs.rmSync(dest, { recursive: true }); fs.rmSync(tar);
  assert.equal(fs.readdirSync(carpeta).filter(f => f.endsWith('.tmp')).length, 0); assert.equal(fs.readdirSync(path.join(carpeta, 'copias')).length, 1); assert.equal(fs.statSync(path.join(carpeta, 'flota.db')).mode & 0o77, 0);
});
test('se apaga y se prende sin perder nada', async () => {
  const n = S.bd.fichas('carros').length; await S.cerrar(); await prender(); assert.equal(S.bd.fichas('carros').length, n); assert.equal((await mama.pedir('GET', '/api/yo')).s, 200, 'la sesión sigue');
});
