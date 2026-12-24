// Expedir FUEC con el servidor de verdad y datos inventados: el número no se repite y lo expedido no se cambia.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { abrirBase } from '../base.mjs'; import '../comun.js';
const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-fuec-')), hoy = new Date().toISOString().slice(0, 10), anio = hoy.slice(0, 4); let bd;
const mama = { id: 'mama1', rol: 'familia' }, papa = { id: 'papa1', rol: 'familia' }, chofer = { id: 'chofer1', rol: 'conductor', persona: 'pers1' };
const EMPRESA = { razon: 'Empresa Inventada', nit: '900.000.000-0', territorial: '425', resolucion: '123', anio: '2015', logo: { clave: 'logo1', w: 10, h: 10 }, logoMin: { clave: 'logo2', w: 10, h: 10 } };
const pedido = (x = {}, h = {}) => ({ creado: hoy, carro: 'carro1', contrato: 'cont1', desde: hoy, hasta: hoy, conductor: 'Pepe Inventado', nota: '', archivo: '', tipo: 'pdf', avisa: '', numero: 'lo que sea', hecho: { numContrato: '87', placa: 'AAA 111', modelo: '2020', conductores: [{ nombre: 'Pepe Inventado', cedula: '1.000', licencia: '1000', vence: hoy }], ...h }, ...x });
const bien = (ops, c = mama) => { const r = bd.aplicar(c, ops); assert.deepEqual(r.rechazos, []); };
const rechaza = (ops, m) => assert.match(bd.aplicar(mama, ops).rechazos[0]?.motivo || '(se aceptó)', m);
const guardado = id => bd.ficha('fuecs', id)?.j;
before(() => {
  bd = abrirBase(carpeta);
  bien([{ t: 'carros', id: 'carro1', n: { placa: 'AAA 111', retirado: null } }, { t: 'carros', id: 'carro2', n: { placa: 'BBB 222', retirado: null } }, { t: 'personas', id: 'pers1', n: { nombre: 'Pepe Inventado', rol: 'conductor', carros: ['carro1'] } },
    { t: 'contratos', id: 'cont1', n: { nombre: 'Colegio Inventado', carros: ['carro1'], desde: '', hasta: '2099-12-31', fuec: { numero: '87', ultimo: 41 } } }, { t: 'contratos', id: 'cont2', n: { nombre: 'Otro', carros: ['carro2'], hasta: '2099-12-31', fuec: { numero: '10088', ultimo: 0 } } }]);
});
after(() => { bd.cerrar(); fs.rmSync(carpeta, { recursive: true }); });

