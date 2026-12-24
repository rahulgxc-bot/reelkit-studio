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

// Idioma de los textos: 'es' (por defecto, el de la CLI y el MCP) o 'en' (el panel en inglés).
export async function doctor({ idioma = 'es' } = {}) {
  const checks = [];
  const cfg = config();
  const en = idioma === 'en';
  const tr = (es, eng) => (en ? eng : es);
  const y = tr(' y ', ' and ');
  const add = (id, nombre, ok, detalle, arreglo = '') => checks.push({ id, nombre, ok: !!ok, detalle, arreglo: ok ? '' : arreglo });

  const vf = version(binFfmpeg());
  add('ffmpeg', 'FFmpeg', vf, vf || tr('No está en el PATH', 'Not in your PATH'), instalar.ffmpeg);
  const vp = version(binFfprobe());
  add('ffprobe', 'FFprobe', vp, vp || tr('No está en el PATH (viene con FFmpeg)', 'Not in your PATH (it comes with FFmpeg)'), instalar.ffmpeg);
  if (vf) {
    const f = sh(binFfmpeg(), ['-hide_banner', '-filters'], { permitirFallo: true }).stdout || '';
    const faltan = ['zscale', 'tonemap', 'loudnorm', 'ebur128', 'sidechaincompress', 'alimiter'].filter((x) => !new RegExp(`\\s${x}\\s`).test(f));
    add('ffmpeg-filtros', tr('Filtros de FFmpeg', 'FFmpeg filters'), !faltan.length, faltan.length
      ? `${tr('Faltan', 'Missing')}: ${faltan.join(', ')}${faltan.includes('zscale') ? tr(' (sin zscale los vídeos HDR del móvil se ven lavados)', ' (without zscale, HDR phone videos look washed out)') : ''}`
      : `zscale, tonemap, loudnorm, ebur128, sidechaincompress${y}alimiter`,
    tr('Instala una versión "full" de FFmpeg (con libzimg)', 'Install a "full" FFmpeg build (with libzimg)'));
  }

  const nav = buscarNavegador();
  add('navegador', tr('Chrome / Edge para el render', 'Chrome / Edge for rendering'), nav, nav ? `${nav.ruta} (${nav.origen})` : tr('No encuentro Chrome, Chromium ni Edge (ni en la caché de puppeteer). Sin navegador no se pueden renderizar las animaciones.', "Can't find Chrome, Chromium or Edge (not even in the puppeteer cache). Without a browser, animations can't be rendered."),
    tr(`reelkit instalar-navegador (descarga chrome-headless-shell, ~100 MB), ${instalar.chrome}, o pon la ruta en ${home()}/config.json → "chrome"`,
      `reelkit instalar-navegador (downloads chrome-headless-shell, ~100 MB), ${instalar.chrome}, or set the path in ${home()}/config.json → "chrome"`));
  if (nav && !nav.rapido) add('navegador-rapido', tr('Render rápido (opcional)', 'Fast render (optional)'), true, tr('Se usa el Chrome normal: va bien pero más lento. "reelkit instalar-navegador" descarga chrome-headless-shell, que captura varias veces más rápido.', 'Using regular Chrome: it works, just slower. "reelkit instalar-navegador" downloads chrome-headless-shell, which captures several times faster.'));
  add('gsap', tr('Dependencias de Node', 'Node dependencies'), existeGsap(), existeGsap() ? 'gsap, puppeteer-core' : tr('Falta node_modules', 'node_modules is missing'), 'npm install');

  const py = buscarPython();
  add('python', 'Python 3', py, py ? `${py.cmd} ${py.version}` : tr('No encuentro python (hace falta para Whisper local)', "Can't find python (needed for local Whisper)"), instalar.python);
  const w = py ? detectarWhisper() : null;
  const motor = motorWhisper();
  const local = w ? ['faster-whisper', 'openai-whisper'].filter((k) => w[k]) : [];
  const calidad = cfg.whisper.calidad || 'equilibrada';
  const calidadTxt = en ? ({ rapida: 'fast', equilibrada: 'balanced', maxima: 'maximum' }[calidad] || calidad) : calidad;
  add('whisper', tr('Whisper (transcripción)', 'Whisper (transcription)'), motor, motor === 'api'
    ? `${tr('API de OpenAI (clave en config.json)', 'OpenAI API (key in config.json)')}${local.length ? `${tr('; local también', '; also local')}: ${local.join(', ')}` : ''}`
    : local.length
      ? `Local: ${local.join(y)} (${tr('se usa', 'using')} ${motor}), ${tr('calidad', 'quality')} ${calidadTxt}${cfg.whisper.modelo ? ` (${tr('modelo', 'model')} ${cfg.whisper.modelo})` : ''}, ${tr('idioma', 'language')} ${cfg.whisper.idioma || 'auto'}`
      : tr('No hay Whisper local ni clave de OpenAI', 'No local Whisper and no OpenAI key'),
    tr('pip install faster-whisper (la primera vez descarga el modelo, ~460 MB para "small")', 'pip install faster-whisper (the first run downloads the model, ~460 MB for "small")'));
  add('gpu', tr('GPU NVIDIA (opcional)', 'NVIDIA GPU (optional)'), true, w?.cuda ? tr('Sí: Whisper irá rápido', 'Yes: Whisper will be fast') : tr('No hay CUDA: Whisper va en la CPU (unos segundos por cada 10 s de vídeo con "small")', 'No CUDA: Whisper runs on the CPU (a few seconds per 10 s of video with "small")'));
  add('cara', tr('Detección de cara (opcional)', 'Face detection (optional)'), true, w?.cv2
    ? tr('OpenCV: los subtítulos se colocan según la cara y los vídeos horizontales la siguen al pasar a 9:16', 'OpenCV: captions are placed around your face, and horizontal videos follow it when reframed to 9:16')
    : tr('Sin OpenCV: se supone la cara arriba y los vídeos horizontales van sobre fondo desenfocado (pip install opencv-python)', 'No OpenCV: the face is assumed to be at the top and horizontal videos go on a blurred background (pip install opencv-python)'));

  const claves = cfg.claves || {};
  for (const [id, nombre, uso, usoEn] of [['openai', 'OpenAI', 'transcribir rápido', 'fast transcription'], ['elevenlabs', 'ElevenLabs', 'efectos de sonido (con su plan gratis no se puede usar en contenido comercial)', 'sound effects (its free plan cannot be used for commercial content)'], ['apimart', 'APIMart', 'imágenes y vídeos con IA', 'AI images and videos']]) {
    if (claves[id]) add(`clave-${id}`, tr(`Clave de ${nombre}`, `${nombre} key`), true, `${tr('Configurada', 'Set up')} (${tr(uso, usoEn)})`);
  }
  add('home', tr('Carpeta de datos', 'Data folder'), true, home());
  return { checks };
}
