const { Worker } = require('worker_threads');
const path = require('path');

const VOICES = new Set(['M1', 'M2', 'M3', 'M4', 'M5']);

function createSupertonicStreamer() {
  let worker = null, active = null;
  const queue = [];
  const cache = new Map();
  let cacheBytes = 0;
  const maxBytes = 32 * 1024 * 1024;
  function remember(key, audio) {
    if (audio.length > maxBytes || cache.has(key)) return;
    while (cache.size >= 50 || cacheBytes + audio.length > maxBytes) {
      const oldest = cache.keys().next().value;
      cacheBytes -= cache.get(oldest).length;
      cache.delete(oldest);
    }
    cache.set(key, audio); cacheBytes += audio.length;
  }
  function stopWorker() {
    const old = worker;
    worker = null;
    if (old) { old.removeAllListeners(); old.terminate().catch(() => {}); }
  }
  function pump() {
    if (active || !queue.length) return;
    active = queue.shift();
    if (!worker) {
      worker = new Worker(path.join(__dirname, 'worker.cjs'), {
        workerData: { assets: path.join(__dirname, 'assets') }
      });
      worker.on('message', ({ audio, error }) => {
        if (!active) return;
        const job = active;
        active = null;
        if (error || !audio) job.reject(new Error(error || 'Пустой ответ Supertonic'));
        else {
          const data = Buffer.from(audio);
          remember(job.key, data);
          job.resolve(data);
        }
        pump();
      });
      const failed = error => {
        const job = active;
        active = null;
        stopWorker();
        job?.reject(error instanceof Error ? error : new Error('Supertonic остановлен'));
        pump();
      };
      worker.once('error', failed);
      worker.once('exit', failed);
    }
    worker.postMessage({ text: active.text, voice: active.voice });
  }
  return async function streamSpeech(res, text, voice) {
    const headers = { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff' };
    const key = voice + '\0' + text;
    let audio = cache.get(key);
    if (audio) { cache.delete(key); cache.set(key, audio); }
    else {
      if (queue.length + Number(Boolean(active)) >= 8) {
        throw Object.assign(new Error('Очередь озвучки заполнена'), { code: 503 });
      }
      let job;
      const pending = new Promise((resolve, reject) => {
        job = { text, voice, key, resolve, reject };
        queue.push(job);
      });
      const cancel = () => {
        if (res.writableEnded) return;
        if (active === job) {
          active = null;
          stopWorker();
          job.reject(new Error('Запрос отменён'));
          pump();
        } else {
          const index = queue.indexOf(job);
          if (index >= 0) { queue.splice(index, 1); job.reject(new Error('Запрос отменён')); }
        }
      };
      res.once('close', cancel);
      try { pump(); audio = await pending; }
      catch (error) { throw Object.assign(new Error('Ошибка Supertonic: ' + error.message), { code: 502 }); }
      finally { res.off('close', cancel); }
    }
    if (res.destroyed) return;
    res.writeHead(200, { ...headers, 'Content-Length': audio.length });
    res.end(audio);
  };
}
module.exports = { createSupertonicStreamer, VOICES };