test('sin los datos de la empresa no se expide', () => {
  assert.throws(() => bd.expedirFuec(mama, { id: 'fuec00', j: pedido() }), /Faltan los datos de la empresa/);
  bien([{ t: 'cfg', id: 'fuecEmpresa', n: { valor: EMPRESA } }]);
});
test('el número: 21 dígitos, sigue la cuenta de SIROCO y no se repite entre dos personas', () => {
  const a = bd.expedirFuec(mama, { id: 'fuec01', j: pedido() }).j, b = bd.expedirFuec(papa, { id: 'fuec02', j: pedido({ carro: 'carro2' }) }).j;
  assert.equal(a.numero, `425012315${anio}00870042`); assert.equal(b.numero, `425012315${anio}00870043`); assert.equal(a.hecho.n, 42);
  const otro = bd.expedirFuec(mama, { id: 'fuec03', j: pedido({ contrato: 'cont2' }, { numContrato: '10088' }) }).j;
  assert.equal(otro.numero, `425012315${anio}00880001`, 'cada contrato lleva su cuenta y del número del contrato van los 4 últimos');
});
test('si la señal se cae y se repite el pedido, sale el mismo', () => {
  const r = bd.expedirFuec(mama, { id: 'fuec01', j: pedido({ conductor: 'Otro' }) });
  assert.equal(r.repetido, true); assert.equal(r.j.numero, `425012315${anio}00870042`); assert.equal(r.j.conductor, 'Pepe Inventado');
});
test('uno de SIROCO guardado con su número adelanta la cuenta', () => {
  bien([{ t: 'fuecs', id: 'siroco1', n: { carro: 'carro1', contrato: '', desde: hoy, hasta: hoy, numero: `425 0123 15 ${anio} 0087 0050`, archivo: '' } }]);
  assert.equal(bd.expedirFuec(mama, { id: 'fuec04', j: pedido() }).j.hecho.n, 51);
  bien([{ t: 'fuecs', id: 'siroco1', c: { nota: { n: 'se puede corregir' } } }, { t: 'fuecs', id: 'siroco1', x: 1 }]);
  assert.equal(bd.expedirFuec(mama, { id: 'fuec05', j: pedido() }).j.hecho.n, 52, 'aunque lo borren');
});
test('lo expedido no se cambia ni se borra; se firma y se anula', () => {
  for (const c of [{ hasta: { n: '2099-01-01' } }, { numero: { n: '1' } }, { conductor: { n: 'Otro' } }, { hecho: { n: { ...guardado('fuec01').hecho, placa: 'ZZZ 999' } } }, { hecho: { a: guardado('fuec01').hecho } }]) rechaza([{ t: 'fuecs', id: 'fuec01', c }], /no se cambia/);
  rechaza([{ t: 'fuecs', id: 'fuec01', x: 1 }], /no se borra/);
  bien([{ t: 'fuecs', id: 'fuec01', c: { archivo: { n: 'pdfa1' }, firma: { n: 'digital' }, firmado: { n: 'pdfa2' }, cerrado: { n: true } } }, { t: 'fuecs', id: 'fuec02', c: { anulado: { a: null, n: { fecha: hoy, motivo: 'se cambió' } } } }]);
  rechaza([{ t: 'fuecs', id: 'fuec02', c: { anulado: { a: { fecha: hoy, motivo: 'se cambió' }, n: null } } }], /anulado/);
  assert.equal(bd.expedirFuec(mama, { id: 'fuec06', j: pedido() }).j.hecho.n, 53);
});
test('nadie mete un FUEC con un número que ya salió', () => {
  const n = guardado('fuec04');
  rechaza([{ t: 'fuecs', id: 'fuec99', n: { ...n } }], /ya se usó/); rechaza([{ t: 'fuecs', id: 'fuec98', n: { ...n, numero: '123' } }], /no está completo/);
});
test('fechas, contrato y carro se revisan en el servidor', () => {
  const no = (j, m) => assert.throws(() => bd.expedirFuec(mama, { id: 'fuec50', j }), m);
  no(pedido({ hasta: '2100-01-01' }), /se salen/); no(pedido({ desde: '2099-02-02', hasta: '2099-01-01' }), /se salen/); no(pedido({ creado: '2020-01-01' }), /fecha del celular/);
  no(pedido({ contrato: 'nada1' }), /contrato ya no existe/); no(pedido({ carro: 'nada1' }), /carro/); no(pedido({}, { numContrato: '9' }), /número del contrato/);
  bien([{ t: 'contratos', id: 'cont2', c: { terminado: { n: true } } }]); no(pedido({ contrato: 'cont2' }, { numContrato: '10088' }), /se salen/);
});
test('el conductor no expide; ve los de su carro y ninguno de otro', () => {
  assert.throws(() => bd.expedirFuec(chofer, { id: 'fuec60', j: pedido() }), /familia/);
  assert.equal(bd.aplicar(chofer, [{ t: 'fuecs', id: 'fuec61', n: pedido({ numero: '1'.repeat(21) }) }]).rechazos.length, 1);
  const v = bd.novedades(chofer).cosas; assert.ok(v.some(f => f.id === 'fuec01')); assert.ok(!v.some(f => f.id === 'fuec02')); assert.ok(!v.some(f => f.id === 'fuecEmpresa'));
});
test('los logos y los firmados no se borran en la limpieza', () => {
  const viejo = Date.now() - 200 * 864e5;
  for (const k of ['logo1', 'logo2', 'pdfa1', 'pdfa2', 'suelto']) { bd.guardarArchivo(mama, k, 'image/jpeg', Buffer.from('inventado ' + k)); bd.q('UPDATE archivos SET cuando = ? WHERE clave = ?').run(viejo, k); }
  bd.mantenimiento(); assert.deepEqual(['logo1', 'logo2', 'pdfa1', 'pdfa2', 'suelto'].map(k => !!bd.archivo(k)), [true, true, true, true, false]);
});

