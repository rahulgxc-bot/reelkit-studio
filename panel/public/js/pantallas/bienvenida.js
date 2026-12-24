// Bienvenida "doctor": comprueba el equipo, pregunta por las claves opcionales (de una en una) y por los gustos.
import { h, t, icono, copiar, aviso, IDIOMAS, nombreIdioma } from '../ui.js';
import { api } from '../api.js';

const PROVEEDORES = ['openai', 'elevenlabs', 'apimart'];

export async function montar(raiz, _params, { ir, estado }) {
  let paso = 0;
  let indiceClave = 0;
  let checks = null;
  const pantalla = h('div', { class: 'contenedor estrecho pantalla' });
  raiz.append(pantalla);

  function pasos() {
    const nombres = t('bienvenida.pasos');
    const fila = h('div', { class: 'pasos-asistente' });
    nombres.forEach((n, i) => {
      if (i) fila.append(h('span', { class: 'linea' }));
      fila.append(h('div', { class: `p ${i === paso ? 'activo' : ''} ${i < paso ? 'hecho' : ''}` },
        h('i', {}, i < paso ? icono('check') : String(i + 1)), n));
    });
    return fila;
  }

  function pintar() {
    pantalla.replaceChildren(pasos(), [vistaEquipo, vistaClave, vistaGustos][paso]());
    pantalla.classList.remove('pantalla');
    void pantalla.offsetWidth;
    pantalla.classList.add('pantalla');
  }

  // ── Paso 1: equipo ──
  async function comprobar() {
    checks = null;
    pintar();
    try {
      checks = (await api.get('/api/doctor')).checks || [];
    } catch (e) {
      checks = [];
      aviso(e.message, 'mal');
    }
    if (paso === 0) pintar();
  }

  function vistaEquipo() {
    const lista = h('ul', { class: 'checks' });
    const tarjeta = h('div', { class: 'tarjeta' }, lista);
    if (!checks) {
      lista.append(...Array.from({ length: 5 }, () => h('li', { class: 'esqueleto' })));
      tarjeta.append(h('div', { class: 'resumen-checks' }, h('span', {}, t('bienvenida.comprobando'))));
    } else {
      checks.forEach((c, i) => {
        const clase = c.ok ? 'ok' : c.opcional ? 'opc' : 'mal';
        const li = h('li', { class: `check ${clase}`, style: { animationDelay: `${i * 40}ms` } },
          h('span', { class: 'ico' }, icono(c.ok ? 'check' : c.opcional ? 'quitar' : 'x')),
          h('div', {},
            h('h3', {}, c.nombre, c.opcional ? h('span', { class: 'insignia' }, t('bienvenida.opcional')) : null),
            c.detalle ? h('p', { class: 'detalle' }, c.detalle) : null,
            !c.ok && c.arreglo ? h('div', { class: 'comando' },
              h('code', {}, c.arreglo),
              h('button', { class: 'btn peq fantasma', onclick: (e) => copiar(c.arreglo, e.currentTarget) }, icono('copiar'), t('app.copiar'))) : null));
        lista.append(li);
      });
      const faltan = checks.filter((c) => !c.ok && !c.opcional).length;
      tarjeta.append(h('div', { class: 'resumen-checks' },
        h('span', {}, faltan ? t(faltan === 1 ? 'bienvenida.faltaAlgo' : 'bienvenida.faltanCosas', { n: faltan }) : t('bienvenida.todoBien')),
        h('button', { class: 'btn peq fantasma', onclick: comprobar }, icono('recargar'), t('bienvenida.repetir'))));
    }
    const faltan = checks ? checks.filter((c) => !c.ok && !c.opcional).length : 0;
    return h('div', {},
      h('div', { class: 'cabecera' }, h('h1', {}, t('bienvenida.titulo')), h('p', { class: 'sub' }, t('bienvenida.subtitulo'))),
      tarjeta,
      h('div', { class: 'pie-clave' },
        h('span', { class: 'izq' }),
        h('button', { class: `btn grande ${faltan ? '' : 'primario'}`, disabled: !checks, onclick: () => { paso = 1; indiceClave = 0; pintar(); } },
          faltan ? t('bienvenida.seguirIgual') : t('bienvenida.seguir'), icono('derecha'))));
  }

  // ── Paso 2: claves, de una en una ──
  function siguienteClave() {
    if (indiceClave < PROVEEDORES.length - 1) indiceClave++;
    else paso = 2;
    pintar();
  }

  function vistaClave() {
    const p = PROVEEDORES[indiceClave];
    const info = t(`bienvenida.claves.${p}`);
    const guardada = estado.config.claves?.[p];
    let visible = false;
    const campo = h('input', { class: 'campo', type: 'password', placeholder: t('bienvenida.pegarClave'), autocomplete: 'off', spellcheck: false, 'aria-label': `${info.nombre}: ${t('bienvenida.pegarClave')}` });
    const ojo = h('button', { class: 'btn icono fantasma', type: 'button', title: t('bienvenida.mostrarClave'), 'aria-label': t('bienvenida.mostrarClave'), onclick: () => { visible = !visible; campo.type = visible ? 'text' : 'password'; ojo.replaceChildren(icono(visible ? 'ojoNo' : 'ojo')); } }, icono('ojo'));
    const guardar = h('button', { class: 'btn grande primario', type: 'submit' }, t('bienvenida.guardarSeguir'));

    async function enviar(e) {
      e.preventDefault();
      const valor = campo.value.trim();
      if (!valor) return siguienteClave();
      guardar.disabled = true;
      try {
        estado.config = await api.post('/api/config', { claves: { [p]: valor } });
        siguienteClave();
      } catch (err) {
        aviso(err.message, 'mal');
        guardar.disabled = false;
        campo.focus();
      }
    }
    async function quitar() {
      estado.config = await api.post('/api/config', { claves: { [p]: null } });
      pintar();
    }

    const cuerpo = guardada?.configurada
      ? h('div', { class: 'clave-guardada' }, icono('check'), h('span', {}, t('bienvenida.guardada', { mascara: '' }), h('code', {}, guardada.mascara)),
        h('button', { class: 'btn peq fantasma peligro', type: 'button', onclick: quitar }, t('bienvenida.borrar')))
      : h('div', { class: 'fila-clave' }, h('div', { class: 'envoltorio' }, campo, ojo));

    // OpenAI: la clave sola no basta. La transcripción sigue siendo local salvo que el usuario lo elija aquí.
    let privacidad = null;
    if (p === 'openai') {
      const w = { motor: 'auto', openaiSiNoHayLocal: false, ...(estado.config.whisper || {}) };
      const guardarWhisper = async (parche, input) => {
        try { estado.config = await api.post('/api/config', { whisper: parche }); } catch (err) { aviso(err.message, 'mal'); input.checked = !input.checked; }
      };
      const interruptor = (marcado, titulo, ayuda, alCambiar) => h('label', { class: 'interruptor' },
        h('input', { type: 'checkbox', checked: marcado, onchange: (ev) => alCambiar(ev.target.checked, ev.target) }),
        h('span', {}, h('strong', { style: { fontWeight: 550 } }, titulo), h('p', { class: 'ayuda', style: { marginTop: '2px' } }, ayuda)));
      privacidad = h('div', { class: 'privacidad-openai' },
        interruptor(w.motor === 'openai' || w.motor === 'api', t('bienvenida.whisper.usarOpenai'), t('bienvenida.whisper.usarOpenaiAyuda'),
          (si, input) => guardarWhisper({ motor: si ? 'openai' : 'auto' }, input)),
        interruptor(w.openaiSiNoHayLocal === true, t('bienvenida.whisper.siNoHayLocal'), t('bienvenida.whisper.siNoHayLocalAyuda'),
          (si, input) => guardarWhisper({ openaiSiNoHayLocal: si }, input)));
    }

    const form = h('form', { class: 'tarjeta clave-tarjeta', onsubmit: enviar },
      h('div', { class: 'arriba' }, h('span', {}, t('bienvenida.claveDe', { i: indiceClave + 1, n: PROVEEDORES.length })), h('span', { class: 'insignia' }, t('bienvenida.opcional'))),
      h('h2', {}, info.nombre, h('span', {}, info.para)),
      h('p', {}, info.texto),
      info.aviso ? h('div', { class: 'aviso-caja' }, icono('alerta'), h('span', {}, info.aviso)) : null,
      cuerpo,
      h('a', { class: 'enlace', href: info.url, target: '_blank', rel: 'noopener noreferrer' }, t('bienvenida.conseguirla'), icono('externo')),
      privacidad,
      h('div', { class: 'pie-clave' },
        h('span', { class: 'izq' }, t('bienvenida.dondeSeGuarda', { ruta: 'config.json' })),
        h('button', { class: 'btn grande fantasma', type: 'button', onclick: siguienteClave }, guardada?.configurada ? t('bienvenida.seguir') : t('bienvenida.ahoraNo')),
        guardada?.configurada ? null : guardar));
    setTimeout(() => campo.isConnected && campo.focus(), 50);
    return h('div', {}, h('div', { class: 'cabecera' }, h('h1', {}, t('bienvenida.clavesTitulo')), h('p', { class: 'sub' }, t('bienvenida.clavesSubtitulo'))), form);
  }

  // ── Paso 3: gustos ──
  function vistaGustos() {
    const g = structuredClone(estado.config.gustos);
    if (!g.musica.genero) g.musica.genero = 'estilo'; // "según el estilo" (el primero de la lista)
    const voz = { ...estado.config.voz };
    const tamanosPx = { pequeno: 13, mediano: 17, grande: 22 };

    // Muestra como un subtítulo de verdad: blanco grueso con contorno y la palabra clave en color.
    const [ej1, ej2 = ''] = t('bienvenida.gustos.ejemplo').split(' | ');
    const muestraTexto = h('div', { class: 'texto' }, ej1, ' ', h('span', { class: 'clave' }, ej2));
    const actualizarMuestra = () => { muestraTexto.style.fontSize = `${tamanosPx[g.subtitulos.tamano]}px`; };

    function segmentado(opciones, actual, alCambiar, { ayudas, centrado } = {}) {
      const caja = h('div', { class: `segmentado ${centrado ? 'centrado' : ''}`, role: 'group' });
      const pintarBotones = (valor) => caja.replaceChildren(...opciones.map(([v, etiqueta]) => h('button', {
        type: 'button', 'aria-pressed': String(v === valor),
        onclick: () => { alCambiar(v); pintarBotones(v); },
      }, h('strong', {}, etiqueta), ayudas ? h('span', {}, ayudas[v]) : null)));
      pintarBotones(actual);
      return caja;
    }

    const ritmos = ['tranquilo', 'medio', 'rapido'];
    const generos = Object.entries(t('bienvenida.gustos.generos'));
    const chipsGenero = h('div', { class: 'chips' });
    const pintarGeneros = () => chipsGenero.replaceChildren(...generos.map(([v, n]) => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(g.musica.genero === v), disabled: !g.musica.activa,
      onclick: () => { g.musica.genero = v; pintarGeneros(); },
    }, n)));
    pintarGeneros();

    const terminar = h('button', { class: 'btn grande primario' }, t('bienvenida.gustos.terminar'), icono('derecha'));
    terminar.addEventListener('click', async () => {
      terminar.disabled = true;
      try {
        estado.config = await api.post('/api/config', { gustos: g, voz, bienvenidaHecha: true });
        ir('/nuevo');
      } catch (e) { aviso(e.message, 'mal'); terminar.disabled = false; }
    });

    // Idioma (se aplica al momento) y subidas de referencias para la IA.
    const idiomaActual = estado.config.idioma || 'auto';
    // Un idioma por cada i18n/<código>.json; con muchos, una lista desplegable en vez de botones.
    const opcionesIdioma = [['auto', t('bienvenida.gustos.idiomaAuto')], ...IDIOMAS.map((c) => [c, nombreIdioma(c)])];
    const cambiarIdioma = async (v) => {
      try {
        estado.config = await api.post('/api/config', { idioma: v === 'auto' ? null : v, gustos: g, voz });
        location.reload();
      } catch (e) { aviso(e.message, 'mal'); }
    };
    const selectorIdioma = opcionesIdioma.length <= 4
      ? segmentado(opcionesIdioma, idiomaActual, cambiarIdioma, { centrado: true })
      : h('select', { class: 'campo', 'aria-label': t('bienvenida.gustos.idioma'), onchange: (e) => cambiarIdioma(e.target.value) },
        opcionesIdioma.map(([v, etiqueta]) => h('option', { value: v, selected: v === idiomaActual }, etiqueta)));
    // Calidad de la transcripción en este ordenador (se guarda al momento, como el idioma).
    const calidadActual = estado.config.whisper?.calidad || 'equilibrada';
    const selectorWhisper = segmentado(['rapida', 'equilibrada', 'maxima'].map((c) => [c, t(`bienvenida.gustos.whisperCalidades.${c}`)]), calidadActual, async (v) => {
      try { estado.config = await api.post('/api/config', { whisper: { calidad: v } }); } catch (e) { aviso(e.message, 'mal'); }
    }, { ayudas: t('bienvenida.gustos.whisperAyuda') });
    const sub = estado.config.proveedores?.subidas || { modo: 'desactivado' };
    const urlSubidas = h('input', { class: 'campo', type: 'url', placeholder: 'https://…', value: sub.url || '' });
    const tokenSubidas = h('input', { class: 'campo', type: 'password', autocomplete: 'off', placeholder: sub.token?.configurada ? sub.token.mascara : t('bienvenida.gustos.subidasToken') });
    const guardarHttp = h('button', { class: 'btn peq', type: 'button', onclick: async () => {
      try {
        estado.config = await api.post('/api/config', { proveedores: { subidas: { modo: 'http', url: urlSubidas.value, token: tokenSubidas.value || undefined } } });
        aviso(t('bienvenida.gustos.subidasGuardadas'), 'ok');
      } catch (e) { aviso(e.message, 'mal'); }
    } }, t('app.guardar'));
    const filaHttp = h('div', { class: 'fila-http' }, urlSubidas, tokenSubidas, guardarHttp);
    const ayudaSubidas = h('p', { class: 'ayuda' });
    const pintarSubidas = (modo) => {
      filaHttp.classList.toggle('oculto', modo !== 'http');
      ayudaSubidas.textContent = t(`bienvenida.gustos.subidasAyuda.${modo}`);
    };
    const selectorSubidas = segmentado([['desactivado', t('bienvenida.gustos.subidasModos.desactivado')], ['apimart', 'APIMart'], ['http', t('bienvenida.gustos.subidasModos.http')]], sub.modo, async (v) => {
      pintarSubidas(v);
      if (v === 'http') return; // se guarda con el botón, cuando haya URL
      try { estado.config = await api.post('/api/config', { proveedores: { subidas: { modo: v } } }); } catch (e) { aviso(e.message, 'mal'); }
    }, { centrado: true });
    pintarSubidas(sub.modo);

    actualizarMuestra();
    return h('div', {},
      h('div', { class: 'cabecera' }, h('h1', {}, t('bienvenida.gustos.titulo')), h('p', { class: 'sub' }, t('bienvenida.gustos.subtitulo'))),
      h('div', { class: 'gustos' },
        h('div', {}, h('span', { class: 'etiqueta' }, t('bienvenida.gustos.ritmo')),
          segmentado(ritmos.map((r) => [r, t(`bienvenida.gustos.ritmos.${r}`)]), g.ritmo, (v) => { g.ritmo = v; }, { ayudas: t('bienvenida.gustos.ritmosAyuda') })),
        h('div', {}, h('span', { class: 'etiqueta' }, t('bienvenida.gustos.musica')),
          segmentado([[true, t('bienvenida.gustos.musicaSi')], [false, t('bienvenida.gustos.musicaNo')]], g.musica.activa, (v) => { g.musica.activa = v; pintarGeneros(); }, { centrado: true }),
          h('div', { style: { marginTop: '12px' } }, chipsGenero)),
        h('div', { class: 'gustos-grid' },
          h('div', {}, h('span', { class: 'etiqueta' }, t('bienvenida.gustos.subtitulos')),
            segmentado(['pequeno', 'mediano', 'grande'].map((s) => [s, t(`bienvenida.gustos.tamanos.${s}`)]), g.subtitulos.tamano, (v) => { g.subtitulos.tamano = v; actualizarMuestra(); }, { centrado: true }),
            h('hr', { class: 'separador' }),
            h('label', { class: 'interruptor' },
              h('input', { type: 'checkbox', checked: !!voz.navegador, onchange: (e) => { voz.navegador = e.target.checked; } }),
              h('span', {}, h('strong', { style: { fontWeight: 550 } }, t('bienvenida.gustos.vozNavegador')), h('p', { class: 'ayuda', style: { marginTop: '2px' } }, t('bienvenida.gustos.vozNavegadorAyuda'))))),
          h('div', { class: 'muestra-sub', 'aria-hidden': 'true' }, h('div', { class: 'persona' }), muestraTexto)),
        h('div', {}, h('span', { class: 'etiqueta' }, t('bienvenida.gustos.idioma')), selectorIdioma),
        // Calidad de Whisper: ajuste avanzado, solo en Ajustes (no en el asistente de la primera vez).
        estado.config.bienvenidaHecha ? h('div', {}, h('span', { class: 'etiqueta' }, t('bienvenida.gustos.whisper')), selectorWhisper) : null,
        // Las subidas para la IA son un ajuste avanzado: la primera vez no se enseñan (solo hay que entender 3 cosas).
        estado.config.bienvenidaHecha ? h('div', {}, h('span', { class: 'etiqueta' }, t('bienvenida.gustos.subidas')), selectorSubidas, ayudaSubidas, filaHttp) : null),
      h('div', { class: 'pie-clave' }, h('button', { class: 'btn grande fantasma', onclick: () => { paso = 1; indiceClave = PROVEEDORES.length - 1; pintar(); } }, icono('izquierda'), t('app.volver')), h('span', { class: 'izq' }), terminar));
  }

  comprobar();
  return () => {};
}
