import { useEffect, useRef, useState } from "react";
import { useNavigate } from 'react-router-dom';
import Star3D from "./Star3D.js";
import { requestVoiceChat, prepareSpeech, playPreparedSpeech } from "./voiceProgress";
import AnswerProgress from "./AnswerProgress";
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
  const [activity, setActivity] = useState(null);
  const [recording, setRecording] = useState(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [muted, setMuted] = useState(false);
  const [preview, setPreview] = useState(null);
  // ✱ Намерение пользователя: микрофон включён (по умолчанию — да)
  const [micOn, setMicOn] = useState(true);
  // ✱ Голос Supertonic 3 (мужской по умолчанию), сохраняется между сессиями
  const [voice, setVoice] = useState(
    () => (typeof localStorage !== "undefined" && localStorage.getItem("bchat.voice.v3")) || "M1"
  );

  const recog = useRef(null);
  const list = useRef(null);
  const mutedRef = useRef(muted);
  const reqToken = useRef(0);
  const ttsAbortRef = useRef(null);
  const requestAbortRef = useRef(null);
  const navigate = useNavigate();

  const busy = Boolean(wait);
  const saved = chats.find((c) => c.id === active)?.messages ?? [];
  const messages = wait && wait.id === active && wait.message ? [...saved, wait.message] : saved;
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
    try { localStorage.setItem("bchat.voice.v3", v); } catch {}
    if (speaking) stopSpeaking();
  };

  useEffect(() => {
    list.current.scrollTop = messages.length ? list.current.scrollHeight : 0;
  }, [active, messages.length, error, activity?.stage]);

  // При размонтировании — останавливаем распознавание и озвучку
  useEffect(() => () => {
    try { recog.current?.abort(); } catch {}
    requestAbortRef.current?.abort();
    stopSpeaking();
  }, []);

  // ─── Озвучка через Supertonic 3 на сервере ───────────────────────────

  const speak = async (audio, force = false) => {
    if (mutedRef.current && !force) return;
    stopSpeaking();
    const controller = new AbortController();
    ttsAbortRef.current = controller;
    setSpeaking(true);
    try {
      await playPreparedSpeech(audio, controller.signal);
    } catch (e) {
      if (e.name !== "AbortError" && ttsAbortRef.current === controller) {
        console.error("TTS error:", e);
        setError(e.message || "Ошибка озвучки");
      }
    } finally {
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
        setSpeaking(false);
      }
    }
  };

  const stopSpeaking = () => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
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
    const controller = new AbortController();
    requestAbortRef.current = controller;

    setWait({ id, message: { role: "user", content: trimmed } });
    setActivity({ id, stage: "prepare", failed: false });
    setRecording(null);
    setActive(id);
    setError("");

    try {
      const chat = await requestVoiceChat(
        { id, content: trimmed, model: settings.model, files: [] }, controller.signal,
        stage => { if (reqToken.current === token) setActivity({ id, stage, failed: false }); }
      );
      if (reqToken.current !== token) return;
      setChats((old) => [chat, ...old.filter((c) => c.id !== id)]);
      setWait({ id, message: null });

      const reply = chat.messages[chat.messages.length - 1];
      if (reply?.role === "assistant") {
        const made = reply.files?.find((f) => CAN_PREVIEW.test(f.name)) ?? firstPage(reply.content);
        if (made) setPreview({ ...made, chat: id });
        setActivity({ id, stage: "audio", failed: false });
        const audio = await prepareSpeech(stripForSpeech(reply.content) || "Ответ готов. Подробности доступны в чате.", voice, controller.signal);
        if (reqToken.current !== token) return;
        setRecording({ id, audio });
        setActivity({ id, stage: "ready", failed: false });
        setWait(null);
        if (!mutedRef.current) speak(audio);
      } else {
        throw new Error("Сервер не вернул ответ ассистента");
      }
    } catch (e) {
      if (reqToken.current !== token || e.name === "AbortError") return;
      setActivity(old => old && { ...old, failed: true });
      setError(e.message);
    } finally {
      if (reqToken.current === token) {
        requestAbortRef.current = null;
        setWait(null);
      }
    }
  };

  const retryAudio = async () => {
    const reply = saved[saved.length - 1];
    if (busy || !activity || reply?.role !== "assistant") return;
    const id = activity.id;
    const token = ++reqToken.current;
    const controller = new AbortController();
    requestAbortRef.current = controller;
    setWait({ id, message: null });
    setActivity({ id, stage: "audio", failed: false });
    setError("");
    try {
      const audio = await prepareSpeech(stripForSpeech(reply.content) || "Ответ готов. Подробности доступны в чате.", voice, controller.signal);
      if (reqToken.current !== token) return;
      setRecording({ id, audio });
      setActivity({ id, stage: "ready", failed: false });
      setWait(null);
      if (!mutedRef.current) speak(audio);
    } catch (e) {
      if (reqToken.current === token && e.name !== "AbortError") {
        setActivity({ id, stage: "audio", failed: true });
        setError(e.message);
      }
    } finally {
      if (reqToken.current === token) {
        requestAbortRef.current = null;
        setWait(null);
      }
    }
  };

  const downloadAudio = () => {
    if (!recording) return;
    const url = URL.createObjectURL(recording.audio);
    const link = document.createElement("a");
    link.href = url;
    link.download = "bchat-answer.wav";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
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
    setActivity(null);
    setRecording(null);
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
              disabled={speaking || busy}
            >
              <option value="M1">Supertonic 3 · M1 (муж.)</option>
              <option value="M2">Supertonic 3 · M2 (муж.)</option>
              <option value="M3">Supertonic 3 · M3 (муж.)</option>
              <option value="M4">Supertonic 3 · M4 (муж.)</option>
              <option value="M5">Supertonic 3 · M5 (муж.)</option>
            </select>
          </span>
          <span className="chat-badge">
            <img src={model.logo} alt="" />
            <select aria-label="Модель" value={settings.model} disabled={busy}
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
          {activity && activity.id === active && <AnswerProgress key={activity.id}
            stage={activity.stage} failed={activity.failed}
            onReplay={recording?.id === active ? () => speak(recording.audio, true) : null}
            onDownload={recording?.id === active ? downloadAudio : null}
            onRetry={activity.failed && activity.stage === "audio" ? retryAudio : null} />}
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
                ? (activity?.stage === "audio" ? "Готовлю аудиозапись…" : `${model.name} формирует ответ…`)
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
