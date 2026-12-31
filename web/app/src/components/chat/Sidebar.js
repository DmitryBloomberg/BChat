import { useState } from "react";
import claudeLogo from "./claude.png";
import qwenLogo from "./qwen.png";
import deepseekLogo from "./deepseek.png";
import logo from "./logo.png";

const LOOKS = [["claude", "#ff9b3d", claudeLogo], ["qwen", "#a78bfa", qwenLogo], ["deepseek", "#4fd8ff", deepseekLogo]];
export const look = (name = "") => {
  const [id, color, img] = LOOKS.find((l) => name.toLowerCase().includes(l[0])) ?? ["claude", "#ff9b3d", logo];
  return { id, color, logo: img, name: name || "Модель" };
};

export default function Sidebar({ open, chats, active, pending, settings, all, onSettings, onSelect, onNew, onDelete, user, onLogout }) {
  const [query, setQuery] = useState("");
  const toggle = (m) => {
    const models = settings.models.includes(m) ? settings.models.filter((x) => x !== m) : [...settings.models, m];
    onSettings({ models, model: models.includes(settings.model) ? settings.model : models[0] ?? "" });
  };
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
        <h2>Мои модели ({settings.models.length} из {all.length})</h2>
        <input className="model-search" placeholder="Поиск модели" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="model-list">
          {all.filter((m) => m.toLowerCase().includes(query.toLowerCase())).map((m) => (
            <label key={m}><input type="checkbox" checked={settings.models.includes(m)} onChange={() => toggle(m)} />{m}</label>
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

