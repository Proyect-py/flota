'use strict';
// Código QR hecho a mano, sin dependencias: texto corto (hasta 106 letras), corrección media (ISO 18004, versiones 1 a 6).
// Devuelve una cuadrícula de verdadero (negro) y falso (blanco), o null si no cabe.
const codigoQr = (() => {
  const VERSIONES = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]]; // [corrección por bloque, bloques, datos por bloque]
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  const por = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  function correccion(datos, n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const h = [...g, 0]; g.forEach((c, j) => { h[j + 1] ^= por(c, EXP[i]); }); g = h; }
    const r = [...datos, ...Array(n).fill(0)];
    for (let i = 0; i < datos.length; i++) { const c = r[i]; if (c) g.forEach((x, j) => { r[i + j] ^= por(x, c); }); }
    return r.slice(datos.length);
  }
  const MASCARAS = [(f, c) => (f + c) % 2, f => f % 2, (f, c) => c % 3, (f, c) => (f + c) % 3, (f, c) => ((f >> 1) + Math.floor(c / 3)) % 2,
    (f, c) => f * c % 2 + f * c % 3, (f, c) => (f * c % 2 + f * c % 3) % 2, (f, c) => ((f + c) % 2 + f * c % 3) % 2];

  // Qué tan difícil sería de leer: rachas, cuadros de un color, figuras que parecen una esquina y desequilibrio
  function castigo(m) {
    const n = m.length; let p = 0, negros = 0;
    const lineas = [...m, ...m[0].map((_, c) => m.map(f => f[c]))].map(l => l.map(x => x ? 1 : 0).join(''));
    for (const l of lineas) { for (const r of l.match(/0{5,}|1{5,}/g) || []) p += r.length - 2; for (let i = 0; i + 11 <= n; i++) if (['10111010000', '00001011101'].includes(l.slice(i, i + 11))) p += 40; }
    for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) { negros += m[f][c]; if (f && c && m[f][c] === m[f - 1][c] && m[f][c] === m[f][c - 1] && m[f][c] === m[f - 1][c - 1]) p += 3; }
    return p + Math.floor(Math.abs(negros * 20 / (n * n) - 10)) * 10;
  }

  return texto => {
    const bytes = [...new TextEncoder().encode(texto)], v = VERSIONES.findIndex(x => x && x[1] * x[2] - 2 >= bytes.length);
    if (v < 1) return null;
    const [ec, bloques, largo] = VERSIONES[v], total = bloques * largo, N = 17 + 4 * v;
    let bits = '0100' + [bytes.length, ...bytes].map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
    bits = bits.slice(0, total * 8); bits += '0'.repeat((8 - bits.length % 8) % 8);
    const datos = bits.match(/.{8}/g).map(b => parseInt(b, 2));
    for (let i = 0; datos.length < total; i++) datos.push(i % 2 ? 17 : 236);
    const partes = Array.from({ length: bloques }, (_, i) => datos.slice(i * largo, (i + 1) * largo)), ecs = partes.map(p => correccion(p, ec)), todo = [];
    for (let i = 0; i < largo; i++) partes.forEach(p => todo.push(p[i]));
    for (let i = 0; i < ec; i++) ecs.forEach(p => todo.push(p[i]));
    const flujo = todo.map(b => b.toString(2).padStart(8, '0')).join('');

    const m = Array.from({ length: N }, () => Array(N).fill(null)), poner = (f, c, x) => { if (f >= 0 && c >= 0 && f < N && c < N) m[f][c] = !!x; };
    for (const [f0, c0] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let f = -1; f < 8; f++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(f - 3), Math.abs(c - 3)); poner(f0 + f, c0 + c, d !== 2 && d < 4); }
    if (v > 1) for (let f = -2; f < 3; f++) for (let c = -2; c < 3; c++) poner(N - 7 + f, N - 7 + c, Math.max(Math.abs(f), Math.abs(c)) !== 1);
    for (let i = 8; i < N - 8; i++) { poner(6, i, i % 2 === 0); poner(i, 6, i % 2 === 0); }
    const formato = (g, k) => {
      let r = k << 10; for (let i = 14; i > 9; i--) if (r >> i & 1) r ^= 0x537 << (i - 10);
      const b = (k << 10 | r) ^ 0x5412, x = i => b >> i & 1, p = (f, c, y) => { g[f][c] = !!y; };
      for (let i = 0; i < 6; i++) { p(i, 8, x(i)); p(8, 5 - i, x(9 + i)); }
      p(7, 8, x(6)); p(8, 8, x(7)); p(8, 7, x(8));
      for (let i = 0; i < 8; i++) p(8, N - 1 - i, x(i));
      for (let i = 8; i < 15; i++) p(N - 15 + i, 8, x(i));
      p(N - 8, 8, 1);
    };
    formato(m, 0); // aparta el lugar
    const libres = []; // de abajo hacia arriba y de derecha a izquierda, de a dos columnas
    for (let c = N - 1, sube = true; c > 0; c -= 2, sube = !sube) { if (c === 6) c--; for (let i = 0; i < N; i++) for (const k of [c, c - 1]) { const f = sube ? N - 1 - i : i; if (m[f][k] === null) libres.push([f, k]); } }
    return MASCARAS.map((mascara, k) => {
      const g = m.map(f => [...f]);
      libres.forEach(([f, c], i) => { g[f][c] = (flujo[i] === '1') !== (mascara(f, c) === 0); });
      formato(g, k);
      return [castigo(g), g];
    }).sort((a, b) => a[0] - b[0])[0][1];
  };
})();
