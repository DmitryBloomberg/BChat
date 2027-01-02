const { parentPort, workerData } = require('worker_threads');
const path = require('path');
let engine, styles;

function splitText(text) {
  const chunks = [];
  let rest = text.trim();
  while (rest.length > 260) {
    const prefix = rest.slice(0, 260);
    const sentence = Math.max(prefix.lastIndexOf('. '), prefix.lastIndexOf('! '), prefix.lastIndexOf('? '));
    const space = prefix.lastIndexOf(' ');
    const cut = sentence > 80 ? sentence + 1 : space > 0 ? space : 260;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

function pcmBuffer(samples) {
  const out = Buffer.allocUnsafe(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i] || 0));
    out.writeInt16LE(Math.round(sample * 32767), i * 2);
  }
  return out;
}

function wavBuffer(parts, rate) {
  const bytes = parts.reduce((sum, p) => sum + p.length, 0);
  // Dedicated ArrayBuffer can be transferred to the parent thread.
  const data = Buffer.allocUnsafeSlow(44 + bytes);
  data.write('RIFF', 0); data.writeUInt32LE(36 + bytes, 4); data.write('WAVE', 8);
  data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(bytes, 40);
  let offset = 44;
  for (const part of parts) { part.copy(data, offset); offset += part.length; }
  return data;
}

parentPort.on('message', async ({ text, voice }) => {
  try {
    if (!engine) {
      const { loadTextToSpeech, loadVoiceStyle } = await import('./helper.mjs');
      engine = await loadTextToSpeech(path.join(workerData.assets, 'onnx'));
      styles = Object.fromEntries(['M1', 'M2', 'M3', 'M4', 'M5'].map(v => [
        v, loadVoiceStyle([path.join(workerData.assets, 'voice_styles', v + '.json')])
      ]));
    }
    const parts = [];
    for (const chunk of splitText(text)) {
      const { wav, duration } = await engine.call(chunk, 'ru', styles[voice], 8, 1.0);
      if (parts.length) parts.push(Buffer.alloc(Math.round(engine.sampleRate * 0.22) * 2));
      parts.push(pcmBuffer(wav.slice(0, Math.floor(duration[0] * engine.sampleRate))));
    }
    if (!parts.length) throw new Error('Пустой текст');
    const result = wavBuffer(parts, engine.sampleRate);
    parentPort.postMessage({ audio: result.buffer }, [result.buffer]);
  } catch (error) {
    parentPort.postMessage({ error: error.message });
  }
});
