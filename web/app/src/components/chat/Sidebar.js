import claudeLogo from "./claude.png";
import qwenLogo from "./qwen.png";
import deepseekLogo from "./deepseek.png";

export const SERVICES = [
  { id: "openrouter", name: "OpenRouter" },
  { id: "ollama", name: "Ollama", off: true }, // временно недоступна
];

export const MODELS = [
  { id: "claude", name: "Claude", about: "Тексты, код, рассуждения", color: "#ff9b3d", logo: claudeLogo },
  { id: "qwen", name: "Qwen", about: "Многоязычная модель", color: "#a78bfa", logo: qwenLogo },
  { id: "deepseek", name: "DeepSeek", about: "Математика и логика", color: "#4fd8ff", logo: deepseekLogo },
];

export default function Sidebar({ open, chats, active, pending, settings, onSettings, onSelect, onNew, onDelete, user, onLogout }) {
  return (
    <aside className={`side ${open ? "open" : ""}`}>
      <div className="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="9" fill="#fff" />
          <path d="M11 8h7a4 4 0 0 1 1.6 7.7A4.3 4.3 0 0 1 18.5 24H11V8zm3.2 2.8v3.6h3.4a1.8 1.8 0 0 0 0-3.6h-3.4zm0 6.2v4.200h4a2.100 2.100 0 0 0 0-4.200h-4z" fill="#000" />
        </svg>
        <strong>Butovsky Ai-Chat</strong>
      </div>

      <button type="button" className="side-new" onClick={onNew}>+ Новый чат</button>

      <nav className="side-history" aria-label="История чатов">
        <h2>История</h2>
        {!chats.length && <p className="side-hint">Здесь появятся ваши чаты. Напишите первое сообщение.</p>}
        {chats.map((c, i) => (
          <div key={c.id} className={`side-item ${c.id === active ? "active" : ""}`}
            style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
            <button type="button" className="side-open" onClick={() => onSelect(c.id)}>{c.title}</button>
            {pending[c.id] && <span className="side-spin" aria-label="Ждём ответ" />}
            <button type="button" className="side-del" aria-label={`Удалить чат «${c.title}»`}
              onClick={() => onDelete(c.id)}>×</button>
          </div>
        ))}
      </nav>

      <div className="side-settings">
        <h2>Сервис</h2>
        <div className="seg">
          {SERVICES.map((s) => (
            <button type="button" key={s.id} disabled={s.off} aria-pressed={settings.provider === s.id}
              onClick={() => onSettings({ ...settings, provider: s.id })}>
              {s.name}
              {s.off && <small>Временно недоступна</small>}
            </button>
          ))}
        </div>

        <h2>Модель</h2>
        <div className="models">
          {MODELS.map((m) => (
            <button type="button" key={m.id} aria-pressed={settings.model === m.id} style={{ "--c": m.color }}
              onClick={() => onSettings({ ...settings, model: m.id })}>
              <img src={m.logo} alt="" />
              <span>{m.name}<small>{m.about}</small></span>
            </button>
          ))}
        </div>
      </div>

      <div className="side-user">
        <span className="side-avatar" aria-hidden="true">{user.email[0].toUpperCase()}</span>
        <span className="side-email" title={user.email}>{user.email}</span>
        <button type="button" className="side-exit" onClick={onLogout}>Выйти</button>
      </div>
    </aside>
  );
}
