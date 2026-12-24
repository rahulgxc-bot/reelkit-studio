// Intérprete de órdenes por reglas, en español y en inglés (se pueden mezclar).
// interpretar(texto, { duracion, plan?, actual?, idioma? }) → { ordenes: [...], dudas?: "..." }
//
// - duracion: duración del vídeo final en segundos (para validar tiempos y "al final").
// - plan: plan.json actual (para "quita el último efecto", subtítulos relativos…).
// - actual: segundo en el que está el reproductor (para "aquí" / "ahora").
// - idioma: idioma del panel ('es', 'en', 'de'…). Las dudas salen en el idioma de la frase; si la frase no deja
//   claro el idioma ("zoom 12s"), en este. Por defecto, español. Las reglas entienden español e inglés; con el
//   panel en otro idioma, las dudas usan su i18n/<idioma>.json → "ordenes" (o el inglés si falta un texto).
//
// El inglés no duplica reglas: normalizar() traduce las palabras inglesas a las españolas que ya entienden
// las reglas ("lower the music" → "baja the musica", "cut from 30 to 35" → "corta del 30 a 35").
//
// Sin dependencias. Las preguntas de duda salen de i18n/<idioma>.json → "ordenes".

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const IDIOMAS = ['es', 'en']; // idiomas que entienden las reglas
const TEXTOS = {};
let archivosI18n = [];
try { archivosI18n = readdirSync(join(AQUI, '..', 'i18n')).filter((f) => /^[a-z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)); } catch { /* */ }
for (const idioma of new Set([...IDIOMAS, ...archivosI18n])) {
  try {
    TEXTOS[idioma] = JSON.parse(readFileSync(join(AQUI, '..', 'i18n', `${idioma}.json`), 'utf8')).ordenes || {};
  } catch { TEXTOS[idioma] = {}; /* sin i18n: se usan los textos de reserva */ }
}

// Reserva en inglés por si falta un texto en i18n/en.json.
const RESERVA_EN = {
  vacio: 'Type or say what you want to change.',
  noEntiendo: 'I didn\'t get that. Try something like “zoom in at second 12”.',
  zoomFuera: 'I can only zoom in (it goes back on its own). Try “zoom in at 12”.',
};

function txt(idioma, clave, vars = {}, reserva = '') {
  const plantilla = (idioma !== 'es' && (TEXTOS[idioma]?.[clave] || RESERVA_EN[clave])) || TEXTOS.es?.[clave] || reserva || clave;
  return plantilla.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

const fmtEn = (n) => (Math.round(n * 10) / 10).toFixed(1);
const fmtEs = (n) => fmtEn(n).replace('.', ',');

// ───────────────────────────── vocabulario ─────────────────────────────

export const SONIDOS = ['whoosh', 'golpe', 'pop', 'ding', 'click'];
export const ESCENAS_CONOCIDAS = ['comunidad', 'crecimiento', 'embudo', 'calendario', 'tiempo', 'mensajes', 'nota', 'dinero', 'idea', 'pasos', 'antes-despues', 'celebracion', 'paisaje'];
export const ESTILOS_ESCENA = ['papel', 'neon', 'tiza', 'acuarela', 'oleo', 'plano'];
export const GENEROS = ['lofi', 'electronica', 'hiphop', 'ambiente', 'pop', 'piano', 'acustica', 'funk'];

// Palabras que el corrector difuso puede reconstruir (faltas de 1-2 letras).
const VOCABULARIO = [
  'zoom', 'flash', 'whip', 'barrido', 'palabra', 'gigante', 'sonido', 'sonidos', 'whoosh', 'golpe',
  'escena', 'animacion', 'musica', 'volumen', 'subtitulos', 'subtitulo', 'corta', 'cortar', 'quita',
  'quitar', 'elimina', 'eliminar', 'borra', 'borrar', 'mete', 'anade', 'sube', 'subir', 'baja', 'bajar',
  'segundo', 'segundos', 'principio', 'final', 'ultimo', 'ultima', 'efecto', 'efectos', 'arriba', 'abajo',
  'grandes', 'pequenos', 'entre', 'desde', 'hasta', 'durante', 'minuto', 'minutos', 'cancion', 'fondo',
  'texto', 'destello', 'transicion', 'impacto', 'deshaz', 'deshacer', 'rehaz', 'rehacer', 'acerca',
  'agrega', 'coloca', 'pantalla', 'zooms', 'flashes', 'escenas', 'barridos', 'completa', 'tarjeta', 'medio', 'centro', 'inicio', 'fuerte', 'suave',
];

const NUMEROS = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
  nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16,
  diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80,
  noventa: 90,
};
const DECENAS = new Set(['treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']);

// ───────────────────────────── normalización ─────────────────────────────

function sinAcentos(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function levenshtein(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = tmp;
    }
  }
  return fila[b.length];
}

// Palabras reales que se parecen a una del vocabulario y NO hay que tocar.
const NO_CORREGIR = new Set([
  'sabe', 'pone', 'poner', 'ponga', 'ponlo', 'ponla', 'ponle', 'ponme', 'meter', 'metele', 'baje', 'suba',
  'bajo', 'baja', 'alto', 'alta', 'altos', 'bajos', 'hasta', 'esta', 'este', 'esto', 'toda', 'todo', 'todos',
  'lado', 'mismo', 'misma', 'fino', 'fina', 'zona', 'pasa', 'pasa', 'para', 'pero', 'poco', 'poca', 'mucho',
  'cada', 'otra', 'otro', 'tambien', 'luego', 'despues', 'ahora', 'aqui', 'ella', 'ellos', 'mas', 'menos',
  'final', 'finales', 'ultimos', 'ultimas', 'primeros', 'primeras', 'grande', 'grandes', 'medio', 'media', 'suave', 'fuerte', 'cosa', 'nota',
]);

function corregirPalabra(p) {
  if (p.length < 4 || /\d/.test(p) || NO_CORREGIR.has(p) || VOCABULARIO.includes(p)) return p;
  let mejor = p;
  let distMejor = 99;
  const max = p.length >= 7 ? 2 : 1;
  for (const v of VOCABULARIO) {
    const d = levenshtein(p, v);
    if (d <= max && d < distMejor) {
      mejor = v;
      distMejor = d;
    }
  }
  return mejor;
}

// Convierte "treinta y cinco" → 35, "doce y medio" → 12.5 (solo números sueltos en palabras).
function numerosEnPalabras(s) {
  const tokens = s.split(' ');
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t in NUMEROS && !(t === 'un' || t === 'una' || t === 'uno') ) {
      let valor = NUMEROS[t];
      if (DECENAS.has(t) && tokens[i + 1] === 'y' && tokens[i + 2] in NUMEROS && NUMEROS[tokens[i + 2]] < 10) {
        valor += NUMEROS[tokens[i + 2]];
        i += 2;
      }
      out.push(String(valor));
      continue;
    }
    // "un segundo" / "un minuto" → 1 cuando va con unidad de tiempo
    if ((t === 'un' || t === 'uno') && /^(segundo|minuto|min|db)$/.test(tokens[i + 1] || '')) {
      out.push('1');
      continue;
    }
    out.push(t);
  }
  return out.join(' ');
}

