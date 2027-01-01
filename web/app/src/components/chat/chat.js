import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from 'react-router-dom';
import Star3D from "./Star3D.js";
import Sidebar, { look } from "./Sidebar.js";
import Answer, { rich, firstPage } from "./Answer.js";
import Preview, { CAN_PREVIEW } from "./Preview.js";
import Prompts, { PROMPTS } from "./Prompts.js";
import { api } from "../../api";
import logo from "./logo.png";
import "./style.css";

const MAX_BYTES = 20 * 1024 * 1024;
const IMAGE = /\.(png|jpe?g|gif|webp)$/i;
const TABLE = /\.(xlsx|csv|tsv)$/i;
const toBase64 = (file) => new Promise((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(r.result.split(",")[1]);
  r.onerror = () => fail(new Error("Не удалось прочитать файл"));
  r.readAsDataURL(file);
});

export default function ChatPage({ me, onLogout }) {
  //Тестовые настройки"
  /*
  const [chats, setChats] = useState(me?.chats || []);
  const [settings, setSettings] = useState({ 
    models: me?.models || ["GPT-4o", "Claude 3.5"], 
    model: me?.model || "GPT-4o" 
  }); */

  //Для продакшена, откючить комментарии

  const [chats, setChats] = useState(me.chats);
  const [settings, setSettings] = useState({ models: me.models, model: me.model });
  

  const [all, setAll] = useState([]);
  const [active, setActive] = useState(null);
  const [wait, setWait] = useState(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const list = useRef(null);
  const input = useRef(null);
  const [files, setFiles] = useState([]);
  const picker = useRef(null);
  const [prompt, setPrompt] = useState(null);

  const take = (value) => {
    const next = text.trim() ? `${text}\n\n${value}` : value;
    setText(next); setPrompt(null);
    setTimeout(() => {
      const from = next.lastIndexOf("[напишите тему]");
      input.current.focus();
      input.current.setSelectionRange(from, from + "[напишите тему]".length);
      input.current.scrollTop = 0;
    });
  };

  const [preview, setPreview] = useState(null);

  const attach = (added) => {
    if ([...files, ...added].reduce((n, f) => n + f.size, 0) > MAX_BYTES)
      return setError("Файлы в одном сообщении: не больше 20 МБ");
    setError("");
    setFiles((old) => [...old, ...added]);
  };

  useEffect(() => {
    const paste = (e) => {
      const data = e.clipboardData;
      const added = Array.from(data?.files ?? []);
      if (!added.length) return;
      const rich = data.types.includes("text/html") || data.types.includes("text/rtf");
      if (rich && data.getData("text/plain") && added.every((f) => f.name === "image.png")) return;
      e.preventDefault();
      attach(added);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });

  const navigate = useNavigate();
  const busy = Boolean(wait);
  const saved = chats.find((c) => c.id === active)?.messages ?? [];
  const messages = wait && wait.id === active ? [...saved, wait.message] : saved;
  const model = look(settings.model);

  useEffect(() => { api("models").then(setAll, (e) => setError(e.message)); }, []);
  const change = (next) => { setSettings(next); api("settings", next).catch((e) => setError(e.message)); };

  useEffect(() => {
    list.current.scrollTop = messages.length ? list.current.scrollHeight : 0;
  }, [active, messages.length, error]);

  useLayoutEffect(() => {
    const el = input.current;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  // ====================== ГОЛОСОВОЙ ВВОД ======================
  const [voice, setVoice] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [levels, setLevels] = useState(() => new Array(32).fill(0));
  const recRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const voiceRef = useRef(false);
  const transcriptRef = useRef("");

  const stopVoice = useCallback((insert = true) => {
    if (!voiceRef.current) return;
    voiceRef.current = false;
    setVoice(false);

    if (recRef.current) { try { recRef.current.stop(); } catch {} recRef.current = null; }
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
    if (audioCtxRef.current) { audioCtxRef.current.close().catch(() => {}); audioCtxRef.current = null; }

    if (insert) {
      const pending = transcriptRef.current.replace(/\s+/g, " ").trim();
      if (pending) setText((prev) => prev.trim() ? `${prev.trimEnd()} ${pending}` : pending);
    }
    setTranscript("");
    transcriptRef.current = "";
    setLevels(new Array(32).fill(0));
  }, []);

  const toggleVoice = async () => {
    if (voiceRef.current) { stopVoice(); return; }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return setError("Голосовой ввод не поддерживается этим браузером");
    if (!navigator.mediaDevices?.getUserMedia) return setError("Микрофон недоступен");

    setError("");
    voiceRef.current = true;
    setVoice(true);
    setTranscript("");
    transcriptRef.current = "";

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!voiceRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;

      // Анализатор для волновой диаграммы
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      src.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const bars = new Array(32).fill(0);
      const step = Math.max(1, Math.floor(data.length / bars.length));

      const tick = () => {
        if (!voiceRef.current) return;
        analyser.getByteFrequencyData(data);
        for (let i = 0; i < bars.length; i++) {
          let sum = 0;
          for (let j = 0; j < step; j++) sum += data[i * step + j] ?? 0;
          bars[i] = Math.min(1, (sum / step) / 140);
        }
        setLevels([...bars]);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();

      // Распознавание речи
      const rec = new SR();
      rec.lang = "ru-RU";
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (e) => {
        const full = Array.from(e.results)
          .map((r) => r[0].transcript)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        transcriptRef.current = full;
        setTranscript(full);
      };

      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          setError("Доступ к микрофону запрещён");
          stopVoice();
        }
      };

      rec.onend = () => {
        // если пользователь не остановил — перезапускаем (continuous)
        if (voiceRef.current) { try { rec.start(); } catch {} }
      };

      rec.start();
      recRef.current = rec;
    } catch (err) {
      voiceRef.current = false;
      setVoice(false);
      setError("Не удалось начать запись: " + (err.message || err.name || "ошибка"));
      if (streamRef.current) { streamRef.current.getTracks().forEach((t) => t.stop()); streamRef.current = null; }
      if (audioCtxRef.current) { audioCtxRef.current.close().catch(() => {}); audioCtxRef.current = null; }
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    }
  };

  // очистка при размонтировании
  useEffect(() => () => {
    voiceRef.current = false;
    if (recRef.current) { try { recRef.current.stop(); } catch {} }
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
  }, []);
  // ===========================================================

  const send = async (value) => {
    let content = value.trim();
    // Если идёт запись — останавливаем и подмешиваем распознанное
    if (voiceRef.current) {
      const pending = transcriptRef.current.replace(/\s+/g, " ").trim();
      if (pending) content = content ? `${content} ${pending}` : pending;
      stopVoice(false); // не вставляем в text, используем content напрямую
    }
    if ((!content && !files.length) || busy) return;
    if (!settings.model && (content || files.some((f) => TABLE.test(f.name))))
      return setError("Сначала отметьте модель в боковой панели");

    const id = active ?? Date.now().toString(36);
    const attached = files;
    setWait({ id, message: { role: "user", content, files: files.map((f) => ({ name: f.name })) } });
    setActive(id); setText(""); setFiles([]); setError("");

    try {
      const data = await Promise.all(attached.map(async (f) => ({ name: f.name, data: await toBase64(f) })));
      const chat = await api("chat", { id, content, model: settings.model, files: data });
      setChats((old) => [chat, ...old.filter((c) => c.id !== id)]);
      const reply = chat.messages[chat.messages.length - 1];
      if (reply?.role === "assistant") {
        const made = reply.files?.find((f) => CAN_PREVIEW.test(f.name)) ?? firstPage(reply.content);
        if (made) setPreview({ ...made, chat: id });
      }
    } catch (e) {
      setError(e.message); setText(content); setFiles(attached);
    } finally {
      setWait(null);
    }
  };

  const keyDown = (e) => {
    if (window.matchMedia?.("(pointer: coarse)").matches) return;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(text);
    }
  };

  useEffect(() => {
    const esc = (e) => {
      if (e.key === "Escape") {
        setMenu(false); setPreview(null); setPrompt(null);
        if (voiceRef.current) stopVoice();
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [stopVoice]);

  const select = (id) => { setActive(id); setMenu(false); setPreview(null); };
  const shown = preview && (!preview.chat || preview.chat === active) ? preview : null;
  const remove = (id) => {
    api("delete", { id }).catch((e) => setError(e.message));
    setChats((old) => old.filter((c) => c.id !== id));
    if (id === active) { setActive(null); setPreview(null); }
  };

  return (
    <main className={shown ? "chat with-preview" : "chat"} style={{ "--accent": model.color }}>

      {/* Продакшен */}
      <Sidebar open={menu} chats={chats} active={active} pending={wait ? { [wait.id]: true } : {}} settings={settings}
        all={all} onSettings={change} onSelect={select} onNew={() => select(null)} onDelete={remove} 
        user={me} onLogout={onLogout} />
      {menu && <div className="side-shade" onClick={() => setMenu(false)} />}

      {/*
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
      */}

      <section className="chat-panel">
        <header className="chat-head">
          <button type="button" className="chat-menu" aria-label="История и настройки"
            onClick={() => setMenu(true)}>☰</button>
          <h1 className="chat-title">
            <img src={logo} alt="" className="chat-title-logo" />
            Butovsky Ai-Chat
          </h1>
          <button type="button" className="chat-prompts" onClick={() => setPrompt(0)}>Шаблоны презентаций <i class='bx bx-slideshow'></i></button>
          <button type="button" className="chat-prompts" onClick={() => navigate('/voice-chat')}>Голосовое общение <i class='bx bxs-microphone-alt' ></i></button>
          <span className="chat-badge">
            <img src={model.logo} alt="" />
            <select aria-label="Модель" value={settings.model} onChange={(e) => change({ ...settings, model: e.target.value })}>
              {!settings.model && <option value="">Выберите модель</option>}
              {settings.models.map((m) => <option key={m}>{m}</option>)}
            </select>
          </span>
        </header>

        <div className="chat-list" ref={list} aria-live="polite">
          {!messages.length && (
            <div className="chat-empty">
              <img className="chat-logo" src={model.logo} alt={model.name} />
              <p>О чём поговорим?</p>
              <div className="prompt-cards">
                {PROMPTS.map((p, i) => (
                  <button type="button" key={p.name} onClick={() => setPrompt(i)}>
                    <i style={{ background: p.bg, borderColor: p.accent }} />
                    <span>{p.name}<small>Презентация HTML</small></span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={`${active}-${i}`} className={`chat-msg ${m.role}`} data-from={m.model}>
              {m.files?.length > 0 && (
                <div className="chat-attached">
                  {m.files.map((f, n) => !f.id
                    ? <span className="chat-file" key={n}>{f.name ?? f}</span>
                    : CAN_PREVIEW.test(f.name)
                    ? <button type="button" className="chat-file" key={f.id} onClick={() => setPreview(f)}>Открыть {f.name}</button>
                    : <a className="chat-file" key={f.id} href={`/api/file/${f.id}`} download={f.name} title={`Скачать «${f.name}»`}>
                        {IMAGE.test(f.name) && <img src={`/api/file/${f.id}`} alt="" />}
                        <span>⬇ {f.name}</span>
                      </a>)}
                </div>
              )}
              {m.think && <details><summary>Размышления</summary>{m.think}</details>}
              {m.role === "assistant" ? <Answer text={m.content} onOpen={setPreview} /> : rich(m.content)}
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

        {/* ====== Панель голосового ввода ====== */}
        {voice && (
          <div className="chat-voice" role="status" aria-live="polite">
            <div className="chat-voice-bars" aria-hidden="true">
              {levels.map((l, i) => (
                <span key={i} style={{ height: `${Math.max(8, Math.round(l * 100))}%` }} />
              ))}
            </div>
            <div className="chat-voice-text">
              {transcript.trim() || "Говорите…"}
            </div>
            <button type="button" className="chat-voice-stop" onClick={() => stopVoice()} aria-label="Остановить запись">
              Стоп
            </button>
          </div>
        )}

        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text); }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); attach(Array.from(e.dataTransfer.files)); }}>
          {files.length > 0 && (
            <ul className="chat-files">
              {files.map((f, i) => (
                <li className="chat-file" key={`${f.name}-${i}`}>
                  <span>{f.name}</span>
                  <button type="button" aria-label={`Убрать файл «${f.name}»`}
                    onClick={() => setFiles(files.filter((_, n) => n !== i))}>×</button>
                </li>
              ))}
            </ul>
          )}
          <input ref={picker} type="file" multiple hidden
            onChange={(e) => { attach(Array.from(e.target.files)); e.target.value = ""; }} />
          <button type="button" className="chat-attach" aria-label="Прикрепить файл" title="Прикрепить файл"
            onClick={() => picker.current.click()}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6l8.2-8.2" />
            </svg>
          </button>
          <div className="chat-input">
            <textarea ref={input} rows={1} value={text} placeholder="Напишите сообщение" aria-label="Сообщение"
              onChange={(e) => setText(e.target.value)} onKeyDown={keyDown} />
          </div>
          <button type="button"
            className={`voice${voice ? " listening" : ""}`}
            aria-label={voice ? "Остановить ввод голосом" : "Ввод голосом"}
            title={voice ? "Остановить ввод голосом" : "Ввод голосом"}
            onClick={toggleVoice}>
            <i className={`bx ${voice ? "bx-stop-circle" : "bx-microphone"}`}></i>
          </button>
          <button className="chat-send" aria-label="Отправить" title="Отправить"
            disabled={busy || (!text.trim() && !files.length && !voice)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />
            </svg>
          </button>
        </form>
      </section>
      {prompt !== null && <Prompts start={prompt} onTake={take} onClose={() => setPrompt(null)} />}
      {shown && <Preview key={shown.id ?? shown.name + shown.code} file={shown} onClose={() => setPreview(null)} />}

    </main>
  );
}
