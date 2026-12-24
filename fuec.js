'use strict';
// Registro de los FUEC (extractos del contrato): los que se expiden en Flota (expedir.js) y los que se hicieron en SIROCO.
// Aquí se guardan y se avisa cuándo toca sacar otro. Los expedidos en Flota traen `hecho`: lo que quedó impreso, que ya no cambia.
// Un FUEC deja de servir al vencerse, al terminar el contrato o al cambiar de carro (Resolución 6652 de 2019, art. 15).

const AVISO_FUEC = 3; // Lo normal: días antes de vencerse
const fuec = id => D.fuecs.find(f => f.id === id);
const contratoFuec = f => contrato(f.contrato)?.id || ''; // Si borraron el contrato, queda como suelto
// Hasta cuándo sirve de verdad: nunca más que el contrato
const finFuec = f => { const k = contrato(f.contrato); return k?.hasta && k.hasta < f.hasta ? k.hasta : f.hasta; };
const porFecha = (a, b) => b.hasta.localeCompare(a.hasta) || b.id.localeCompare(a.id);

// Un FUEC anulado queda en la lista, pero no cuenta para nada
const fuecsVivos = () => D.fuecs.filter(f => !f.anulado);

// Los de la primera versión (22 dic) se guardan aparte: no cuentan como vigentes, pero sus números no se repiten
const normalizarSinFuec = normalizar;
normalizar = () => {
  normalizarSinFuec();
  D.fuecs ??= [];
  const viejos = D.fuecs.filter(f => f.consecutivo);
  if (viejos.length) { D.fuecsViejos = [...(D.fuecsViejos || []), ...viejos]; D.fuecs = D.fuecs.filter(f => !f.consecutivo); }
  for (const p of D.personas) {
    if (p.licencia && !p.documento) p.documento = p.licencia;
    if (p.licenciaVence && !p.licVence) p.licVence = p.licenciaVence;
    delete p.licencia; delete p.licenciaVence;
  }
};

// ---------- Estado de cada carro en cada contrato ----------
// Trabaja en un contrato si está en su lista, si tiene un FUEC vigente de él, o si el calendario lo tiene ocupado ahí hoy o en los próximos 2 días (un relevo)
function contratosFuec(c) {
  const ks = new Set(contratosDe(c));
  for (let i = 0; i < 3; i++) {
    const a = D.agenda[c.id + '|' + sumarDias(hoy(), i)], k = a?.estado === 'ocupado' && contrato(a.contrato);
    if (k && enCurso(k)) ks.add(k);
  }
  for (const f of fuecsVivos()) { const k = f.carro === c.id && finFuec(f) >= hoy() && contrato(f.contrato); if (k && enCurso(k)) ks.add(k); }
  return [...ks];
}

function estadoUnidad(c, k) {
  // Un FUEC guardado sin contrato vale para cualquiera: no se da una falsa alarma por un dato que falta
  const fs = fuecsVivos().filter(f => f.carro === c.id && (!contratoFuec(f) || k && f.contrato === k.id)).sort((a, b) => a.desde.localeCompare(b.desde));
  const u = { c, k, f: fs.slice().sort(porFecha)[0], avisar: false };
  if (!u.f) return { ...u, orden: 2, e: 'sin', t: 'No tiene ninguno guardado', avisar: !!k && fuecsVivos().some(f => f.contrato === k.id) };
  // Los que siguen uno detrás de otro cuentan como uno solo
  let fin = sumarDias(hoy(), -1);
  for (const f of fs) if (f.desde <= sumarDias(fin, 1) && finFuec(f) > fin) fin = finFuec(f);
  const n = diasHasta(fin), acaba = k?.hasta && fin >= k.hasta;
  if (n < 0) {
    const futuro = fs.find(f => f.desde > hoy()), ido = fs.filter(f => finFuec(f) < hoy()).map(finFuec).sort().at(-1);
    if (futuro && !ido) return { ...u, orden: 3, e: 'info', t: `Empieza el ${fmtFecha(futuro.desde)}` };
    if (u.f.cerrado) return { ...u, orden: 5, e: 'sin', t: `Se venció el ${fmtFecha(ido)}. No necesita otro` };
    return { ...u, orden: 0, e: 'mal', t: `Vencido hace ${plural(-diasHasta(ido), 'día')}${futuro ? `. El otro empieza el ${fmtFecha(futuro.desde)}` : ''}`, avisar: true };
  }
  const t = n ? `Vence en ${plural(n, 'día')} (${fmtFecha(fin)})` : 'Vence hoy';
  if (!acaba && !u.f.cerrado && n <= diasAviso(u.f, AVISO_FUEC)) return { ...u, orden: 1, e: n ? 'pronto' : 'mal', t, avisar: true };
  return { ...u, orden: 4, e: 'ok', t: `Al día · vence el ${fmtFecha(fin)}${acaba ? ', con el contrato' : ''}` };
}

