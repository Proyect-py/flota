#!/usr/bin/env node
// Flota compartida. Uso: node servidor/flota.mjs [iniciar | link-dueño | nueva-clave <celular> | copia <archivo.tar> | restaurar <archivo.tar>]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [mayor, menor] = process.versions.node.split('.').map(Number);
if (mayor < 22 || (mayor === 22 && menor < 13)) { console.error(`Hace falta Node 22.13 o más nuevo (aquí hay ${process.versions.node}).`); process.exit(1); }
process.removeAllListeners('warning'); // SQLite de Node todavía avisa que es nuevo

const carpeta = path.resolve(process.env.FLOTA_DATOS || path.join(os.homedir(), 'flota-datos')), puerto = +process.env.FLOTA_PUERTO || 8787;
const direccion = (process.env.FLOTA_URL || `http://localhost:${puerto}`).replace(/\/+$/, '');
const [orden = 'iniciar', dato] = process.argv.slice(2);

if (orden === 'restaurar') {
  if (!dato || !fs.existsSync(dato)) { console.error('Falta decir qué copia restaurar.'); process.exit(1); }
  if (await fetch(`http://127.0.0.1:${puerto}/api/salud`).then(() => true, () => false)) { console.error('Primero apague Flota y luego restaure.'); process.exit(1); }
  const nueva = `${carpeta}-restaurando-${process.pid}`;
  fs.mkdirSync(nueva, { recursive: true, mode: 0o700 });
  const r = spawnSync('tar', ['-xf', path.resolve(dato), '-C', nueva], { stdio: 'inherit' });
  if (r.status || !fs.existsSync(path.join(nueva, 'flota.db'))) { fs.rmSync(nueva, { recursive: true }); console.error('Ese archivo no es una copia de Flota. No se cambió nada.'); process.exit(1); }
  if (fs.existsSync(carpeta)) { const antes = `${carpeta}-antes-${Date.now()}`; fs.renameSync(carpeta, antes); console.log(`Lo que había quedó en ${antes}`); }
  fs.renameSync(nueva, carpeta);
  console.log('Copia restaurada. Prenda Flota: cada persona vuelve a entrar con su clave, y los links de registro son nuevos.');
  process.exit(0);
}

const { crearServidor, escribirCopia } = await import('./servidor.mjs');
if (orden === 'iniciar') {
  const { servidor, bd, cerrar } = crearServidor({ carpeta, sitio: direccion });
  // Solo escucha en este mismo equipo: hacia afuera la muestra Tailscale Funnel, con https
  servidor.listen(puerto, '127.0.0.1', () => {
    console.log(`Flota prendida en http://localhost:${puerto}\nDatos en ${carpeta}`);
    if (!bd.q('SELECT 1 FROM cuentas WHERE admin = 1 AND activa = 1').get()) console.log(`Falta la cuenta de quien administra. Ábrala con:  node servidor/flota.mjs link-dueño`);
  });
  servidor.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `El puerto ${puerto} ya está en uso. ¿Flota ya está prendida?` : e.message); process.exit(1); });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => cerrar().then(() => process.exit(0)));
} else {
  const { abrirBase, huella, azar } = await import('./base.mjs'), bd = abrirBase(carpeta);
  if (orden === 'link-dueño' || orden === 'link-dueno') {
    const t = azar();
    bd.q("INSERT INTO enlaces VALUES ('dueño', ?, 1) ON CONFLICT (tipo) DO UPDATE SET token = excluded.token").run(t);
    console.log(`Este link crea UNA cuenta que administra Flota. No lo comparta:\n${direccion}/#/unirse/${t}`);
  } else if (orden === 'nueva-clave') {
    const c = bd.q('SELECT * FROM cuentas WHERE celular = ?').get(String(dato || '').replace(/\D/g, '').replace(/^57(?=\d{10}$)/, ''));
    if (!c) { console.error('Ese celular no tiene cuenta.'); process.exitCode = 1; }
    else {
      const t = azar();
      bd.q('DELETE FROM cambios_clave WHERE cuenta = ?').run(c.id);
      bd.q('INSERT INTO cambios_clave VALUES (?, ?, ?)').run(huella(t), c.id, Date.now() + 2 * 864e5);
      console.log(`Link para que ${c.nombre} ponga una clave nueva (sirve 2 días):\n${direccion}/#/clave/${t}`);
    }
  } else if (orden === 'copia') {
    if (!dato) { console.error('Falta decir dónde guardar la copia.'); process.exitCode = 1; } else { escribirCopia(bd, path.resolve(dato)); console.log(`Copia guardada en ${path.resolve(dato)}`); }
  } else { console.error('Órdenes: iniciar, link-dueño, nueva-clave <celular>, copia <archivo.tar>, restaurar <archivo.tar>'); process.exitCode = 1; }
  bd.cerrar();
}