// ---------- Comprobar y firmar, por la puerta de verdad ----------
import { crearServidor } from '../servidor.mjs';
test('QR y firma electrónica: solo el gerente, con su clave, y se nota cualquier cambio', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-firma-')), S = crearServidor({ carpeta: dir, sitio: 'https://flota.ejemplo.net' }); await new Promise(o => S.servidor.listen(0, '127.0.0.1', o));
  const U = `http://127.0.0.1:${S.servidor.address().port}`, C1 = 'mesa verde lluvia', C2 = 'gato rojo tranquilo', b = S.bd;
  const pedir = async (g, m, r, d) => { const x = await fetch(U + r, { method: m, headers: { 'X-Flota': '1', ...(g.c && { Cookie: g.c }), ...(d && { 'Content-Type': 'application/json' }) }, body: d && JSON.stringify(d) }); const s = x.headers.get('set-cookie'); if (s) g.c = s.split(';')[0]; const t = await x.text(); let j; try { j = JSON.parse(t); } catch { } return { s: x.status, j, t }; };
  const nueva = async (token, nombre, celular, clave) => { const g = {}; const r = await pedir(g, 'POST', '/api/registro', { token, nombre, celular, clave }); assert.equal(r.s, 200, r.t); g.id = r.j.cuenta.id; return g; };
  try {
    b.q("INSERT INTO enlaces VALUES ('dueño', ?, 1)").run('d'.repeat(43)); const familia = b.q("SELECT token FROM enlaces WHERE tipo = 'familia'").get().token;
    const jp = await nueva('d'.repeat(43), 'Admin Prueba', '3001112233', C1), papa = await nueva(familia, 'Ramiro Inventado', '3001112244', C2), tia = await nueva(familia, 'Tía Prueba', '3001112255', C1);
    const firma = (g, clave, id = 'fuec01') => pedir(g, 'POST', '/api/fuec/firmar', { id, clave }), rol = (g, id, accion) => pedir(g, 'POST', '/api/cuentas', { id, accion }), ver = async c => (await pedir({}, 'GET', '/comprobar?c=' + c));
    const cambios = (g, ops) => pedir(g, 'POST', '/api/cambios', { ops });
    assert.match((await rol(jp, papa.id, 'gerente')).j.error, /nombre del gerente/);
    await cambios(jp, [{ t: 'cfg', id: 'fuecEmpresa', n: { valor: { ...EMPRESA, gerente: 'Ramiro Inventado Pérez' } } }, { t: 'carros', id: 'carro1', n: { placa: 'AAA 111', retirado: null } }, { t: 'contratos', id: 'cont1', n: { nombre: 'C', carros: ['carro1'], hasta: '2099-12-31', fuec: { numero: '87', ultimo: 0 } } }]);
    const h = { empresa: { razon: 'Empresa <Inventada>', gerente: 'Ramiro Inventado Pérez', telefono: '6015550000', direccion: 'Calle Secreta 1' }, resp: { nombre: 'Responsable Secreto', cedula: '99887766' } };
    for (const id of ['fuec01', 'fuec02']) assert.equal((await pedir(jp, 'POST', '/api/fuec', { id, j: pedido({}, h) })).s, 200);
    const { codigo, sitio } = b.ficha('fuecs', 'fuec01').j.hecho; assert.match(codigo, /^[A-Z2-9]{10}$/); assert.equal(sitio, 'https://flota.ejemplo.net');
    // La página: sin cuenta, y sin datos de más
    let p = await ver(codigo.toLowerCase()); assert.equal(p.s, 200); assert.match(p.t, /auténtico y está vigente/); assert.match(p.t, /AAA 111/); assert.match(p.t, /No tiene firma electrónica/); assert.ok(!/Secret|99887766|6015550000|Pepe|<Inventada>/.test(p.t));
    assert.equal((await ver('AAAAAAAAAA')).s, 404); assert.equal((await ver('')).s, 200); assert.ok(!(await ver('"><script>alert(1)</script>')).t.includes('<script'));
    // Nadie firma por el gerente
    assert.equal((await firma(papa, C2)).s, 403, 'todavía no lo han dicho'); assert.equal((await rol(tia, tia.id, 'gerente')).s, 403); assert.match((await rol(jp, jp.id, 'gerente')).j.error, /elija la cuenta del gerente/);
    assert.equal((await rol(jp, papa.id, 'gerente')).s, 200); assert.equal((await firma(jp, C1)).s, 403); assert.equal((await firma(jp, C2)).s, 403); assert.equal((await firma(tia, C1)).s, 403); assert.equal((await firma({}, C2)).s, 401);
    assert.equal((await firma(papa, 'otra clave mala')).s, 400); assert.equal(b.ficha('fuecs', 'fuec01').j.firmaE, undefined);
    assert.deepEqual((await cambios(papa, [])).j.gerente, { hay: true, soy: true }); assert.deepEqual((await cambios(jp, [])).j.gerente, { hay: true, soy: false });
    assert.equal((await cambios(jp, [{ t: 'fuecs', id: 'fuec01', c: { firma: { n: 'electronica' }, firmaE: { n: { nombre: 'x' } } } }])).j.rechazos.length, 1); assert.equal((await cambios(jp, [{ t: 'fuecs', id: 'fuec01', c: { firma: { n: 'electronica' } } }])).j.rechazos.length, 1);
    // Firma
    const r = await firma(papa, C2); assert.equal(r.s, 200, r.t); assert.equal(r.j.j.firmaE.nombre, 'Ramiro Inventado Pérez'); assert.equal(r.j.j.firmaE.usuario, 'Ramiro Inventado');
    p = await ver(codigo); assert.match(p.t, /vigente/); assert.match(p.t, /Firmado electrónicamente por<\/dt><dd>Ramiro Inventado Pérez/);
    assert.equal((await cambios(jp, [{ t: 'fuecs', id: 'fuec01', c: { firma: { a: 'electronica', n: '' }, firmaE: { a: r.j.j.firmaE } } }])).j.rechazos.length, 1, 'no se quita');
    const ll = b.q('SELECT * FROM llaves').get(); assert.ok(!ll.privada.includes(C2)); const { abrirLlave } = await import('../firma.mjs'); await assert.rejects(abrirLlave(ll.privada, C1));
    // Alguien cambia la base por dentro: se nota
    const f = b.ficha('fuecs', 'fuec01'), poner = j => b.q("UPDATE cosas SET j = ? WHERE t = 'fuecs' AND id = 'fuec01'").run(JSON.stringify(j));
    for (const mal of [{ ...f.j, hecho: { ...f.j.hecho, placa: 'ZZZ 999' } }, { ...f.j, hasta: '2099-01-01' }, { ...f.j, firmaE: { ...f.j.firmaE, nombre: 'Otro' } }, { ...f.j, firmaE: { ...f.j.firmaE, cuando: '2020-01-01T00:00:00Z' } }]) { poner(mal); p = await ver(codigo); assert.match(p.t, /no coinciden con lo que firmó/); assert.ok(!p.t.includes('Firmado electrónicamente por')); }
    poner(f.j); assert.match((await ver(codigo)).t, /vigente/);
    // Cambia su clave: sigue firmando. Se la cambian con un link: la firma se apaga y lo ya firmado sigue sirviendo
    assert.equal((await pedir(papa, 'POST', '/api/clave', { actual: C2, clave: 'pan queso cafe' })).s, 200); assert.equal((await firma(papa, C2, 'fuec02')).s, 400); assert.equal((await firma(papa, 'pan queso cafe', 'fuec02')).s, 200); assert.equal(b.q('SELECT COUNT(*) n FROM llaves').get().n, 1);
    await pedir(jp, 'POST', '/api/fuec', { id: 'fuec03', j: pedido({}, h) });
    const { token } = (await rol(jp, papa.id, 'nueva-clave')).j, intruso = {}; assert.equal((await pedir(intruso, 'POST', '/api/nueva-clave', { token, clave: C1 })).s, 200); assert.equal((await firma(intruso, C1, 'fuec03')).s, 403, 'con un link no se firma por él');
    assert.match((await ver(codigo)).t, /Ramiro Inventado Pérez/);
    // Anulado y vencido
    await cambios(jp, [{ t: 'fuecs', id: 'fuec01', c: { anulado: { a: null, n: { fecha: hoy, motivo: 'x' } } } }]); assert.match((await ver(codigo)).t, /fue anulado/);
    await cambios(jp, [{ t: 'contratos', id: 'cont1', c: { terminado: { n: true } } }]); assert.match((await ver(b.ficha('fuecs', 'fuec02').j.hecho.codigo)).t, /ya se venció/);
    // Quien prueba códigos al azar se queda por fuera
    for (let i = 0; i < 31; i++) p = await ver('BBBBBBBBB' + 'ABCDEFGH'[i % 8]); assert.equal(p.s, 429);
  } finally { await S.cerrar(); fs.rmSync(dir, { recursive: true }); }
});
test('traer un archivo con los datos de la empresa llena lo que falta y no cambia lo demás', () => {
  const inicial = () => ({ empresa: 'H', aviso: 30, vinculaciones: ['A', 'B'], plantilla: ['SOAT'], tiposContrato: ['X'], conceptos: ['Y'], avisosPapel: {}, guia: {}, carros: [], agenda: {}, contratos: [], recorridos: [], bombas: [], viajes: [], personas: [], fuecs: [], fuecsViejos: [], fuecEmpresa: {} });
  const D = { ...inicial(), vinculaciones: ['A'], fuecEmpresa: { gerente: 'Ya Puesto', nit: '1', logo: null } }, antes = structuredClone(D), x = { ...inicial(), vinculaciones: [], plantilla: [], tiposContrato: [], conceptos: [], fuecEmpresa: EMPRESA };
  const { n, fotos } = globalThis.Comun.juntar(D, x, inicial()); assert.equal(n.empresa, 1); assert.deepEqual([...fotos].sort(), ['logo1', 'logo2']); assert.equal(D.fuecEmpresa.gerente, 'Ya Puesto'); assert.equal(D.fuecEmpresa.nit, '1'); assert.equal(D.fuecEmpresa.razon, 'Empresa Inventada');
  assert.deepEqual({ ...D, fuecEmpresa: 0 }, { ...antes, fuecEmpresa: 0 }); const dos = structuredClone(D), r = globalThis.Comun.juntar(D, x, inicial()); assert.equal(r.n.empresa, 0); assert.equal(r.fotos.size, 0); assert.deepEqual(D, dos);
});