const unidades = c => { const ks = contratosFuec(c); return ks.length ? ks.map(k => estadoUnidad(c, k)) : [estadoUnidad(c, null)]; };
const ordenar = us => us.sort((a, b) => a.orden - b.orden || (a.f?.hasta || '').localeCompare(b.f?.hasta || '') || a.c.placa.localeCompare(b.c.placa));

function estadoFuec(f) {
  const k = contrato(f.contrato), fin = finFuec(f);
  if (f.anulado) return { k: 'sin', t: 'Anulado' };
  if (k?.terminado) return { k: 'sin', t: 'Ya no sirve: el contrato terminó' };
  if (fin < hoy()) return { k: 'sin', t: `Se venció el ${fmtFecha(fin)}` };
  if (f.desde > hoy()) return { k: 'info', t: `Empieza el ${fmtFecha(f.desde)}` };
  const n = diasHasta(fin);
  return { k: n > diasAviso(f, AVISO_FUEC) ? 'ok' : n ? 'pronto' : 'mal', t: n ? `Sirve hasta el ${fmtFecha(fin)}` : 'Vence hoy' };
}

// ---------- Pantallas ----------
function filaUnidad(u) {
  const { c, k, f } = u, texto = `${placa(c.placa)}<div class="texto"><b>${esc(k?.nombre || contrato(f?.contrato)?.nombre || 'Sin contrato')}</b><span class="badge ${u.e}">${u.t}</span></div>`;
  return `<div class="fila ${u.e}">${f ? `<a class="abre" href="#/fuec/${f.id}">${texto}</a>` : texto}
    ${u.orden < 3 ? `<button class="btn ${u.orden < 2 ? '' : 'sec '}chico" data-acc="nuevoFuec" data-carro="${c.id}" data-contrato="${k?.id || contratoFuec(f || {})}">${f ? 'Sacar otro' : 'Sacar'}</button>` : ''}</div>`;
}

