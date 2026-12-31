import claudeLogo from "./claude.png";
import qwenLogo from "./qwen.png";
import deepseekLogo from "./deepseek.png";
import logo from "./logo.png";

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
        <img src={logo} alt="" aria-hidden="true" />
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

