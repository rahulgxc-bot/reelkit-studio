// English texts for the recipes shown in the panel (name, description, field labels and option labels).
// The recipe files keep the Spanish texts; listarRecetas('en') swaps them for these.
// A missing entry falls back to Spanish, so a new recipe works before it is translated
// (proveedores/recetas.test.mjs checks that every recipe has its English texts).
// A recipe can also carry them inline: name, description and, in each field, label / help.

/** Labels for select options whose value is a Spanish word (shared by every recipe). Model ids and ratios stay as they are. */
export const OPCIONES = {
  // b-roll styles
  '3d': '3D render', papel: 'Paper cut-out', plastilina: 'Claymation', real: 'Real footage',
  // cameras (C of CTLT)
  compacta: 'Point-and-shoot (2000s)', desechable: 'Disposable film camera', reflex: 'Entry-level DSLR', webcam: 'Laptop webcam', movil: 'Mid-range phone',
  // lights (L of CTLT)
  flash: 'On-camera flash', fluorescente: 'Office fluorescent', ventana: 'Side window, overcast', farola: 'Street lamp at night', mediodia: 'Harsh midday sun', bombilla: 'Single warm bulb',
  // tones (T of CTLT)
  neutro: 'Neutral', calido: 'Warm', frio: 'Cool', verdoso: 'Greenish cast', lavado: 'Washed out',
};

export default {
  'broll-animado': {
    nombre: 'Animated B-roll',
    descripcion: 'A cutaway shot in two steps: a 2K image and, if you like it, a video from that first frame ("Make a NEW shot").',
    campos: {
      escena: ['What you see', 'E.g.: a tiny delivery van driving across a desk full of invoices'],
      accion: ['What happens in the video', 'E.g.: the van speeds up and jumps over a stapler'],
      estilo: ['Style'],
      duracion: ['Duration (s)'],
      formato: ['Format'],
      modeloImagen: ['Image model'],
    },
  },
  'casting-caras': {
    nombre: 'Face casting',
    descripcion: '6-8 made-up faces with the same camera and light, to pick a lead. Realistic: "an 8/10 for their age", with imperfections.',
    campos: {
      quien: ['Who (age, gender, background)', 'E.g.: a Spanish woman around 35'],
      ropa: ['Clothes'],
      cuantas: ['How many faces'],
      camara: ['Camera'],
      luz: ['Light'],
      semilla: ['Seed (to repeat the same casting)'],
      modelo: ['Model'],
    },
  },
  'foto-realista': {
    nombre: 'Realistic photo',
    descripcion: 'A photo that looks taken by a person with a real camera: Camera, Tone, Light and Texture (CTLT).',
    campos: {
      sujeto: ['Who or what is in it', 'E.g.: a man in his 40s fixing a bike chain'],
      lugar: ['Where', 'E.g.: in a cramped garage'],
      camara: ['Camera'],
      tono: ['Tone'],
      luz: ['Light (unflattering)'],
      textura: ['Texture: 2-4 real details', 'Comma-separated. E.g.: grease on the fingers, frayed sleeve cuff'],
      formato: ['Format'],
      modelo: ['Model'],
    },
  },
  'hoja-personaje': {
    nombre: 'Character sheet',
    descripcion: 'A film contact strip with front, three-quarter, profile and full-body views of the same character. It is the reference that keeps the face from changing.',
    campos: {
      quien: ['What they look like (short)', 'E.g.: woman around 35, short dark hair, small scar on the chin'],
      ropa: ['Clothes for the sheet'],
      conReferencia: ['I have a photo of the face (@Image 1)'],
      unaSolaFoto: ['Force a single photo (if you get a collage)'],
      modelo: ['Model'],
    },
  },
  'video-historia': {
    nombre: 'Story video',
    descripcion: 'A clip with a beginning, a twist and an ending, told in back-to-back shots with timings. For Seedance 2.5 (with a cheap draft) or MAGI-2.',
    campos: {
      principio: ['Beginning of the story'],
      nudo: ['Twist (what goes wrong)'],
      final: ['Ending'],
      personajes: ['Characters (who is who)'],
      referencias: ['What each attached image is, in order', 'One per line. E.g.: character sheet of Marta / the kitchen'],
      planos: ['Shots', 'List of { accion, lente, movimiento, dur }. Leave it empty for one shot per part of the story.'],
      duracion: ['Total duration if you give no shots (s)'],
      sonido: ['Sound'],
      estilo: ['Visual style'],
      estiloMovil: ['Make it look shot on a phone'],
      formato: ['Format'],
      modelo: ['Model'],
      borrador: ['480p draft first (Seedance)'],
    },
  },
};
