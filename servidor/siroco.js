'use strict';
// Lee el "Listado de vehículos Afiliados - detallado conductores" que baja de SIROCO y lo pasa a la forma de Flota.
// Se lee en el aparato de quien lo elige. SIROCO lo llama Excel, pero es una tabla HTML en Windows-1252:
// una fila por carro y, debajo, una fila corta por cada conductor más.
(() => {
  const plano = s => nombrePlano(s).replace(/[^a-z0-9]+/g, ' ').trim();
  // Lo que en SIROCO se escribe por llenar la casilla no es un dato
  const RELLENO = /^(sin datos?\b.*|no tiene|ninguno|n\/?a|s{4,}|x{3,}|0+|[-+.*]+)$/i;
  const dato = s => { const t = String(s || '').replace(/[\s\u00a0«]+/g, ' ').trim(); return RELLENO.test(t) ? '' : t; };
  const fecha = s => { const f = /^\d{4}-\d\d-\d\d/.exec(dato(s))?.[0] || ''; return f > '1950' && !isNaN(aFecha(f)) ? f : ''; };
  const telefono = s => { const t = dato(s), n = t.replace(/\D/g, ''); return n.length < 7 || /^3?0+$|^(\d)\1+$/.test(n) ? '' : n.length === 10 || n.length === 7 ? n : t; };
  const correo = s => { const t = dato(s).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(t) && !/@(nada|l+)\.|^(nadam?|nadie_?|no_?tienen?|sin_?datos?|0+)@/.test(t) ? t : ''; };
  const TIPO = { microbus: 'Microbús', buseta: 'Buseta', bus: 'Bus', camioneta: 'Camioneta', automovil: 'Automóvil', van: 'Van' };
  // [papel en Flota, columna del número, columna del vencimiento]
  const PAPELES = [['SOAT', 'nro soat', 'vto soat'], ['Revisión técnico-mecánica', 'nro rev tecn', 'vto rev tecn'], ['Tarjeta de operación', 'nro tarj op', 'vto tarj op'],
    ['Revisión preventiva', 'nro rev prev', 'vto rev prev'], ['Póliza extracontractual', 0, 'vto polizas'], ['Póliza contractual', 1, 'vto polizas'], ['Licencia de tránsito', 'nro lic transit', '']];
  const CONDUCTOR = ['conductor', 'celular', 'telefonos', 'email', 'direccion', 'n licencia', 'expedicion', 'vencimiento', 'cat'];

  // El documento va primero para reconocer a la persona: el nombre a veces está escrito distinto
  function leerSiroco(html) {
    const mal = () => { throw new Error('Ese Excel no es el "Listado de vehículos" de SIROCO'); };
    const filas = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('tr')].map(f => [...f.children].map(x => x.textContent));
    const titulos = filas.findIndex(f => f.some(x => plano(x) === 'placa')), H = (filas[titulos] || []).map(plano), donde = H.indexOf('conductor');
    if (donde < 0 || !H.includes('vto soat') || !H.includes('propietario') || CONDUCTOR.some((k, i) => H[donde + i] !== k)) mal();
    // "Celular", "Documento"… salen dos veces: una del propietario y otra del locatario
    const col = (k, despuesDe) => H.indexOf(k, despuesDe ? H.indexOf(despuesDe) : 0), dudas = [], carros = new Map(), gente = new Map();
    let actual;

    const sumarConductor = f => {
      const [nombre, cel, tel, mail, dir, lic, desde, vence, cat] = f; if (!dato(nombre)) return;
      const documento = dato(lic), k = documento || plano(nombre), t = telefono(cel) || telefono(tel), nuevo = {
        nombre: dato(nombre), telefono: t, telefono2: telefono(tel) === t ? '' : telefono(tel), correo: correo(mail), direccion: dato(dir), documento, licDesde: fecha(desde), licVence: fecha(vence), licCat: dato(cat) };
      let p = gente.get(k);
      if (!p) gente.set(k, p = { id: uid(), rol: 'conductor', carro: '', carros: [], ...nuevo });
      else for (const x of Object.keys(nuevo)) if (!p[x] || (x === 'licVence' && nuevo[x] > p[x])) p[x] = nuevo[x];
      if (!p.carros.includes(actual.id)) p.carros.push(actual.id);
      p.carro = p.carros[0];
    };

    for (const f of filas.slice(titulos + 1)) {
      if (f.length < H.length - 10) { if (actual && f.length >= CONDUCTOR.length + 1) sumarConductor(f.slice(1)); continue; }
      const v = (k, d) => f[col(k, d)], P = 'propietario', L = 'locatario', placa_ = dato(v('placa')).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!placa_) continue;
      const polizas = dato(v('nros polizas extra contra')).split('-'), cap = +dato(v('capacidad')) || '', real = +dato(v('cap real')) || '', cc = +dato(v('cilindraje')) || 0;
      let c = carros.get(placa_);
      if (!c) {
        const clase = plano(v('clase')), diesel = /diesel/.test(plano(v('combustible')));
        c = nuevoCarro({
          placa: placa_.replace(/^([A-Z]{3})(\w+)$/, '$1 $2'), interno: dato(v('movil')), tipo: TIPO[clase] || 'Otro', puestos: cap, vinculacion: 'Afiliado', color: '', marca: dato(v('marca')), linea: dato(v('linea')), modelo: +dato(v('modelo')) || '',
          propietario: dato(v(P)), telPropietario: telefono(v('celular', P)) || telefono(v('telefonos', P)), conductor: '', telConductor: '', etiquetas: [], notas: '',
          combustible: diesel ? 'ACPM' : dato(v('combustible')), motor: dato(v('motor')), chasis: dato(v('chasis')), cilindraje: cc >= 100 ? String(cc) : '', carroceria: dato(v('carroceria')), puestosReales: real && real !== cap ? String(real) : '',
          ciudadPlaca: dato(v('ciud placa')), servicio: dato(v('servicio')), ciudadTrabajo: dato(v('ciud trabajo')), afiliadora: dato(v('empresa')), afiliacion: fecha(v('f aliliacion')) || fecha(v('f afiliacion')), matricula: fecha(v('f matricula')),
          docPropietario: dato(v('nro documento', P)), tel2Propietario: telefono(v('celular', P)) ? telefono(v('telefonos', P)) : '', correoPropietario: '', dirPropietario: '',
          locatario: dato(v(L)), docLocatario: dato(v('nro documento', L)), telLocatario: telefono(v('celular', L)) || telefono(v('telefonos', L)), tel2Locatario: telefono(v('celular', L)) ? telefono(v('telefonos', L)) : '', correoLocatario: correo(v('email', L)), dirLocatario: dato(v('direccion', L)),
        });
        for (const k of Object.keys(c)) if (c[k] === '' && !['color', 'conductor', 'telConductor', 'notas', 'puestos', 'modelo'].includes(k)) delete c[k];
        c.mant = MANT_BASE.map(([nombre, cadaKm, cadaMeses]) => ({ id: uid(), nombre, cadaKm, cadaMeses, ultimoKm: '', ultimaFecha: '' })); c.lecturas = [];
        if (cc && cc < 100) dudas.push(`${c.placa}: SIROCO dice cilindraje ${cc}. No se cargó`);
        carros.set(placa_, c);
      }
      actual = c;
      for (const [nombre, n, vto] of PAPELES) {
        let d = c.docs.find(x => plano(x.nombre) === plano(nombre));
        if (!d) c.docs.push(d = { id: uid(), nombre, vence: '', noVence: !vto, falta: false, nota: '', avisa: '' });
        const numero = dato(typeof n === 'number' ? polizas[n] : v(n)), vence = vto ? fecha(v(vto)) : '';
        // Un carro que sale dos veces: vale el papel que vence más tarde
        if (vence > d.vence || (vence === d.vence && !d.numero)) { d.vence = vence; if (numero) d.numero = numero; }
        else if (vence === d.vence && numero && numero !== d.numero) { d.nota = `SIROCO trae dos números: ${d.numero} y ${numero}`; dudas.push(`${c.placa}: ${nombre} sale con dos números, ${d.numero} y ${numero}`); }
      }
      if (f.length > donde) sumarConductor(f.slice(donde));
    }
    if (!carros.size) mal();

    // Dos personas distintas con el mismo nombre no se pueden confundir en una
    const nombres = new Map(), personas = [...gente.values()];
    for (const p of personas) {
      const k = plano(p.nombre), otra = nombres.get(k);
      if (otra) { dudas.push(`${p.nombre} sale con dos documentos`); p.nombre += ` (${p.documento.slice(-3) || '2'})`; } else nombres.set(k, p);
      if (!p.licVence) dudas.push(`${p.nombre}: sin fecha de vencimiento de la licencia`);
    }
    // Un solo conductor: ese es el activo. Con varios lo elige la familia
    for (const c of carros.values()) {
      const suyos = personas.filter(p => p.carros.includes(c.id));
      if (suyos.length === 1) Object.assign(c, { conductor: suyos[0].nombre, telConductor: suyos[0].telefono });
      if (!suyos.length) dudas.push(`${c.placa}: no trae conductor`);
      c.docs.filter(d => !d.noVence && !d.vence).forEach(d => dudas.push(`${c.placa}: ${d.nombre} sin fecha`));
    }
    return { datos: { carros: [...carros.values()], personas }, dudas };
  }

  // El archivo como venga: texto de Flota (.json) o la tabla de SIROCO
  window.leerArchivo = async f => {
    const b = new Uint8Array(await f.arrayBuffer());
    if (b[0] === 0x50 && b[1] === 0x4b || b[0] === 0xd0 && b[1] === 0xcf) throw new Error('Ese Excel no es el que baja de SIROCO. Mándelo sin abrirlo ni guardarlo en Excel');
    const utf = new TextDecoder().decode(b), inicio = utf.slice(0, 3000).trimStart();
    if (inicio.startsWith('<') || /<t(able|r)\b/i.test(inicio)) return leerSiroco(/charset=["']?utf-8/i.test(inicio) ? utf : new TextDecoder('windows-1252').decode(b));
    let copia; try { copia = JSON.parse(utf); } catch { throw new Error('Ese archivo no es de Flota ni de SIROCO'); }
    // 'flota-2' trae gastos que no se suman: una Flota de antes los sumaría, y por eso no lo acepta
    if (!['flota', 'flota-2'].includes(copia.app) || !Array.isArray(copia.datos?.carros)) throw new Error('Ese archivo no es una copia de Flota');
    return { datos: copia.datos, fotos: copia.fotos || {}, dudas: Array.isArray(copia.dudas) ? copia.dudas.map(String) : [] };
  };
})();
