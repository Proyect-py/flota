// Para celulares viejos: completa lo que les falta. Va primero y está escrito a la antigua a propósito,
// para que también corra donde lo demás no puede.
(function () {
  function poner(donde, nombre, fn) { if (donde && !donde[nombre]) Object.defineProperty(donde, nombre, { value: fn, writable: true, configurable: true }); }

  function at(i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return i < 0 || i >= this.length ? undefined : this[i]; }
  poner(Array.prototype, 'at', at);
  poner(String.prototype, 'at', at);
  function ultimo(lista, fn, yo) { for (var i = lista.length - 1; i >= 0; i--) if (fn.call(yo, lista[i], i, lista)) return i; return -1; }
  poner(Array.prototype, 'findLastIndex', function (fn, yo) { return ultimo(this, fn, yo); });
  poner(Array.prototype, 'findLast', function (fn, yo) { return this[ultimo(this, fn, yo)]; });
  poner(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  poner(String.prototype, 'replaceAll', function (a, b) {
    if (a instanceof RegExp) return this.replace(a, b);
    return this.replace(new RegExp(String(a).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), b);
  });
  if (window.Element) poner(Element.prototype, 'replaceChildren', function () { this.textContent = ''; this.append.apply(this, arguments); });

  // Alcanza para lo que guarda la app: listas, fichas, fechas, mapas y conjuntos. Una foto (Blob) no cambia, así que se comparte
  poner(window, 'structuredClone', function (v) {
    var vistos = new Map();
    return (function copiar(x) {
      if (typeof x === 'function') throw new TypeError('No se puede copiar una función');
      if (x === null || typeof x !== 'object') return x;
      if (vistos.has(x)) return vistos.get(x);
      var r;
      if (x instanceof Date) return new Date(x.getTime());
      if (x instanceof Map) { r = new Map(); vistos.set(x, r); x.forEach(function (b, a) { r.set(copiar(a), copiar(b)); }); return r; }
      if (x instanceof Set) { r = new Set(); vistos.set(x, r); x.forEach(function (a) { r.add(copiar(a)); }); return r; }
      if (Array.isArray(x)) { r = new Array(x.length); vistos.set(x, r); Object.keys(x).forEach(function (k) { r[k] = copiar(x[k]); }); return r; }
      if (window.Blob && x instanceof Blob) return x;
      r = {}; vistos.set(x, r); Object.keys(x).forEach(function (k) { r[k] = copiar(x[k]); }); return r;
    })(v);
  });

  if (window.AbortSignal) poner(AbortSignal, 'timeout', function (ms) { var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; });

  // Si la app no alcanza a pintar nada, que se sepa por qué (sirve para mandar una foto)
  window.addEventListener('error', function (e) {
    var m = document.getElementById('main'), t = e.target;
    var detalle = e.message || (t && t.src ? 'No se pudo abrir ' + t.src.split('/').pop() : '');
    if (!detalle || (t && t.tagName && t.tagName !== 'SCRIPT') || (m && m.children.length)) return;
    function mostrar() {
      var m = document.getElementById('main'); if (!m || m.children.length) return;
      var p = document.createElement('p'); p.className = 'nada';
      p.textContent = 'Flota no pudo abrir en este navegador. Actualice Chrome en la Play Store o abra el link en otro celular. (' + detalle + (e.lineno ? ', ' + String(e.filename).split('/').pop().split('?')[0] + ':' + e.lineno : '') + ')';
      m.appendChild(p);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mostrar, 0); }); else mostrar();
  }, true);
})();
