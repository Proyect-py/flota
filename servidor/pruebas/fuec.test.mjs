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
