// Read actual server stages while the model request is in flight.
export async function requestVoiceChat(body, signal, onStage) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
    body: JSON.stringify(body),
    signal,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "Сервер не отвечает");
  }
  if (!response.body) throw new Error("Сервер не передал поток статусов");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", result;
  const consume = line => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === "stage") onStage(event.stage);
    if (event.type === "error") throw new Error(event.error);
    if (event.type === "result") result = event.chat;
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let end;
      while ((end = buffer.indexOf("\n")) !== -1) {
        consume(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
      }
      if (done) break;
    }
    if (buffer.trim()) consume(buffer);
    if (!result) throw new Error("Поток ответа прерван");
    return result;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function prepareSpeech(text, voice, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 300000);
  try {
    const parts = [];
    for (const part of splitSpeechText(text)) {
      const response = await fetch("/api/tts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: part, voice }), signal: controller.signal, credentials: "same-origin",
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Ошибка синтеза речи");
      }
      const audio = await response.blob();
      if (!audio.size) throw new Error("Получена пустая аудиозапись");
      parts.push(audio);
    }
    if (!parts.length) throw new Error("Нет текста для озвучки");
    return parts.length === 1 ? parts[0] : await joinWav(parts);
  } catch (error) {
    if (timedOut && !signal.aborted) throw new Error("Supertonic не ответил вовремя");
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

export function splitSpeechText(text, limit = 12000) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const prefix = rest.slice(0, limit);
    const sentence = Math.max(prefix.lastIndexOf(". "), prefix.lastIndexOf("! "), prefix.lastIndexOf("? "));
    const space = prefix.lastIndexOf(" ");
    const cut = sentence > limit / 2 ? sentence + 1 : space > 0 ? space : limit;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// Supertonic returns 16-bit mono PCM WAV with a 44-byte header.
async function joinWav(parts) {
  const buffers = await Promise.all(parts.map(part => part.arrayBuffer()));
  const header = new Uint8Array(buffers[0].slice(0, 44));
  const view = new DataView(header.buffer);
  const rate = view.getUint32(24, true);
  const bodies = buffers.map(buffer => {
    const bytes = new Uint8Array(buffer);
    const v = new DataView(buffer);
    const tag = offset => String.fromCharCode(...bytes.slice(offset, offset + 4));
    if (bytes.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE" ||
        tag(36) !== "data" || v.getUint16(20, true) !== 1 ||
        v.getUint16(22, true) !== 1 || v.getUint16(34, true) !== 16 ||
        v.getUint32(24, true) !== rate || v.getUint32(40, true) !== bytes.length - 44) {
      throw new Error("Несовместимый формат аудиозаписи");
    }
    return bytes.slice(44);
  });
  const length = bodies.reduce((sum, body) => sum + body.length, 0);
  view.setUint32(4, 36 + length, true);
  view.setUint32(40, length, true);
  return new Blob([header, ...bodies], { type: "audio/wav" });
}

export function playPreparedSpeech(blob, signal) {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const url = URL.createObjectURL(blob);
    let settled = false;
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    };
    const finish = error => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error); else resolve();
    };
    const abort = () => finish(new DOMException("Aborted", "AbortError"));
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    audio.onended = () => finish();
    audio.onerror = () => finish(new Error("Ошибка воспроизведения аудио"));
    audio.src = url;
    audio.play().catch(finish);
  });
}
