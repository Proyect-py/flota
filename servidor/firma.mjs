// Firma electrónica del gerente (Ley 527 de 1999, art. 7; Decreto 1074 de 2015, arts. 2.2.2.47.1 a 2.2.2.47.5).
// Cada gerente tiene un par de llaves Ed25519. La que firma se guarda cifrada con su clave de Flota: ni el servidor ni quien
// administra la pueden abrir sin ella. Lo firmado es el contenido del FUEC: si cambia cualquier cosa, la firma deja de coincidir.
import { generateKeyPairSync, createPrivateKey, createPublicKey, createHash, createCipheriv, createDecipheriv, randomBytes, sign, verify } from 'node:crypto';
import { derivarLlave } from './contrasenas.mjs';

// El mismo contenido da siempre el mismo texto, sin importar en qué orden vengan los campos
const texto = x => Array.isArray(x) ? `[${x.map(texto).join()}]` : x && typeof x === 'object' ? `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + texto(x[k])).join()}}` : JSON.stringify(x ?? null);
const contenido = (id, j, f) => Buffer.from(texto({ id, ...Object.fromEntries(globalThis.NumeroFuec.FIJO.map(k => [k, j[k]])), firmante: f.nombre, cuenta: f.cuenta, usuario: f.usuario, cuando: f.cuando }));

export async function crearLlaves(clave) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publica: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'), privada: await guardar(privateKey.export({ type: 'pkcs8', format: 'der' }), clave) };
}
async function guardar(datos, clave) {
  const sal = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', await derivarLlave(clave, sal), iv), x = Buffer.concat([c.update(datos), c.final()]);
  return [sal, iv, c.getAuthTag(), x].map(b => b.toString('base64url')).join('.');
}
async function abrir(privada, clave) {
  const [sal, iv, marca, x] = privada.split('.').map(b => Buffer.from(b, 'base64url')), d = createDecipheriv('aes-256-gcm', await derivarLlave(clave, sal), iv);
  d.setAuthTag(marca);
  return Buffer.concat([d.update(x), d.final()]);
}
export const cambiarClave = async (privada, antes, nueva) => guardar(await abrir(privada, antes), nueva);
export const abrirLlave = async (privada, clave) => createPrivateKey({ key: await abrir(privada, clave), type: 'pkcs8', format: 'der' });

export function firmar(llave, publica, id, j, quien) {
  const c = contenido(id, j, quien);
  return { ...quien, llave: publica, huella: createHash('sha256').update(c).digest('hex'), firma: sign(null, c, llave).toString('base64url') };
}
export function firmaBuena(id, j) {
  try {
    const f = j.firmaE, c = contenido(id, j, f);
    return createHash('sha256').update(c).digest('hex') === f.huella && verify(null, c, createPublicKey({ key: Buffer.from(f.llave, 'base64url'), type: 'spki', format: 'der' }), Buffer.from(f.firma, 'base64url'));
  } catch { return false; }
}
