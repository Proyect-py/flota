'use strict';
// Perfiles: gerentes (ven todo), empleados de oficina (la operación, sin el cuadro de cuentas ni los ajustes)
// y trabajadores (conductores y monitoras: su carro, sus recorridos y subir recibos).
// Por ahora solo cambia lo que se ve en este aparato; con la nube cada persona entra con su propia cuenta.

const ROLES = { gerente: 'Gerente', empleado: 'Empleado de oficina', conductor: 'Conductor', monitora: 'Monitora' };
const persona = id => D.personas.find(p => p.id === id);
const yo = () => persona(localStorage.getItem('flota-perfil'));
const grupo = () => { const p = yo(); return !p ? 'gerente' : ['conductor', 'monitora'].includes(p.rol) ? 'trabajador' : p.rol; };
const rutaInicio = () => grupo() === 'trabajador' ? '#/inicio' : '#/calendario';

const VISTAS = {
  empleado: ['calendario', 'carros', 'carro', 'historial', 'contratos', 'contrato', 'fuecs', 'fuec', 'recorridos', 'recorrido', 'avisos', 'cuentas', 'viaje', 'ajustes'],
  trabajador: ['inicio', 'recorridos', 'recorrido', 'carro', 'viaje', 'fuec', 'ajustes'],
};

function puede(que) {
  const g = grupo();
  if (que === 'cuadro' || que === 'configurar') return g === 'gerente';
  if (que === 'liquidar' || que === 'borrarRecibo') return g !== 'trabajador';
  return true;
}

function permitido(v, id) {
  const g = grupo();
  if (v === 'inicio') return g === 'trabajador';
  if (g === 'trabajador' && v === 'carro') return id === yo()?.carro;
  if (g === 'trabajador' && v === 'viaje') return D.viajes.find(x => x.id === id)?.carro === yo()?.carro;
  if (g === 'trabajador' && v === 'fuec') return !!yo().carro && fuec(id)?.carro === yo().carro;
  return !VISTAS[g] || VISTAS[g].includes(v);
}

function aplicarPerfil() {
  document.querySelectorAll('[data-roles]').forEach(a => a.hidden = !a.dataset.roles.split(' ').includes(grupo()));
  $('#txt-ajustes').textContent = puede('configurar') ? 'Ajustes' : 'Mi perfil';
}

// ---------- Inicio de conductores y monitoras ----------
function vInicio() {
  const p = yo(), c = carro(p?.carro);
  if (!c) return `<h1>Hola, ${esc(p?.nombre.split(' ')[0])}</h1><p class="cartel">Todavía no tiene un carro asignado. Pídale al gerente que se lo asigne.</p>`;
  const viaje = viajesAbiertos(c)[0], cv = viaje && cuentasViaje(viaje);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoy(), i)).map(d => [d, D.agenda[c.id + '|' + d]]).filter(([, a]) => a);
  const rs = D.recorridos.filter(r => r.carro === c.id);
  const papeles = c.docs.map(d => ({ d, s: estadoDoc(d) })).filter(x => x.s.k !== 'ok');
  return `<h1>Hola, ${esc(p.nombre.split(' ')[0])}</h1>
  <div class="cabecera-carro">${placa(c.placa, true)}<div><h2>${esc([c.marca, c.linea].filter(Boolean).join(' ') || c.tipo)}</h2><p>Su carro · ${c.puestos || '?'} puestos</p></div></div>
  <div class="botones-grandes">
    <button class="btn grande" data-acc="recibo" data-id="${c.id}">${icono('camara')} Subir recibo</button>
    <button class="btn grande sec" data-acc="tanqueo" data-id="${c.id}">Anotar tanqueo</button>
    <button class="btn grande sec" data-acc="lectura" data-id="${c.id}">Anotar kilometraje</button></div>
  ${viaje ? `<a class="tarjeta contrato" href="#/viaje/${viaje.id}"><span class="etq contrato">Viaje en curso</span><b class="nombre">Viaje a ${esc(viaje.destino)}</b>
    <span class="fechas">Le entregaron ${pesos(viaje.anticipo)} · Ha gastado ${pesos(cv.delConductor)} con recibo</span>
    <b class="${cv.saldo >= 0 ? 'ok-texto' : 'mal-texto'}">${cv.saldo >= 0 ? `Le quedan ${pesos(cv.saldo)}` : `La empresa le debe ${pesos(-cv.saldo)}`}</b></a>` : ''}
  <h2 class="grupo">Sus próximos días</h2>
  ${dias.length ? `<ul class="proximos">${dias.map(([d, a]) => `<li><b>${d === hoy() ? 'Hoy' : fmtFecha(d)}</b> ${ESTADOS[a.estado]}${a.que ? ': ' + esc(a.que) : ''}</li>`).join('')}</ul>` : '<p class="nada">No hay nada anotado esta semana.</p>'}
  ${rs.length ? `<h2 class="grupo">Sus recorridos</h2><div class="tarjetas">${rs.map(r => tarjetaRecorrido(r)).join('')}</div>` : ''}
  <h2 class="grupo">Papeles del carro</h2>
  ${papeles.length ? `<div class="filas">${papeles.map(({ d, s }) => `<div class="fila ${s.k}"><div class="texto"><b>${esc(d.nombre)}</b><span class="badge ${s.k}">${s.t}</span></div></div>`).join('')}</div>`
    : '<p class="nada">Todos los papeles están al día.</p>'}`;
}