// Primer paso, común a los dos idiomas: minúsculas, sin tildes ni comillas, decimales con punto.
function limpiar(texto) {
  let s = sinAcentos(String(texto || '').toLowerCase());
  s = s.replace(/(\d)\s*(?:''|")/g, '$1 s');
  s = s.replace(/[«»“”"'‘’]/g, ' '); // las citas se leen del texto original
  s = s.replace(/(\d),(\d)/g, '$1.$2'); // 12,5 → 12.5
  s = s.replace(/[¿?¡!]/g, ' ');
  s = s.replace(/(\d)\s*(s|seg|segs|sg|sgs|segundos?)\b/g, '$1 segundo');
  s = s.replace(/(\d)\s*(min|mins|minutos?)\b/g, '$1 minuto');
  return s.replace(/\s+/g, ' ').trim();
}

// ───────────────────────────── idioma de la frase ─────────────────────────────

const MARCAS_EN = new Set(('the at add put insert place remove delete erase cut trim lower raise turn music voice captions caption ' +
  'subtitles subtitle sound sounds effect effects last undo redo giant huge big word text from to second seconds sec secs make up ' +
  'down bigger smaller louder quieter softer stronger scene scenes animation with without please all every and of in on it more ' +
  'less mute between then here now start beginning end can you could change set give want style song background full screen ' +
  'higher top bottom center centre middle move little bit lot much before after minute minutes half use show hide shake hit bell ' +
  'for this that i is my get rid take out off strong soft gentle subtle add some zooms').split(' '));
const MARCAS_ES = new Set(('el la los las en pon ponme ponle ponlo quita quitar corta cortar sube baja del al musica voz subtitulos ' +
  'subtitulo sonido efecto efectos ultimo ultima de un una segundo segundos y con sin mas menos que lo mete anade elimina borra deshaz ' +
  'rehaz desde hasta entre principio aqui ahora escena palabra gigante grande arriba abajo fuerte suave poco mucho por para haz hazlo ' +
  'dame quiero todos todas minuto medio cancion fondo estilo es este esta eso esto otra otro mejor cambia subele bajale cortame').split(' '));

/** 'es' | 'en' según las palabras de la frase; si empata, `preferido` (o 'es'). */
export function detectarIdioma(texto, preferido) {
  let en = 0;
  let es = 0;
  for (const p of sinAcentos(String(texto || '').toLowerCase()).split(/[^a-z0-9ñ]+/)) {
    if (MARCAS_EN.has(p)) en++;
    if (MARCAS_ES.has(p)) es++;
  }
  if (en > es) return 'en';
  if (es > en) return 'es';
  if (IDIOMAS.includes(preferido)) return preferido;
  return preferido && TEXTOS[preferido] ? 'en' : 'es'; // panel en otro idioma (de, fr…): las reglas, en inglés
}

// ───────────────────────────── inglés → reglas ─────────────────────────────
// Cada regla cambia palabras inglesas por las españolas que ya entiende el intérprete. Solo palabras que no
// existen en español (o frases enteras): así una orden en español no cambia, y mezclar idiomas funciona.

const NUMEROS_EN = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const UNIDADES_EN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };

function numerosIngleses(s) {
  s = s.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ](one|two|three|four|five|six|seven|eight|nine)\b/g,
    (_, d, u) => String(NUMEROS_EN[d] + UNIDADES_EN[u]));
  s = s.replace(/\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/g,
    (n) => String(NUMEROS_EN[n]));
  // "one" solo es 1 con unidad: "the last one" no es un tiempo
  return s.replace(/(?<!\bhalf )\b(?:one|a) (seconds?|secs?|minutes?|db)\b/g, '1 $1');
}

// Escenas y estilos de escena: solo cuando la frase habla de una escena ("money" en una palabra gigante no es una escena).
const ESCENAS_EN = [
  [/\bbefore(?: and |\/| |-)after\b/g, 'antes-despues'],
  [/\bcommunity\b/g, 'comunidad'],
  [/\b(?:growth|growing|chart|graph)\b/g, 'crecimiento'],
  [/\bfunnel\b/g, 'embudo'],
  [/\b(?:calendar|schedule)\b/g, 'calendario'],
  [/\b(?:clock|time)\b/g, 'tiempo'],
  [/\b(?:messages|message|chat|dms?)\b/g, 'mensajes'],
  [/\bnotes?\b/g, 'nota'],
  [/\b(?:money|savings|cash)\b/g, 'dinero'],
  [/\b(?:lightbulb|light bulb)\b/g, 'idea'],
  [/\b(?:steps|checklist|list)\b/g, 'pasos'],
  [/\b(?:celebration|party|confetti)\b/g, 'celebracion'],
  [/\b(?:landscape|scenery)\b/g, 'paisaje'],
  [/\bpaper\b/g, 'papel'],
  [/\bchalk(?:board)?\b/g, 'tiza'],
  [/\bwater ?colou?rs?\b/g, 'acuarela'],
  [/\boil(?: paint(?:ing)?)?\b/g, 'oleo'],
  [/\bflat\b/g, 'plano'],
];
const NOMBRES_ESCENA_EN = {
  'antes-despues': 'before and after', comunidad: 'community', crecimiento: 'growth', embudo: 'funnel', calendario: 'calendar',
  tiempo: 'time', mensajes: 'messages', nota: 'note', dinero: 'money', idea: 'idea', pasos: 'steps', celebracion: 'celebration',
  paisaje: 'landscape',
};

// Un tiempo en inglés, antes de traducir: "0:30", "12.5", "second 12", "12 seconds"
const T_EN = String.raw`(?:the )?(?:second |sec )?(?:\d+:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?)(?: ?(?:seconds?|secs?|segundo))?`;
const ANTES_DE_NUMERO = String.raw`(?= (?:the |el )?(?:segundo |minuto )?\d)`;

const INGLES = [
  // zoom
  [/\b(?:zoom(?:s|ing)?(?: back)?[- ]out|pull(?:s)? (?:back|out))\b/g, 'zoom alejar'],
  [/\b(?:zoom(?:s|ing)?[- ]in(?:to)?|punch(?:es)?[- ]in)\b/g, 'zoom'],
  // efectos y sonidos
  [/\b(?:camera|screen) shake\b|\bshak(?:e|es|ing)\b/g, 'sacudida'],
  [/\bwhip[- ]?pans?\b/g, 'whip'],
  [/\btransitions\b/g, 'barridos'],
  [/\btransition\b/g, 'transicion'],
  [/\bsound (?:effects?|fx)\b|\bsfx\b/g, 'sonido'],
  // pistas
  [/\b(?:background music|music track|soundtrack|songs?|bgm)\b/g, 'musica'],
  [/\bmusic\b/g, 'musica'],
  [/\b(?:voice(?:[- ]?over)?|vocals?|speech|narration|dialog(?:ue)?|talking)(?: track)?\b/g, 'voz'],
  [/\b(?:no|without|hide(?: the)?|turn off(?: the)?) (?:captions?|subtitles?|subs)\b/g, 'quita subtitulos'],
  [/\b(?:turn on|switch on|bring back|unhide|show)\b(?=.*\b(?:captions?|subtitles?|subs)\b)/g, 'muestra'],
  [/\b(?:captions?|subtitles?|subs)\b/g, 'subtitulos'],
  [/\bdecibels?\b/g, 'db'],
  // palabra gigante
  [/\bin (?:big|giant|huge|large|massive)(?: (?:letters|text|type))?\b/g, 'en grande'],
  [/\b(?:giant|huge|big|large|massive|enormous|xl)[- ](?:words?|text|title|letters?)\b/g, 'palabra gigante'],
  [/\b(?:with )?the word\b/g, 'la palabra'],
  [/\b(?:with )?the text\b/g, 'el texto'],
  [/\b(?:that says|saying|that reads)\b/g, 'que diga'],
  // tiempos y duraciones
  [/\b(?:half a|a half|half) (?:second|sec)\b/g, '0.5 segundo'],
  [/\band a half\b/g, 'y medio'],
  [/\b(?:a|an) (\d+(?:\.\d+)?)[- ]?(?:seconds?|secs?)(?: long)?\b(?! mark)/g, 'durante $1 segundo'],
  [/\b(\d+(?:\.\d+)?)[- ]?(?:seconds?|secs?|segundo) long\b/g, 'durante $1 segundo'],
  [/\b(?:lasting|for)(?= (?:\d|0\.5))/g, 'durante'],
  [/(\d)\s*-?\s*(?:seconds?|secs?)\b/g, '$1 segundo'],
  [/\b(?:seconds?|secs?)\b/g, 'segundo'],
  [/(\d)\s*(?:minutes?|mins?)\b/g, '$1 minuto'],
  [/\bminutes?\b/g, 'minuto'],
  [/\b(?:the )?first segundo\b/g, 'los primeros 1 segundo'],
  [/\b(?:the )?last segundo\b/g, 'los ultimos 1 segundo'],
  [/\b(?:the )?first (\d+(?:\.\d+)?) segundo/g, 'los primeros $1 segundo'],
  [/\b(?:(?:the )?last|the final) (\d+(?:\.\d+)?) segundo/g, 'los ultimos $1 segundo'],
  [new RegExp(String.raw`\bfrom (${T_EN}) (?:to|until|till|through) the (?:very )?end\b`, 'g'), 'desde $1 hasta el final'],
  [new RegExp(String.raw`\b(?:from|starting at) (${T_EN}) (?:on|onwards?)\b`, 'g'), 'a partir del $1'],
  [/\b(?:everything |anything |all )?after\b/g, 'a partir del'],
  [/\b(?:everything |anything |all )?before\b/g, 'hasta'],
  [/\b(?:everything |anything |all )from\b/g, 'desde'],
  [/\b(?:at|from|in) the (?:very )?(?:start|beginning)(?: of the video)?\b|\bat (?:the )?start\b/g, 'al principio'],
  [/\b(?:at|in) the (?:very )?end(?: of the video)?\b/g, 'al final'],
  [/\b(?:to|until|till|through) the (?:very )?end\b/g, 'hasta el final'],
  [/\b(?:right here|here|right now|now|at this (?:point|moment|second|spot)|where i am|at the (?:playhead|cursor))\b/g, 'aqui'],
  [/\b(?:up to|until|till)\b/g, 'hasta'],
  // volumen y posición
  [/\b(?:turn|switch|shut) (?:off|out)\b/g, 'quita'],
  [/\b(?:turn|switch) ((?:the |my )?\w+) off\b/g, 'quita $1'],
  [/\b(?:turn|bring|crank|pump|dial|tone|push|move|nudge|shift|put|get) ((?:the |my |your |it |them )?(?:\w+ ){0,2}?)(up|down)\b/g,
    (_, medio, dir) => `${dir === 'up' ? 'sube' : 'baja'} ${medio}`],
  [/\btoo (?:loud|high|strong)\b/g, 'mas baja'],
  [/\btoo (?:quiet|low|soft)\b/g, 'mas alta'],
  [/(?<!\bal )(?:\b(?:at|to|by) )?\b(\d+(?:\.\d+)?) ?%/g, (_, n) => `al ${Number(n) < 100 ? 100 + Number(n) : n}%`],
  [/\blouder\b/g, 'mas alta'],
  [/\bquieter\b/g, 'mas baja'],
  [/\b(?:softer|weaker|gentler|lighter|subtler|smoother)\b/g, 'mas suave'],
  [/\b(?:stronger|harder|punchier)\b/g, 'mas fuerte'],
  [/\b(?:bigger|larger)\b/g, 'mas grande'],
  [/\bsmaller\b/g, 'mas pequeno'],
  [/\bhigher\b/g, 'mas arriba'],
  [/\b(?:(?:to|at|on) )?(?:the )?(?:very )?top(?: of the screen)?\b/g, 'arriba del todo'],
  [/\b(?:(?:to|at|on) )?(?:the )?(?:very )?bottom(?: of the screen)?\b/g, 'abajo del todo'],
  [/\b(?:in the )?(?:center|centre|middle|centered|centred)\b/g, 'centro'],
  [/\b(?:up|raise|increase|boost|amplify)\b/g, 'sube'],
  [/\b(?:down|lower|decrease|lessen|duck)\b/g, 'baja'],
  // verbos
  [/\b(?:mute|remove|delete|erase|clear|get rid of|take (?:out|off|away)|kill|lose|hide)\b/g, 'quita'],
  [/\b(?:cut(?: out| away)?|trim|chop|snip)\b/g, 'corta'],
  [/\b(?:undo(?: that| it| this)?|go back|revert|step back)\b/g, 'deshaz'],
  [/\bredo\b/g, 'rehaz'],
  [/\b(?:add|put|insert|place|throw in|drop in|give me|i want|i d like|i would like|we need|use|apply|set|make|create|include|change|switch(?: to)?|swap|replace)\b/g, 'pon'],
  // cantidades y adjetivos
  [/\b(?:a (?:little )?bit|a little|slightly|a touch|a tad|somewhat)\b/g, 'un poco'],
  [/\b(?:a lot|way|much|lots|heavily|really)\b/g, 'mucho'],
  [/\bmore\b/g, 'mas'],
  [/\b(?:less|fewer)\b/g, 'menos'],
  [/\bbig\b/g, 'grande'],
  [/\b(?:strong|hard|punchy|dramatic|intense|aggressive)\b/g, 'fuerte'],
  [/\b(?:soft|gentle|subtle|light|slight|smooth|slow)\b/g, 'suave'],
  [/\b(?:small|tiny)\b/g, 'pequeno'],
  [/\bgiant\b/g, 'gigante'],
  [/\b(?:huge|enormous|massive)\b/g, 'enorme'],
  [/\bwords?\b/g, 'palabra'],
  [/\btext\b/g, 'texto'],
  // sonidos
  [/\b(?:hit|punch|impact|thud|bang|slam|thump)s?\b/g, 'golpe'],
  [/\b(?:bell|chime)s?\b/g, 'ding'],
  [/\bsounds\b/g, 'sonidos'],
  [/\bsound\b/g, 'sonido'],
  [/\bnoise\b/g, 'ruido'],
  [/\beffects\b/g, 'efectos'],
  [/\beffect\b/g, 'efecto'],
  // escenas
  [/\bscenes\b/g, 'escenas'],
  [/\b(?:scene|animation|illustration)\b/g, 'escena'],
  [/\bescena (?:of|about|showing|with|on)\b/g, 'escena de'],
  [/\b(?:in the background|as (?:a |the )?background|background|behind(?: me)?)\b/g, 'de fondo'],
  [/\bfull[- ]?screen\b/g, 'pantalla completa'],
  [/\b(?:as |in )?(?:a )?card\b/g, 'tarjeta'],
  [/\bstyle\b/g, 'estilo'],
  // géneros de música
  [/\b(?:electronic|electro|edm|techno|house)\b/g, 'electronica'],
  [/\bambient\b/g, 'ambiente'],
  [/\b(?:acoustic|guitar)\b/g, 'acustica'],
  [/\bfunky\b/g, 'funk'],
  [/\b(?:calm|relaxed|relaxing|mellow|chilled)\b/g, 'tranquila'],
  [/\b(?:upbeat|energetic|lively|hype|hyped|exciting|happy)\b/g, 'animada'],
  // cuál
  [/\b(?:last|latest|most recent|previous)(?: one)?\b/g, 'ultimo'],
  [/\b(?:all(?: of)?(?: the)?|every|each)\b/g, 'todos'],
  // unir y tiempos sueltos
  [/\bbetween\b/g, 'entre'],
  [/\b(?:and then|after that|afterwards)\b/g, 'y luego'],
  [/\bthen\b/g, 'luego'],
  [/\b(?:and|plus)\b/g, 'y'],
  [/\balso\b/g, 'tambien'],
  [/\bfrom\b/g, 'del'],
  [new RegExp(String.raw`\bto\b${ANTES_DE_NUMERO}`, 'g'), 'a'],
  [new RegExp(String.raw`\bthe\b${ANTES_DE_NUMERO}`, 'g'), 'el'],
  [new RegExp(String.raw`\b(?:at|around|near|about|on|in)\b${ANTES_DE_NUMERO}`, 'g'), 'en'],
  [/\bwith(?:out| no)\b/g, 'sin'],
  [/\bno (musica|sonidos?)\b/g, 'sin $1'],
  [/\bwith\b/g, 'con'],
  [/\bvolume\b/g, 'volumen'],
];

function traducirIngles(s, idioma) {
  if (idioma !== 'es') s = numerosIngleses(s);
  if (/\b(?:scenes?|animations?|illustrations?|escenas?|animacion)\b/.test(s)) for (const [re, rep] of ESCENAS_EN) s = s.replace(re, rep);
  for (const [re, rep] of INGLES) s = s.replace(re, rep);
  return s.replace(/\s+/g, ' ').trim();
}

export function normalizar(texto, idioma) {
  let s = limpiar(texto);
  s = traducirIngles(s, idioma || detectarIdioma(texto));

  // Correcciones típicas, antes del corrector difuso.
  const fijas = [
    [/\b(zum|zun|zom|zoon|soom|sum|zuum|zoom in|zoomin)\b/g, 'zoom'],
    [/\b(dl|dle|ddel)\b/g, 'del'],
    [/\b(al|el) (seg|sg|segun|segund)\b/g, '$1 segundo'],
    [/\b(q|k|qe)\b/g, 'que'],
    [/\b(flas|flahs|flach|flsh|flashazo|flashito)\b/g, 'flash'],
    [/\b(wosh|whosh|woosh|wush|swoosh|swosh|juus|wuuush|wuush|whoosh+)\b/g, 'whoosh'],
    [/\b(wip|güip|guip|swipe|latigazo|latigo)\b/g, 'whip'],
    [/\b(subs|subtitles|captions|letras|rotulos de texto)\b/g, 'subtitulos'],
    [/\b(sfx|efx|fx de sonido|efectos de sonido|efecto de sonido)\b/g, 'sonido'],
    [/\b(vol)\b/g, 'volumen'],
    [/\b(decibelios|decibeles|decibelio|dbs)\b/g, 'db'],
    [/\b(musik|musica de fondo|cancion de fondo)\b/g, 'musica'],
    [/\b(lo-fi|lo fi)\b/g, 'lofi'],
    [/\b(hip hop|hip-hop)\b/g, 'hiphop'],
  ];
  for (const [re, rep] of fijas) s = s.replace(re, rep);

  s = s.split(' ').map(corregirPalabra).join(' ');
  s = numerosEnPalabras(s);
  // "12 y medio" → 12.5
  s = s.replace(/(\d+) (?:segundos? )?y medio\b/g, (_, n) => `${Number(n) + 0.5}`);
  s = s.replace(/\bmedio segundo\b/g, '0.5 segundo');
  return s.replace(/\s+/g, ' ').trim();
}

// ───────────────────────────── tiempos ─────────────────────────────

const NUM = String.raw`\d+(?:\.\d+)?`;
// Un tiempo: 1:05 · 1 minuto 5 · 12.5
const T = String.raw`(?:\d+:\d{1,2}(?:\.\d+)?|\d+ minuto(?: y)?(?: \d+(?:\.\d+)?)?|${NUM})`;
const PRE = String.raw`(?:(?:el |los )?segundo |el |los )?`;
const POST = String.raw`(?: segundo)?`;

function aSegundos(t) {
  t = t.trim();
  let m = t.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+) minuto(?: y)?(?: (\d+(?:\.\d+)?))?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  return Number(t);
}

