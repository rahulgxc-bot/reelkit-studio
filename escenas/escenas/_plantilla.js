/*
 * PLANTILLA DE ESCENA: copia este archivo para crear la tuya en unos 20 minutos.
 *
 *  1. Cópialo con el nombre de tu escena, en minúsculas y con guiones:  escenas/escenas/mi-escena.js
 *     (los archivos que empiezan por "_" no salen en la lista, así que esta plantilla no aparece).
 *  2. Cambia 'mi-escena' por ese mismo nombre en la línea  window.Escenas.escenas['mi-escena'] = …
 *  3. Rellena nombre, description (en inglés, sale en docs/GALERIA.md), descripcion (en español, opcional) y params (los valores por defecto que la gente podrá cambiar).
 *  4. Dibuja en dibujar(api, t, p). Mírala en todos los estilos con:
 *        node escenas/galeria.mjs mi-escena
 *     y abre pruebas-locales/escenas/mi-escena.png
 *
 * Reglas de oro (si no, el vídeo parpadea o sale distinto cada vez):
 *  - Todo depende de t (segundos desde que empieza la escena). Nada de requestAnimationFrame, Date ni setTimeout.
 *  - Nada de Math.random(): usa api.azar('algo', i), que siempre da el mismo número para las mismas claves.
 *  - No guardes estado entre fotogramas: el render puede pedir t = 3.2 y luego t = 0.4.
 *  - Usa api.mancha / api.trazo / api.arco / api.texto / api.rotulo para dibujar: así tu escena
 *    sale en óleo, acuarela, papel, tiza, neón y plano sin hacer nada más.
 *  - Usa los colores de api.pal (fondo, tinta, claro, acento, rojo, verde, azul…), nunca colores fijos,
 *    para que pegue con cada estilo. Para saber si el fondo es oscuro: api.oscuro(api.pal.fondo).
 *  - Coloca lo importante dentro de api.zona (x, y, w, h, cx, cy y s = lado menor). Mide en proporción a
 *    zona.s, nunca en píxeles fijos: la misma escena se usa en tarjeta cuadrada y a pantalla completa.
 *
 * Ayudas: api.ease.out(x) / io / in / back / elastic (x de 0 a 1, ya recortado), api.lerp(a, b, k),
 * api.clamp(x), api.mix(colorA, colorB, k), api.tono(color, +0.2 más claro / -0.2 más oscuro), api.ruido(x, 'clave').
 */
(function () {
  window.Escenas.escenas['mi-escena'] = {
    nombre: 'Mi escena',
    name: 'My scene',
    autor: 'tu-usuario-de-github',
    descripcion: 'Qué cuenta y cuándo usarla. Por ejemplo: un círculo que late con un número. Para hablar de X o Y.',
    description: 'What it shows and when to use it. For example: a pulsing circle with a number. For talking about X or Y.',
    // Valores por defecto. El motor los mezcla con los que lleguen en params.
    params: { numero: 42, texto: 'mi texto' },

    dibujar(api, t, p) {
      const { zona, pal, ease, lerp } = api;
      const S = zona.s; // tamaño de referencia

      // 1) Entrada: de 0 a 1 en los primeros 0,6 s, con un pequeño rebote
      const entra = ease.back(t / 0.6);

      // 2) Una forma principal que late suave (sin() con t es determinista)
      const r = S * 0.22 * entra * (1 + Math.sin(t * 3) * 0.03);
      api.mancha(zona.cx, zona.cy - S * 0.05, r, r, 0, pal.acento, { id: 'circulo', sombra: true });

      // 3) Detalles con azar fijo: 8 puntitos alrededor, siempre en el mismo sitio
      for (let i = 0; i < 8; i++) {
        const a = api.azar('punto', i) * Math.PI * 2 + t * 0.4;
        const d = S * (0.3 + api.azar('dist', i) * 0.08);
        api.mancha(zona.cx + Math.cos(a) * d, zona.cy - S * 0.05 + Math.sin(a) * d, S * 0.015, S * 0.015, 0, pal.tinta, { alfa: 0.6 * entra, id: 'p' + i });
      }

      // 4) Un número que cuenta de 0 a p.numero en 1,2 s
      const n = Math.round(lerp(0, p.numero, ease.out((t - 0.3) / 1.2)));
      api.texto(String(n), zona.cx, zona.cy - S * 0.05, S * 0.16, pal.tinta);

      // 5) Rótulo abajo cuando ya ha entrado todo
      if (p.texto && t > 0.8) api.rotulo(p.texto, zona.cx, zona.y + zona.h * 0.88, S * 0.05);
    },
  };
})();
