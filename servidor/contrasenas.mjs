// Contraseñas (scrypt), límites de intentos y celulares.
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derivar = promisify(scrypt);
const N = 2 ** 15, R = 8, P = 3; // 32 MB por intento: aguanta en un celular viejo y sigue siendo caro de adivinar

// De a una a la vez: muchos intentos juntos no pueden acabarse la memoria del equipo
let cola = Promise.resolve(), esperando = 0;
function turno(fn) {
  if (esperando >= 15) return Promise.reject(Object.assign(new Error('ocupado'), { ocupado: true }));
  esperando++;
  const r = cola.then(fn).finally(() => esperando--);
  cola = r.catch(() => { });
  return r;
}
const calcular = (clave, sal, n, r, p) => turno(() => derivar(clave.normalize('NFKC'), sal, 32, { N: n, r, p, maxmem: 256 * n * r }));

// Llave para cifrar algo que solo se abre con la clave de esa persona
export const derivarLlave = (clave, sal) => calcular(clave, sal, N, R, P);

export async function cifrar(clave) {
  const sal = randomBytes(16);
  return ['scrypt', N, R, P, sal.toString('base64url'), (await calcular(clave, sal, N, R, P)).toString('base64url')].join('$');
}
const FALSA = ['scrypt', N, R, P, randomBytes(16).toString('base64url'), randomBytes(32).toString('base64url')].join('$');
// Sin cuenta también se calcula, para que tarde lo mismo y no se sepa si el celular existe
export async function comprobar(clave, guardada) {
  const [, n, r, p, sal, h] = (guardada || FALSA).split('$'), b = Buffer.from(h, 'base64url');
  const a = await calcular(clave, Buffer.from(sal, 'base64url'), +n, +r, +p);
  return timingSafeEqual(a, b) && !!guardada;
}

const COMUNES = new Set(['12345678', '123456789', '1234567890', '87654321', 'password', 'contraseña', 'contrasena', 'qwertyui', 'qwerty123', 'colombia', 'colombia1', 'colombia123',
  'horizontes', 'horizontes1', 'horizontes123', 'transporte', 'familia1', 'familia123', 'teamomucho', 'bogota123', 'abcd1234', 'abc12345', 'administrador', 'millonarios', 'atleticonacional', 'santafe1', '11223344', '12341234']);
export function claveFloja(clave, celular, nombre) {
  if (typeof clave !== 'string' || clave.length < 8) return 'La clave tiene que tener 8 letras o números, o más';
  if (clave.length > 200) return 'Esa clave es demasiado larga';
  const llano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), c = llano(clave), n = llano(nombre).split(/\s+/).filter(x => x.length > 3);
  if (COMUNES.has(c) || COMUNES.has(clave.toLowerCase()) || new Set(c).size < 4 || c.includes(celular) || n.some(x => c.replace(/[\d\W]+/g, '') === x)) return 'Esa clave es muy fácil de adivinar. Pruebe con dos o tres palabras juntas';
}
export function celularLimpio(x) {
  let n = String(x ?? '').replace(/\D/g, '');
  if (n.length === 12 && n.startsWith('57')) n = n.slice(2);
  return n.length >= 7 && n.length <= 15 ? n : '';
}

export class Limite {
  constructor(max, ms) { Object.assign(this, { max, ms, m: new Map() }); }
  lista(k) { const l = (this.m.get(k) || []).filter(t => t > Date.now() - this.ms); l.length ? this.m.set(k, l) : this.m.delete(k); return l; }
  lleno(k) { return this.lista(k).length >= this.max; }
  sumar(k) { if (this.m.size > 5000) for (const x of [...this.m.keys()]) this.lista(x); this.m.set(k, [...this.lista(k), Date.now()]); }
  pasa(k) { if (this.lleno(k)) return false; this.sumar(k); return true; }
  quitar(k) { this.m.delete(k); }
}