const RE_RANGO = new RegExp(
  String.raw`\b(?:entre ${PRE}(${T})${POST} y ${PRE}(${T})${POST}` +
  String.raw`|(?:del?|desde) ${PRE}(${T})${POST} (?:al?|hasta|-) ${PRE}(${T})${POST}` +
  String.raw`|(${T})${POST} ?(?:-|a) ?${PRE}(${T})${POST})\b`, 'g');

// ───────────────────────────── detección por fragmento ─────────────────────────────

const RE = {
  deshacer: /\b(deshaz|deshacer|deshazlo|vuelve atras|marcha atras)\b/,
  rehacer: /\b(rehaz|rehacer|rehazlo)\b/,
  quitar: /\b(quita\w*|quite\w*|elimina\w*|borra\w*|fuera|saca\w*|suprime\w*)\b/,
  cortar: /\b(corta\w*|corte\w*|recorta\w*)\b/,
  subir: /\b(sube\w*|subir\w*|suba\w*|aumenta\w*|sube)\b/,
  bajar: /\b(baja|bajale|bajala|bajalo|bajar\w*|baje\w*|reduce\w*|disminuye\w*|atenua\w*)\b/,
  poner: /\b(pon|ponme|ponle|ponlo|pone|poner|ponga|mete\w*|anade\w*|agrega\w*|coloca\w*|incluye|haz|hazme|dame|quiero|mete|añade)\b/,
  ultimo: /\b(ultimo|ultima|lo ultimo|el ultimo)\b/,
  todos: /\b(todos|todas)\b/,
  principio: /\b(al (?:principio|inicio|comienzo|empezar|arrancar)|del principio|desde el principio|en el (?:principio|inicio))\b/,
  final: /\b(al final|al acabar|al terminar|en el final|del final)\b/,
  aqui: /\b(aqui|ahora|en este (?:momento|punto|segundo)|donde estoy)\b/,
  primeros: new RegExp(String.raw`\blos primeros (${NUM}) segundo`),
  ultimos: new RegExp(String.raw`\blos ultimos (${NUM}) segundo`),
  hastaSolo: new RegExp(String.raw`\bhasta ${PRE}(${T})${POST}\b`),
  desdeSolo: new RegExp(String.raw`\b(?:desde|a partir del?) ${PRE}(${T})${POST}\b`),
};

