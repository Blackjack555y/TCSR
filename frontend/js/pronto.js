// Mientras el sitio no esté abierto al público, cada página lleva a pronto.html.
// Para probar en el dominio real: abre cualquier página con ?vista-previa=1
// (queda guardado en ese navegador; ?vista-previa=0 lo quita).
// El día del lanzamiento: cambia ABIERTO a true.
// No es una protección de seguridad: solo evita que un visitante compre con pagos de prueba.
(function () {
  var ABIERTO = false;
  if (ABIERTO) return;
  var h = location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return;
  var clave = 'csr-vista-previa';
  try {
    var p = new URLSearchParams(location.search).get('vista-previa');
    if (p === '1') localStorage.setItem(clave, '1');
    if (p === '0') localStorage.removeItem(clave);
    if (localStorage.getItem(clave) === '1') return;
  } catch (e) { /* sin almacenamiento: se muestra "Muy pronto" */ }
  location.replace('pronto.html');
})();
