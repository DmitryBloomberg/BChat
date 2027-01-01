import { useEffect, useRef, useState } from "react";
import { useNavigate } from 'react-router-dom';
import Star3D from "./Star3D.js";
import Sidebar, { look } from "./Sidebar.js";
import Answer, { rich, firstPage } from "./Answer.js";
import Preview, { CAN_PREVIEW } from "./Preview.js";
import { api } from "../../api";
import logo from "./logo.png";
import "./style.css";

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export default function VoiceChatPage({ me, onLogout }) {
  const [chats, setChats] = useState(me?.chats || []);
  const [settings, setSettings] = useState({
    models: me?.models || ["GPT-4o", "Claude 3.5"],
    model: me?.model || "GPT-4o"
  });

  const [all, setAll] = useState([]);
  const [active, setActive] = useState(null);
  const [wait, setWait] = useState(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [muted, setMuted] = useState(false);
  const [preview, setPreview] = useState(null);
  // ✱ Намерение пользователя: микрофон включён (по умолчанию — да)
  const [micOn, setMicOn] = useState(true);
  // ✱ Голос Edge TTS (женский по умолчанию), сохраняется между сессиями
  const [voice, setVoice] = useState(
    () => (typeof localStorage !== "undefined" && localStorage.getItem("bchat.voice")) || "ru-RU-SvetlanaNeural"
  );

  const recog = useRef(null);
  const list = useRef(null);
  const mutedRef = useRef(muted);
  const reqToken = useRef(0);
  const audioRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const navigate = useNavigate();

  const busy = Boolean(wait);
  const saved = chats.find((c) => c.id === active)?.messages ?? [];
  const messages = wait && wait.id === active ? [...saved, wait.message] : saved;
  const model = look(settings.model);

  const sttSupported = Boolean(SR);

  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { api("models").then(setAll, (e) => setError(e.message)); }, []);

  const change = (next) => {
    setSettings(next);
    api("settings", next).catch((e) => setError(e.message));
  };

  const changeVoice = (v) => {
    setVoice(v);
    try { localStorage.setItem("bchat.voice", v); } catch {}
    if (speaking) stopSpeaking();
  };

  useEffect(() => {
    list.current.scrollTop = messages.length ? list.current.scrollHeight : 0;
  }, [active, messages.length, error]);

  // При размонтировании — останавливаем распознавание и озвучку
  useEffect(() => () => {
    try { recog.current?.abort(); } catch {}
    stopSpeaking();
  }, []);

  // ─── Озвучка через Edge TTS (серверный прокси) ───────────────────────────

  const speak = async (text) => {
    if (mutedRef.current) return;

    stopSpeaking();

    const controller = new AbortController();
    ttsAbortRef.current = controller;
    // ✱ Оптимистично: не даём эффекту автослушания сработать в момент
    //   между setWait(null) и фактическим стартом озвучки.
    setSpeaking(true);

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: stripForSpeech(text), voice }),
        signal: controller.signal,
        credentials: "same-origin",
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `TTS ${res.status}`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
        if (audioRef.current === audio) audioRef.current = null;
      };
      audio.onerror = () => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
        if (audioRef.current === audio) audioRef.current = null;
      };

      await audio.play();
    } catch (e) {
      if (e.name !== "AbortError") {
        console.error("TTS error:", e);
        setError(e.message || "Ошибка озвучки");
      }
      setSpeaking(false);
    } finally {
      if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
    }
  };

  const stopSpeaking = () => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    setSpeaking(false);
  };

  // ─── Отправка реплики ────────────────────────────────────────────────────

  const send = async (content) => {
    const trimmed = content.trim();
    if (!trimmed || busy) return;
    if (!settings.model) return setError("Сначала отметьте модель в боковой панели");

    const id = active ?? Date.now().toString(36);
    const token = ++reqToken.current;

    setWait({ id, message: { role: "user", content: trimmed } });
    setActive(id);
    setError("");

    try {
      const chat = await api("chat", { id, content: trimmed, model: settings.model, files: [] });
      setChats((old) => [chat, ...old.filter((c) => c.id !== id)]);
      if (reqToken.current !== token) return;

      const reply = chat.messages[chat.messages.length - 1];
      if (reply?.role === "assistant") {
        const made = reply.files?.find((f) => CAN_PREVIEW.test(f.name)) ?? firstPage(reply.content);
        if (made) setPreview({ ...made, chat: id });
        speak(reply.content);
      }
    } catch (e) {
      if (reqToken.current !== token) return;
      setError(e.message);
    } finally {
      if (reqToken.current === token) setWait(null);
    }
  };

  // ─── Распознавание речи ──────────────────────────────────────────────────

  const startListening = () => {
    if (!SR) return;
    setError("");
    setTranscript("");

    const r = new SR();
    r.lang = "ru-RU";
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;

    let finalText = "";

    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const t = res[0].transcript;
        if (res.isFinal) finalText += t;
        else interim += t;
      }
      setTranscript((finalText + interim).trim());
    };

    r.onerror = (e) => {
      if (e.error === "not-allowed") {
        setError("Доступ к микрофону запрещён");
        // ✱ Не пытаемся бесконечно перезапускать
        setMicOn(false);
      } else if (e.error === "no-speech") {
        setError("Речь не распознана");
      } else if (e.error === "audio-capture") {
        setError("Микрофон не найден");
      } else if (e.error !== "aborted") {
        setError("Ошибка распознавания: " + e.error);
      }
      setListening(false);
    };

    r.onend = () => {
      setListening(false);
      const final = finalText.trim();
      setTranscript("");
      if (final) send(final);
    };

    recog.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setError("Не удалось запустить распознавание");
      setListening(false);
    }
  };

  // ✱ Актуальная ссылка на startListening для эффекта автостарта
  const startListeningRef = useRef(null);
  useEffect(() => { startListeningRef.current = startListening; });

  // ✱ Автостарт / авто-перезапуск прослушивания:
  //   пока пользователь не выключил микрофон, а мы «свободны» —
  //   через 400 мс запускаем слушание.
  useEffect(() => {
    if (!sttSupported || !micOn) return;
    if (busy || listening || speaking) return;

    const timer = setTimeout(() => {
      startListeningRef.current?.();
    }, 400);

    return () => clearTimeout(timer);
  }, [micOn, busy, listening, speaking, sttSupported]);

  // Ручное управление микрофоном
  const toggleListen = () => {
    if (!sttSupported) return setError("Ваш браузер не поддерживает голосовой ввод");
    if (busy && !listening) return;

    if (speaking) stopSpeaking();

    if (listening) {
      try { recog.current?.stop(); } catch {}
      // ✱ Пользователь явно выключил — не перезапускать автоматически
      setMicOn(false);
      return;
    }

    setMicOn(true);
    startListening();
  };

  // ✱ Завершение разговора: гасим всё и возвращаемся к «разговору по умолчанию»
  const endConversation = () => {
    reqToken.current++;
    // Снимаем обработчики — abort() не должен отправить «хвост» реплики
    if (recog.current) {
      recog.current.onend = () => {};
      recog.current.onerror = () => {};
      recog.current.onresult = () => {};
      try { recog.current.abort(); } catch {}
    }
    stopSpeaking();
    setListening(false);
    setTranscript("");
    setError("");
    setWait(null);
    setActive(null);
    setPreview(null);
    // ✱ По умолчанию разговор продолжается — микрофон снова включается
    setMicOn(true);
  };

  // Esc — сбросить всё «голосовое»
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      setPreview(null);
      if (listening) { try { recog.current?.stop(); } catch {} }
      if (speaking) stopSpeaking();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [listening, speaking]);

  const select = (id) => { setActive(id); setMenu(false); setPreview(null); };
  const remove = (id) => {
    api("delete", { id }).catch((e) => setError(e.message));
    setChats((old) => old.filter((c) => c.id !== id));
    if (id === active) { setActive(null); setPreview(null); }
  };

  const shown = preview && (!preview.chat || preview.chat === active) ? preview : null;

  const canEnd = listening || speaking || busy || messages.length > 0;

  return (
    <main className={shown ? "chat with-preview" : "chat"} style={{ "--accent": model.color }}>
      <Sidebar
        open={menu}
        chats={chats}
        active={active}
        pending={wait ? { [wait.id]: true } : {}}
        settings={settings}
        all={all.length ? all : ["GPT-4o", "Claude 3.5"]}
        onSettings={change}
        onSelect={select}
        onNew={() => select(null)}
        onDelete={remove}
        user={me?.name ? me : { name: "Тест", email: "test@example.com", login: "test" }}
        onLogout={onLogout}
      />
      {menu && <div className="side-shade" onClick={() => setMenu(false)} />}

      <section className="chat-panel voice-panel">
        <header className="chat-head">
          <button type="button" className="chat-menu" aria-label="История и настройки"
            onClick={() => setMenu(true)}>☰</button>
          <h1 className="chat-title">
            <img src={logo} alt="" className="chat-title-logo" />
            Butovsky Ai-Chat
          </h1>
          <button type="button" className="chat-prompts" onClick={() => navigate(-1)} title="Вернуться в текстовый чат">
            <i className='bx bx-chat'></i> Чат
          </button>
          <button
            type="button"
            className="chat-prompts"
            onClick={() => { setMuted((v) => !v); if (speaking) stopSpeaking(); }}
            title={muted ? "Включить озвучку" : "Выключить озвучку"}
            aria-pressed={muted}
          >
            <i className={`bx ${muted ? "bx-volume-mute" : "bx-volume-full"}`}></i>
          </button>
          <span className="chat-badge" title="Голос озвучки">
            <i className='bx bx-microphone'></i>
            <select
              aria-label="Голос"
              value={voice}
              onChange={(e) => changeVoice(e.target.value)}
              disabled={speaking}
            >
              <option value="ru-RU-SvetlanaNeural">Светлана (жен.)</option>
              <option value="ru-RU-DariyaNeural">Дарья (жен.)</option>
              <option value="ru-RU-DmitryNeural">Дмитрий (муж.)</option>
            </select>
          </span>
          <span className="chat-badge">
            <img src={model.logo} alt="" />
            <select aria-label="Модель" value={settings.model}
              onChange={(e) => change({ ...settings, model: e.target.value })}>
              {!settings.model && <option value="">Выберите модель</option>}
              {settings.models.map((m) => <option key={m}>{m}</option>)}
            </select>
          </span>
        </header>

        <div className="chat-list" ref={list} aria-live="polite">
          {!messages.length && (
            <div className="chat-empty">
              <div className="chat-empty-star">
                <Star3D key={model.id} variant={model.id} strength={10} />
              </div>
              <p>Что обсудим сегодня?</p>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={`${active}-${i}`} className={`chat-msg ${m.role}`} data-from={m.model}>
              {m.role === "assistant"
                ? <Answer text={m.content} onOpen={setPreview} />
                : rich(m.content)}
            </div>
          ))}
          {wait && wait.id === active && (
            <div className="chat-think" role="status">
              <Star3D key={model.id} variant={model.id} strength={8} />
              <span>{model.name} размышляет…</span>
            </div>
          )}
          {error && <p className="chat-error" role="alert">{error}</p>}
        </div>

        <div className="voice-controls">
          {transcript && (
            <div className="voice-transcript" aria-live="polite">{transcript}</div>
          )}

          <button
            type="button"
            className={`voice-btn ${listening ? "listening" : ""} ${speaking ? "speaking" : ""} ${!micOn && !listening ? "mic-off" : ""}`}
            onClick={toggleListen}
            disabled={busy && !listening}
            aria-label={
              listening ? "Остановить запись"
              : speaking ? "Прервать и говорить"
              : micOn ? "Начать разговор"
              : "Включить микрофон"
            }
            aria-pressed={listening}
          >
            {listening
              ? <i className='bx bx-stop-circle'></i>
              : speaking
                ? <i className='bx bx-volume-full'></i>
                : micOn
                  ? <i className='bx bx-microphone'></i>
                  : <i className='bx bx-microphone-off'></i>}
          </button>

          <p className="voice-hint">
            {!sttSupported
              ? "Ваш браузер не поддерживает голосовой ввод"
              : busy
                ? `${model.name} отвечает…`
                : listening
                  ? "Говорите… нажмите, чтобы остановить"
                  : speaking
                    ? "Нажмите, чтобы перебить"
                    : micOn
                      ? "Слушаю…"
                      : "Микрофон выключен — нажмите, чтобы включить"}
          </p>

          {canEnd && (
            <button
              type="button"
              className="voice-end"
              onClick={endConversation}
              aria-label="Завершить разговор"
              title="Завершить разговор и начать новый"
            >
              <i className='bx bx-phone-off'></i>
              <span>Завершить разговор</span>
            </button>
          )}
        </div>
      </section>

      {shown && <Preview key={shown.id ?? shown.name + shown.code} file={shown} onClose={() => setPreview(null)} />}
    </main>
  );
}

// Убираем markdown-разметку, чтобы синтезатор не читал «звёздочки» и «решётки»
function stripForSpeech(text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, " (фрагмент кода) ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~#>|]/g, "")
    .replace(/\r?\n+/g, ". ")
    .replace(/\s{2,}/g, " ")
    .trim();
}