const OBJETOS = [
  // orden importa: lo más específico primero
  { id: 'subtitulos', re: /\b(subtitulos?|subtitulo)\b/ },
  { id: 'palabra-gigante', re: /\b(palabra|texto|letras?) (gigante|enorme|grande|en grande|xl)\b|\b(gigante|en grande|enorme)\b|\bpalabra\b/ },
  { id: 'escena', re: /\b(escenas?|animacion|animaciones|ilustracion)\b/ },
  { id: 'sfx', re: /\b(sonido|ruido|whoosh|golpe|impacto|boom|bum|pop|plop|ding|click|clic)\b/ },
  { id: 'zoom', re: /\b(zooms?|acerca\w*|acercamiento|zoomea\w*)\b/ },
  { id: 'flash', re: /\b(flash|flashes|destellos?|fogonazo|blanco)\b/ },
  { id: 'whip', re: /\b(whip|barridos?|transicion rapida|transicion)\b/ },
  { id: 'sacudida', re: /\b(sacudidas?|temblor|tiembla|sacude\w*|terremoto)\b/ },
  { id: 'efecto', re: /\b(efecto|efectos|cosa)\b/ },
];

const PISTAS = [
  { id: 'musica', re: /\b(musica|cancion|beat)\b/ },
  { id: 'voz', re: /\b(voz|hablo|habla|dialogo|audio principal)\b/ },
  { id: 'sfx', re: /\b(sonido|sonidos|efectos)\b/ },
];