// ---------- Perfil y personas (dentro de Ajustes) ----------
function vPerfil() {
  const p = yo(), letras = [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muy grande']];
  return `<h1>${puede('configurar') ? 'Ajustes' : 'Mi perfil'}</h1>
  <section class="tarjeta ajuste"><h2>¿Quién usa este aparato?</h2>
    <p class="grande">${p ? `<b>${esc(p.nombre)}</b> · ${ROLES[p.rol]}` : '<b>Gerente</b> (ve todo)'}</p>
    <button class="btn sec" data-acc="cambiarPerfil">Cambiar de persona</button></section>
  ${puede('configurar') ? `<section class="tarjeta ajuste"><h2>Personas de la empresa</h2>
    <p>Conductores, monitoras, empleados y gerentes. Cada uno ve solo lo que le corresponde.</p>
    <div class="filas">${D.personas.map(x => `<div class="fila"><div class="texto"><b>${esc(x.nombre)}</b>
      <span>${ROLES[x.rol]}${carro(x.carro) ? ' · ' + esc(carro(x.carro).placa) : ''}${x.telefono ? ' · ' + esc(x.telefono) : ''}</span></div>
      <button class="btn sec chico" data-acc="persona" data-id="${x.id}">Cambiar</button></div>`).join('') || '<p class="nada">Todavía no hay personas.</p>'}</div>
    <button class="btn" data-acc="persona">${icono('mas')} Añadir persona</button>
    ${campo('Clave de gerente (4 números)', `<input data-aj="pin" value="${esc(D.pin || '')}" inputmode="numeric" maxlength="4">`, 'Se pide para volver a ser gerente desde el celular de otra persona.')}</section>`
    : `<section class="tarjeta ajuste"><fieldset class="opciones"><legend>Tamaño de la letra</legend>${letras.map(([k, t]) =>
      `<label class="opcion libre"><input type="radio" name="letra" data-aj="letra" value="${k}"${D.letra === k ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset></section>`}`;
}

function dlgCambiarPerfil() {
  const pide = D.pin && grupo() !== 'gerente';
  dialogo('¿Quién va a usar este aparato?', `
    <fieldset class="opciones lista"><legend class="oculto">Persona</legend>
      <label class="opcion libre"><input type="radio" name="p" value=""${!yo() ? ' checked' : ''}><span>Gerente (ve todo)</span></label>
      ${D.personas.filter(x => x.rol !== 'gerente').map(x => `<label class="opcion libre"><input type="radio" name="p" value="${x.id}"${yo() === x ? ' checked' : ''}>
        <span>${esc(x.nombre)} · ${ROLES[x.rol]}</span></label>`).join('')}</fieldset>
    ${pide ? campo('Clave de gerente', '<input name="pin" inputmode="numeric" maxlength="4" autocomplete="off">', 'Solo se necesita para pasar a gerente o a empleado.') : ''}`,
    v => {
      const destino = persona(v.p), sube = !destino || destino.rol === 'empleado';
      if (pide && sube && v.pin !== D.pin) return avisar('Clave incorrecta'), false;
      localStorage.setItem('flota-perfil', v.p || '');
      location.hash = rutaInicio();
      guardarYMostrar(destino ? `Ahora es ${destino.nombre}` : 'Ahora es gerente');
    }, { guardar: 'Cambiar' });
}

function dlgPersona(p) {
  const nuevo = !p;
  p ??= { nombre: '', rol: 'conductor', telefono: '', carro: '' };
  const d = dialogo(nuevo ? 'Añadir persona' : esc(p.nombre), `
    ${campo('Nombre', entrada('nombre', p.nombre, 'required'))}
    <div class="dos">
      ${campo('¿Qué hace?', opciones('rol', Object.entries(ROLES), p.rol))}
      ${campo('Teléfono', entrada('telefono', p.telefono, 'type="tel"'))}</div>
    <div class="solo-carro">${campo('Carro', opciones('carro', [['', 'Sin carro'], ...activos().map(c => [c.id, `${c.placa} · ${c.tipo}`])], p.carro))}</div>`,
    v => {
      Object.assign(p, { nombre: v.nombre.trim(), rol: v.rol, telefono: v.telefono.trim(), carro: ['conductor', 'monitora'].includes(v.rol) ? v.carro : '' });
      if (nuevo) D.personas.push({ id: uid(), ...p });
      guardarYMostrar();
    }, {
    botones: nuevo ? [] : [{
      texto: 'Quitar', clase: 'peligro-sec', accion: async () => {
        if (!await confirmar(`¿Quitar a ${esc(p.nombre)}?`, 'Sí, quitar')) return false;
        D.personas = D.personas.filter(x => x !== p); guardarYMostrar('Quitada');
      }
    }]
  });
  const rol = $('select[name=rol]', d), mostrar = () => $('.solo-carro', d).hidden = !['conductor', 'monitora'].includes(rol.value);
  rol.addEventListener('change', mostrar);
  mostrar();
}

Object.assign(ACC, {
  cambiarPerfil: dlgCambiarPerfil,
  persona: ({ id }) => dlgPersona(persona(id)),
});
