import { useState } from "react";

// Текст слайдов меняется здесь
const SLIDES = [
  { title: "Чат с нейросетью", points: ["Один экран для общения с разными моделями"] },
  { title: "Модели", points: ["Claude: тексты, код, рассуждения", "Qwen: многоязычная модель", "DeepSeek: математика и логика"] },
  { title: "Возможности", points: ["История чатов", "Выбор модели в боковой панели", "Учётная запись пользователя"] },
];

export default function Presentation({ open, onClose }) {
  const [page, setPage] = useState(0);
  const slide = SLIDES[page];

  return (
    <aside className={`deck ${open ? "open" : ""}`} aria-label="Мини-презентация">
      <header>
        <span>{page + 1} из {SLIDES.length}</span>
        <button type="button" aria-label="Закрыть презентацию" onClick={onClose}>×</button>
      </header>
      <article key={page}>
        <h3>{slide.title}</h3>
        <ul>{slide.points.map((p) => <li key={p}>{p}</li>)}</ul>
      </article>
      <footer>
        <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</button>
        <button type="button" disabled={page === SLIDES.length - 1} onClick={() => setPage(page + 1)}>Дальше</button>
      </footer>
    </aside>
  );
}
