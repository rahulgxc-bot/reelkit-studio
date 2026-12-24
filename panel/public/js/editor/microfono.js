// Órdenes por voz: MediaRecorder → POST /api/voz → Whisper local (transcribirFragmento).
// La Web Speech API del navegador solo se usa si el usuario la activa en Ajustes.

export function crearMicrofono({ usarNavegador = false, alEstado, alTexto, alError }) {
  let grabadora = null;
  let flujo = null;
  let trozos = [];
  let reconocedor = null;

  const Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition;
  const conNavegador = usarNavegador && !!Reconocimiento;

  async function empezar() {
    if (conNavegador) {
      reconocedor = new Reconocimiento();
      reconocedor.lang = 'es-ES';
      reconocedor.interimResults = false;
      reconocedor.onresult = (e) => alTexto(e.results[0][0].transcript);
      reconocedor.onerror = () => alError?.();
      reconocedor.onend = () => { reconocedor = null; alEstado('parado'); };
      reconocedor.start();
      alEstado('grabando');
      return;
    }
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      alError?.();
      return;
    }
    const tipo = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
    grabadora = new MediaRecorder(flujo, tipo ? { mimeType: tipo } : undefined);
    trozos = [];
    grabadora.ondataavailable = (e) => { if (e.data.size) trozos.push(e.data); };
    grabadora.onstop = async () => {
      flujo.getTracks().forEach((t) => t.stop());
      const blob = new Blob(trozos, { type: grabadora.mimeType || 'audio/webm' });
      grabadora = null;
      if (blob.size < 800) { alEstado('parado'); return; }
      alEstado('transcribiendo');
      try {
        const r = await fetch('/api/voz', { method: 'POST', headers: { 'X-ReelKit': '1', 'Content-Type': blob.type }, body: blob });
        const datos = await r.json();
        if (!r.ok) throw new Error(datos.mensaje || 'voz');
        alEstado('parado');
        if (datos.texto) alTexto(datos.texto);
      } catch (e) {
        alEstado('parado');
        alError?.(e.message);
      }
    };
    grabadora.start();
    alEstado('grabando');
  }

  function parar() {
    if (reconocedor) reconocedor.stop();
    if (grabadora && grabadora.state !== 'inactive') grabadora.stop();
  }

  return {
    alternar: () => (grabadora || reconocedor ? parar() : empezar()),
    grabando: () => !!(grabadora || reconocedor),
    destruir: () => { parar(); flujo?.getTracks().forEach((t) => t.stop()); },
  };
}
