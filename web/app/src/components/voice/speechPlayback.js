// Feed MP3 frames to the audio element as they arrive. Browsers without
// MPEG MediaSource support still use a regular blob.
export async function playSpeech(text, voice, outerSignal, onStarted = () => {}) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  outerSignal.addEventListener("abort", cancel, { once: true });
  if (outerSignal.aborted) cancel();
  let playbackError;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 300000);
  try {
    await playStream(text, voice, controller.signal, (error) => {
      if (controller.signal.aborted) return;
      playbackError = error;
      controller.abort();
    }, () => { clearTimeout(timer); onStarted(); });
  } catch (error) {
    if (timedOut && !outerSignal.aborted) throw new Error("Supertonic не ответил вовремя");
    throw playbackError || error;
  } finally {
    clearTimeout(timer);
    outerSignal.removeEventListener("abort", cancel);
    controller.abort();
  }
}

async function playStream(text, voice, signal, onPlaybackError, onStarted) {
  const response = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice }),
    signal,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || `TTS ${response.status}`);
  }

  const audio = new Audio();
  audio.addEventListener("playing", onStarted, { once: true });
  const onAudioError = () => onPlaybackError(new Error("Ошибка воспроизведения TTS"));
  audio.addEventListener("error", onAudioError);
  const canStream = Boolean(response.headers.get("content-type")?.includes("audio/mpeg") && response.body && window.MediaSource?.isTypeSupported("audio/mpeg"));
  const source = canStream ? new MediaSource() : null;
  const url = URL.createObjectURL(source || await response.blob());
  const abortError = () => new DOMException("Aborted", "AbortError");
  const waitFor = (target, event) => new Promise((resolve, reject) => {
    const cleanup = () => {
      target.removeEventListener(event, done);
      target.removeEventListener("error", fail);
      signal.removeEventListener("abort", abort);
    };
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(new Error("Ошибка воспроизведения TTS")); };
    const abort = () => { cleanup(); reject(abortError()); };
    if (signal.aborted) return abort();
    target.addEventListener(event, done, { once: true });
    target.addEventListener("error", fail, { once: true });
    signal.addEventListener("abort", abort, { once: true });
  });
  let reader;
  try {
    const opened = source ? waitFor(source, "sourceopen") : null;
    audio.src = url;
    if (source) {
      await opened;
      const buffer = source.addSourceBuffer("audio/mpeg");
      reader = response.body.getReader();
      let started = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value.length) continue;
        buffer.appendBuffer(value);
        await waitFor(buffer, "updateend");
        if (!started) {
          started = true;
          // play() can wait for more data, so keep feeding the buffer.
          audio.play().catch(onPlaybackError);
        }
      }
      if (!started) throw new Error("Пустой поток TTS");
      if (source.readyState === "open") source.endOfStream();
    } else {
      audio.play().catch(onPlaybackError);
    }
    if (audio.ended) return;
    await waitFor(audio, "ended");
  } finally {
    audio.removeEventListener("playing", onStarted);
    audio.removeEventListener("error", onAudioError);
    if (reader) {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(url);
  }
}
