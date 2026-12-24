// Convierte órdenes y eventos del plan en textos cortos: "Zoom en 12,0 s".
import { t, seg, nombrePieza } from '../ui.js';

const genero = (g) => { const k = `bienvenida.gustos.generos.${g}`; return t(k) !== k ? t(k) : g; };

export function nombreEvento(ev) {
  if (!ev) return t('acciones.efectos.zoom');
  const nombre = ev.params?.nombre || ev.nombre;
  if (ev.tipo === 'efecto' && nombre) return t(`acciones.efectos.${nombre}`) !== `acciones.efectos.${nombre}` ? t(`acciones.efectos.${nombre}`) : nombre;
  if (ev.tipo === 'sfx') return `${t('acciones.efectos.sfx')} · ${nombrePieza('sonidos', ev.params?.sonido)}`.trim();
  if (ev.tipo === 'escena') return `${t('acciones.efectos.escena')} · ${nombrePieza('escenas', ev.params?.escena)}`;
  if (ev.tipo === 'gancho') return t('acciones.efectos.gancho');
  const k = `acciones.efectos.${ev.tipo}`;
  return t(k) !== k ? t(k) : ev.tipo;
}

export function iconoOrden(orden) {
  return {
    zoom: 'zoom', cortar: 'tijeras', volumen: 'volumen', efecto: 'rayo', sfx: 'onda', escena: 'escena',
    subtitulos: 'sub', quitar: 'papelera', musica: 'musica', deshacer: 'deshacer', rehacer: 'rehacer',
  }[orden.tipo] || 'varita';
}

export function describir(orden, plan) {
  const o = orden;
  switch (o.tipo) {
    case 'zoom':
      return o.dur && o.dur > 1.2 ? t('acciones.zoomRango', { desde: seg(o.t), hasta: seg(o.t + o.dur) }) : t('acciones.zoom', { t: seg(o.t) });
    case 'cortar':
      return t('acciones.cortar', { desde: seg(o.desde), hasta: seg(o.hasta) });
    case 'volumen': {
      const v = { pista: t(`acciones.pistas.${o.pista}`), signo: o.db > 0 ? '+' : '−', db: seg(Math.abs(o.db), 0) };
      return o.desde !== undefined ? t('acciones.volumenRango', { ...v, desde: seg(o.desde), hasta: seg(o.hasta) }) : t('acciones.volumen', v);
    }
    case 'efecto':
      return t('acciones.efecto', { nombre: nombreEvento({ tipo: 'efecto', params: { nombre: o.nombre } }) + (o.params?.texto ? ` ${t('acciones.cita', { texto: o.params.texto })}` : ''), t: seg(o.t) });
    case 'sfx':
      return t('acciones.sfx', { sonido: nombrePieza('sonidos', o.sonido), t: seg(o.t) });
    case 'escena':
      return t('acciones.escena', { escena: nombrePieza('escenas', o.params?.escena), t: seg(o.t) });
    case 'subtitulos': {
      const p = o.params || {};
      const y0 = Number(plan?.subtitulos?.posicionY ?? 0.7);
      const partes = [];
      if (p.posicionY !== undefined) partes.push(p.posicionY === 0.5 ? t('acciones.subtitulosCentro') : p.posicionY < y0 ? t('acciones.subtitulosArriba') : t('acciones.subtitulosAbajo'));
      if (p.escala !== undefined) partes.push(p.escala >= (plan?.subtitulos?.escala ?? 1) ? t('acciones.subtitulosGrandes') : t('acciones.subtitulosPequenos'));
      if (p.visibles === false) partes.push(t('acciones.subtitulosOcultos'));
      if (p.visibles === true) partes.push(t('acciones.subtitulosVisibles'));
      if (p.estilo) partes.push(t('acciones.subtitulosEstilo', { estilo: nombrePieza('subtitulos', p.estilo) }));
      return t('acciones.subtitulos', { detalle: partes.join(t('acciones.y')) });
    }
    case 'quitar': {
      const ev = plan?.eventos?.find((e) => e.id === o.id);
      return t('acciones.quitar', { nombre: ev ? `${nombreEvento(ev).toLowerCase()} (${seg(ev.t)} s)` : o.id });
    }
    case 'musica':
      return o.params?.genero === 'ninguna' ? t('acciones.musicaNinguna') : t('acciones.musica', { genero: genero(o.params?.genero || '') });
    case 'deshacer': return t('acciones.deshacer');
    case 'rehacer': return t('acciones.rehacer');
    default: return o.tipo;
  }
}
