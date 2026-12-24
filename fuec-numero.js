'use strict';
// El número del FUEC (Resolución 6652 de 2019, art. 4). Lo usan la app y el servidor, para que los dos cuenten igual.
// 21 números: Dirección Territorial (3), resolución de habilitación (4), año de habilitación (2), año en que se expide (4),
// contrato (4) y extracto de ese contrato (4).
globalThis.NumeroFuec = (() => {
  const digitos = s => String(s ?? '').replace(/\D/g, '');
  const cuatro = s => digitos(s).slice(-4).padStart(4, '0');
  // Los 17 primeros: lo que no cambia de un extracto a otro del mismo contrato en el mismo año
  const prefijo = (e, contrato, anio) => `${digitos(e.territorial).padStart(3, '0')}${cuatro(e.resolucion)}${digitos(e.anio).slice(-2).padStart(2, '0')}${anio}${cuatro(contrato)}`;
  // El que sigue en ese contrato. Cuenta los expedidos aquí (anulados y borrados también) y los de SIROCO que estén guardados con su número
  function siguiente(pre, contrato, ultimo, fuecs) {
    let n = +ultimo || 0;
    for (const f of fuecs) {
      const x = digitos(f.numero);
      if (x.length === 21 && x.slice(0, 9) === pre.slice(0, 9) && x.slice(13, 17) === pre.slice(13)) n = Math.max(n, +x.slice(17));
      if (contrato && f.contrato === contrato) n = Math.max(n, +f.hecho?.n || 0, +f.consecutivo || 0);
    }
    return n + 1;
  }
  const armar = (pre, n) => pre + cuatro(n);
  const FIJO = ['hecho', 'numero', 'carro', 'contrato', 'desde', 'hasta', 'conductor', 'creado']; // lo que ya no cambia al expedirlo
  return { digitos, cuatro, prefijo, siguiente, armar, FIJO };
})();
