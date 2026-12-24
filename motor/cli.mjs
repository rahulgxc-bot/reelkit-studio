#!/usr/bin/env node
/**
 * reelkit — editor de reels en local.
 *
 *   reelkit doctor                                  comprueba FFmpeg, Chrome, Whisper…
 *   reelkit instalar-navegador                      descarga chrome-headless-shell (render más rápido)
 *   reelkit editar <video|carpeta> [más vídeos] [--guion g.txt] [--estilo viral] [--nombre X] [--idioma es] [--sin-previas]
 *                                                   quita silencios, transcribe, 3 planes y 3 vistas previas
 *   reelkit orden <id> '<json>' | @orden.json        aplica una orden (zoom, cortar, volumen, efecto, sfx, subtitulos, escena, quitar, musica)
 *   reelkit deshacer <id> · reelkit rehacer <id>
 *   reelkit estilo <id> <limpio|viral|animado>       elige el estilo
 *   reelkit previa <id>                             vista previa rápida del estilo elegido
 *   reelkit render <id>                             vídeo final 1080x1920 a -14 LUFS
 *   reelkit lista · reelkit ver <id>
 *   reelkit escuchar <audio>                        transcribe una orden de voz
 *
 * Los proyectos se guardan en REELKIT_HOME (por defecto ~/ReelKit).
 */
import { readFileSync, existsSync } from 'node:fs';
import { home, config, escribirJSON, H } from './lib/util.mjs';
import * as motor from './index.mjs';

const args = process.argv.slice(2);
const [cmd, ...resto] = args;
const opt = (k) => { const i = resto.indexOf(`--${k}`); return i >= 0 ? resto[i + 1] : undefined; };
const flag = (k) => resto.includes(`--${k}`);
const posicionales = () => resto.filter((x, i) => !x.startsWith('--') && !(i > 0 && resto[i - 1].startsWith('--') && !['--sin-previas'].includes(resto[i - 1])));
const seg = (ms) => `${(ms / 1000).toFixed(1)} s`;

const t0 = Date.now();
function barra({ paso, total, nombre, pct, previa }) {
  if (previa) { process.stdout.write(`\r  vista previa lista (${((Date.now() - t0) / 1000).toFixed(0)} s): ${previa.estilo} → ${previa.ruta}`.padEnd(70) + '\n'); return; }
  process.stdout.write(`\r  [${paso}/${total}] ${nombre} ${pct ? `${pct} %` : ''}`.padEnd(70) + (pct >= 100 ? '\n' : ''));
}

function leerOrden(txt) {
  if (!txt) throw new Error('Falta la orden (JSON o @archivo.json)');
  if (txt.startsWith('@')) return JSON.parse(readFileSync(txt.slice(1), 'utf-8'));
  return JSON.parse(txt);
}

async function main() {
  switch (cmd) {
    case 'doctor': {
      const { checks } = await motor.doctor();
      for (const c of checks) console.log(`${c.ok ? '✓' : '✗'} ${c.nombre}: ${c.detalle}${c.ok ? '' : `\n    → ${c.arreglo}`}`);
      process.exitCode = checks.some((c) => !c.ok && !['gpu', 'cara'].includes(c.id)) ? 1 : 0;
      break;
    }
    case 'instalar-navegador': {
      const r = await motor.instalarNavegador({ onProgreso: (pct) => process.stdout.write(`\r  descargando ${pct} %   `) });
      console.log(`\nListo: ${r}`);
      break;
    }
    case 'editar': {
      const videos = posicionales();
      if (!videos.length) throw new Error('Uso: reelkit editar video.mp4 [--guion g.txt] [--estilo viral]');
      const guionArg = opt('guion');
      const guion = guionArg ? (existsSync(guionArg) ? readFileSync(guionArg, 'utf-8') : guionArg) : undefined;
      if (opt('idioma')) { // idioma del audio para Whisper (el `idioma` de arriba es el del panel)
        const c = JSON.parse(existsSync(H('config.json')) ? readFileSync(H('config.json'), 'utf-8') : '{}');
        escribirJSON(H('config.json'), { ...c, whisper: { ...(c.whisper || {}), idioma: opt('idioma') } });
      }
      const t0 = Date.now();
      const { id, dir } = await motor.crearProyecto({ videos, guion, nombre: opt('nombre') });
      console.log(`Proyecto ${id}\n  ${dir}`);
      const p = await motor.procesar(id, { onProgreso: barra, previas: !flag('sin-previas') });
      if (opt('estilo')) await motor.elegirEstilo(id, opt('estilo'));
      console.log(`\nListo en ${seg(Date.now() - t0)}: ${p.duracion?.toFixed(1)} s de vídeo, ${p.cortes?.numero ?? 0} cortes, Whisper ${p.whisper || 'no'} (${p.idioma})`);
      for (const e of p.estilos) console.log(`  ${e.padEnd(8)} plan: ${dir}/planes/${e}.json\n           previa: ${dir}/previas/${e}.mp4`);
      console.log(`\nSiguiente: reelkit estilo ${id} viral · reelkit orden ${id} '{"tipo":"zoom","t":5}' · reelkit render ${id}`);
      break;
    }
    case 'orden': {
      const [id, txt] = posicionales();
      if (txt === 'deshacer' || txt === 'rehacer') { const r = await motor[txt](id); console.log(r.cambio.descripcion); break; }
      const r = await motor.aplicarOrden(id, leerOrden(txt));
      console.log(`${r.cambio.descripcion} (versión ${r.cambio.version})`);
      break;
    }
    case 'deshacer': case 'rehacer': {
      const r = await motor[cmd](posicionales()[0]);
      console.log(r.cambio.descripcion);
      break;
    }
    case 'estilo': {
      const [id, e] = posicionales();
      await motor.elegirEstilo(id, e);
      console.log(`Estilo: ${e}`);
      break;
    }
    case 'previa': {
      const t0 = Date.now();
      const r = await motor.previsualizar(posicionales()[0], { calidad: 'baja', estilo: opt('estilo'), onProgreso: barra });
      console.log(`\n${r} (${seg(Date.now() - t0)})`);
      break;
    }
    case 'render': {
      const t0 = Date.now();
      const r = await motor.render(posicionales()[0], { calidad: 'final', onProgreso: barra });
      console.log(`\n${r} (${seg(Date.now() - t0)})`);
      break;
    }
    case 'lista': {
      for (const p of await motor.listarProyectos()) console.log(`${p.id}  ${p.estado}  ${p.estilo || '-'}  ${p.nombre}`);
      break;
    }
    case 'ver': {
      const p = await motor.leerProyecto(posicionales()[0]);
      console.log(JSON.stringify(p, null, 2));
      break;
    }
    case 'escuchar': {
      const r = await motor.transcribirFragmento(posicionales()[0]);
      console.log(`${r.texto}  (${r.motor}, ${r.ms} ms)`);
      break;
    }
    default: {
      console.log(readFileSync(new URL(import.meta.url), 'utf-8').split('\n').slice(2, 18).map((l) => l.replace(/^ \* ?/, '')).join('\n'));
      console.log(`\nDatos en: ${home()}  ·  idioma de Whisper: ${config().whisper.idioma || 'auto'}`);
    }
  }
}

main().catch((e) => { console.error(`\nERROR: ${e.message}`); process.exitCode = 1; });
