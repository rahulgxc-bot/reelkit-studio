/** DOCTOR — comprueba lo que hace falta para editar y dice cómo arreglarlo. */
import { platform } from 'node:os';
import { sh, binFfmpeg, binFfprobe, config, home } from './util.mjs';
import { buscarNavegador } from './navegador.mjs';
import { buscarPython, detectarWhisper, motorWhisper } from './transcribir.mjs';
import { existeGsap } from './componer.mjs';

const so = platform();
const instalar = {
  ffmpeg: so === 'win32' ? 'winget install Gyan.FFmpeg' : so === 'darwin' ? 'brew install ffmpeg' : 'sudo apt install ffmpeg',
  python: so === 'win32' ? 'winget install Python.Python.3.12' : so === 'darwin' ? 'brew install python' : 'sudo apt install python3 python3-pip',
  chrome: so === 'win32' ? 'winget install Google.Chrome' : so === 'darwin' ? 'brew install --cask google-chrome' : 'sudo apt install chromium (o npx @puppeteer/browsers install chrome-headless-shell@stable)',
};

function version(bin) {
  const r = sh(bin, ['-version'], { permitirFallo: true });
  return r.status === 0 ? (r.stdout || '').split('\n')[0].replace(/ Copyright.*/, '').trim() : null;
}

export async function doctor() {
  const checks = [];
  const cfg = config();
  const add = (id, nombre, ok, detalle, arreglo = '') => checks.push({ id, nombre, ok: !!ok, detalle, arreglo: ok ? '' : arreglo });

  const vf = version(binFfmpeg());
  add('ffmpeg', 'FFmpeg', vf, vf || 'No está en el PATH', instalar.ffmpeg);
  const vp = version(binFfprobe());
  add('ffprobe', 'FFprobe', vp, vp || 'No está en el PATH (viene con FFmpeg)', instalar.ffmpeg);
  if (vf) {
    const f = sh(binFfmpeg(), ['-hide_banner', '-filters'], { permitirFallo: true }).stdout || '';
    const faltan = ['zscale', 'tonemap', 'loudnorm', 'ebur128', 'sidechaincompress', 'alimiter'].filter((x) => !new RegExp(`\\s${x}\\s`).test(f));
    add('ffmpeg-filtros', 'Filtros de FFmpeg', !faltan.length, faltan.length ? `Faltan: ${faltan.join(', ')}${faltan.includes('zscale') ? ' (sin zscale los vídeos HDR del móvil se ven lavados)' : ''}` : 'zscale, tonemap, loudnorm, ebur128, sidechaincompress y alimiter',
      'Instala una versión "full" de FFmpeg (con libzimg)');
  }

  const nav = buscarNavegador();
  add('navegador', 'Chrome / Edge para el render', nav, nav ? `${nav.ruta} (${nav.origen})` : 'No encuentro Chrome, Chromium ni Edge (ni en la caché de puppeteer). Sin navegador no se pueden renderizar las animaciones.',
    `reelkit instalar-navegador (descarga chrome-headless-shell, ~100 MB), ${instalar.chrome}, o pon la ruta en ${home()}/config.json → "chrome"`);
  if (nav && !nav.rapido) add('navegador-rapido', 'Render rápido (opcional)', true, 'Se usa el Chrome normal: va bien pero más lento. "reelkit instalar-navegador" descarga chrome-headless-shell, que captura varias veces más rápido.');
  add('gsap', 'Dependencias de Node', existeGsap(), existeGsap() ? 'gsap, puppeteer-core' : 'Falta node_modules', 'npm install');

  const py = buscarPython();
  add('python', 'Python 3', py, py ? `${py.cmd} ${py.version}` : 'No encuentro python (hace falta para Whisper local)', instalar.python);
  const w = py ? detectarWhisper() : null;
  const motor = motorWhisper();
  const local = w ? ['faster-whisper', 'openai-whisper'].filter((k) => w[k]) : [];
  add('whisper', 'Whisper (transcripción)', motor, motor === 'api' ? `API de OpenAI (clave en config.json)${local.length ? `; local también: ${local.join(', ')}` : ''}`
    : local.length ? `Local: ${local.join(' y ')} (se usa ${motor}), calidad ${cfg.whisper.calidad || 'equilibrada'}${cfg.whisper.modelo ? ` (modelo ${cfg.whisper.modelo})` : ''}, idioma ${cfg.whisper.idioma || 'auto'}` : 'No hay Whisper local ni clave de OpenAI',
    'pip install faster-whisper (la primera vez descarga el modelo, ~460 MB para "small")');
  add('gpu', 'GPU NVIDIA (opcional)', true, w?.cuda ? 'Sí: Whisper irá rápido' : 'No hay CUDA: Whisper va en la CPU (unos segundos por cada 10 s de vídeo con "small")');
  add('cara', 'Detección de cara (opcional)', true, w?.cv2 ? 'OpenCV: los subtítulos se colocan según la cara y los vídeos horizontales la siguen al pasar a 9:16' : 'Sin OpenCV: se supone la cara arriba y los vídeos horizontales van sobre fondo desenfocado (pip install opencv-python)');

  const claves = cfg.claves || {};
  for (const [id, nombre, uso] of [['openai', 'OpenAI', 'transcribir rápido'], ['elevenlabs', 'ElevenLabs', 'efectos de sonido (con su plan gratis no se puede usar en contenido comercial)'], ['apimart', 'APIMart', 'imágenes y vídeos con IA']]) {
    if (claves[id]) add(`clave-${id}`, `Clave de ${nombre}`, true, `Configurada (${uso})`);
  }
  add('home', 'Carpeta de datos', true, home());
  return { checks };
}
