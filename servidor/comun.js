'use strict';
// Lo que comparten el servidor y los celulares: pasar los datos de la app a fichas sueltas y al revés,
// y juntar cambios hechos al tiempo por dos personas. Así nadie pisa todo: solo viaja el campo que cambió.
globalThis.Comun = (() => {
  const CONFIG = ['empresa', 'aviso', 'vinculaciones', 'plantilla', 'tiposContrato', 'conceptos', 'avisosPapel', 'guia', 'fuecEmpresa'];
  const DE_CARRO = ['docs', 'recibos', 'pendientes', 'lecturas', 'mant'];
  const LISTAS = ['contratos', 'recorridos', 'bombas', 'viajes', 'personas', 'fuecs', 'fuecsViejos'];
  // Primero lo que contiene a otras cosas: el servidor recibe el carro antes que sus recibos
  const TIPOS = ['cfg', 'carros', 'contratos', 'bombas', 'personas', 'viajes', 'recorridos', 'fuecs', 'fuecsViejos', 'agenda', ...DE_CARRO, 'abonos'];
  const FIJOS = ['linea', 'paradas']; // una ruta no se mezcla por pedazos: queda la última

  const esObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  function igual(a, b) {
    if (a === b) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => igual(x, b[i]));
    if (!esObj(a) || !esObj(b)) return false;
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && igual(a[k], b[k]));
  }

  const nuevoId = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => (b % 36).toString(36)).join('');
  const clave = (t, id) => t + '/' + id;

  // Datos de la app → Map de fichas { t, id, p (de qué carro o bomba es), j (sus campos) }
  function aplanar(D) {
    for (const c of D.carros || []) for (const l of c.lecturas || []) l.id ??= nuevoId();
    const d = JSON.parse(JSON.stringify(D)), m = new Map();
    const poner = (t, id, j, p = '') => m.set(clave(t, id), { t, id, p, j });
    for (const k of CONFIG) if (d[k] !== undefined) poner('cfg', k, { valor: d[k] });
    for (const { id, ...c } of d.carros || []) {
      for (const k of DE_CARRO) { for (const { id: i, ...x } of c[k] || []) poner(k, i, x, id); delete c[k]; }
      poner('carros', id, c);
    }
    for (const [id, a] of Object.entries(d.agenda || {})) poner('agenda', id, a, id.split('|')[0]);
    for (const k of LISTAS) for (const { id, ...x } of d[k] || []) {
      if (k === 'bombas') { for (const { id: i, ...a } of x.abonos || []) poner('abonos', i, a, id); delete x.abonos; }
      poner(k, id, x);
    }
    return m;
  }

  // Fichas (en orden) → datos de la app. Devuelve también las que quedaron sin carro o sin bomba.
  function armar(fichas, inicial) {
    const D = { ...inicial, carros: [], agenda: {} }, padres = new Map(), sueltas = [];
    for (const k of LISTAS) D[k] = [];
    const todas = [...fichas];
    for (const { t, id, j } of todas) {
      if (t === 'cfg') D[id] = structuredClone(j.valor);
      else if (t === 'carros') { const c = { ...structuredClone(j), id }; for (const k of DE_CARRO) c[k] = []; D.carros.push(c); padres.set('c' + id, c); }
      else if (LISTAS.includes(t)) { const x = { ...structuredClone(j), id }; if (t === 'bombas') { x.abonos = []; padres.set('b' + id, x); } D[t].push(x); }
      else if (t === 'agenda') D.agenda[id] = structuredClone(j);
    }
    for (const { t, id, p, j } of todas) {
      if (!DE_CARRO.includes(t) && t !== 'abonos') continue;
      const padre = padres.get((t === 'abonos' ? 'b' : 'c') + p);
      padre ? padre[t].push({ ...structuredClone(j), id }) : sueltas.push(clave(t, id));
    }
    return { D, sueltas };
  }

  // Junta dos cambios hechos sobre lo mismo. `choque` avisa cuando los dos tocaron el mismo dato: queda el nuevo.
  function mezclar(antes, actual, nuevo, choque, campo) {
    if (igual(actual, nuevo) || igual(antes, nuevo)) return actual;
    if (igual(antes, actual)) return nuevo;
    if (esObj(actual) && esObj(nuevo)) {
      const a = esObj(antes) ? antes : {}, r = {};
      for (const k of new Set([...Object.keys(actual), ...Object.keys(nuevo)])) {
        const v = mezclar(a[k], actual[k], nuevo[k], choque, campo || k);
        if (v !== undefined) r[k] = v;
      }
      return r;
    }
    if (Array.isArray(actual) && Array.isArray(nuevo) && !FIJOS.includes(campo)) {
      const a = Array.isArray(antes) ? antes : [], esta = (l, x) => l.some(y => igual(x, y));
      return [...nuevo.filter(x => esta(actual, x) || !esta(a, x)), ...actual.filter(x => !esta(a, x) && !esta(nuevo, x))];
    }
    choque?.(campo);
    return nuevo;
  }

  // Qué cambió aquí desde lo último que mandó el servidor: solo los campos tocados
  function diferencias(base, local) {
    const ops = [];
    for (const [k, { t, id, p, j }] of local) {
      const b = base.get(k);
      if (!b) { ops.push({ t, id, p, n: j }); continue; }
      const c = {};
      for (const f of new Set([...Object.keys(b.j), ...Object.keys(j)])) if (!igual(b.j[f], j[f])) c[f] = { a: b.j[f], n: j[f] };
      const cambioPadre = p !== b.p;
      if (cambioPadre || Object.keys(c).length) ops.push({ t, id, c, ...(cambioPadre && { p }) });
    }
    for (const [k, { t, id }] of base) if (!local.has(k)) ops.push({ t, id, x: 1 });
    return ops.sort((a, b) => TIPOS.indexOf(a.t) - TIPOS.indexOf(b.t));
  }

  // Lo que manda un celular ya se guardó: la base queda como quedó aquí, sin esperar a repintar
  function acusar(base, ops) {
    for (const { t, id, p, n, c, x } of ops) {
      const k = clave(t, id), b = base.get(k);
      if (x) base.delete(k);
      else if (n) base.set(k, { t, id, p: p || '', j: structuredClone(n), o: b?.o });
      else if (b) {
        const j = { ...b.j };
        for (const [f, { n: v }] of Object.entries(c)) if (v === undefined) delete j[f]; else j[f] = structuredClone(v);
        base.set(k, { ...b, j, p: p ?? b.p });
      }
    }
  }

  // Lo que llegó del servidor + lo que aquí todavía no se ha mandado
  function ponerAlDia(base, local, servidor, devolver = new Set()) {
    const fin = new Map(); let cambio = false;
    for (const k of new Set([...servidor.keys(), ...local.keys()])) {
      const b = base.get(k), s = servidor.get(k), l = local.get(k);
      let r;
      if (devolver.has(k) || (b && l && b.p === l.p && igual(b.j, l.j))) r = s;
      else if (!l) r = b ? undefined : s;          // lo borraron aquí, o es nuevo del servidor
      else if (!s) r = b ? undefined : l;          // lo borró otra persona, o es nuevo de aquí
      else r = { ...s, p: b && l.p === b.p ? s.p : l.p, j: mezclar(b?.j, s.j, l.j) };
      if (r) fin.set(k, r);
      if (!r !== !l || (r && (r.p !== l.p || !igual(r.j, l.j)))) cambio = true;
    }
    return { fin, cambio };
  }

  // Los carros que maneja una persona. `carro` es de antes, cuando cada una tenía uno solo; si ya hay lista, manda la lista
  const carrosDe = p => Array.isArray(p?.carros) ? p.carros : p?.carro ? [p.carro] : [];

  // ---------- Traer lo que alguien tenía guardado en su celular, sin repetir lo que ya está ----------
  const plano = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9ÁÉÍÓÚÑ]/g, '');
  function juntar(D, copia, inicial) {
    const n = { carros: 0, personas: 0, recibos: 0, marcas: 0, papeles: 0, contratos: 0, viajes: 0, fuecs: 0, dias: 0, empresa: 0 }, ids = {}, fotos = new Set();
    copia = structuredClone(copia);
    const idDe = x => ids[x] || x || '';
    const vacio = x => x === '' || x == null || (Array.isArray(x) && !x.length);
    const rellenar = (a, b, menos = []) => { for (const k of Object.keys(b)) if (!menos.includes(k) && vacio(a[k]) && !vacio(b[k])) a[k] = b[k]; };
    // Dos peajes iguales el mismo día son dos: solo se salta lo que ya está, uno por uno
    const sumar = (destino, nuevos, huella, alSumar) => {
      const hay = new Map(); destino.forEach(x => { const h = huella(x); hay.set(h, (hay.get(h) || 0) + 1); });
      const idsHay = new Set(destino.map(x => x.id).filter(Boolean));
      for (const x of nuevos || []) {
        const h = huella(x);
        if (x.id && idsHay.has(x.id)) { hay.set(h, Math.max(0, (hay.get(h) || 0) - 1)); continue; }
        if (hay.get(h)) { hay.set(h, hay.get(h) - 1); continue; }
        destino.push(x); alSumar?.(x);
      }
    };
    const unir = (lista, mismos, alSumar, alHallar) => {
      for (const x of copia[lista] || []) {
        const y = D[lista].find(o => o.id === x.id) || D[lista].find(o => mismos(o, x));
        if (y) { ids[x.id] = y.id; alHallar?.(y, x); } else { D[lista].push(x); alSumar?.(x); }
      }
    };
    for (const k of ['empresa', 'aviso']) if (igual(D[k], inicial[k]) && !vacio(copia[k])) D[k] = copia[k];
    for (const k of ['vinculaciones', 'plantilla', 'tiposContrato', 'conceptos']) if (Array.isArray(copia[k])) D[k] = [...new Set([...D[k], ...copia[k]])];
    D.avisosPapel = { ...copia.avisosPapel, ...D.avisosPapel };
    D.guia = { ...copia.guia, ...D.guia };
    // Datos de la empresa para el FUEC: solo se llena lo que falta. Los logos viejos iban dentro de los datos: se vuelven a subir
    if (copia.fuecEmpresa?.razon && !copia.fuecEmpresa.ejemplo) {
      const e = copia.fuecEmpresa, d = { ...(D.fuecEmpresa?.ejemplo ? {} : D.fuecEmpresa) };
      for (const k of ['logo', 'logoMin']) if (!e[k]?.clave) delete e[k]; else if (!d[k]) fotos.add(e[k].clave);
      rellenar(d, e);
      if (!igual(d, D.fuecEmpresa || {})) { D.fuecEmpresa = d; n.empresa = 1; }
    }

    // Las bombas, contratos y viajes van primero porque los recibos los nombran
    unir('bombas', (o, x) => plano(o.nombre) === plano(x.nombre), null, (o, x) => sumar(o.abonos, x.abonos, a => [a.fecha, a.valor, a.nota].join()));
    unir('contratos', (o, x) => plano(o.nombre) === plano(x.nombre) && o.desde === x.desde, () => n.contratos++, (o, x) => { o.carros = [...new Set([...o.carros, ...x.carros])]; rellenar(o, x, ['carros']); });
    const hallados = [];
    for (const c of copia.carros || []) {
      const y = D.carros.find(o => o.id === c.id) || (!c.retirado && D.carros.find(o => !o.retirado && plano(o.placa) === plano(c.placa)));
      if (y) { ids[c.id] = y.id; hallados.push([y, c]); }
    }
    unir('viajes', (o, x) => plano(o.destino) === plano(x.destino) && o.salida === x.salida && o.carro === idDe(x.carro), x => { n.viajes++; x.carro = idDe(x.carro); x.contrato = idDe(x.contrato); });
    const arreglar = r => {
      r.viaje = idDe(r.viaje); r.mant = idDe(r.mant);
      if (r.pago?.startsWith('bomba:')) r.pago = 'bomba:' + idDe(r.pago.slice(6));
      return r;
    };
    const huellaRecibo = r => [r.fecha, r.concepto, r.monto, r.galones || 0, r.km || 0, r.nota || '', r.pago || 'empresa', r.viaje || ''].join('|');
    for (const c of copia.carros || []) for (const k of DE_CARRO) c[k] ??= [];
    // Lo que vino de un Excel se puede volver a traer con marcas de "por revisar". Solo se marca lo que sigue igual y nadie ha revisado.
    // Lo que ya no está no vuelve: alguien lo borró. Y si lo pasaron a otro carro, allá se queda.
    const donde = new Map(D.carros.flatMap(o => o.recibos.map(r => [r.id, { o, r }])));
    const delExcel = o => o.recibos.filter(r => r.origen === 'excel'), marcados = new Set(D.carros.filter(o => delExcel(o).some(r => r.ojo !== undefined))); // antes de marcar nada
    const sinRevisados = (y, xs) => {
      const excel = delExcel(y), conMarcas = marcados.has(y);
      return xs.filter(x => {
        const ya = x.id && donde.get(x.id);
        if (!ya) return x.origen !== 'excel' || !excel.length || (x.fuera && !conMarcas);
        if (x.ojo && ya.r.ojo === undefined && ['monto', 'fecha', 'concepto'].every(k => ya.r[k] === x[k])) { for (const k of ['ojo', 'ojoDe', 'fuera']) if (x[k] !== undefined) ya.r[k] = x[k]; n.marcas++; }
        return ya.o === y;
      });
    };
    for (const [y, c] of hallados) {
      for (const m of c.mant) {
        const o = y.mant.find(o => o.id === m.id || plano(o.nombre) === plano(m.nombre));
        if (!o) { y.mant.push(m); continue; }
        ids[m.id] = o.id;
        if ((m.ultimaFecha || '') > (o.ultimaFecha || '')) Object.assign(o, { ultimaFecha: m.ultimaFecha, ultimoKm: m.ultimoKm });
      }
      for (const d of c.docs) {
        const o = y.docs.find(o => o.id === d.id || plano(o.nombre) === plano(d.nombre));
        if (!o) { y.docs.push(d); n.papeles++; } else if (d.vence && !o.noVence && d.vence > (o.vence || '')) { Object.assign(o, { vence: d.vence, falta: false, ...(d.numero || o.numero ? { numero: d.numero || '' } : {}) }); n.papeles++; }
        else if (d.numero && !o.numero && (o.vence || '') === (d.vence || '')) o.numero = d.numero;
      }
      sumar(y.lecturas, c.lecturas, l => l.fecha + l.km);
      sumar(y.pendientes, c.pendientes, p => plano(p.texto) + (p.fecha || ''));
      sumar(y.recibos, sinRevisados(y, c.recibos).map(arreglar), huellaRecibo, r => { n.recibos++; if (r.foto) fotos.add(r.foto); });
      rellenar(y, c, [...DE_CARRO, 'retirado', 'ojo']);
      if (c.ojo && y.ojo === undefined) { y.ojo = c.ojo; n.marcas++; }
    }
    for (const c of copia.carros || []) if (!ids[c.id]) { c.recibos.forEach(r => { arreglar(r); n.recibos++; if (r.foto) fotos.add(r.foto); }); D.carros.push(c); n.carros++; }
    D.contratos.forEach(k => k.carros = [...new Set(k.carros.map(idDe))]);
    unir('personas', (o, x) => plano(o.nombre) === plano(x.nombre) && o.rol === x.rol, x => { n.personas++; const cs = [...new Set(carrosDe(x).map(idDe))]; Object.assign(x, { carros: cs, carro: cs[0] || '' }); }, (o, x) => {
      const antes = carrosDe(o), cs = [...new Set([...antes, ...carrosDe(x).map(idDe)])];
      if (cs.length > antes.length) Object.assign(o, { carros: cs, carro: cs[0] });
      if ((x.licVence || '') > (o.licVence || '')) { for (const k of ['licVence', 'licDesde', 'licCat']) if (x[k]) o[k] = x[k]; }
      rellenar(o, x, ['id', 'rol', 'nombre', 'carro', 'carros']);
    });
    unir('recorridos', (o, x) => plano(o.nombre) === plano(x.nombre), x => { x.carro = idDe(x.carro); x.contrato = idDe(x.contrato); });
    unir('fuecs', (o, x) => o.hecho || x.hecho ? !!x.numero && o.numero === x.numero : o.carro === idDe(x.carro) && o.desde === x.desde && o.hasta === x.hasta && (o.contrato || '') === idDe(x.contrato),
      x => { n.fuecs++; x.carro = idDe(x.carro); x.contrato = idDe(x.contrato); for (const k of [x.archivo, x.firmado, x.hecho?.logo?.clave, x.hecho?.logoMin?.clave]) if (k) fotos.add(k); });
    unir('fuecsViejos', () => false);
    for (const [k, a] of Object.entries(copia.agenda || {})) {
      const [c, dia] = k.split('|'), destino = idDe(c) + '|' + dia;
      if (!D.agenda[destino]) { D.agenda[destino] = { ...a, ...(a.contrato && { contrato: idDe(a.contrato) }) }; n.dias++; }
    }
    return { n, fotos };
  }

  return { CONFIG, DE_CARRO, LISTAS, TIPOS, carrosDe, igual, clave, aplanar, armar, mezclar, diferencias, acusar, ponerAlDia, juntar };
})();