function vFuecs(sub) {
  if (sub === 'nuevo') return vNuevoFuec();
  if (!activos().length) return vacio();
  const us = ordenar(activos().flatMap(unidades)), sueltos = us.filter(u => !u.k && !u.f), ver = us.filter(u => u.k || u.f);
  const grupos = [['mal', 'Toca sacar otro', u => u.orden < 2], ['', 'Sin FUEC guardado', u => u.orden === 2], ['', 'Al día', u => u.orden > 2]];
  return `<h1 class="sobra">FUEC</h1>
  ${faltaDeEmpresa()}
  <div class="botonera tope"><button class="btn grande" data-acc="nuevoFuec">${icono('mas')} Sacar un FUEC</button>
    <button class="btn sec" data-acc="guardarFuec">${icono('camara')} Guardar uno de SIROCO</button></div>
  ${grupos.map(([clase, t, es]) => { const l = ver.filter(es); return l.length ? `<h2 class="grupo ${clase}">${t} <small>${l.length}</small></h2><div class="filas">${l.map(filaUnidad).join('')}</div>` : ''; }).join('')}
  ${sueltos.length ? `<details class="hechos"><summary>Carros sin contrato ni FUEC (${sueltos.length})</summary><div class="filas">${sueltos.map(filaUnidad).join('')}</div></details>` : ''}
  ${D.fuecs.length ? `<details class="hechos"><summary>Historial (${D.fuecs.length})</summary><div class="filas">${listaFuecs(D.fuecs)}</div>
    <div class="botonera"><button class="btn sec" data-acc="csvFuecs">Descargar la lista para Excel</button></div></details>` : ''}
  ${D.fuecsViejos?.some(f => !f.ejemplo) ? `<details class="hechos"><summary>Pruebas del 22 de diciembre</summary><p class="ayuda">No cuentan: son de cuando se estaba probando.</p><div class="filas">${D.fuecsViejos.filter(f => !f.ejemplo).map(f =>
    `<div class="fila sin">${placa(f.placa)}<div class="texto"><b>${esc(f.nombreContrato)}</b><small>${esc(f.numero)}</small><small>Del ${fmtFecha(f.desde)} al ${fmtFecha(f.hasta)}</small></div></div>`).join('')}</div></details>` : ''}
  ${puede('configurar') ? '<div class="botonera"><button class="btn sec" data-acc="fuecEmpresa">Datos de la empresa para el FUEC</button></div>' : ''}`;
}

const listaFuecs = fs => fs.slice().sort(porFecha).map(f => {
  const s = estadoFuec(f), c = carro(f.carro);
  return `<a class="fila ${s.k} enlace" href="#/fuec/${f.id}">${placa(c?.placa || '?')}<div class="texto"><b>${esc(contrato(f.contrato)?.nombre || 'Sin contrato')}</b><span class="badge ${s.k}">${s.t}</span></div>${icono('atras')}</a>`;
}).join('');

// Dentro de los papeles del carro
function fuecDelCarro(c) {
  const fs = D.fuecs.filter(f => f.carro === c.id), us = c.retirado ? [] : unidades(c).filter(u => u.k || u.f);
  return `<h2 class="grupo">FUEC</h2>
  ${us.length ? `<div class="filas en-carro">${ordenar(us).map(filaUnidad).join('')}</div>` : '<p class="nada">No tiene ninguno guardado.</p>'}
  ${fs.length ? `<details class="hechos"><summary>Historial (${fs.length})</summary><div class="filas en-carro">${listaFuecs(fs)}</div></details>` : ''}
  ${c.retirado || grupo() === 'trabajador' ? '' : `<div class="botonera"><button class="btn" data-acc="nuevoFuec" data-carro="${c.id}">${icono('mas')} Sacar FUEC</button>
    <button class="btn sec" data-acc="guardarFuec" data-carro="${c.id}">Guardar uno de SIROCO</button></div>`}`;
}

