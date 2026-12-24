'use strict';
// Flota con cuentas: todos ven los mismos datos. Este archivo solo lo entrega el servidor (servidor/flota.mjs);
// la app publicada sin servidor no lo carga y sigue guardando en cada aparato.
// La app trabaja igual que siempre con D; aquí se manda lo que cambió y se trae lo de los demás.
(() => {
  const { aplanar, armar, diferencias, acusar, ponerAlDia, juntar, clave, igual } = Comun;
  let cuenta = null, base = new Map(), cursor = {}, pantalla = () => '<p class="nada">Abriendo Flota…</p>', falta = false, sueltas = new Set();
  const devolver = new Set();

  // ---------- Lo guardado en este aparato (para abrir rápido y sin señal) ----------
  let abierta;
  const idb = () => abierta ??= new Promise((ok, mal) => {
    const r = indexedDB.open('flota-nube', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('estado'); r.result.createObjectStore('fotos'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
  const pedir = async (almacen, modo, fn) => { const s = (await idb()).transaction(almacen, modo).objectStore(almacen);
    return new Promise((ok, mal) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }); };
  const persistir = () => cuenta && pedir('estado', 'readwrite', s => s.put({ cuenta, base: [...base.values()], cursor, datos: JSON.parse(JSON.stringify(D)) }, 'todo')).catch(() => { });
  async function olvidar() {
    cuenta = null; base = new Map(); cursor = {}; devolver.clear(); sueltas = new Set(); D = nuevoEstado(); fotosVistas.clear();
    localStorage.removeItem('flota-perfil'); localStorage.removeItem('flota-notificado');
    await pedir('estado', 'readwrite', s => s.clear()).catch(() => { });
    await pedir('fotos', 'readwrite', s => s.clear()).catch(() => { });
  }

  // ---------- Hablar con el servidor ----------
  const detalleDe = e => `${e?.name || 'Error'}: ${e?.message || e}`.slice(0, 160);
  // Un error de la app, no de la señal ni del servidor: se dice distinto y con el detalle, para poder mandar una foto
  const raro = e => e.codigo || e.sinSenal || e.raro ? e : Object.assign(new Error('Algo falló en este navegador. Mande una foto de esto: ' + detalleDe(e)), { raro: true });
  async function api(metodo, ruta, datos) {
    const crudo = datos instanceof Blob;
    let r, como;
    // Aparte: lo que falle aquí es del navegador, no de la señal
    try {
      como = { method: metodo, credentials: 'same-origin', signal: AbortSignal.timeout(crudo ? 180_000 : 45_000),
        headers: { 'X-Flota': '1', ...(datos && !crudo && { 'Content-Type': 'application/json' }) }, body: datos && (crudo ? datos : JSON.stringify(datos)) };
    } catch (e) { throw raro(e); }
    try { r = await fetch('/api/' + ruta, como); }
    catch (e) { throw Object.assign(new Error('No hay señal. Pruebe otra vez cuando tenga internet'), { sinSenal: true, detalle: detalleDe(e) }); }
    const d = await r.json().catch(() => null);
    if (r.ok && d) return d;
    // Un 502 o una página que no es de Flota también es "no se pudo llegar"
    throw Object.assign(new Error(d?.error || 'Flota no contesta en este momento'), { codigo: r.status, sinSenal: !d || r.status >= 502, ...d });
  }

  // ---------- Entrar, crear cuenta y clave nueva ----------
  const verClave = (nombre, texto, tipo, ayuda = '') => campo(texto, `<span class="con-ver"><input name="${nombre}" type="password" autocomplete="${tipo}" required minlength="${tipo === 'new-password' ? 8 : 1}" maxlength="200" autocapitalize="none" spellcheck="false">
    <button type="button" class="btn sec" data-ver aria-label="Ver la clave">Ver</button></span>`, ayuda);
  const campoCelular = () => campo('Número de celular', entrada('celular', '', 'type="tel" inputmode="tel" autocomplete="username" required maxlength="20"'));
  const forma = (titulo, texto, campos, boton, debajo = '') => `<div class="entrar"><h1>${titulo}</h1>${texto ? `<p>${texto}</p>` : ''}
    <form data-nube>${campos}<p class="cartel ojo error" role="alert"></p><button class="btn grande">${boton}</button></form>${debajo}</div>`;
  const AYUDA_CLAVE = 'Mínimo 8 letras o números. Sirven dos o tres palabras juntas que recuerde.';

  function pedirEntrar(aviso = '') {
    ponerPantalla(() => forma('Entrar a Flota', esc(aviso), campoCelular() + verClave('clave', 'Clave', 'current-password'), 'Entrar',
      '<p class="ayuda centro">¿Olvidó la clave? Pídale a alguien de la familia un link para poner una nueva.</p>'), async v => entrar(await api('POST', 'entrar', v)));
  }
  let alEnviar = null;
  function ponerPantalla(html, enviar) { pantalla = html; alEnviar = enviar; document.querySelectorAll('dialog[open]').forEach(d => d.close()); render(); }

  async function abrirLink(tipo, token) {
    ponerPantalla(() => '<p class="nada">Abriendo el link…</p>');
    let e;
    try { e = await api('POST', 'enlace', { token }); }
    catch (err) {
      err = raro(err);
      if (err.sinSenal || err.raro) return ponerPantalla(() => `<div class="entrar"><h1>${err.raro ? 'No se pudo abrir el link' : 'No hay señal'}</h1><p>${esc(err.message)}</p>
        ${err.detalle ? `<p class="ayuda">${esc(err.detalle)}</p>` : ''}<button class="btn grande" data-otra>Probar otra vez</button></div>`);
      history.replaceState(null, '', '#/calendario'); return pedirEntrar(err.message);
    }
    if (e.tipo === 'clave') return ponerPantalla(() => forma(`Hola, ${esc(e.nombre.split(' ')[0])}`, `Ponga una clave nueva para entrar con el celular ${esc(e.celular)}.`,
      `<input type="hidden" autocomplete="username" value="${esc(e.celular)}">` + verClave('clave', 'Clave nueva', 'new-password', AYUDA_CLAVE), 'Guardar y entrar'),
      async v => entrar(await api('POST', 'nueva-clave', { token, clave: v.clave })));
    const texto = { familia: 'Con esta cuenta va a ver todo lo de la empresa.', conductor: 'Con esta cuenta va a ver su carro, sus papeles y sus recibos.', 'dueño': 'Esta es la cuenta que administra Flota: decide quién puede entrar.' }[e.tipo];
    ponerPantalla(() => forma('Crear su cuenta', texto, campo('Su nombre', entrada('nombre', '', 'autocomplete="name" required minlength="2" maxlength="60"')) + campoCelular() + verClave('clave', 'Invente una clave', 'new-password', AYUDA_CLAVE),
      'Crear cuenta y entrar', '<button class="btn sec" data-ya>Ya tengo cuenta</button>'), async v => entrar(await api('POST', 'registro', { token, ...v })));
  }

  async function entrar({ cuenta: c }) {
    const guardado = await pedir('estado', 'readonly', s => s.get('todo')).catch(() => null);
    if (guardado && guardado.cuenta.id !== c.id) await olvidar(); // otra persona usó este aparato: no se mezcla nada
    else if (guardado) usarGuardado(guardado);
    cuenta = c; alEnviar = null;
    if (/^#\/(unirse|clave)\//.test(location.hash)) history.replaceState(null, '', '#/');
    ponerPerfil(); falta = !cursor.epoca;
    if (falta) { pantalla = () => '<p class="nada">Trayendo los datos…</p>'; render(); } else { pantalla = null; render(); } // ya tenía todo guardado: se muestra de una vez
    await sincronizar();
    navigator.storage?.persist?.().catch(() => { });
  }
  function usarGuardado(g) {
    cuenta = g.cuenta; base = new Map(g.base.map(f => [clave(f.t, f.id), f])); cursor = g.cursor;
    D = Object.assign(nuevoEstado(), g.datos); D.letra = letra(); ponerPerfil();
  }
  const letra = () => localStorage.getItem('flota-letra') || 'normal';
  // La familia ve todo; el conductor queda como la persona que el servidor le asignó
  function ponerPerfil() { cuenta.rol === 'conductor' ? localStorage.setItem('flota-perfil', cuenta.persona) : localStorage.removeItem('flota-perfil'); }
  const conductor = () => cuenta?.rol === 'conductor';

  document.addEventListener('submit', async e => {
    const f = e.target.closest('form[data-nube]');
    if (!f) return;
    e.preventDefault();
    const b = $('button.grande', f), er = $('.error', f);
    if (b.disabled) return;
    b.disabled = true; er.textContent = '';
    try { await alEnviar?.(Object.fromEntries(new FormData(f))); }
    catch (err) { er.textContent = raro(err).message; er.scrollIntoView({ block: 'nearest' }); }
    b.disabled = false;
  });
  document.addEventListener('click', e => {
    const v = e.target.closest('[data-ver]');
    if (v) { const i = v.previousElementSibling, ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; v.textContent = ver ? 'Ocultar' : 'Ver'; }
    if (e.target.closest('[data-ya]')) { history.replaceState(null, '', '#/'); pedirEntrar(); }
    if (e.target.closest('[data-otra]')) arrancar();
  });

  // ---------- Mandar y traer ----------
  // Con una ventana abierta o escribiendo no se cambia nada debajo: se espera y se junta después
  const ocupado = () => !!$('dialog[open], .barra-casilla') || /\/editar$/.test(location.hash) || (document.activeElement?.matches?.('#main input:not([type=search]), #main textarea, #main select') && !pantalla);
  let andando = null, otra = false, reloj = 0, espera = 0;
  const programar = (ms = 60) => { clearTimeout(reloj); reloj = setTimeout(sincronizar, ms); };
  // Del conductor solo se manda lo que él anota: lo demás (listas, mantenimientos) lo pone el servidor
  const pendientes = () => { const local = aplanar(D); return diferencias(base, local).filter(o => (!conductor() || ['recibos', 'lecturas'].includes(o.t)) && !devolver.has(clave(o.t, o.id)) && !(o.x && sueltas.has(clave(o.t, o.id)))); };

  function sincronizar() {
    if (andando) { otra = true; return andando; }
    return andando = (async () => {
      try {
        do {
          otra = false;
          if (!cuenta) return;
          const todas = pendientes(), lote = []; let peso = 0;
          for (const o of todas) { peso += JSON.stringify(o).length; if (lote.length && (peso > 1_500_000 || lote.length >= 500)) break; lote.push(o); }
          const de = cuenta.id, r = await api('POST', 'cambios', { ...cursor, ops: lote });
          if (cuenta?.id !== de) return;
          const malas = new Set(r.rechazos.map(x => clave(x.t, x.id)));
          if (r.gerente) { const antes = JSON.stringify(gerenteFlota); gerenteFlota = r.gerente; if (antes !== JSON.stringify(gerenteFlota) && !ocupado() && !pantalla && /#\/fuec\//.test(location.hash)) setTimeout(render); }
          acusar(base, lote.filter(o => !malas.has(clave(o.t, o.id))));
          malas.forEach(k => devolver.add(k));
          if (r.rechazos.length) avisar(r.rechazos.length === 1 ? 'No se guardó: ' + r.rechazos[0].motivo : `${r.rechazos.length} cambios no se guardaron: ${r.rechazos[0].motivo}`);
          else if (r.choques) avisar('Otra persona cambió lo mismo al tiempo. Quedó lo suyo');
          if (!ocupado()) aplicar(r); else if (r.completo || r.cosas?.length || malas.size) espera = 1;
          persistir();
          if (todas.length > lote.length) otra = true; else if (lote.length && $('#quien-entra')) cargarCuentas();
        } while (otra);
        await subirFotos();
        estado('');
      } catch (e) { fallo(e); }
      finally { andando = null; }
    })();
  }

  function aplicar(r) {
    espera = 0;
    let servidor = base;
    if (r.cosas) {
      servidor = r.completo ? new Map() : new Map(base);
      for (const f of r.cosas) f.j ? servidor.set(clave(f.t, f.id), f) : servidor.delete(clave(f.t, f.id));
    }
    const local = aplanar(D), { fin, cambio } = ponerAlDia(base, local, servidor, devolver);
    devolver.clear();
    cursor = { rev: r.rev, epoca: r.epoca, h: r.h };
    base = servidor;
    if (cambio || falta) {
      const orden = f => f.o ?? Infinity, a = armar([...fin.values()].sort((x, y) => orden(x) - orden(y) || 0), nuevoEstado());
      sueltas = new Set(a.sueltas); D = a.D; D.letra = letra();
      falta = false; pantalla = null;
      const y = scrollY; render(); scrollTo(0, y); notificarSiToca();
    } else if (pantalla && !alEnviar) { pantalla = null; render(); }
  }

  function fallo(e) {
    e = raro(e);
    if (e.sinAcceso) return olvidar().then(() => pedirEntrar(e.message));
    if (e.codigo === 401) return pedirEntrar('Vuelva a entrar con su celular y su clave.');
    if (falta) return ponerPantalla(() => `<div class="entrar"><h1>No se pudo entrar</h1><p>${esc(e.message)}</p><button class="btn grande" data-otra>Probar otra vez</button></div>`);
    if (e.raro) { estado(e.message); return programar(60_000); }
    const n = pendientes().length;
    estado(n ? 'Sin conexión. Lo que anotó se manda solo cuando vuelva' : 'Sin conexión. Está viendo lo último que se guardó aquí');
    programar(15_000);
  }
  function estado(texto) {
    let x = $('#nube-estado');
    if (!x) { x = Object.assign(document.createElement('div'), { id: 'nube-estado' }); x.setAttribute('role', 'status'); document.body.append(x); }
    if (x.textContent !== texto) x.textContent = texto;
    x.hidden = !texto || !!pantalla;
    if (x.hidden) return;
    // Encima del menú cuando el menú está abajo
    const m = $('.menu')?.getBoundingClientRect(), abajo = m?.height && m.height < innerHeight / 3 && m.bottom > innerHeight - 40;
    abajo ? x.style.setProperty('--sobre-menu', innerHeight - m.top + 'px') : x.style.removeProperty('--sobre-menu');
  }
  setInterval(() => { if (!document.hidden && cuenta && !alEnviar) sincronizar(); }, 12_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cuenta && !alEnviar) sincronizar(); });
  window.addEventListener('online', () => { if (cuenta && !alEnviar) sincronizar(); });
  document.addEventListener('close', () => { if (espera) programar(50); }, true); // se cerró una ventana: ya se puede mostrar lo que llegó

  guardar = () => { if (!cuenta) return; normalizar(); localStorage.setItem('flota-letra', D.letra); persistir(); programar(); };
  cargar = () => { };

  // El número de cada FUEC lo da el servidor: primero le llega lo que falte por mandar (el contrato, los datos de la empresa)
  pedirNumeroFuec = async f => {
    await sincronizar(); if (andando) await andando;
    const { id, ...j } = f, r = await api('POST', 'fuec', { id, j });
    return { ...r, f: { ...r.j, id } };
  };

  // La firma electrónica: la clave viaja al servidor, abre la llave del gerente y no se guarda
  firmarElectronica = f => {
    const g = f.hecho.empresa.gerente, otro = (texto, b = []) => dialogo('Firma electrónica', texto, null, { botones: b });
    const link = { texto: 'Mandarle el link', accion: () => { compartir(`Revise y firme este FUEC en Flota, desde su cuenta (${f.hecho.placa}):`, `${location.origin}/#/fuec/${f.id}`); } };
    if (!gerenteFlota?.hay) return otro(cuenta.admin ? `<p>Primero diga cuál cuenta es la de <b>${esc(g)}</b>. Solo esa cuenta podrá firmar.</p><p class="ayuda">En Ajustes, "Quién puede entrar": toque "Cambiar" en su cuenta y luego "Es el gerente: puede firmar los FUEC".</p>`
      : `<p>Todavía no se ha dicho cuál cuenta es la de <b>${esc(g)}</b>. Pídaselo a quien administra Flota.</p>`, cuenta.admin ? [{ texto: 'Ir a Ajustes', accion: () => { location.hash = '#/ajustes'; } }] : []);
    if (!gerenteFlota.soy) return otro(`<p>Solo la puede poner <b>${esc(g)}</b>, desde su propia cuenta y con su clave. Nadie más puede firmar por el gerente.</p>`, [link]);
    dialogo('Firmar este FUEC', `<p>Revise la hoja antes de firmar. Al escribir su clave queda firmado por usted, con la fecha y un código que muestra si alguien cambia algo.</p>
      ${verClave('clave', 'Su clave de Flota', 'current-password')}
      <p class="ayuda">Es una firma electrónica (Ley 527 de 1999). La norma del FUEC habla de "firmas digitales" y el Ministerio no ha dicho si acepta esta. El espacio queda libre por si también la quiere firmar a mano.</p>`,
      async v => {
        try {
          await sincronizar();
          const { j } = await api('POST', 'fuec/firmar', { id: f.id, clave: v.clave }), x = fuec(f.id), k = clave('fuecs', f.id), b = base.get(k);
          if (b) base.set(k, { ...b, j: structuredClone(j) }); // lo que firmó el servidor ya es lo de todos
          if (x) { Object.assign(x, { firma: j.firma, firmado: j.firmado, firmaE: j.firmaE, archivo: '' }); await guardarPdf(x).catch(() => { }); }
          guardarYMostrar('Firmado');
        } catch (e) { avisar(e.message); return false; }
      }, { guardar: 'Firmar' });
  };

  // ---------- Fotos y PDF ----------
  const fotosVistas = new Map(); // las que ya se comprobaron hace poco
  const foto = k => pedir('fotos', 'readonly', s => s.get(k)).catch(() => null);
  Fotos.poner = async (k, blob) => { await pedir('fotos', 'readwrite', s => s.put({ blob, subir: uid(), cuando: Date.now() }, k)); fotosVistas.delete(k); programar(400); };
  Fotos.quitar = async k => { pedir('fotos', 'readwrite', s => s.delete(k)).catch(() => { }); };
  Fotos.vaciar = async () => { };
  Fotos.leer = async k => {
    const g = await foto(k);
    if (g && (g.subir || Date.now() - (fotosVistas.get(k) || 0) < 3e5)) return g.blob;
    try {
      const r = await fetch('/api/archivos/' + k, { credentials: 'same-origin', headers: g?.etag ? { 'If-None-Match': g.etag } : {}, cache: 'no-store', signal: AbortSignal.timeout(60_000) });
      if (r.status === 304 && g) { fotosVistas.set(k, Date.now()); return g.blob; }
      if (r.status === 404 && g && !g.subir) { Fotos.quitar(k); return undefined; }
      if (!r.ok) return g?.blob;
      const blob = await r.blob();
      if (!(await foto(k))?.subir) await pedir('fotos', 'readwrite', s => s.put({ blob, etag: r.headers.get('ETag'), cuando: Date.now() }, k)).catch(() => { });
      fotosVistas.set(k, Date.now());
      return blob;
    } catch { return g?.blob; }
  };
  const clavesFotos = () => pedir('fotos', 'readonly', s => s.getAllKeys());
  async function subirFotos() {
    let guardadas = [];
    for (const k of await clavesFotos().catch(() => [])) {
      const g = await foto(k);
      if (!g?.subir) { if (g) guardadas.push([g.cuando, k]); continue; }
      const de = cuenta?.id;
      try { await api('PUT', 'archivos/' + k, g.blob); }
      catch (e) {
        if (![400, 403, 413, 415].includes(e.codigo) || e.sinAcceso) throw e;
        avisar('Una foto no se pudo guardar: ' + e.message); Fotos.quitar(k); continue;
      }
      if (cuenta?.id !== de) return;
      const ahora = await foto(k); // si la cambiaron mientras subía, la nueva sigue en la fila
      if (ahora?.subir === g.subir) await pedir('fotos', 'readwrite', s => s.put({ blob: g.blob, cuando: Date.now() }, k));
    }
    // En el aparato quedan las 400 últimas; las demás se vuelven a pedir cuando se abran
    guardadas.sort((a, b) => a[0] - b[0]).slice(0, -400).forEach(([, k]) => Fotos.quitar(k));
  }

  // ---------- Ajustes de la pantalla ----------
  // El conductor solo tiene los botones que el servidor le va a aceptar
  const DEL_CONDUCTOR = new Set(['recibo', 'tanqueo', 'lectura', 'verRecibo', 'gastoViaje', 'zoom', 'hoja', 'casilla', 'gastosDia', 'columnas', 'csvCarro', 'mandarFuec', 'imprimir', 'miCarro', 'permiso', 'claveMia', 'salirCuenta']);
  const SIN_NUBE = new Set(['ejemplo', 'borrarTodo', 'cambiarPerfil', 'exportar']); // eran para un solo aparato
  const renderApp = render;
  render = () => {
    document.body.classList.toggle('sin-cuenta', !!pantalla);
    if (pantalla) { document.documentElement.dataset.letra = letra(); window.limpiarMapa?.(); $('#main').innerHTML = pantalla(); return; }
    renderApp(); acomodar($('#main')); estado($('#nube-estado')?.textContent || '');
  };
  function acomodar(m) {
    const quitar = s => m.querySelectorAll(s).forEach(x => x.remove()), tarjeta = s => $(s, m)?.closest('section');
    const mia = tarjeta('[data-acc=cambiarPerfil]');
    if (mia) mia.outerHTML = tarjetaCuenta();
    if (!conductor()) {
      $('[data-aj=pin]', m)?.closest('.campo')?.remove();
      const copia = tarjeta('[data-acc=exportar]');
      if (copia) { copia.outerHTML = tarjetaCopia(); cargarCuentas(); }
    } else {
      m.querySelectorAll('[data-acc]').forEach(b => { if (!DEL_CONDUCTOR.has(b.dataset.acc)) b.remove(); });
      quitar('a[href$="/editar"], [data-form], a[href$="/mecanica"], a[href$="/combustible"], a[href$="/pendientes"]');
    }
    SIN_NUBE.forEach(a => quitar(`[data-acc=${a}]`));
  }
  window.addEventListener('DOMContentLoaded', () => {
    for (const k of Object.keys(ACC)) { const f = ACC[k]; ACC[k] = (...a) => SIN_NUBE.has(k) || (conductor() && !DEL_CONDUCTOR.has(k)) ? undefined : f(...a); }
  });

  const tarjetaCuenta = () => `<section class="tarjeta ajuste"><h2>Su cuenta</h2>
    <p class="grande"><b>${esc(cuenta.nombre)}</b> · ${conductor() ? 'Conductor' : cuenta.admin ? 'Familia, administra Flota' : 'Familia'}<br><small>Entra con el celular ${esc(cuenta.celular)}</small></p>
    <div class="botonera"><button class="btn sec" data-acc="claveMia">Cambiar mi clave</button><button class="btn sec" data-acc="salirCuenta">Salir de este aparato</button></div></section>
    ${conductor() ? '' : '<section class="tarjeta ajuste" id="quien-entra"><h2>Quién puede entrar</h2><p class="nada">Cargando…</p></section>'}`;
  const tarjetaCopia = () => `<section class="tarjeta ajuste"><h2>Copias</h2>
    <p>Los datos están en el servidor de Flota, y cada día se guarda una copia ahí mismo.</p>
    ${cuenta.admin ? '<p id="ultima-copia"></p>' : ''}
    <div class="botonera">${cuenta.admin ? '<a class="btn" href="/api/copia" download>Descargar copia completa</a>' : ''}
      <label class="btn sec">Traer el Excel de SIROCO o una copia<input type="file" accept=".xls,.html,.json,application/json,application/vnd.ms-excel" multiple data-traer hidden></label></div>
    <p class="ayuda">De SIROCO sirve el "Listado de vehículos, detallado conductores", tal como se descarga. Se puede volver a traer cuando cambie: actualiza los papeles que venzan después y suma lo nuevo.</p>
    <p class="ayuda">Para traer lo que alguien anotó antes de tener cuenta: en ese celular abra la Flota de antes, entre a Ajustes y toque "Descargar copia". Luego elija aquí ese archivo, o varios a la vez. Se suma a lo que hay y no se repite.</p></section>`;

  let gente = null;
  async function cargarCuentas() {
    try { gente = await api('GET', 'cuentas'); } catch (e) { if ($('#quien-entra')) $('#quien-entra .nada').textContent = e.message; return; }
    const x = $('#quien-entra'); if (!x) return;
    const adm = cuenta.admin, visto = c => c.vista ? `Entró por última vez el ${fmtFecha(iso(new Date(c.vista)))}` : 'No ha vuelto a entrar';
    const fila = c => `<div class="fila cuenta-fila${c.activa ? '' : ' sin'}"><div class="texto"><b>${esc(c.nombre)}</b><span>${c.rol === 'conductor' ? `Conductor · ${c.placa ? esc(c.placa) : 'sin carro asignado'}` : gente.gerente === c.id ? 'Gerente, firma los FUEC' : c.admin ? 'Familia, administra' : 'Familia'} · ${esc(c.celular)}</span>
      <small>${c.activa ? visto(c) : 'Sin acceso'}</small></div>${(adm || (c.id !== cuenta.id && !c.admin && c.activa)) ? `<button class="btn sec chico" data-acc="unaCuenta" data-id="${c.id}">Cambiar</button>` : ''}</div>`;
    const link = (tipo, titulo, ayuda) => { const e = gente.registro[tipo]; return `<div class="link-registro"><div class="texto"><b>${titulo}</b><br><small>${e.abierto ? ayuda : 'Apagado: nadie puede crear cuenta'}</small></div>
      ${e.abierto ? `<button class="btn chico" data-acc="mandarLink" data-tipo="${tipo}">Mandar link</button><button class="btn sec chico" data-acc="registro" data-tipo="${tipo}">Apagar</button>` : `<button class="btn sec chico" data-acc="registro" data-tipo="${tipo}" data-abrir="1">Prender</button>`}</div>`; };
    x.innerHTML = `<h2>Quién puede entrar</h2><div class="filas">${gente.cuentas.map(fila).join('')}</div>
      ${adm ? `<h2>Registro</h2>${link('familia', 'Link para la familia', 'Quien lo abra crea su cuenta y ve todo')}${link('conductor', 'Link para conductores', 'Quien lo abra crea su cuenta y solo ve el carro que le asignen')}
      <button class="btn sec" data-acc="cerrarRegistro">Cerrar el registro y elegir quién queda</button>` : '<p class="ayuda">Si alguien olvidó la clave, toque "Cambiar" y mándele un link para poner una nueva.</p>'}`;
    const u = $('#ultima-copia'); if (u) u.textContent = gente.copia ? `Última descarga: ${fmtFecha(iso(new Date(gente.copia)))}.` : 'Todavía no se ha descargado ninguna. Si el servidor se daña, solo sirve una copia que esté en otro aparato.';
  }
  async function compartir(texto, url) {
    if (navigator.share) { try { return await navigator.share({ text: `${texto}\n${url}` }); } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); avisar('✓ Link copiado: péguelo en WhatsApp'); }
    catch { dialogo('Copie este link', `<p>${esc(texto)}</p>${campo('Link', entrada('l', url, 'readonly'))}`); }
  }
  const pedirAlgo = async (ruta, datos, bien) => { try { const r = await api('POST', ruta, datos); if (bien) avisar('✓ ' + bien); await cargarCuentas(); return r; } catch (e) { avisar(e.message); } };

  Object.assign(ACC, {
    claveMia: () => dialogo('Cambiar mi clave', verClave('actual', 'Clave actual', 'current-password') + verClave('clave', 'Clave nueva', 'new-password', AYUDA_CLAVE), async v => {
      try { await api('POST', 'clave', v); avisar('✓ Clave cambiada'); } catch (e) { avisar(e.message); return false; }
    }),
    salirCuenta: async () => {
      if (!await confirmar(pendientes().length || (await Promise.all((await clavesFotos()).map(foto))).some(g => g?.subir) ? 'Hay cosas anotadas que todavía no se han mandado y se perderían. ¿Salir de todos modos?' : '¿Salir de Flota en este aparato? Para volver necesita su celular y su clave.', 'Sí, salir')) return;
      await api('POST', 'salir').catch(() => { }); await olvidar(); location.hash = '#/'; pedirEntrar();
    },
    mandarLink: ({ tipo }) => compartir(tipo === 'familia' ? 'Entre a Flota con este link y cree su cuenta:' : 'Entre a Flota con este link y cree su cuenta de conductor:', `${location.origin}/#/unirse/${gente.registro[tipo].token}`),
    registro: async ({ tipo, abrir }) => {
      if (abrir && !await confirmar(tipo === 'familia' ? 'Quien tenga el link nuevo podrá crear una cuenta y ver TODO lo de la empresa. ¿Prenderlo?' : 'Quien tenga el link nuevo podrá crear una cuenta de conductor. No ve ningún carro hasta que se lo asignen. ¿Prenderlo?', 'Sí, prender')) return;
      pedirAlgo('registro/abrir', { tipo, abierto: !!abrir }, abrir ? 'Registro prendido, con un link nuevo' : 'Registro apagado');
    },
    cerrarRegistro: () => {
      const cs = gente.cuentas.filter(c => c.activa);
      dialogo('¿Quiénes quedan?', `<p>Deje marcadas las cuentas que pueden seguir entrando. Las demás pierden el acceso y nadie más se puede registrar.</p>
        <div class="lista-casillas">${cs.map(c => c.id === cuenta.id ? `<p><b>${esc(c.nombre)}</b> (usted)</p>` : casilla('c_' + c.id, true, `${esc(c.nombre)} <small>${c.rol === 'conductor' ? 'Conductor' : 'Familia'} · ${esc(c.celular)}</small>`)).join('')}</div>`,
        async v => { await pedirAlgo('registro/cerrar', { quedan: cs.filter(c => v['c_' + c.id]).map(c => c.id), vistas: gente.cuentas.map(c => c.id) }, 'Registro cerrado'); }, { guardar: 'Cerrar el registro' });
    },
    unaCuenta: async ({ id }) => {
      const c = gente.cuentas.find(x => x.id === id);
      if (c.rol === 'conductor' && !persona(c.persona)) await sincronizar(); // se acaba de registrar
      const hacer = (accion, bien) => () => { pedirAlgo('cuentas', { id, accion }, bien); };
      const b = [];
      if (c.activa) b.push({ texto: 'Mandarle un link para una clave nueva', accion: async () => { const r = await pedirAlgo('cuentas', { id, accion: 'nueva-clave' }); if (r) await compartir(`${c.nombre.split(' ')[0]}, ponga aquí su clave nueva de Flota. El link sirve 2 días y una sola vez:`, `${location.origin}/#/clave/${r.token}`); } });
      if (c.rol === 'conductor' && persona(c.persona)) b.push({ texto: 'Elegir los carros que maneja', accion: () => { setTimeout(() => dlgPersona(persona(c.persona))); } });
      // Si la familia ya lo tenía anotado, su cuenta toma esa ficha: carros, licencia y teléfono
      const conCuenta = new Set(gente.cuentas.map(x => x.persona)), sueltos = D.personas.filter(p => p.rol === 'conductor' && !conCuenta.has(p.id)).sort((a, b) => a.nombre.localeCompare(b.nombre));
      if (c.rol === 'conductor' && persona(c.persona) && sueltos.length) b.push({ texto: 'Ya está en la lista: decir cuál es', accion: () => { setTimeout(() => {
        const cel = x => String(x || '').replace(/\D/g, '').slice(-10), igualito = sueltos.find(p => mismoNombre(p.nombre, c.nombre)) || sueltos.find(p => cel(p.telefono) && cel(p.telefono) === cel(c.celular));
        dialogo(`¿Cuál conductor es ${esc(c.nombre)}?`, `<p>Su cuenta queda con los carros y la licencia del que elija. Verá los papeles de esos carros.</p>${campo('Conductor', opciones('p', [['', 'Elija'], ...sueltos.map(p => [p.id, p.nombre])], igualito?.id || ''))}`,
          v => { if (!v.p) return avisar('Elija el conductor'), false; unirPersonas(persona(c.persona), persona(v.p)); guardarYMostrar('Listo'); });
      }); } });
      if (cuenta.admin && c.rol === 'familia' && c.activa) b.push(gente.gerente === c.id ? { texto: 'Que ya no firme los FUEC', accion: hacer('no-gerente', 'Listo') } : { texto: 'Es el gerente: puede firmar los FUEC', accion: async () => {
        if (await confirmar(`¿${esc(c.nombre)} (${esc(c.celular)}) es ${esc(D.fuecEmpresa.gerente || 'el gerente')}? Solo esa cuenta va a poder firmar los FUEC, con su propia clave.`, 'Sí, es el gerente')) hacer('gerente', 'Ya puede firmar desde su cuenta')();
      } });
      if (cuenta.admin && c.id !== cuenta.id) {
        if (c.rol === 'familia' && c.activa) b.push(c.admin ? { texto: 'Que ya no administre', accion: hacer('no-admin', 'Listo') } : { texto: 'Que también administre', accion: hacer('admin', 'Listo') });
        b.push(c.activa ? { texto: 'Quitarle el acceso', clase: 'peligro-sec', accion: hacer('quitar', 'Ya no puede entrar') } : { texto: 'Devolverle el acceso', accion: hacer('devolver', 'Ya puede entrar') });
      }
      dialogo(esc(c.nombre), `<p>${c.rol === 'conductor' ? 'Conductor' : 'Familia'} · ${esc(c.celular)}</p>`, null, { botones: b });
    },
  });

  // ---------- Traer archivos ----------
  // Uno por uno: los recibos de un año con sus fotos no caben juntos en la memoria de un celular
  const PARTES = [['carros', 'carro'], ['personas', 'persona'], ['recibos', 'recibo'], ['marcas', 'gasto marcado para revisar', 'gastos marcados para revisar'], ['papeles', 'papel', 'papeles'], ['contratos', 'contrato'], ['viajes', 'viaje'], ['fuecs', 'FUEC', 'FUEC'], ['dias', 'día del calendario', 'días del calendario']];
  const foto_ = async url => (await fetch(url)).blob();
  let trayendo = false;
  document.addEventListener('change', async e => {
    const fs = e.target.matches?.('[data-traer]') ? [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })) : [];
    if (!fs.length) return;
    e.target.value = '';
    if (trayendo) return avisar('Espere a que termine de traer lo anterior');
    trayendo = true;
    const vamos = (i, que) => fs.length > 1 && avisar(`${que} ${i + 1} de ${fs.length}…`);
    try {
      normalizar();
      const prueba = JSON.parse(JSON.stringify(D)), total = {}, dudas = [];
      for (const [i, f] of fs.entries()) {
        vamos(i, 'Leyendo');
        const x = await leerArchivo(f), { n } = juntar(prueba, Object.assign(nuevoEstado(), x.datos), nuevoEstado());
        for (const k of Object.keys(n)) total[k] = (total[k] || 0) + n[k];
        dudas.push(...x.dudas);
      }
      const partes = PARTES.filter(([k]) => total[k]).map(([k, ...t]) => plural(total[k], ...t));
      if (total.empresa) partes.push('los datos de la empresa para el FUEC');
      if (igual(prueba, JSON.parse(JSON.stringify(D)))) return avisar('Todo lo de ese archivo ya está en Flota');
      if (!await confirmar(`Se ${partes.length ? 'suman ' + partes.join(', ') : 'completan algunos datos'}. Lo que ya está no se borra. ¿Seguir?`, 'Sí, traer')) return;
      for (const [i, f] of fs.entries()) {
        vamos(i, 'Trayendo');
        const x = await leerArchivo(f), otro = Object.assign(nuevoEstado(), x.datos);
        const { fotos } = juntar(JSON.parse(JSON.stringify(D)), otro, nuevoEstado());
        for (const k of fotos) if (x.fotos?.[k]) await Fotos.poner(k, await foto_(x.fotos[k]));
        juntar(D, otro, nuevoEstado()); // otra vez y de un solo golpe: mientras se guardaban las fotos pudo llegar algo nuevo
        guardar();
        if (fs.length > 1) { await sincronizar(); await sincronizar(); } // el siguiente empieza cuando este ya se mandó con sus fotos
      }
      guardarYMostrar(fs.length > 1 ? 'Ya está todo' : 'Datos traídos. Se están mandando');
      if (dudas.length) dialogo('Para revisar', `<p>Esto venía incompleto o distinto. No se inventó nada: corríjalo cuando tenga el dato.</p><ul class="notas">${[...new Set(dudas)].map(d => `<li>${esc(d)}</li>`).join('')}</ul>`);
    } catch (err) { avisar('No se pudo traer: ' + err.message); }
    finally { trayendo = false; }
  });

  // ---------- Arranque ----------
  async function arrancar() {
    const link = /^#\/(unirse|clave)\/([\w-]+)$/.exec(location.hash), g = await pedir('estado', 'readonly', s => s.get('todo')).catch(() => null);
    if (link && (link[1] === 'clave' || !g)) return abrirLink(link[1], link[2]);
    if (link) history.replaceState(null, '', '#/');
    if (g) { usarGuardado(g); falta = !cursor.epoca; if (!falta) pantalla = null; render(); return sincronizar(); }
    try { await entrar(await api('GET', 'yo')); }
    catch (e) { if (e.codigo === 401 || e.sinAcceso) pedirEntrar(e.sinAcceso ? e.message : ''); else { falta = true; fallo(e); } }
  }
  window.addEventListener('hashchange', () => { if (/^#\/(unirse|clave)\//.test(location.hash)) arrancar(); });
  document.addEventListener('DOMContentLoaded', arrancar);
})();
