import test from 'node:test'; import assert from 'node:assert/strict'; import '../comun.js';
const { aplanar, armar, diferencias, acusar, ponerAlDia, mezclar, juntar, igual, clave } = globalThis.Comun;
export const inicial = () => ({ empresa: 'Horizontes', aviso: 30, letra: 'normal', vinculaciones: ['Afiliado'], plantilla: ['SOAT'], tiposContrato: ['Colegio'], conceptos: ['Combustible', 'Peajes', 'Varios'], avisosPapel: {},
  carros: [], agenda: {}, contratos: [], recorridos: [], bombas: [], viajes: [], personas: [], fuecs: [], pin: '' });
const datos = () => ({ ...inicial(), carros: [{ id: 'carro1', placa: 'AAA 111', etiquetas: [], retirado: null, docs: [{ id: 'docaa', nombre: 'SOAT', vence: '2027-01-01' }], recibos: [{ id: 'reci1', fecha: '2026-12-01', concepto: 'Peajes', monto: 1000 }], pendientes: [], lecturas: [{ id: 'lect1', fecha: '2026-12-01', km: 5 }], mant: [] }],
  agenda: { 'carro1|2026-12-24': { estado: 'ocupado', que: 'x' } }, bombas: [{ id: 'bomb1', nombre: 'Terpel', abonos: [{ id: 'abon1', fecha: '2026-12-01', valor: 5 }] }], contratos: [{ id: 'cont1', nombre: 'Colegio', desde: '', carros: ['carro1'] }] });

test('aplanar y armar devuelven lo mismo', () => {
  const D = datos(), { D: E, sueltas } = armar(aplanar(D).values(), inicial());
  delete D.pin; const { pin, fuecsViejos, ...resto } = E; assert.deepEqual(resto, D); assert.equal(sueltas.length, 0);
});
test('solo viaja el campo que cambió', () => {
  const D = datos(), base = aplanar(D);
  D.carros[0].color = 'Rojo'; D.carros[0].recibos[0].monto = 2000; D.carros[0].recibos.push({ id: 'reci2', monto: 1 }); delete D.agenda['carro1|2026-12-24'];
  const ops = diferencias(base, aplanar(D));
  assert.deepEqual(ops.map(o => [o.t, o.id, o.x || Object.keys(o.c || o.n)]), [['carros', 'carro1', ['color']], ['agenda', 'carro1|2026-12-24', 1], ['recibos', 'reci1', ['monto']], ['recibos', 'reci2', ['monto']]]);
  acusar(base, ops); assert.equal(diferencias(base, aplanar(D)).length, 0);
});
test('mezclar: listas, objetos y choque', () => {
  assert.deepEqual(mezclar(['a', 'b'], ['a', 'b', 'c'], ['a', 'd']).sort(), ['a', 'c', 'd']);
  assert.deepEqual(mezclar({ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 3 }), { x: 2, y: 3 });
  let n = 0; assert.equal(mezclar(1, 2, 3, () => n++), 3); assert.equal(n, 1);
  assert.equal(mezclar(1, 3, 3, () => n++), 3); assert.equal(n, 1);
});
test('lo que llega no pisa lo que aún no se ha mandado', () => {
  const D = datos(), base = aplanar(D), srv = aplanar(datos());
  D.carros[0].color = 'Rojo'; srv.get('carros/carro1').j.placa = 'BBB 222'; srv.delete('recibos/reci1'); D.carros[0].recibos.push({ id: 'reci9', monto: 9 });
  const { fin } = ponerAlDia(base, aplanar(D), srv);
  assert.equal(fin.get('carros/carro1').j.color, 'Rojo'); assert.equal(fin.get('carros/carro1').j.placa, 'BBB 222');
  assert.ok(!fin.has('recibos/reci1')); assert.ok(fin.has('recibos/reci9'));
});
test('traer una copia: suma lo nuevo, no repite y arregla las referencias', () => {
  const D = datos();
  const otro = { ...inicial(), carros: [{ id: 'otro1', placa: 'aaa-111', retirado: null, color: 'Azul', docs: [{ id: 'docbb', nombre: 'soat', vence: '2027-06-01' }], mant: [], pendientes: [], lecturas: [],
    recibos: [{ id: 'r0001', fecha: '2026-12-01', concepto: 'Peajes', monto: 1000 }, { id: 'r0002', fecha: '2026-12-01', concepto: 'Peajes', monto: 1000 }, { id: 'r0003', fecha: '2026-12-02', concepto: 'Combustible', monto: 5, pago: 'bomba:bombx', viaje: 'viaj1', foto: 'foto1' }] },
    { id: 'otro2', placa: 'CCC 333', retirado: null, docs: [], mant: [], pendientes: [], lecturas: [], recibos: [] }],
    bombas: [{ id: 'bombx', nombre: 'TERPEL', abonos: [{ id: 'aaaaa', fecha: '2026-12-01', valor: 5 }] }], viajes: [{ id: 'viaj1', carro: 'otro1', destino: 'Melgar', salida: '2026-12-02' }],
    contratos: [{ id: 'contx', nombre: 'colegio', desde: '', carros: ['otro1', 'otro2'] }], agenda: { 'otro1|2026-12-24': { estado: 'taller' }, 'otro1|2026-12-25': { estado: 'taller', contrato: 'contx' } } };
  const { n, fotos } = juntar(D, otro, inicial()), c = D.carros[0];
  assert.equal(D.carros.length, 2); assert.equal(c.recibos.length, 3, 'dos peajes iguales son dos'); assert.equal(c.docs[0].vence, '2027-06-01'); assert.equal(c.color, 'Azul');
  const g = c.recibos.find(r => r.id === 'r0003'); assert.equal(g.pago, 'bomba:bomb1'); assert.equal(D.viajes[0].carro, 'carro1'); assert.deepEqual([...fotos], ['foto1']);
  assert.equal(D.bombas[0].abonos.length, 1); assert.deepEqual(D.contratos[0].carros, ['carro1', 'otro2']); assert.equal(D.agenda['carro1|2026-12-24'].estado, 'ocupado'); assert.equal(D.agenda['carro1|2026-12-25'].contrato, 'cont1');
  assert.equal(n.recibos, 2);
  const antes = JSON.stringify(D); juntar(D, otro, inicial()); assert.equal(JSON.stringify(D), antes, 'traerla dos veces no cambia nada');
});
test('traer conductores: suma carros a quien ya está, no quita el activo y pone al día papeles y licencias', () => {
  const D = datos(); D.carros[0].conductor = 'Ana Ruiz'; D.personas = [{ id: 'pers1', nombre: 'Ana Ruiz', rol: 'conductor', telefono: '', carro: 'carro1' }, { id: 'pers2', nombre: 'Luis Paz', rol: 'conductor', telefono: '', carro: '', carros: [], licVence: '2026-01-01' }];
  const c = (id, placa, vence) => ({ id, placa, retirado: null, conductor: 'Luis Paz', docs: [{ id: 'd' + id, nombre: 'SOAT', vence, numero: 'n' + id }], recibos: [] });
  const otro = { ...inicial(), carros: [c('otro1', 'AAA111', '2028-01-01'), c('otro2', 'BBB 222', '2028-01-01')], personas: [{ id: 'px001', nombre: 'ANA RUIZ', rol: 'conductor', telefono: '300', carros: ['otro2'] }, { id: 'px002', nombre: 'Luis Paz', rol: 'conductor', carros: ['otro1', 'otro2'], licVence: '2029-01-01' }, { id: 'px003', nombre: 'Eva Sol', rol: 'conductor', carros: ['otro1'] }] };
  const { n } = juntar(D, otro, inicial()), [ana, luis, eva] = D.personas; assert.equal(D.personas.length, 3); assert.equal(n.personas, 1);
  assert.deepEqual(ana.carros, ['carro1', 'otro2']); assert.equal(ana.telefono, '300'); assert.deepEqual(luis.carros, ['carro1', 'otro2']); assert.equal(luis.licVence, '2029-01-01'); assert.deepEqual([eva.carros, eva.carro], [['carro1'], 'carro1']);
  assert.equal(D.carros[0].conductor, 'Ana Ruiz'); assert.deepEqual([D.carros[0].docs[0].vence, D.carros[0].docs[0].numero], ['2028-01-01', 'notro1']);
  const antes = JSON.stringify(D); juntar(D, otro, inicial()); assert.equal(JSON.stringify(D), antes);
});