function vFuec(id) {
  const f = fuec(id);
  if (!f) return '<p class="nada">Ese FUEC no existe.</p>';
  if (f.hecho && grupo() !== 'trabajador') return vFuecHecho(f);
  const c = carro(f.carro), k = contrato(f.contrato), s = estadoFuec(f), pdf = f.tipo === 'pdf', edita = grupo() !== 'trabajador';
  const dato = (t, v) => v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '';
  const u = c && !c.retirado && unidades(c).find(u => u.f === f && u.avisar);
  const suyos = c && edita ? conductoresDe(c) : [], otro = f.conductor && suyos.length && s.k !== 'sin' && !suyos.some(x => nombrePlano(f.conductor).includes(nombrePlano(x.nombre)));
  if (f.archivo) despues.push(async () => {
    const b = await Fotos.leer(f.firmado || f.archivo).catch(() => null), a = $('#abrir-fuec');
    if (!b) return $('#archivo-fuec')?.replaceChildren(Object.assign(document.createElement('p'), { className: 'cartel', textContent: 'El archivo no está en este aparato: quedó en el que se usó para guardarlo.' }));
    if (a) a.href = URL.createObjectURL(b);
  });
  return `<a class="volver" href="${edita ? '#/fuecs' : '#/inicio'}">${icono('atras')} ${edita ? 'Todos los FUEC' : 'Inicio'}</a>
  <div class="cabecera-carro">${placa(c?.placa || '?', true)}<div><h1>${esc(k?.nombre || 'FUEC')}</h1><p><span class="badge ${s.k}">${s.t}</span></p></div></div>
  ${u && edita ? `<div class="cartel ojo"><p>Toca sacar otro.</p><div class="botonera sin-margen"><button class="btn" data-acc="nuevoFuec" data-carro="${c.id}" data-contrato="${k?.id || ''}">Sacar otro</button>
    <button class="btn sec" data-acc="guardarFuec" data-carro="${c.id}" data-contrato="${k?.id || ''}">Ya lo saqué en SIROCO</button>
    <button class="btn sec" data-acc="cerrarFuec" data-id="${f.id}">Ya no necesita otro</button></div></div>` : ''}
  ${otro ? `<p class="cartel ojo">Este FUEC dice ${esc(f.conductor)}, que en Flota no está entre los conductores de este carro (${esc(suyos.map(x => x.nombre).join(', '))}). Revise cuál es el correcto.</p>` : ''}
  <div id="archivo-fuec">${f.archivo ? `${pdf ? '' : `<div class="visor"><img class="foto-grande" data-foto="${f.archivo}" data-acc="zoom" alt="Foto del FUEC. Toque para acercar"></div><p class="ayuda centro">Toque la foto para acercarla.</p>`}
    <div class="botones-grandes"><a class="btn grande" id="abrir-fuec" target="_blank">${pdf ? 'Abrir el PDF' : 'Abrir la foto'}</a>
    <button class="btn grande sec" data-acc="mandarFuec" data-id="${f.id}">Mandar</button></div>` : '<p class="cartel">Este FUEC no tiene foto ni PDF.</p>'}</div>
  <dl class="datos">${dato('Desde', fmtFecha(f.desde))}${dato('Hasta', fmtFecha(f.hasta))}${dato('Número', f.numero)}${dato('Conductor', f.conductor)}${dato('Nota', f.nota)}</dl>
  ${edita ? `<div class="botonera"><button class="btn sec" data-acc="editarFuec" data-id="${f.id}">${f.archivo ? 'Editar' : 'Editar o añadir el archivo'}</button>
    ${f.cerrado ? `<button class="btn sec" data-acc="cerrarFuec" data-id="${f.id}">Volver a avisar</button>` : ''}
    <button class="btn peligro-sec" data-acc="borrarFuec" data-id="${f.id}">Borrar</button></div>` : ''}`;
}