function detectarSonido(s) {
  if (/\b(whoosh|viento|zas|aire)\b/.test(s)) return 'whoosh';
  if (/\b(golpe|impacto|boom|bum|hit|punch|porrazo)\b/.test(s)) return 'golpe';
  if (/\b(pop|plop|burbuja)\b/.test(s)) return 'pop';
  if (/\b(ding|campana|campanita)\b/.test(s)) return 'ding';
  if (/\b(click|clic)\b/.test(s)) return 'click';
  return null;
}

function detectarEscala(s) {
  let m = s.match(new RegExp(String.raw`\bal (${NUM}) ?%`));
  if (m) return Math.max(1.01, Math.min(2, Number(m[1]) / 100));
  m = s.match(new RegExp(String.raw`\b(?:x ?|por |de escala )(${NUM})\b`));
  if (m && Number(m[1]) > 1 && Number(m[1]) <= 3) return Number(m[1]);
  if (/\b(fuerte|grande|mucho|agresivo|potente|bestia|exagerado|brutal)\b/.test(s)) return 1.3;
  if (/\b(suave|ligero|pequeno|leve|poco|sutil|lento)\b/.test(s)) return 1.08;
  return null;
}

// Palabra gigante dicha en inglés, sobre la frase sin traducir: "giant word FREE at 8", "the word sale in big letters".
const FIN_EN = String.raw`(?= at | in | on | from | for | during | between | around | near | with | as | and |$)`;
const PALABRA_EN = [
  new RegExp(String.raw`\b(?:giant|huge|big|large|massive|enormous|xl)[- ](?:words?|text|title|letters?) (?!(?:at|in|on|from|for|during|between|around|near|with|as)\b)([a-z0-9ñ ]{1,30}?)${FIN_EN}`),
  new RegExp(String.raw`\b(?:the word|the text|that says|saying|that reads) ([a-z0-9ñ ]{1,30}?)${FIN_EN}`),
  /\b(?:put|add|show|write|place) ([a-z0-9ñ ]{1,30}?) (?:in (?:big|giant|huge|large)|as (?:a )?(?:giant|big|huge) (?:word|text))\b/,
];

function detectarTextoCitado(original, s, limpio = '') {
  // Primero, el texto entre comillas del original (conserva mayúsculas y tildes).
  const m = String(original).match(/[«“"'‘]([^«»“”"'‘’]{1,40})[»”"'’]/);
  if (m) return m[1].trim().toUpperCase();
  for (const re of PALABRA_EN) {
    const me = limpio.match(re);
    const palabra = me?.[1]?.replace(/^(?:a|an|the) /, '').trim();
    if (palabra && !/^(giant|big|huge|large|word|text)$/.test(palabra)) return conTildes(original, palabra).toUpperCase();
  }
  const m2 = s.match(/\b(?:la palabra|el texto|que (?:diga|ponga)|con el texto|con la palabra) ([a-z0-9ñ ]{1,30}?)(?= en | al | del | desde | durante |$)/);
  if (m2) {
    const palabra = m2[1].trim();
    if (palabra && !/^(gigante|grande|enorme)$/.test(palabra)) return conTildes(original, palabra).toUpperCase();
  }
  // "palabra gigante GRATIS en el 8", "texto enorme MÁS VENTAS en el 3"
  const m3 = s.match(/\b(?:palabra|texto|letras?) (?:gigante|enorme|en grande|grande|xl) (?!(?:en|al|del|desde|durante|a|de)\b)([a-z0-9ñ ]{1,30}?)(?= en | al | del | desde | durante |$)/);
  if (m3) {
    const palabra = m3[1].trim();
    if (palabra && !/^(gigante|grande|enorme)$/.test(palabra)) return conTildes(original, palabra).toUpperCase();
  }
  return null;
}

// Devuelve el trozo del original que corresponde a `palabra` (normalizada), para conservar tildes y eñes.
function conTildes(original, palabra) {
  const o = String(original || '');
  if (!o) return palabra;
  const base = sinAcentos(o.toLowerCase());
  const i = base.length === o.length ? base.indexOf(palabra) : -1;
  return i >= 0 ? o.slice(i, i + palabra.length) : palabra;
}

function detectarDuracion(s) {
  const m = s.match(new RegExp(String.raw`\b(?:durante|que dure|por) (${NUM}) segundo`)) ||
    s.match(new RegExp(String.raw`\b(${NUM}) segundo de duracion\b`));
  return m ? Number(m[1]) : null;
}

function detectarDb(s) {
  const m = s.match(new RegExp(String.raw`\b(${NUM}) ?db\b`));
  return m ? Number(m[1]) : null;
}

function analizarFragmento(f, ctx) {
  const r = { texto: f };
  // Quitamos lo que no es tiempo para no confundir números.
  let limpio = f;
  r.db = detectarDb(limpio);
  limpio = limpio.replace(new RegExp(String.raw`\b${NUM} ?db\b`, 'g'), ' ');
  r.durExplicita = detectarDuracion(limpio);
  limpio = limpio.replace(new RegExp(String.raw`\b(?:durante|que dure|por) ${NUM} segundo\w*`, 'g'), ' ')
    .replace(new RegExp(String.raw`\b${NUM} segundo\w* de duracion\b`, 'g'), ' ');
  r.escala = detectarEscala(limpio);
  limpio = limpio.replace(new RegExp(String.raw`\bal ${NUM} ?%`, 'g'), ' ')
    .replace(new RegExp(String.raw`\b(?:x ?|por |de escala )${NUM}\b`, 'g'), ' ');

  // Rangos
  const rangos = [];
  limpio = limpio.replace(RE_RANGO, (...g) => {
    const vals = g.slice(1, 7).filter((v) => v !== undefined);
    let a = aSegundos(vals[0]);
    let b = aSegundos(vals[1]);
    if (a > b) [a, b] = [b, a];
    rangos.push({ desde: a, hasta: b });
    return ' __rango__ ';
  });
  let m;
  if ((m = limpio.match(RE.primeros))) rangos.push({ desde: 0, hasta: Number(m[1]) });
  if ((m = limpio.match(RE.ultimos)) && ctx.duracion) rangos.push({ desde: Math.max(0, ctx.duracion - Number(m[1])), hasta: ctx.duracion });
  limpio = limpio.replace(RE.primeros, ' ').replace(RE.ultimos, ' ');
  r.rango = rangos[0] || null;

  r.hasta = null;
  r.desde = null;
  if (!r.rango) {
    if ((m = limpio.match(RE.hastaSolo))) { r.hasta = aSegundos(m[1]); limpio = limpio.replace(RE.hastaSolo, ' '); }
    if ((m = limpio.match(RE.desdeSolo))) { r.desde = aSegundos(m[1]); limpio = limpio.replace(RE.desdeSolo, ' '); }
  }

  // Tiempo suelto
  r.tiempo = null;
  if (RE.principio.test(limpio)) r.tiempo = 0, r.anclaje = 'principio';
  else if (RE.final.test(limpio)) r.tiempo = 'final', r.anclaje = 'final';
  else if (RE.aqui.test(limpio)) r.tiempo = 'aqui';
  if (r.tiempo === null) {
    const reT = new RegExp(String.raw`(?:^|\s)(?:en |a |al |a los |sobre )?(?:el |los )?(?:segundo |minuto )?(${T})(?: segundo\w*)?(?=\s|$)`);
    const mt = limpio.match(reT);
    if (mt) r.tiempo = aSegundos(mt[1]);
  }

  // Verbos
  r.deshacer = RE.deshacer.test(f);
  r.rehacer = RE.rehacer.test(f);
  r.verboQuitar = RE.quitar.test(f);
  r.verboCortar = RE.cortar.test(f);
  r.verboSubir = RE.subir.test(f);
  r.verboBajar = RE.bajar.test(f);
  r.verboPoner = RE.poner.test(f);
  r.mas = /\bmas\b/.test(f);
  r.menos = /\bmenos\b/.test(f);
  r.ultimo = RE.ultimo.test(f);
  r.todos = RE.todos.test(f);

  // Objeto
  r.objeto = null;
  const paraObjeto = f.replace(/\bsin (sonido|ruido|musica)\b/g, ' ');
  // "un zoom con whoosh": el objeto es el zoom; el sonido va aparte (más abajo)
  const sinSonidoCon = paraObjeto.replace(/\bcon (?:un |una |a |an |el |the )?(?:sonido (?:de )?)?(?:whoosh|golpe|impacto|boom|bum|pop|plop|ding|click|clic)(?: sonido)?\b/g, ' ');
  const buscar = OBJETOS.some((o) => o.id !== 'sfx' && o.re.test(sinSonidoCon)) ? sinSonidoCon : paraObjeto;
  for (const o of OBJETOS) if (o.re.test(buscar)) { r.objeto = o.id; break; }
  // "efecto de sonido" ya está normalizado a "sonido"; "música" es pista, no objeto
  r.pista = null;
  for (const p of PISTAS) if (p.re.test(f)) { r.pista = p.id; break; }
  if (r.objeto === 'sfx' && r.pista === 'sfx' && !(r.verboSubir || r.verboBajar || r.mas || r.menos || /volumen/.test(f))) r.pista = null;
  if (/\bvolumen\b/.test(f) && !r.pista) r.pista = 'general';

  // "música pop" es un género, no el sonido pop
  if (r.pista === 'musica' && r.objeto === 'sfx' && !/\b(sonido|ruido)\b/.test(f)) r.objeto = null;
  r.sinMusica = /\bsin musica\b/.test(f);
  r.alejar = /\bzoom alejar\b/.test(f);
  r.sonido = detectarSonido(f);
  r.textoCitado = null;
  return r;
}