test('traer otra vez los gastos del Excel solo pone marcas en lo que nadie ha tocado', () => {
  const g = (id, monto, x = {}) => ({ id, fecha: '2026-01-05', concepto: 'Peajes', monto, nota: '', origen: 'excel', ...x }), carros = xs => ({ ...inicial(), carros: xs.map(([id, placa, recibos, x]) => ({ id, placa, retirado: null, docs: [], recibos, pendientes: [], lecturas: [], mant: [], ...x })) });
  const D = carros([['carro1', 'AAA 111', [g('gast1', 100), g('gast2', 999), g('gast5', 500, { ojo: '' })]], ['carro2', 'BBB 222', [g('gast3', 300)]]]); // el 2 lo corrigieron, el 3 lo pasaron de carro, el 4 lo borraron, el 5 ya lo revisaron
  D.carros[0].recibos.push({ id: 'mano1', fecha: '2026-01-06', concepto: 'Peajes', monto: 7 });
  const otro = carros([['excel1', 'AAA111', [g('gast1', 100, { ojo: 'raro' }), g('gast2', 200, { ojo: 'raro' }), g('gast3', 300, { ojo: 'raro' }), g('gast4', 400, { ojo: 'raro' }), g('gast5', 500, { ojo: 'raro' })], { ojo: 'duda' }], ['excel2', 'BBB222', [g('gast6', 600), g('gast7', 700, { ojo: 'no está', fuera: true })]]]);
  const { n } = juntar(D, otro, inicial()), [a, b] = D.carros;
  assert.deepEqual(a.recibos.map(r => [r.id, r.monto, r.ojo]), [['gast1', 100, 'raro'], ['gast2', 999, undefined], ['gast5', 500, ''], ['mano1', 7, undefined]]);
  assert.deepEqual(b.recibos.map(r => [r.id, r.ojo, r.fuera]), [['gast3', 'raro', undefined], ['gast7', 'no está', true]]); assert.equal(a.ojo, 'duda'); assert.equal(n.marcas, 3); assert.equal(n.recibos, 1);
  a.recibos[0].ojo = ''; a.ojo = ''; b.recibos.pop(); const antes = JSON.stringify(D); juntar(D, otro, inicial()); assert.equal(JSON.stringify(D), antes, 'lo revisado y lo borrado no vuelve');
  const nueva = inicial(); juntar(nueva, otro, inicial()); assert.equal(nueva.carros[1].recibos.length, 2, 'sin nada cargado, entra todo');
});