// ---------- Guardar ----------
function dlgFuec(f, pre = {}) {
  const nuevo = !f, c0 = carro(pre.carro), ks = c0 ? contratosFuec(c0) : [];
  f ??= { carro: c0?.id || '', contrato: contrato(pre.contrato)?.id || (ks.length === 1 ? ks[0].id : ''), desde: hoy(), hasta: '', numero: '', conductor: c0?.conductor || '', nota: '', archivo: '', avisa: D.avisosPapel.FUEC ?? '' };
  const cs = D.carros.filter(c => !c.retirado || c.id === f.carro).sort((a, b) => a.placa.localeCompare(b.placa));
  const d = dialogo(nuevo ? 'Guardar un FUEC de SIROCO' : 'Editar FUEC', `
    <label class="subir-foto">${icono('camara')}<span class="nombre-archivo">${f.archivo ? 'Ya tiene archivo. Toque para cambiarlo' : 'Tomar foto o elegir el PDF'}</span><input type="file" name="archivo" accept="image/*,application/pdf"></label>
    ${campo('Carro', opciones('carro', [['', 'Elija el carro'], ...cs.map(c => [c.id, `${c.placa} · ${c.tipo}`])], f.carro))}
    <div class="dos">${campo('Sirve desde', `<input type="date" name="desde" value="${f.desde}" required>`)}
      ${campo('Hasta', `<input type="date" name="hasta" value="${f.hasta}" required>`)}</div>
    <div class="chips sugeridos"><button type="button" class="chip" data-h="dia">Solo ese día</button><button type="button" class="chip" data-h="mes">Un mes</button><button type="button" class="chip" data-h="contrato">Hasta el fin del contrato</button></div>
    ${campo('Contrato', opciones('contrato', [['', 'No sé o no está en Flota'], ...D.contratos.filter(k => vigente(k) || k.id === f.contrato).map(k => [k.id, k.nombre])], contratoFuec(f)))}
    <details class="hechos"${nuevo ? '' : ' open'}><summary>Más datos (opcional)</summary>
      ${campo('Número del FUEC', entrada('numero', f.numero, 'inputmode="numeric"'), 'Los 21 números. Así Flota sigue la misma cuenta y no repite ninguno.')}
      ${campo('Conductor', entrada('conductor', f.conductor))}${sugerirConductor(carro(f.carro))}
      ${campoAviso(f, `Lo normal (${AVISO_FUEC} días antes)`, 'Desde ese día sale en Avisos, y el celular avisa al abrir la app.')}
      ${casilla('todos', false, 'Usar este mismo aviso para todos los FUEC')}
      ${campo('Nota', entrada('nota', f.nota))}</details>`,
    async v => {
      const c = carro(v.carro), k = contrato(v.contrato), numero = v.numero.trim(), a = v.archivo;
      if (!c) return avisar('Elija el carro'), false;
      if (v.hasta < v.desde) return avisar('"Hasta" tiene que ser después de "Desde"'), false;
      if (numero && D.fuecs.some(x => x !== f && NumeroFuec.digitos(x.numero) === NumeroFuec.digitos(numero))) return avisar('Ese número ya está guardado'), false;
      if (k?.hasta && v.hasta > k.hasta && !await confirmar(`En Flota ese contrato termina el ${fmtFecha(k.hasta)}, antes que este FUEC. ¿Guardarlo así? Se contará hasta que termine el contrato.`, 'Sí, guardar')) return false;
      if (a?.size) {
        const pdf = a.type === 'application/pdf' || /\.pdf$/i.test(a.name), clave = uid();
        try { await Fotos.poner(clave, pdf ? new Blob([a], { type: 'application/pdf' }) : await comprimir(a, 2400)); }
        catch { return avisar('No se pudo guardar ese archivo. Pruebe con otra foto o con el PDF'), false; }
        if (f.archivo) await Fotos.quitar(f.archivo);
        Object.assign(f, { archivo: clave, tipo: pdf ? 'pdf' : 'foto' });
      }
      Object.assign(f, { carro: c.id, contrato: k?.id || '', desde: v.desde, hasta: v.hasta, numero, conductor: v.conductor.trim(), nota: v.nota.trim(), avisa: v.avisa });
      if (v.todos) { D.avisosPapel.FUEC = v.avisa; D.fuecs.forEach(x => { x.avisa = v.avisa; }); }
      if (nuevo) { f = { id: uid(), creado: hoy(), ...f }; D.fuecs.push(f); }
      guardarYMostrar('FUEC guardado');
    });
  const q = n => $(`[name=${n}]`, d);
  q('archivo').onchange = e => { if (e.target.files[0]) $('.nombre-archivo', d).textContent = '✓ ' + e.target.files[0].name; };
  q('carro').onchange = () => {
    const c = carro(q('carro').value), ks = c ? contratosFuec(c) : [];
    q('contrato').value = ks.length === 1 ? ks[0].id : ''; q('conductor').value = c?.conductor || ''; $('.conductores', d).innerHTML = botonesConductor(c);
  };
  d.querySelectorAll('[data-h]').forEach(b => b.onclick = () => {
    const desde = q('desde').value || hoy(), fin = contrato(q('contrato').value)?.hasta;
    if (b.dataset.h === 'contrato' && !fin) return avisar('Ese contrato no tiene fecha de fin en Flota');
    q('hasta').value = { dia: desde, mes: sumarDias(sumarMeses(desde, 1), -1), contrato: fin }[b.dataset.h];
  });
}