// ───────────────────────────── utilidades de plan ─────────────────────────────

function coincideEvento(ev, objeto) {
  if (!objeto || objeto === 'efecto') return true;
  if (objeto === 'zoom') return ev.tipo === 'zoom';
  if (objeto === 'sfx') return ev.tipo === 'sfx';
  if (objeto === 'escena') return ev.tipo === 'escena';
  const nombre = ev.params?.nombre || ev.nombre || ev.tipo;
  return nombre === objeto || ev.tipo === objeto;
}

const NOMBRES = {
  es: { zoom: 'zoom', flash: 'flash', whip: 'barrido', sacudida: 'sacudida', 'palabra-gigante': 'palabra gigante', sfx: 'sonido', escena: 'escena', efecto: 'efecto' },
  en: { zoom: 'zoom', flash: 'flash', whip: 'whip pan', sacudida: 'shake', 'palabra-gigante': 'giant word', sfx: 'sound', escena: 'scene', efecto: 'effect' },
};
const nombreObjeto = (objeto, idioma = 'es') => (NOMBRES[idioma] || NOMBRES.es)[objeto] || (NOMBRES[idioma] || NOMBRES.es).efecto;

// Estilos de subtítulos (estilos/subtitulos/*.json), en los dos idiomas (ya normalizado: "word" → "palabra").
const ESTILOS_SUBTITULOS = [
  ['tres-palabras-karaoke', /\b(karaoke|(?:tres|3) palabras?)\b/],
  ['una-palabra', /\b((?:una|one|single|1) palabras?|palabra (?:a|by|por) palabra)\b/],
  ['dos-palabras-blanco', /\b((?:dos|2) palabras?|blancos?|white|clasicos?|classic)\b/],
  ['caja-color', /\b(caja(?: de colou?r)?|colou?r box|box(?:ed)?|recuadro)\b/],
  ['marcador', /\b(marcador|subrayado\w*|rotulador|highlight\w*|marker)\b/],
  ['minimal-minusculas', /\b(minimal\w*|minusculas?|lowercase)\b/],
  ['pop-viral', /\b(pop viral|viral|pop)\b/],
];
const estiloSubtitulos = (s) => ESTILOS_SUBTITULOS.find(([, re]) => re.test(s))?.[0] || null;

// ───────────────────────────── principal ─────────────────────────────

