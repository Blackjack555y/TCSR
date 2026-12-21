import type { EstadoConsulta, Hallazgo, Informe, Nivel, NivelGeneral, TipoInforme, Verificacion, Vigencia } from '../dominio/tipos.js';
import { fechaCorta, hoyColombia, sumarDias } from '../reglas/fechas.js';
import { analizarVigencias } from '../reglas/vigencias.js';
import { cssFuentes, logosDataUri } from './assets.js';
import { estilos } from './estilos.js';

// Plantilla del informe en PDF. Mismo esquema de color que la web.
// Orden: decisión primero (conclusión, resumen, hallazgos, pasos), evidencia al final.

const esc = (s: string | number | null | undefined) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Íconos de línea, los mismos de la landing.
const ICONOS = {
  ok: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  revision: '<circle cx="12" cy="12" r="10"/><path d="M12 7v6"/><path d="M12 17h.01"/>',
  na: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  hacer: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  traspaso: '<path d="M7 7h11l-3-3"/><path d="M17 17H6l3 3"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'
};
const icono = (k: keyof typeof ICONOS) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[k]}</svg>`;

const ESTADO: Record<Nivel, { clase: string; texto: string; icono: keyof typeof ICONOS }> = {
  sin_hallazgos: { clase: 'ok', texto: 'Sin hallazgos', icono: 'ok' },
  revision: { clase: 'pending', texto: 'Requiere revisión', icono: 'revision' },
  no_disponible: { clase: 'na', texto: 'No disponible', icono: 'na' },
  alerta: { clase: 'alert', texto: 'Alerta', icono: 'alerta' }
};

const GENERAL: Record<NivelGeneral, { clase: string; icono: keyof typeof ICONOS }> = {
  sin_alertas: { clase: 'ok', icono: 'ok' },
  con_observaciones: { clase: 'na', icono: 'na' },
  revision_recomendada: { clase: 'pending', icono: 'revision' },
  atencion_prioritaria: { clase: 'alert', icono: 'alerta' }
};

const MOTIVO_NO_DISPONIBLE: Record<EstadoConsulta, string> = {
  ok: '',
  error: 'La fuente no respondió',
  no_consultada: 'No incluido en este tipo de informe',
  no_cubierta: 'La fuente no publica este dato'
};

const NOMBRE_INFORME: Record<TipoInforme, string> = { basico: 'Informe Básico', vin: 'Informe por VIN', full: 'Informe Full' };

const estado = (n: Nivel) => {
  const e = ESTADO[n];
  return `<span class="state ${e.clase}">${icono(e.icono)}${e.texto}</span>`;
};

const fechaHora = (iso: string) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));

const fechaCompacta = (iso: string) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

const fechaLarga = (iso: string) =>
  new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', dateStyle: 'long' }).format(new Date(iso));

// ---------------------------------------------------------------------------

/** Datos que solo informan (no se verifican): se muestran con una etiqueta neutra. */
const INFORMATIVAS = new Set<Verificacion['id']>(['avaluo']);
const esInformativa = (v: Verificacion) => INFORMATIVAS.has(v.id) && v.nivel === 'sin_hallazgos';

function chip(v: Verificacion): string {
  const detalle = v.nivel === 'no_disponible' ? v.valor ?? MOTIVO_NO_DISPONIBLE[v.consulta] : v.valor;
  const info = esInformativa(v);
  const e = ESTADO[v.nivel];
  return `<li class="chip ${info ? 'info' : e.clase}">
    <span class="chip-ico">${icono(info ? 'info' : e.icono)}</span>
    <div class="chip-text"><span class="chip-name">${esc(v.nombre)}</span>${detalle ? `<span class="chip-detail">${esc(detalle)}</span>` : ''}</div>
    ${info ? `<span class="state info">${icono('info')}Informativo</span>` : estado(v.nivel)}
  </li>`;
}

const LEYENDA: [Nivel, string][] = [
  ['sin_hallazgos', 'La fuente no mostró problemas'],
  ['revision', 'Verifícalo antes de pagar'],
  ['alerta', 'Resuélvelo antes de seguir'],
  ['no_disponible', 'No tuvimos acceso al dato']
];

function leyenda(vs: Verificacion[]): string {
  return `<ul class="legend">${LEYENDA.map(([n, txt]) => {
    const total = vs.filter((v) => v.nivel === n && !esInformativa(v)).length;
    const e = ESTADO[n];
    return `<li class="legend-item ${e.clase}"><span class="legend-num">${total}</span><span class="legend-text"><strong>${e.texto}</strong><span>${txt}</span></span></li>`;
  }).join('')}</ul>`;
}

function tarjetaVehiculo(inf: Informe): string {
  const dato = (etiqueta: string) => inf.vehiculo.ficha.find((f) => f.etiqueta === etiqueta)?.valor;
  const marca = [dato('Marca'), dato('Línea')].filter((x) => x && x !== '—').join(' ');
  if (!marca) return `<section class="vehicle"><span class="vehicle-desc">${esc(inf.vehiculo.descripcion)}</span></section>`;
  const avaluo = inf.verificaciones.find((v) => v.id === 'avaluo' && v.nivel === 'sin_hallazgos');
  const datos: [string, string | null | undefined][] = [
    ['Modelo', dato('Modelo')], ['Clase', dato('Clase')], ['Color', dato('Color')], ['Servicio', dato('Servicio')],
    ['Propietarios', inf.evidencia.propietarios ? `al menos ${inf.evidencia.propietarios} (historial incompleto)` : null]
  ];
  return `<section class="vehicle-card">
    <div class="vc-main">
      <span class="vc-kicker">Vehículo</span>
      <span class="vc-name">${esc(marca)}</span>
      <dl class="vc-data">${datos.filter(([, v]) => v && v !== '—').map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    </div>
    ${avaluo?.valor ? `<div class="vc-price"><span class="vc-kicker">Valor de referencia</span><span class="vc-price-num">${esc(avaluo.valor.replace(/\s*\(.*\)\s*$/, ''))}</span><span class="vc-price-src">${esc(avaluo.fuente)} · aproximado</span></div>` : ''}
  </section>`;
}

function hallazgo(h: Hallazgo, i: number): string {
  const consultado = h.consultadoEn ? fechaCorta(h.consultadoEn.slice(0, 10)) : '—';
  return `<article class="finding ${ESTADO[h.nivel].clase}">
    <header class="finding-head">
      <span class="finding-num">Hallazgo ${String(i + 1).padStart(2, '0')}</span>
      ${estado(h.nivel)}
    </header>
    <h3>${esc(h.titulo)}</h3>
    <dl>
      <div><dt>${icono('buscar')}Qué encontramos</dt><dd>${esc(h.queEncontramos)}</dd></div>
      <div><dt>${icono('info')}Qué significa</dt><dd>${esc(h.queSignifica)}</dd></div>
      <div class="todo"><dt>${icono('hacer')}Qué hacer</dt><dd>${esc(h.queHacer)}</dd></div>
    </dl>
    <p class="finding-source">Fuente: ${esc(h.fuente)} · Consultado el ${consultado}</p>
  </article>`;
}

function tablaVigencias(titulo: string, filas: Vigencia[], hoy: string, columnaEntidad: string, sinQue: string): string {
  const huecos = analizarVigencias(filas, hoy).huecos;
  if (filas.length === 0) return `<h3 class="ev-title">${titulo}</h3><p class="muted">Sin registros en la fuente.</p>`;
  return `<h3 class="ev-title">${titulo}</h3>
  <table>
    <thead><tr><th>Desde</th><th>Hasta</th><th>${columnaEntidad}</th><th>Estado</th></tr></thead>
    <tbody>${filas.map((f) => {
      const vigente = !!f.desde && !!f.hasta && f.desde <= hoy && hoy <= f.hasta;
      // Hueco que empieza al vencer este registro: va encima, porque las filas van de la más reciente a la más antigua.
      const hueco = f.hasta ? huecos.find((h) => h.desde === sumarDias(f.hasta!, 1)) : undefined;
      const filaHueco = hueco ? `<tr class="gap"><td>${fechaCorta(hueco.desde)}</td><td>${fechaCorta(hueco.hasta)}</td><td colspan="2">${icono('revision')}Sin ${sinQue}: ${hueco.dias} días</td></tr>` : '';
      return `${filaHueco}<tr><td>${fechaCorta(f.desde)}</td><td>${fechaCorta(f.hasta)}</td><td>${esc(f.entidad ?? '—')}</td><td>${vigente ? '<strong class="t-ok">Vigente</strong>' : 'No vigente'}</td></tr>`;
    }).join('')}</tbody>
  </table>`;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const SEVERIDAD: Record<string, string> = { mayor: 'Mayor cuantía (pérdida total)', menor: 'Menor cuantía (reparación)' };

function seccionSiniestros(inf: Informe): string {
  const r = inf.evidencia.siniestrosResumen;
  if (!r) return '';
  const caja = (n: number, titulo: string, txt: string, clase: string) =>
    `<div class="sin-box ${n > 0 ? clase : 'cero'}"><span class="sin-num">${n}</span><span class="sin-txt"><strong>${titulo}</strong><span>${txt}</span></span></div>`;
  const filas = inf.evidencia.siniestros;
  return `<section class="block keep">
  <h2>Siniestros reportados por aseguradoras</h2>
  <div class="sin-resumen">
    ${caja(r.total, 'Total', 'Reclamaciones registradas', 'pending')}
    ${caja(r.mayor, 'Mayor cuantía', 'Pérdida total indemnizada', 'alert')}
    ${caja(r.menor, 'Menor cuantía', 'Reparaciones pagadas', 'pending')}
  </div>
  ${filas.length > 0
    ? `<table><thead><tr><th>Fecha</th><th>Amparo</th><th>Severidad</th></tr></thead><tbody>${filas.map((f) => `<tr><td>${fechaCorta(f.fecha)}</td><td>${esc(f.amparo ?? '—')}</td><td>${esc(SEVERIDAD[f.severidad?.toLowerCase() ?? ''] ?? f.severidad ?? '—')}</td></tr>`).join('')}</tbody></table>`
    : ''}
  <p class="muted sin-nota">Fuente: reclamaciones que reportan las aseguradoras desde 2008. Solo incluye vehículos que estuvieron asegurados y no trae la aseguradora, la póliza ni los valores pagados.</p>
</section>`;
}

function tabla(titulo: string, columnas: string[], filas: string[][]): string {
  return `<h3 class="ev-title">${esc(titulo)}</h3>
  <table>
    <thead><tr>${columnas.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
    <tbody>${filas.map((f) => `<tr>${f.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

// ---------------------------------------------------------------------------

export function renderInformeHtml(inf: Informe): string {
  const logos = logosDataUri();
  const c = inf.conclusion;
  const g = GENERAL[c.nivel];
  const hoy = hoyColombia(new Date(inf.generadoEn));
  const consultaFecha = fechaHora(inf.generadoEn);

  const lineaConteo = [
    c.aspectosAtencion > 0 && `<strong>${c.aspectosAtencion} ${c.aspectosAtencion === 1 ? 'aspecto requiere' : 'aspectos requieren'}</strong> atención`,
    c.noDisponibles > 0 && `${c.noDisponibles} ${c.noDisponibles === 1 ? 'verificación no disponible' : 'verificaciones no disponibles'}`
  ].filter(Boolean).join(' · ') || 'Ningún aspecto requiere atención';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Informe ${esc(inf.vehiculo.placa)} · Carro Sin Rollos</title>
<style>
${cssFuentes()}
${estilos({ placa: inf.vehiculo.placa || NOMBRE_INFORME[inf.tipo], codigo: inf.codigoVerificacion, fecha: fechaLarga(inf.generadoEn) })}
</style>
</head>
<body>

<header class="top">
  <div class="brand"><img class="brand-icon" src="${logos.icono}" alt=""><img class="brand-name" src="${logos.nombre}" alt="Carro Sin Rollos"></div>
  ${inf.vehiculo.placa ? `<div class="plate"><span class="plate-num">${esc(inf.vehiculo.placa)}</span><span class="plate-pais">COLOMBIA</span></div>` : ''}
  <dl class="top-meta">
    <div><dt>Tipo de informe</dt><dd class="doc-type">${NOMBRE_INFORME[inf.tipo]}</dd></div>
    <div><dt>Informe Nº</dt><dd>${esc(inf.codigoVerificacion)}</dd></div>
    ${inf.solicitadoPor ? `<div><dt>Solicitado por</dt><dd class="correo">${esc(inf.solicitadoPor)}</dd></div>` : ''}
    <div><dt>Fecha</dt><dd>${esc(fechaCompacta(inf.generadoEn))}</dd></div>
    <div><dt>Disponible hasta</dt><dd>${esc(fechaCorta(hoyColombia(new Date(inf.venceEn))))}</dd></div>
  </dl>
</header>

${tarjetaVehiculo(inf)}

${inf.parcial ? `<p class="partial">${icono('na')}<span><strong>Informe parcial.</strong> Una o más fuentes no respondieron: esas verificaciones aparecen como "No disponible".</span></p>` : ''}

<section class="conclusion ${g.clase}">
  <p class="kicker">Resultado de la revisión</p>
  <p class="conclusion-title">${icono(g.icono)}${esc(c.titulo)}</p>
  <p class="conclusion-count">${lineaConteo}</p>
  <p class="conclusion-desc">${esc(c.descripcion)}</p>
</section>

<section class="block steps-box keep">
  <h2>Próximos pasos</h2>
  <ol class="steps">${inf.proximosPasos.map((p, i) => `<li><span class="step-num">${i + 1}</span><span>${esc(p)}</span></li>`).join('')}</ol>
</section>

<section class="block">
  <h2>Resumen del vehículo</h2>
  ${leyenda(inf.verificaciones)}
  <ul class="chips">${inf.verificaciones.map(chip).join('')}</ul>
  <p class="note">${icono('na')}<span><strong>No disponible</strong> significa que no tuvimos acceso a ese dato. No significa que no exista un problema.</span></p>
</section>

${seccionSiniestros(inf)}

${inf.hallazgos.length > 0 ? `<section class="block">
  <h2>Hallazgos que requieren atención</h2>
  ${inf.hallazgos.map(hallazgo).join('')}
</section>` : ''}

<section class="block meaning keep">
  <h2>¿Qué significa este informe?</h2>
  ${inf.metodologia.map((m) => `<p>${esc(m)}</p>`).join('')}
</section>

<section class="block evidence">
  <h2>Evidencia y datos consultados</h2>
  <h3 class="ev-title">Ficha del vehículo (RUNT)</h3>
  <table class="ficha"><tbody>${inf.vehiculo.ficha.map((f) => `<tr><th>${esc(f.etiqueta)}</th><td>${esc(f.valor)}</td></tr>`).join('')}</tbody></table>
  ${inf.tipo === 'basico' ? '' : tablaVigencias('Historial de SOAT', inf.evidencia.soat, hoy, 'Aseguradora', 'SOAT')}
  ${inf.tipo === 'basico' ? '' : tablaVigencias('Historial de revisión técnico-mecánica', inf.evidencia.rtm, hoy, 'CDA', 'revisión')}
  ${inf.evidencia.propietarios ? `<h3 class="ev-title">Propietarios</h3><p class="muted">La fuente registra <strong class="t-strong">al menos ${plural(inf.evidencia.propietarios, 'propietario', 'propietarios')}</strong>. El historial completo, con nombres y fechas, está en el certificado de tradición.</p>` : ''}
  ${inf.evidencia.traspasos.length > 0 ? `<h3 class="ev-title">Traspasos registrados</h3><ul class="transfers">${inf.evidencia.traspasos.map((t) => `<li>${icono('traspaso')}<span>Traspaso del <strong>${fechaCorta(t)}</strong></span></li>`).join('')}</ul>` : ''}
  ${(inf.evidencia.accidentes ?? []).length > 0 ? tabla('Accidentes en Bogotá', ['Fecha', 'Gravedad'], inf.evidencia.accidentes.map((r) => [fechaCorta(r.fecha), r.gravedad ?? '—'])) : ''}
  ${inf.evidencia.hurto.length > 0 ? tabla('Registros judiciales de la placa', ['Fecha', 'Categoría', 'Estado'], inf.evidencia.hurto.map((r) => [fechaCorta(r.fecha), r.categoria ?? '—', r.estado ?? '—'])) : ''}
</section>

<footer class="end">
  <p><strong>Código de verificación:</strong> ${esc(inf.codigoVerificacion)}</p>
  <p>Generado el ${esc(consultaFecha)} · Disponible para descarga hasta el ${esc(fechaLarga(inf.venceEn))}</p>
  <p class="muted">Reglas ${esc(inf.versiones.reglas)} · Plantilla ${esc(inf.versiones.plantilla)} · Carro Sin Rollos no es el RUNT ni una entidad oficial.</p>
</footer>

</body>
</html>`;
}
