// Genera informes reales con PlacApi de producción y guarda cada respuesta en backend/.cache-placapi/
// (fuera de git). Si la respuesta ya está guardada, la usa y no gasta créditos.
//
// Uso:
//   INFORME_DOC=<número> npx tsx scripts/informe-real.ts MKN222 basico full
//   (INFORME_DOC solo hace falta para el Full; no lo escribas en un archivo)
//   --refrescar   vuelve a consultar PlacApi aunque haya respuestas guardadas
//
// Las respuestas guardadas no llevan el documento: se borra antes de escribir el archivo.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { obtenerDatosConCreditos, type EntradaInforme } from '../src/consultas/orquestador.js';
import { armarInforme } from '../src/informe/armar.js';
import { RenderizadorPdf } from '../src/pdf/render.js';
import { ClientePlacApi } from '../src/placapi/cliente.js';
import type { FuenteVehicular } from '../src/placapi/tipos.js';
import { renderInformeHtml } from '../src/plantilla/informe-html.js';

const CACHE = new URL('../.cache-placapi/', import.meta.url);
const args = process.argv.slice(2);
const refrescar = args.includes('--refrescar');
const [placa, ...tipos] = args.filter((a) => !a.startsWith('--'));
if (!placa || tipos.length === 0) throw new Error('Uso: scripts/informe-real.ts PLACA basico|full|vin ...');

// La clave se lee de .env a mano: node --env-file corta los valores con "#".
const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])
);
const cliente = new ClientePlacApi({ url: 'https://placapi.com/api', apiKey: env.PLACAPI_KEY!, timeoutMs: 90_000 });

const documento = env.INFORME_DOC ?? process.env.INFORME_DOC ?? '';

/**
 * Borra el documento de la respuesta antes de guardarla: los campos de documento, cualquier texto
 * que lo contenga (la licencia de conducción usa la cédula como número) y la licencia entera,
 * que el informe no usa.
 */
function sinDocumento(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(sinDocumento);
  if (typeof valor === 'string') return documento && valor.includes(documento) ? '[borrado]' : valor;
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor)
      .filter(([k]) => k !== 'licencia')
      .map(([k, v]) => /doc(ument)?(number|numero)|numerodocumento|^documento$/i.test(k) ? [k, '[borrado]'] : [k, sinDocumento(v)]));
  }
  return valor;
}

// Si PlacApi informa el saldo en las cabeceras, se muestra al final.
let saldo: string | null = null;
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (...p: Parameters<typeof fetch>) => {
  const r = await fetchOriginal(...p);
  r.headers.forEach((v, k) => { if (/saldo|balance|credit|remaining/i.test(k)) saldo = `${k}: ${v}`; });
  return r;
};

let consultasPagadas = 0;
// Envuelve cada método del cliente: primero busca la respuesta guardada.
const fuente = new Proxy(cliente, {
  get(destino, prop) {
    const original = Reflect.get(destino, prop) as unknown;
    if (typeof original !== 'function') return original;
    return async (...params: unknown[]) => {
      const clave = createHash('sha256').update(`${String(prop)}:${JSON.stringify(params)}`).digest('hex').slice(0, 16);
      const archivo = new URL(`${placa}-${String(prop)}-${clave}.json`, CACHE);
      if (!refrescar && existsSync(archivo)) return JSON.parse(readFileSync(archivo, 'utf8'));
      const respuesta = await (original as (...p: unknown[]) => Promise<unknown>).apply(destino, params);
      consultasPagadas++;
      mkdirSync(CACHE, { recursive: true });
      writeFileSync(archivo, JSON.stringify(sinDocumento(respuesta), null, 2));
      return respuesta;
    };
  }
}) as FuenteVehicular;

const pdf = new RenderizadorPdf(process.env.CHROME_PATH ?? '/usr/bin/google-chrome-stable');
for (const tipo of tipos) {
  const entrada: EntradaInforme =
    tipo === 'full' ? { tipo: 'full', placa, docType: 'CC', docNumber: documento }
    : tipo === 'vin' ? { tipo: 'vin', vin: placa }
    : { tipo: 'basico', placa };
  if (entrada.tipo === 'full' && !entrada.docNumber) throw new Error('El Full necesita INFORME_DOC');
  try {
    const antes = consultasPagadas;
    const { datos } = await obtenerDatosConCreditos(fuente, entrada);
    const informe = armarInforme(datos, { diasVigencia: 7 });
    const destino = new URL(`../../Informe-${placa}-CSR-${tipo}.pdf`, import.meta.url);
    writeFileSync(destino, await pdf.renderizar(renderInformeHtml(informe)));
    const nuevas = consultasPagadas - antes;
    console.log(`${tipo}: ${informe.conclusion.titulo} · ${informe.hallazgos.length} hallazgos · ${nuevas === 0 ? 'todo desde lo guardado (0 créditos)' : `${nuevas} consultas a PlacApi`}`);
  } catch (err) {
    console.log(`${tipo}: FALLÓ ${(err as Error).message}`);
  }
}
await pdf.cerrar();
if (saldo) console.log(`Saldo según PlacApi (${saldo})`);