export function interpretar(texto, ctx = {}) {
  const duracion = Number(ctx.duracion) || null;
  const plan = ctx.plan || null;
  const eventos = Array.isArray(plan?.eventos) ? plan.eventos : [];
  // Idioma de las dudas: el de la frase; si no se sabe, el del panel.
  const idioma = detectarIdioma(texto, ctx.idioma);
  // Panel en otro idioma (de, fr…) y la frase no es claramente española ni inglesa: las dudas, en el del panel.
  const otroPanel = !IDIOMAS.includes(ctx.idioma) && TEXTOS[ctx.idioma] && detectarIdioma(texto, 'es') !== detectarIdioma(texto, 'en');
  const idiomaDudas = otroPanel ? ctx.idioma : idioma;
  const fmt = idioma === 'es' ? fmtEs : fmtEn;
  const nombre = (objeto) => nombreObjeto(objeto, idioma);
  const s = normalizar(texto, idioma);
  if (!s) return { ordenes: [], dudas: txt(idiomaDudas, 'vacio', {}, 'Escribe o di lo que quieres cambiar.') };

  // Proteger rangos "entre X y Y" antes de partir por " y ".
  const protegidos = [];
  let protegido = s.replace(RE_RANGO, (m) => { protegidos.push(m); return `§${protegidos.length - 1}§`; });
  protegido = protegido.replace(/\b(\d+) y (\d+)\b/g, '$1 Y $2');

  const trozos = protegido
    .split(/\s*(?:,|;|\.(?!\d)|\by luego\b|\by despues\b|\by tambien\b|\bluego\b|(?<!-)\bdespues\b|\by\b|\be\b)\s*/) // "antes-despues" es una escena
    .map((t) => t.replace(/§(\d+)§/g, (_, i) => protegidos[Number(i)]).replace(/ Y /g, ' y ').trim())
    .filter(Boolean);

  const partes = trozos.map((f) => analizarFragmento(f, { duracion }));
  // Texto citado: lo buscamos en el original completo y se lo damos a la palabra gigante.
  const citado = detectarTextoCitado(texto, s, limpiar(texto));

  // Herencia entre fragmentos: "pon un zoom y un flash en el 12", "corta del 3 al 5 y del 8 al 9"
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    const prev = partes[i - 1];
    if (!prev) continue;
    const sinVerbo = !(p.verboQuitar || p.verboCortar || p.verboSubir || p.verboBajar || p.verboPoner || p.mas || p.menos);
    if (sinVerbo) {
      if (!p.objeto && !p.pista && (p.rango || p.tiempo !== null) && prev.verboCortar) p.verboCortar = true;
      if (!p.objeto && !p.pista && (p.rango || p.tiempo !== null) && prev.verboQuitar && !prev.objeto) p.verboQuitar = true;
      if (p.pista && !p.objeto) {
        p.verboSubir = prev.verboSubir; p.verboBajar = prev.verboBajar; p.mas = prev.mas; p.menos = prev.menos;
        if (p.db === null) p.db = prev.db;
      }
      if (p.objeto) p.verboQuitar = prev.verboQuitar && !!prev.objeto, p.verboPoner = !p.verboQuitar;
      if (!p.objeto && !p.pista && !p.rango && p.tiempo === null && !p.verboCortar) p.vacio = true;
    }
  }
  const conTiempo = (i) => {
    for (let j = i + 1; j < partes.length; j++) if (partes[j].tiempo !== null || partes[j].rango) return partes[j];
    for (let j = i - 1; j >= 0; j--) if (partes[j].tiempo !== null || partes[j].rango) return partes[j];
    return null;
  };

  const ordenes = [];
  const quitadas = new Set();
  let dudas = null;
  const duda = (clave, vars, reserva) => { if (!dudas) dudas = txt(idiomaDudas, clave, vars, reserva); };

  const resolverTiempo = (p, durEfecto = 0) => {
    let t = p.tiempo;
    if (t === 'aqui') {
      if (typeof ctx.actual === 'number') return ctx.actual;
      duda('aquiSinTiempo', {}, '¿En qué segundo? Dime un tiempo, por ejemplo «en el 12».');
      return null;
    }
    if (t === 'final') {
      if (!duracion) { duda('finalSinDuracion', {}, '¿En qué segundo exacto es el final?'); return null; }
      return Math.max(0, Math.round((duracion - Math.max(1, durEfecto)) * 10) / 10);
    }
    return t;
  };

  const fueraDeRango = (t) => duracion && t > duracion + 0.05;

  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (p.vacio) continue;

    // Deshacer / rehacer
    if (p.deshacer) { ordenes.push({ tipo: 'deshacer' }); continue; }
    if (p.rehacer) { ordenes.push({ tipo: 'rehacer' }); continue; }

    // ── Subtítulos ──
    if (p.objeto === 'subtitulos') {
      const actualY = Number(plan?.subtitulos?.posicionY ?? 0.7);
      const actualEscala = Number(plan?.subtitulos?.escala ?? 1);
      const params = {};
      if (/\b(mas grandes?|mas grande|grandes|grande|aumenta|agranda\w*|mas gordos?)\b/.test(p.texto)) params.escala = +(actualEscala * 1.15).toFixed(2);
      else if (/\b(mas pequenos?|pequenos?|mas chicos?|reduce|achica\w*|menos grandes?|mas finos?)\b/.test(p.texto)) params.escala = +(actualEscala / 1.15).toFixed(2);
      if (/\b(arriba del todo|en la parte de arriba|arriba)\b/.test(p.texto) && !/\bmas arriba\b/.test(p.texto)) params.posicionY = 0.25;
      if (/\b(mas arriba|un poco arriba|hacia arriba|para arriba|sube\w*)\b/.test(p.texto) && params.escala === undefined) params.posicionY = +Math.max(0.1, actualY - 0.08).toFixed(2);
      if (/\b(mas abajo|un poco abajo|hacia abajo|para abajo|baja\w*)\b/.test(p.texto) && params.escala === undefined) params.posicionY = +Math.min(0.9, actualY + 0.08).toFixed(2);
      else if (/\b(abajo del todo|abajo)\b/.test(p.texto) && !/\bmas abajo\b/.test(p.texto)) params.posicionY = 0.8;
      if (/\b(centro|en medio|al medio|centrados?)\b/.test(p.texto)) params.posicionY = 0.5;
      if (/\b(mas arriba)\b/.test(p.texto)) params.posicionY = +Math.max(0.1, actualY - 0.08).toFixed(2);
      if (/\b(mas abajo)\b/.test(p.texto)) params.posicionY = +Math.min(0.9, actualY + 0.08).toFixed(2);
      const estilo = estiloSubtitulos(p.texto);
      if (estilo) params.estilo = estilo;
      if (p.verboQuitar && !Object.keys(params).length) params.visibles = false;
      if (/\b(muestra\w*|ensena\w*)\b/.test(p.texto) && !Object.keys(params).length) params.visibles = true;
      if (!Object.keys(params).length) { duda('subtitulosQue', {}, '¿Qué hago con los subtítulos: más arriba, más abajo o más grandes?'); continue; }
      ordenes.push({ tipo: 'subtitulos', params });
      continue;
    }

    // ── Quitar eventos (último, uno concreto o todos) ──
    const quiereQuitarEvento = p.verboQuitar && (p.ultimo || (p.objeto && p.objeto !== 'subtitulos'));
    if (/\b(efectos|zooms|flashes|sonidos|escenas|barridos|sacudidas)\b/.test(p.texto) && p.verboQuitar && !p.rango && typeof p.tiempo !== 'number') p.todos = true;
    if (quiereQuitarEvento && !(p.pista === 'musica' && !p.objeto)) {
      if (!eventos.length) { duda('nadaQueQuitar', {}, 'No hay efectos que quitar todavía.'); continue; }
      const candidatos = eventos.filter((e) => !quitadas.has(e.id) && coincideEvento(e, p.objeto));
      if (!candidatos.length) { duda('noEncuentro', { que: nombre(p.objeto) }, `No encuentro ningún ${nombre(p.objeto)}.`); continue; }
      let elegidos;
      if (p.todos) elegidos = candidatos;
      else if (p.rango) elegidos = candidatos.filter((e) => e.t >= p.rango.desde - 0.05 && e.t <= p.rango.hasta + 0.05);
      else if (typeof p.tiempo === 'number' || p.tiempo === 'aqui') {
        const t = p.tiempo === 'aqui' ? ctx.actual : p.tiempo;
        const cerca = [...candidatos].sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
        elegidos = cerca && Math.abs(cerca.t - t) <= 1.5 ? [cerca] : [];
        if (!elegidos.length) { duda('noEncuentroEn', { que: nombre(p.objeto), t: fmt(t) }, `No encuentro un ${nombre(p.objeto)} cerca del ${fmt(t)} s.`); continue; }
      } else {
        // "El último" = el último que se añadió: si los ids llevan número (e12), el de número más alto.
        const num = (e) => Number(String(e.id).match(/(\d+)$/)?.[1]);
        const conNumero = candidatos.every((e) => Number.isFinite(num(e)));
        elegidos = [conNumero ? [...candidatos].sort((a, b) => num(a) - num(b)).pop() : candidatos[candidatos.length - 1]];
      }
      if (!elegidos.length) { duda('noEncuentro', { que: nombre(p.objeto) }, `No encuentro ningún ${nombre(p.objeto)}.`); continue; }
      for (const e of elegidos) { quitadas.add(e.id); ordenes.push({ tipo: 'quitar', id: e.id }); }
      continue;
    }

    // ── Música: quitar o cambiar género ──
    if (p.pista === 'musica' && !p.objeto) {
      const genero = GENEROS.find((g) => new RegExp(`\\b${g}\\b`).test(p.texto)) ||
        (/\b(tranquila|relajada|chill)\b/.test(p.texto) ? 'lofi' : /\b(animada|energica|cañera|canera|movida)\b/.test(p.texto) ? 'electronica' : null);
      if ((p.verboQuitar || p.sinMusica) && !p.rango && !/\bvolumen\b/.test(p.texto)) { ordenes.push({ tipo: 'musica', params: { genero: 'ninguna' } }); continue; }
      if (genero && !(p.verboSubir || p.verboBajar || p.mas || p.menos)) { ordenes.push({ tipo: 'musica', params: { genero } }); continue; }
    }

    // ── Volumen ──
    if (p.pista && !p.verboCortar && (p.verboSubir || p.verboBajar || p.mas || p.menos || p.db !== null || /volumen/.test(p.texto))) {
      const pista = p.pista === 'general' ? null : p.pista;
      if (!pista) { duda('volumenDeQue', {}, '¿El volumen de qué: música, voz o efectos de sonido?'); continue; }
      let signo = 0;
      if (/\bmas (bajo|baja|flojo|floja|suave|bajito)\b/.test(p.texto) || p.menos || p.verboBajar) signo = -1;
      else if (p.verboSubir || p.mas || /\bmas (alto|alta|fuerte)\b/.test(p.texto)) signo = 1;
      if (!signo) { duda('volumenSubirBajar', {}, '¿Lo subo o lo bajo?'); continue; }
      let cantidad = p.db ?? (/\b(un poco|un poquito|poquito|ligeramente|algo)\b/.test(p.texto) ? 2 : /\b(mucho|bastante|un monton|muchisimo)\b/.test(p.texto) ? 6 : 3);
      const orden = { tipo: 'volumen', pista, db: signo * cantidad };
      const r = p.rango || conTiempo(i)?.rango;
      if (r) { orden.desde = r.desde; orden.hasta = r.hasta; }
      ordenes.push(orden);
      continue;
    }

    // ── Cortar ──
    const esCorte = p.verboCortar || (p.verboQuitar && !p.objeto && (p.rango || p.hasta !== null || p.desde !== null || /\b(silencio|trozo|parte|cacho|eso|esto|fragmento)\b/.test(p.texto)));
    if (esCorte) {
      let { rango } = p;
      if (!rango && p.hasta !== null) rango = { desde: p.anclaje === 'principio' || p.desde === null ? (p.desde ?? 0) : p.desde, hasta: p.hasta };
      if (!rango && p.desde !== null) {
        if (!duracion) { duda('cortarHastaDonde', {}, '¿Hasta qué segundo corto?'); continue; }
        rango = { desde: p.desde, hasta: duracion };
      }
      if (!rango && p.anclaje === 'principio' && typeof p.tiempo === 'number') rango = null;
      if (!rango) {
        if (typeof p.tiempo === 'number' && p.anclaje !== 'principio') {
          duda('cortarRango', { t: fmt(p.tiempo) }, `¿Qué trozo corto? Dime de dónde a dónde, por ejemplo «del ${fmt(p.tiempo)} al ${fmt(p.tiempo + 2)}».`);
        } else duda('cortarRangoSinT', {}, '¿Qué trozo corto? Dime de dónde a dónde, por ejemplo «del 30 al 35».');
        continue;
      }
      if (rango.hasta - rango.desde < 0.05) { duda('cortarRangoSinT', {}, '¿Qué trozo corto? Dime de dónde a dónde, por ejemplo «del 30 al 35».'); continue; }
      if (fueraDeRango(rango.desde)) { duda('fuera', { dur: fmt(duracion) }, `El vídeo dura ${fmt(duracion)} s.`); continue; }
      if (duracion) rango.hasta = Math.min(rango.hasta, duracion);
      ordenes.push({ tipo: 'cortar', desde: rango.desde, hasta: rango.hasta });
      continue;
    }

    // ── Efectos con tiempo ──
    if (p.objeto === 'zoom' && p.alejar) { duda('zoomFuera', {}, 'Solo sé acercar: el zoom vuelve solo. Prueba con «zoom en el 12».'); continue; }
    if (p.objeto && p.objeto !== 'efecto') {
      const origen = (p.tiempo !== null || p.rango) ? p : conTiempo(i);
      if (!origen) {
        duda('cuando', { que: nombre(p.objeto) }, `¿En qué segundo pongo el ${nombre(p.objeto)}?`);
        continue;
      }
      let t;
      let dur = p.durExplicita;
      if (origen.rango) {
        t = origen.rango.desde;
        if (dur === null || dur === undefined) dur = +(origen.rango.hasta - origen.rango.desde).toFixed(2);
      } else {
        t = resolverTiempo(origen, dur ?? (p.objeto === 'escena' ? 4 : 0.6));
        if (t === null) continue;
      }
      if (fueraDeRango(t)) { duda('fuera', { dur: fmt(duracion) }, `El vídeo dura ${fmt(duracion)} s. ¿En qué segundo lo pongo?`); continue; }
      t = Math.round(t * 100) / 100;

      if (p.objeto === 'zoom') {
        ordenes.push({ tipo: 'zoom', t, dur: dur ?? 0.6, params: { escala: p.escala ?? 1.15 } });
      } else if (p.objeto === 'flash' || p.objeto === 'whip' || p.objeto === 'sacudida') {
        const o = { tipo: 'efecto', t, nombre: p.objeto, params: {} };
        if (dur) o.dur = dur;
        ordenes.push(o);
      } else if (p.objeto === 'palabra-gigante') {
        const o = { tipo: 'efecto', t, nombre: 'palabra-gigante', params: {} };
        if (citado) o.params.texto = citado;
        else {
          const tc = detectarTextoCitado('', p.texto);
          if (tc) o.params.texto = tc;
        }
        if (dur) o.dur = dur;
        ordenes.push(o);
      } else if (p.objeto === 'sfx') {
        const sonido = p.sonido;
        if (!sonido) { duda('queSonido', {}, '¿Qué sonido? Tengo whoosh, golpe y pop.'); continue; }
        ordenes.push({ tipo: 'sfx', t, sonido });
      } else if (p.objeto === 'escena') {
        const lista = ctx.escenas || ESCENAS_CONOCIDAS;
        const escena = lista.find((e) => new RegExp(`\\b${e}\\b`).test(p.texto)) ||
          (p.texto.match(/\b(?:escena|animacion) (?:de |del |sobre |con )(?:la |el |los |las |un |una )?(?!(?:fondo|pantalla|tarjeta|estilo)\b)([a-z]+)/)?.[1]);
        if (!escena) {
          const ejemplos = lista.slice(0, 4).map((e) => (idioma === 'en' && NOMBRES_ESCENA_EN[e]) || e).join(', ');
          duda('queEscena', { lista: ejemplos }, `¿Qué escena? Por ejemplo: ${ejemplos}.`);
          continue;
        }
        const estilo = ESTILOS_ESCENA.find((e) => new RegExp(`\\b${e}\\b`).test(p.texto));
        let modo = 'tarjeta';
        if (/\b(de fondo|fondo|detras)\b/.test(p.texto)) modo = 'fondo';
        else if (/\b(completa|pantalla completa|entera|toda la pantalla)\b/.test(p.texto)) modo = 'completa';
        const params = { escena, modo };
        if (estilo) params.estilo = estilo;
        ordenes.push({ tipo: 'escena', t, dur: dur ?? 4, params });
      }
      // Un sonido pedido junto a otro efecto: "un zoom con whoosh en el 5"
      if (p.objeto !== 'sfx' && p.sonido && /\bcon\b/.test(p.texto)) ordenes.push({ tipo: 'sfx', t, sonido: p.sonido });
      continue;
    }

    if (p.objeto === 'efecto' && !p.verboQuitar) {
      duda('queEfecto', {}, '¿Qué efecto? Puedo poner zoom, flash, barrido, palabra gigante, sonido o escena.');
      continue;
    }
  }

  if (!ordenes.length && !dudas) {
    dudas = txt(idiomaDudas, 'noEntiendo', {}, 'No te he entendido. Prueba con algo como «en el segundo 12 pon un zoom».');
  }
  const res = { ordenes };
  if (dudas) res.dudas = dudas;
  return res;
}

export default interpretar;
