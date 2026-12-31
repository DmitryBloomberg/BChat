import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Star3D from "./Star3D.js";
import Sidebar, { SERVICES, MODELS } from "./Sidebar.js";
import Presentation from "./Presentation.js";
import logo from "./logo.png";
import "./style.css";

const TRIGGER = /презентаци/i; // «презентация», «презентацию» и т. д.
const IDEAS = ["Придумай идею для проекта", "Объясни, что такое React", "Помоги написать письмо"];
const DEFAULTS = { provider: "openrouter", model: "claude" };

const load = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* хранилище недоступно: работаем без сохранения */ }
};

// onSend(переписка, { provider, model }, файлы) должен вернуть текст ответа
// user: { email }, onLogout() завершает сессию на вашем сервере
const DEMO_USER = { email: "user@example.com" };
const demoLogout = () => alert("Это демо. Подключите выход через onLogout.");

export default function ChatPage({ onSend, user = DEMO_USER, onLogout = demoLogout }) {
  const [chats, setChats] = useState(() => load("chats", []));
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...load("chat-settings", {}) }));
  const [active, setActive] = useState(null); // null: новый, ещё пустой чат
  const [pending, setPending] = useState({});
  const [errors, setErrors] = useState({});
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const list = useRef(null);
  const input = useRef(null);
  const [deck, setDeck] = useState(false);
  const [files, setFiles] = useState([]);
  const picker = useRef(null);
  const sent = useRef({}); // сами файлы по чатам, чтобы «Повторить» отправил их снова
  const attach = (added) => setFiles((old) => [...old, ...added]);

  const messages = chats.find((c) => c.id === active)?.messages ?? [];
  const busy = Boolean(pending[active]);
  const error = errors[active];
  const model = MODELS.find((m) => m.id === settings.model) ?? MODELS[0];
  const service = SERVICES.find((s) => s.id === settings.provider) ?? SERVICES[0];

  useEffect(() => save("chats", chats), [chats]);
  useEffect(() => save("chat-settings", settings), [settings]);
  useEffect(() => {
    list.current.scrollTop = list.current.scrollHeight;
  }, [active, messages.length, busy, error]);

  // поле растёт вместе с текстом, предел задан в CSS через max-height
  useLayoutEffect(() => {
    const el = input.current;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  // открываем один раз, когда слово появилось: закрытая панель не выскакивает на каждой букве
  const type = (value) => {
    if (TRIGGER.test(value) && !TRIGGER.test(text)) setDeck(true);
    setText(value);
  };

  // id закрепляет ответ за своим чатом, даже если открыт уже другой
  const ask = async (id, history) => {
    setPending((p) => ({ ...p, [id]: true }));
    setErrors((e) => ({ ...e, [id]: "" }));
    try {
      const reply = onSend
        ? await onSend(history, settings, sent.current[id] ?? [])
        : await new Promise((done) =>
            setTimeout(() => done(`Это демо-ответ от ${model.name}. Подключите сервер через onSend.`), 3000));
      setChats((all) => all.map((c) => c.id === id
        ? { ...c, messages: [...history, { role: "assistant", content: reply, model: model.id }] }
        : c));
    } catch (err) {
      setErrors((e) => ({ ...e, [id]: err.message || "Не удалось получить ответ" }));
    } finally {
      setPending((p) => ({ ...p, [id]: false }));
    }
  };

  const send = (value) => {
    const content = value.trim();
    if ((!content && !files.length) || busy) return;
    const id = active ?? Date.now().toString(36);
    const names = files.map((f) => f.name);
    const history = [...messages, { role: "user", content, files: names }];
    sent.current[id] = files;
    setFiles([]);
    setChats((all) => all.some((c) => c.id === id)
      ? all.map((c) => (c.id === id ? { ...c, messages: history } : c))
      : [{ id, title: (content || names.join(", ")).slice(0, 40), messages: history }, ...all]);
    setActive(id);
    setText("");
    ask(id, history);
  };

  const keyDown = (e) => {
    // на сенсорной клавиатуре Enter переносит строку, отправка кнопкой
    if (window.matchMedia?.("(pointer: coarse)").matches) return;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(text);
    }
  };

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") { setMenu(false); setDeck(false); } };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const select = (id) => { setActive(id); setMenu(false); };
  const remove = (id) => {
    setChats((all) => all.filter((c) => c.id !== id));
    if (id === active) setActive(null);
  };

  return (
    <main className="chat" style={{ "--accent": model.color }}>
      <Sidebar open={menu} chats={chats} active={active} pending={pending} settings={settings}
        onSettings={setSettings} onSelect={select} onNew={() => select(null)} onDelete={remove}
        user={user} onLogout={onLogout} />
      {menu && <div className="side-shade" onClick={() => setMenu(false)} />}

      <section className="chat-panel">
        <header className="chat-head">
          <button type="button" className="chat-menu" aria-label="История и настройки"
            onClick={() => setMenu(true)}>☰</button>
          <h1 className="chat-title">
            <img src={logo} alt="" className="chat-title-logo" />
            Butovsky Ai-Chat
          </h1>
          <span className="chat-badge">
            <img src={model.logo} alt="" />{model.name}<span className="chat-service">&nbsp;в {service.name}</span>
          </span>
        </header>

        <div className="chat-list" ref={list} aria-live="polite">
          {!messages.length && (
            <div className="chat-empty">
              <img className="chat-logo" src={model.logo} alt={model.name} />
              <p>О чём поговорим?</p>
              {IDEAS.map((idea, i) => (
                <button type="button" key={idea} style={{ animationDelay: `${150 + i * 100}ms` }}
                  onClick={() => send(idea)}>{idea}</button>
              ))}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={`${active}-${i}`} className={`chat-msg ${m.role}`}
              data-from={MODELS.find((x) => x.id === m.model)?.name}>
              {m.files?.map((name, n) => <span className="chat-file" key={n}>{name}</span>)}
              {m.content}
            </div>
          ))}
          {busy && (
            <div className="chat-think" role="status">
              <Star3D key={model.id} variant={model.id} strength={8} />
              <span>{model.name} думает…</span>
            </div>
          )}
          {error && (
            <p className="chat-error" role="alert">
              {error} <button type="button" onClick={() => ask(active, messages)}>Повторить</button>
            </p>
          )}
        </div>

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
              onChange={(e) => type(e.target.value)} onKeyDown={keyDown} />
          </div>
          <button className="chat-send" aria-label="Отправить" disabled={busy || (!text.trim() && !files.length)}>Отправить</button>
        </form>
      </section>

      <Presentation open={deck} onClose={() => setDeck(false)} />
    </main>
  );
}
