// Use the browser's speech engine when the remote service is unavailable.
export function speakInBrowser(text, signal) {
  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      reject(new Error("Браузер не поддерживает резервную озвучку"));
      return;
    }
    const abortError = () => new DOMException("Aborted", "AbortError");
    if (signal.aborted) { reject(abortError()); return; }
    const parts = [];
    let remaining = text.trim();
    while (remaining.length > 200) {
      const prefix = remaining.slice(0, 200);
      const sentence = Math.max(prefix.lastIndexOf(". "), prefix.lastIndexOf("! "), prefix.lastIndexOf("? "));
      const space = prefix.lastIndexOf(" ");
      const cut = sentence > 60 ? sentence + 1 : space > 0 ? space : 200;
      parts.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) parts.push(remaining);
    let index = 0;
    let utterance;
    const cleanup = () => signal.removeEventListener("abort", abort);
    const abort = () => {
      cleanup();
      if (utterance) { utterance.onend = null; utterance.onerror = null; }
      synth.cancel();
      reject(abortError());
    };
    const next = () => {
      if (signal.aborted) return abort();
      if (index >= parts.length) { cleanup(); resolve(); return; }
      utterance = new window.SpeechSynthesisUtterance(parts[index++]);
      utterance.lang = "ru-RU";
      const voices = synth.getVoices().filter(v => /^ru(?:-|_)/i.test(v.lang));
      const maleVoices = voices.filter(v => /Dmitry|Dmitri|Pavel|Maxim|Yuri|Yuriy|Alexander|Alexandr|Sergey|Sergei|Ivan|Дмитрий|Павел|Максим|Юрий|Александр|Сергей|Иван/i.test(v.name));
      const voice = maleVoices.find(v => v.localService) || maleVoices[0];
      if (!voice) {
        cleanup();
        reject(new Error("В браузере нет доступного русского мужского голоса"));
        return;
      }
      utterance.voice = voice;
      utterance.onend = next;
      utterance.onerror = () => {
        cleanup();
        reject(new Error("Не удалось запустить резервную озвучку браузера"));
      };
      synth.speak(utterance);
    };
    signal.addEventListener("abort", abort, { once: true });
    next();
  });
}
