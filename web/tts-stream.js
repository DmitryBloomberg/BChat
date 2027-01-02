const { once } = require('events');
const { OUTPUT_FORMAT } = require('msedge-tts');
const { EdgeTTS } = require('./edge-tts');

// Store only completed responses. Bound both entry count and memory usage.
function createSpeechStreamer({ createTts = () => new EdgeTTS() } = {}) {
  const cache = new Map();
  const maxBytes = 32 * 1024 * 1024;
  let cacheBytes = 0;

  function remember(key, audio) {
    if (audio.length > maxBytes || cache.has(key)) return;
    while (cache.size >= 100 || cacheBytes + audio.length > maxBytes) {
      const oldest = cache.keys().next().value;
      cacheBytes -= cache.get(oldest).length;
      cache.delete(oldest);
    }
    cache.set(key, audio);
    cacheBytes += audio.length;
  }

  return async function streamSpeech(res, text, voice) {
    const key = voice + '\x00' + text;
    const headers = {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Accel-Buffering': 'no',
    };
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      res.writeHead(200, { ...headers, 'Content-Length': cached.length });
      res.end(cached);
      return;
    }

    const disconnected = new AbortController();
    let activeTts;
    let activeStream;
    const cancel = () => {
      if (res.writableEnded) return;
      disconnected.abort();
      activeStream?.destroy();
      activeTts?.close();
    };
    res.once('close', cancel);
    try {
      let lastError;
      for (let attempt = 0; attempt < 4 && !disconnected.signal.aborted; attempt++) {
        if (attempt > 0) {
          // A fresh socket after a short pause helps with transient 1006 closes.
          try {
            await require('timers/promises').setTimeout(
              [0, 250, 750, 1500][attempt] + Math.floor(Math.random() * 150),
              undefined, { signal: disconnected.signal }
            );
          } catch (error) {
            if (disconnected.signal.aborted) return;
            throw error;
          }
        }
        const tts = activeTts = createTts();
        try {
          await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
          if (disconnected.signal.aborted) return;
          const { audioStream } = tts.toStream(text);
          activeStream = audioStream;
          let chunks = [];
          let size = 0;
          for await (const chunk of audioStream) {
            if (disconnected.signal.aborted) return;
            const data = Buffer.from(chunk);
            if (!data.length) continue;
            if (!res.headersSent) res.writeHead(200, headers);
            size += data.length;
            if (size <= maxBytes) chunks.push(data);
            else chunks = [];
            if (!res.write(data)) await once(res, 'drain', { signal: disconnected.signal });
          }
          if (disconnected.signal.aborted) return;
          if (!size) throw new Error('TTS вернул пустой поток');
          if (size <= maxBytes) remember(key, Buffer.concat(chunks, size));
          res.end();
          return;
        } catch (error) {
          lastError = error;
          if (disconnected.signal.aborted) return;
          if (res.headersSent) {
            res.destroy();
            return;
          }
        } finally {
          activeStream = null;
          activeTts = null;
          try { tts.close(); } catch {}
        }
      }
      if (!disconnected.signal.aborted) {
        throw Object.assign(new Error(`Ошибка синтеза речи: ${lastError?.message || 'unknown'}`), { code: 502 });
      }
    } finally {
      res.off('close', cancel);
    }
  };
}

module.exports = { createSpeechStreamer };
