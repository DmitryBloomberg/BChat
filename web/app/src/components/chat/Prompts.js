import { useState } from "react";
import { safe } from "./Preview.js";

export const PROMPTS = [
  { name: "Запуск продукта", note: "Тёмная, крупные заголовки, яркий акцент", bg: "#0b1026", fg: "#f5f7ff", accent: "#7c9cff", font: "system-ui,sans-serif",
    slides: ["Название продукта|Одна фраза о том, зачем он нужен", "Проблема|Что сейчас неудобно клиенту", "Решение|Три главные возможности", "Следующий шаг|Как попробовать"] },
  { name: "Отчёт для руководства", note: "Светлая, строгая, цифры и выводы", bg: "#f7f8fa", fg: "#14213d", accent: "#0f766e", font: "system-ui,sans-serif",
    slides: ["Итоги квартала|Главный вывод одной строкой", "128%|Выполнение плана (пример)", "Что сработало|Два решения с эффектом", "План|Задачи и сроки"] },
  { name: "Учебный доклад", note: "Как страница книги: спокойно и читаемо", bg: "#eef3ea", fg: "#1f3326", accent: "#a23e48", font: "Georgia,serif",
    slides: ["Тема доклада|Автор и группа", "Вопрос|Что и зачем мы изучаем", "Основные факты|Три тезиса с примерами", "Выводы|Что из этого следует"] },
  { name: "Портфолио", note: "Смелые цвета, много воздуха", bg: "#3b0764", fg: "#fdf4ff", accent: "#facc15", font: "Trebuchet MS,sans-serif",
    slides: ["Имя Фамилия|Чем вы занимаетесь", "Обо мне|Опыт в трёх фактах", "Работы|Лучшие проекты", "Связаться|Почта и ссылки"] },
];

const promptText = (p) => `Тема: [напишите тему]

Сделай стилизованную HTML-презентацию «${p.name}» из ${p.slides.length + 2} слайдов.
Стиль: ${p.note}. Фон ${p.bg}, текст ${p.fg}, акцент ${p.accent}, шрифт ${p.font}.
Один файл в блоке \`\`\`html: весь CSS и JS внутри, без внешних ссылок, шрифтов и картинок.
Слайд на всё окно, переключение стрелками клавиатуры и кнопками, номер слайда, адаптация под телефон.`;

const example = (p) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{margin:0;height:100vh;background:${p.bg};color:${p.fg};font-family:${p.font};overflow:hidden}
section{display:none;height:100vh;box-sizing:border-box;padding:10vmin;flex-direction:column;justify-content:center}
section.on{display:flex}h1{margin:0;font-size:11vmin;line-height:1.1}hr{width:18vmin;height:1.2vmin;margin:4vmin 0;border:0;background:${p.accent}}p{margin:0;font-size:4.5vmin}
nav{position:fixed;right:14px;bottom:14px;display:flex;gap:8px;align-items:center}
button{width:40px;height:40px;border-radius:50%;border:2px solid ${p.accent};background:none;color:inherit;font-size:18px;cursor:pointer}</style>
${p.slides.map((s, i) => { const [h, t] = s.split("|"); return `<section${i ? "" : ' class="on"'}><h1>${h}</h1><hr><p>${t}</p></section>`; }).join("")}
<nav><button onclick="go(-1)" aria-label="Назад">‹</button><span id="n">1 / ${p.slides.length}</span><button onclick="go(1)" aria-label="Вперёд">›</button></nav>
<script>var s=document.querySelectorAll("section"),i=0;function go(d){s[i].className="";i=(i+d+s.length)%s.length;s[i].className="on";n.textContent=i+1+" / "+s.length}
onkeydown=function(e){if(e.key==="ArrowRight")go(1);if(e.key==="ArrowLeft")go(-1)}</script>`;

export default function Prompts({ start, onTake, onClose }) {
  const [index, setIndex] = useState(start);
  const p = PROMPTS[index];
  return (
    <div className="prompts" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="prompts-box" role="dialog" aria-modal="true" aria-label="Промты для презентаций">
        <div className="prompts-left">
          <nav>{PROMPTS.map((x, i) => <button type="button" key={x.name} aria-pressed={i === index} onClick={() => setIndex(i)}>{x.name}</button>)}</nav>
          <pre>{promptText(p)}</pre>
          <button type="button" className="prompts-take" autoFocus onClick={() => onTake(promptText(p))}>Взять промт</button>
        </div>
        <iframe title={`Пример: ${p.name}`} sandbox="allow-scripts" srcDoc={safe(example(p))} />
        <button type="button" className="prompts-close" aria-label="Закрыть" onClick={onClose}>×</button>
      </div>
    </div>
  );
}
