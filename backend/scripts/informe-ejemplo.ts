// Genera el informe de ejemplo que se publica en la landing (frontend/ejemplo/informe-de-ejemplo.pdf).
// Usa la fuente simulada: los datos son ficticios (ejemplo de la especificación de PlacApi).
// Uso: npm run ejemplo:pdf   (con CHROME_PATH si no instalaste el Chromium de Playwright)

import { mkdir, writeFile } from 'node:fs/promises';
import { obtenerDatos } from '../src/consultas/orquestador.js';
import { armarInforme } from '../src/informe/armar.js';
import { RenderizadorPdf } from '../src/pdf/render.js';
import { FuenteSimulada } from '../src/placapi/simulado.js';
import { renderInformeHtml } from '../src/plantilla/informe-html.js';

const DESTINO = new URL('../../frontend/ejemplo/', import.meta.url);

const datos = await obtenerDatos(new FuenteSimulada(0), { tipo: 'full', placa: 'ABC123', docType: 'CC', docNumber: '1020304050' });
const informe = armarInforme(datos, { diasVigencia: 7 });
informe.codigoVerificacion = 'CSR-EJEM-PL00';

// Marca de agua en todas las páginas: nadie debe confundirlo con un informe real.
const marca = `
<style>
  .marca-ejemplo { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 9999; }
  .marca-ejemplo span { transform: rotate(-30deg); font: 800 110px/1 sans-serif; letter-spacing: 0.08em; color: rgba(240, 168, 60, 0.13); }
</style>
<div class="marca-ejemplo" aria-hidden="true"><span>EJEMPLO</span></div>`;
const html = renderInformeHtml(informe).replace('</body>', `${marca}</body>`);

const pdf = new RenderizadorPdf(process.env.CHROME_PATH);
await mkdir(DESTINO, { recursive: true });
await writeFile(new URL('informe-de-ejemplo.pdf', DESTINO), await pdf.renderizar(html));
await pdf.cerrar();
console.log(`frontend/ejemplo/informe-de-ejemplo.pdf · ${informe.conclusion.titulo} · ${informe.hallazgos.length} hallazgos`);