// ---------- Avisos ----------
const avisosSinFuec = avisosExtra;
avisosExtra = () => [...avisosSinFuec(), ...activos().flatMap(unidades).filter(u => u.avisar).map(u => ({
  nivel: u.f ? u.e : 'pronto', c: u.c, titulo: u.k ? `FUEC de ${u.k.nombre}` : 'FUEC', texto: `${u.t}. Toca sacar${u.f ? ' otro' : 'lo'}`, ir: u.f ? `#/fuec/${u.f.id}` : '#/fuecs',
}))];

// ---------- Botones ----------
Object.assign(ACC, {
  guardarFuec: ({ carro, contrato }) => dlgFuec(null, { carro, contrato }),
  editarFuec: ({ id }) => dlgFuec(fuec(id)),
  cerrarFuec: ({ id }) => { const f = fuec(id); f.cerrado = !f.cerrado; guardarYMostrar(f.cerrado ? 'No se avisa más por este' : 'Se vuelve a avisar'); },
  borrarFuec: async ({ id }) => {
    const f = fuec(id);
    if (f.hecho || !await confirmar('¿Borrar este FUEC y su archivo?')) return;
    if (f.archivo) await Fotos.quitar(f.archivo);
    D.fuecs = D.fuecs.filter(x => x !== f); location.hash = '#/fuecs'; guardarYMostrar('Borrado');
  },
  mandarFuec: async ({ id }) => {
    const f = fuec(id), b = await archivoFuec(f).catch(() => null);
    if (!b) return avisar('No se pudo abrir el archivo. Revise la señal');
    const a = new File([b], `FUEC-${(carro(f.carro)?.placa || '').replace(/\W/g, '')}-${f.hasta}.${b.type === 'application/pdf' ? 'pdf' : 'jpg'}`, { type: b.type });
    if (navigator.canShare?.({ files: [a] })) {
      try { return await navigator.share({ files: [a] }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    descargar(a, a.name, a.type); avisar('✓ Descargado');
  },
});

// ---------- Datos de ejemplo (inventados) ----------
const ejemploSinFuec = ACC.ejemplo;
ACC.ejemplo = async (...a) => {
  const p = ejemploSinFuec(...a), ks = D.contratos.slice(-4);
  const l = Object.assign(document.createElement('canvas'), { width: 600, height: 780 }), x = l.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 780); x.fillStyle = '#222'; x.textAlign = 'center';
  [['bold 44px sans-serif', 'FUEC DE EJEMPLO', 330], ['28px sans-serif', '(inventado, no sirve)', 390]].forEach(([f, t, y]) => { x.font = f; x.fillText(t, 300, y); });
  const foto = await new Promise(ok => l.toBlob(ok, 'image/jpeg', .8));
  for (const [k, c, desde, hasta] of [[ks[0], 0, -33, -3], [ks[0], 1, -28, 2], [ks[1], 0, -10, 20], [ks[3], 0, -1, 3]]) {
    const archivo = uid(); await Fotos.poner(archivo, foto);
    D.fuecs.push({ id: uid(), creado: hoy(), carro: k.carros[c], contrato: k.id, desde: sumarDias(hoy(), desde), hasta: sumarDias(hoy(), hasta), numero: '', conductor: '', nota: 'Ejemplo', archivo, tipo: 'foto', avisa: '' });
  }
  guardar(); render(); await p;
};
