import { useState } from "react";
import { safe } from "./Preview.js";

const DIAGRAM_NAME = {
  flow:   "блок-схему процесса со стрелками между шагами",
  bars:   "столбчатую диаграмму с подписями значений",
  steps:  "нумерованные шаги, соединённые пунктиром",
  cycle:  "круговую циклическую схему из четырёх блоков",
  funnel: "воронку из сужающихся блоков с процентами",
  matrix: "матрицу 2×2 с квадрантами и подписями",
};

export const PROMPTS = [
  { name: "Запуск продукта", note: "Тёмная, крупные заголовки, яркий акцент",
    bg: "#0b1026", fg: "#f5f7ff", accent: "#7c9cff", font: "system-ui,sans-serif", diagram: "flow",
    slides: ["Название продукта|Одна фраза о том, зачем он нужен", "Проблема|Что сейчас неудобно клиенту", "Решение|Три главные возможности", "Следующий шаг|Как попробовать"] },
  { name: "Отчёт для руководства", note: "Светлая, строгая, цифры и выводы",
    bg: "#f7f8fa", fg: "#14213d", accent: "#0f766e", font: "system-ui,sans-serif", diagram: "bars",
    slides: ["Итоги квартала|Главный вывод одной строкой", "128%|Выполнение плана (пример)", "Что сработало|Два решения с эффектом", "План|Задачи и сроки"] },
  { name: "Учебный доклад", note: "Как страница книги: спокойно и читаемо",
    bg: "#eef3ea", fg: "#1f3326", accent: "#a23e48", font: "Georgia,serif", diagram: "steps",
    slides: ["Тема доклада|Автор и группа", "Вопрос|Что и зачем мы изучаем", "Основные факты|Три тезиса с примерами", "Выводы|Что из этого следует"] },
  { name: "Портфолио", note: "Смелые цвета, много воздуха",
    bg: "#3b0764", fg: "#fdf4ff", accent: "#facc15", font: "Trebuchet MS,sans-serif", diagram: "matrix",
    slides: ["Имя Фамилия|Чем вы занимаетесь", "Обо мне|Опыт в трёх фактах", "Работы|Лучшие проекты", "Связаться|Почта и ссылки"] },
  { name: "Схема процесса", note: "Тёмная, блок-схема со стрелками",
    bg: "#0f172a", fg: "#e2e8f0", accent: "#38bdf8", font: "system-ui,sans-serif", diagram: "flow",
    slides: ["Процесс|Как устроен рабочий поток", "Шаги|Что происходит на каждом этапе", "Точки контроля|Где проверяем результат", "Результат|Что получаем на выходе"] },
  { name: "Воронка продаж", note: "Светлая, яркая воронка с процентами",
    bg: "#ffffff", fg: "#0f172a", accent: "#ef4444", font: "system-ui,sans-serif", diagram: "funnel",
    slides: ["Воронка продаж|Путь клиента от лида до сделки", "Этапы|Где клиенты отваливаются", "Конверсия|Цифры по этапам", "Вывод|Что улучшить в первую очередь"] },
  { name: "Цикл PDCA", note: "Циклическая схема, четыре шага по кругу",
    bg: "#1e1b4b", fg: "#e0e7ff", accent: "#a78bfa", font: "Georgia,serif", diagram: "cycle",
    slides: ["Цикл улучшений|Планируй — Делай — Проверяй — Улучшай", "Планируй|Ставим цель и гипотезу", "Делай и проверяй|Эксперимент и замеры", "Улучшай|Что встраиваем в процесс"] },
  { name: "Дорожная карта", note: "Таймлайн по кварталам, вехи и сроки",
    bg: "#fefce8", fg: "#422006", accent: "#ca8a04", font: "system-ui,sans-serif", diagram: "steps",
    slides: ["Дорожная карта|План на год по кварталам", "Q1–Q2|Что запускаем в первой половине", "Q3–Q4|Что запускаем во второй половине", "Итог|Ключевые вехи"] },
  { name: "Архитектура системы", note: "Тёмная, блоки и связи между компонентами",
    bg: "#111827", fg: "#f9fafb", accent: "#22d3ee", font: "system-ui,sans-serif", diagram: "flow",
    slides: ["Архитектура|Как устроена система", "Компоненты|Клиент, сервер, данные", "Потоки данных|Что куда идёт", "Масштабирование|Как растём"] },
];

const promptText = (p) => `Тема: [напишите тему]

Сделай стилизованную HTML-презентацию «${p.name}» из ${p.slides.length + 2} слайдов.
Стиль: ${p.note}. Фон ${p.bg}, текст ${p.fg}, акцент ${p.accent}, шрифт ${p.font}.
Обязательно нарисуй схему: ${DIAGRAM_NAME[p.diagram]} — на SVG или CSS, без картинок и внешних библиотек.
Схема должна появляться с анимацией: элементы возникают по очереди, столбцы растут, стрелки прорисовываются.
Один файл в блоке \`\`\`html: весь CSS и JS внутри, без внешних ссылок, шрифтов и картинок.
Слайд на всё окно, переключение стрелками клавиатуры и кнопками, номер слайда, адаптация под телефон.`;

/* ─────────────── SVG-диаграммы ─────────────── */
const DIAGRAM = (p) => {
  const A = p.accent, F = p.fg, B = p.bg;

  const wrap = (w, h, inner) =>
    `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" ` +
    `style="display:block;margin:0 auto;width:auto;height:auto;max-width:100%;max-height:min(38vh,320px);overflow:visible">${inner}</svg>`;

  const grad = (id, from, to) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="${A}" stop-opacity="${from}"/>` +
    `<stop offset="1" stop-color="${A}" stop-opacity="${to}"/></linearGradient>`;

  switch (p.diagram) {
    case "flow": {
      const items = ["Идея", "Анализ", "Прототип", "Запуск"];
      const bw = 104, gap = 36, h = 92;
      const w = items.length * bw + (items.length - 1) * gap;
      let inner = `<defs>${grad("f", 0.3, 0.1)}</defs>`;
      items.forEach((it, i) => {
        const x = i * (bw + gap);
        const d = (0.15 + i * 0.12).toFixed(2);
        inner += `<g class="diag-item" style="animation-delay:${d}s">`;
        inner += `<rect x="${x}" y="12" width="${bw}" height="68" rx="16" fill="url(#f)" stroke="${A}" stroke-width="1.8"/>`;
        inner += `<text x="${x + bw / 2}" y="52" text-anchor="middle" fill="${F}" font-size="17" font-weight="600">${it}</text>`;
        inner += `</g>`;
        if (i < items.length - 1) {
          const ad = (0.45 + i * 0.25).toFixed(2);
          const hd = (1.0 + i * 0.25).toFixed(2);
          inner += `<path class="diag-arrow" pathLength="1" style="animation-delay:${ad}s" ` +
            `d="M${x + bw + 4} 46 L${x + bw + gap - 14} 46" stroke="${A}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`;
          inner += `<path class="diag-arrowhead" style="animation-delay:${hd}s" ` +
            `d="M${x + bw + gap - 14} 40 L${x + bw + gap - 4} 46 L${x + bw + gap - 14} 52 Z" fill="${A}"/>`;
        }
      });
      return wrap(w, h, inner);
    }

    case "bars": {
      const vals = [42, 71, 56, 89, 64];
      const labels = ["Q1", "Q2", "Q3", "Q4", "Q5"];
      const bw = 54, gap = 16, w = vals.length * bw + (vals.length - 1) * gap + 32, h = 170;
      const baseY = h - 28, maxH = 110;
      let inner = `<defs>${grad("b", 0.95, 0.55)}</defs>`;
      inner += `<line class="diag-line" pathLength="1" style="animation-delay:.1s" ` +
        `x1="16" y1="${baseY}" x2="${w - 16}" y2="${baseY}" stroke="${F}" stroke-opacity="0.15" stroke-width="1"/>`;
      vals.forEach((v, i) => {
        const bh = (v / 100) * maxH;
        const x = 16 + i * (bw + gap);
        const bd = (0.3 + i * 0.08).toFixed(2);
        const td = (0.95 + i * 0.08).toFixed(2);
        const ad = (0.2 + i * 0.04).toFixed(2);
        inner += `<rect class="diag-bar" style="animation-delay:${bd}s" ` +
          `x="${x}" y="${baseY - bh}" width="${bw}" height="${bh}" rx="8" fill="url(#b)"/>`;
        inner += `<text class="diag-text" style="animation-delay:${td}s" ` +
          `x="${x + bw / 2}" y="${baseY - bh - 8}" text-anchor="middle" fill="${F}" font-size="13" font-weight="700">${v}%</text>`;
        inner += `<text class="diag-axis" style="animation-delay:${ad}s" ` +
          `x="${x + bw / 2}" y="${baseY + 18}" text-anchor="middle" fill="${F}" font-size="12" opacity="0.65">${labels[i]}</text>`;
      });
      return wrap(w, h, inner);
    }

    case "steps": {
      const items = ["1", "2", "3", "4"];
      const bw = 58, gap = 40, w = items.length * bw + (items.length - 1) * gap, h = 72;
      let inner = `<defs>${grad("s", 0.9, 0.6)}</defs>`;
      let x = 0;
      items.forEach((it, i) => {
        const d = (0.15 + i * 0.15).toFixed(2);
        inner += `<g class="diag-circle" style="animation-delay:${d}s">`;
        inner += `<circle cx="${x + bw / 2}" cy="36" r="26" fill="url(#s)" stroke="${A}" stroke-width="1.5"/>`;
        inner += `<text x="${x + bw / 2}" y="43" text-anchor="middle" fill="${B}" font-size="19" font-weight="800">${it}</text>`;
        inner += `</g>`;
        x += bw;
        if (i < items.length - 1) {
          const ld = (0.3 + i * 0.15).toFixed(2);
          inner += `<line class="diag-dashline" style="animation-delay:${ld}s" ` +
            `x1="${x + 4}" y1="36" x2="${x + gap - 6}" y2="36" stroke="${A}" stroke-width="2.2" ` +
            `stroke-dasharray="1 6" stroke-linecap="round" stroke-opacity="0.75"/>`;
          x += gap;
        }
      });
      return wrap(w, h, inner);
    }

    case "cycle": {
      const items = ["План", "Дело", "Проверка", "Улучшение"];
      const cx = 170, cy = 110, r = 62, nr = 26;
      const w = 340, h = 220;
      let inner = `<defs>${grad("c", 0.35, 0.12)}</defs>`;
      inner += `<circle class="diag-orbit" cx="${cx}" cy="${cy}" r="${r}" fill="none" ` +
        `stroke="${A}" stroke-width="1.5" stroke-dasharray="3 7"/>`;
      items.forEach((it, i) => {
        const a = -Math.PI / 2 + i * Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        const d = (0.15 + i * 0.15).toFixed(2);
        inner += `<g class="diag-circle" style="animation-delay:${d}s">`;
        inner += `<circle cx="${x}" cy="${y}" r="${nr}" fill="url(#c)" stroke="${A}" stroke-width="1.8"/>`;
        inner += `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="${F}" font-size="11" font-weight="700">${it}</text>`;
        inner += `</g>`;
      });
      for (let i = 0; i < 4; i++) {
        const θ = Math.PI / 4 + i * Math.PI / 2;
        const x = cx + Math.cos(θ) * (r + 34);
        const y = cy + Math.sin(θ) * (r + 34);
        const rot = (θ * 180) / Math.PI + 90;
        const d = (0.75 + i * 0.15).toFixed(2);
        inner += `<g class="diag-arrowhead" style="animation-delay:${d}s" transform="translate(${x} ${y}) rotate(${rot})">`;
        inner += `<path d="M-7 -7 L5 0 L-7 7" fill="none" stroke="${A}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
        inner += `</g>`;
      }
      return wrap(w, h, inner);
    }

    case "funnel": {
      const stages = [100, 72, 48, 26];
      const w = 300, h = 190;
      const cx = w / 2, top = 12, step = (h - 24) / stages.length;
      let inner = "";
      stages.forEach((v, i) => {
        const topW = (v / 100) * w * 0.88;
        const nextV = stages[i + 1] ?? v * 0.5;
        const botW = (nextV / 100) * w * 0.88;
        const y1 = top + i * step;
        const y2 = y1 + step - 6;
        const pts = `${cx - topW / 2},${y1} ${cx + topW / 2},${y1} ${cx + botW / 2},${y2} ${cx - botW / 2},${y2}`;
        const d = (0.15 + i * 0.13).toFixed(2);
        inner += `<g class="diag-poly" style="animation-delay:${d}s">`;
        inner += `<polygon points="${pts}" fill="${A}" opacity="${0.34 - i * 0.055}" stroke="${A}" stroke-width="1.5" stroke-opacity="0.65"/>`;
        inner += `<text x="${cx}" y="${(y1 + y2) / 2 + 5}" text-anchor="middle" fill="${F}" font-size="15" font-weight="700">${v}%</text>`;
        inner += `</g>`;
      });
      return wrap(w, h, inner);
    }

    case "matrix": {
      const w = 260, h = 180, pad = 16;
      const cellW = (w - pad * 3) / 2;
      const cellH = (h - pad * 3) / 2;
      const cells = [
        ["Сильные стороны", pad, pad],
        ["Слабые стороны", pad * 2 + cellW, pad],
        ["Возможности", pad, pad * 2 + cellH],
        ["Угрозы", pad * 2 + cellW, pad * 2 + cellH],
      ];
      let inner = `<defs>${grad("m", 0.22, 0.08)}</defs>`;
      cells.forEach(([label, x, y], i) => {
        const d = (0.15 + i * 0.13).toFixed(2);
        inner += `<g class="diag-cell" style="animation-delay:${d}s">`;
        inner += `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="12" fill="url(#m)" stroke="${A}" stroke-width="1.4" stroke-opacity="0.5"/>`;
        inner += `<text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" fill="${F}" font-size="12" font-weight="600">${label}</text>`;
        inner += `</g>`;
      });
      return wrap(w, h, inner);
    }

    default:
      return "";
  }
};

/* ─────────────── Живой пример ─────────────── */
const example = (p) => {
  const slidesHtml = p.slides.map((s, i) => {
    const [h, t] = s.split("|");
    const diag = i === 2 ? DIAGRAM(p) : "";
    return `<section class="slide${i === 0 ? " on" : ""}">
      <h1>${h}</h1>
      <div class="accent-bar"></div>
      <p>${t}</p>
      ${diag ? `<div class="diagram-wrap">${diag}</div>` : ""}
    </section>`;
  }).join("");

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  *{box-sizing:border-box}
  html,body{margin:0;height:100%}
  body{
    background:${p.bg};
    color:${p.fg};
    font-family:${p.font};
    overflow:hidden;
    position:relative;
  }
  body::before{
    content:"";
    position:fixed;inset:0;
    background:
      radial-gradient(circle at 85% 15%, ${p.accent}22, transparent 55%),
      radial-gradient(circle at 10% 90%, ${p.accent}14, transparent 50%);
    pointer-events:none;
    z-index:0;
  }

  .slide{
    position:absolute;inset:0;
    display:flex;flex-direction:column;justify-content:center;
    padding:10vmin 12vmin;
    opacity:0;visibility:hidden;
    transform:translateY(24px);
    transition:opacity .5s ease, transform .5s ease, visibility .5s;
    overflow-y:auto;
    scrollbar-width:none;
    z-index:1;
  }
  .slide::-webkit-scrollbar{display:none}
  .slide.on{opacity:1;visibility:visible;transform:none}

  h1{
    margin:0;
    font-size:clamp(28px, 10vmin, 120px);
    line-height:1.05;
    letter-spacing:-0.02em;
    font-weight:800;
  }
  .accent-bar{
    width:20vmin;min-width:80px;
    height:1.2vmin;min-height:4px;
    margin:3.5vmin 0;
    border-radius:100px;
    background:linear-gradient(90deg, ${p.accent}, ${p.accent}00);
  }
  p{
    margin:0;
    font-size:clamp(14px, 3.6vmin, 32px);
    line-height:1.5;
    opacity:.88;
    max-width:72vmin;
  }
  .diagram-wrap{margin-top:5vmin}

  /* прогресс-бар */
  .progress{
    position:fixed;top:0;left:0;right:0;
    height:3px;
    background:${p.fg}14;
    z-index:10;
  }
  .progress-fill{
    height:100%;width:0;
    background:linear-gradient(90deg, ${p.accent}, ${p.accent}aa);
    transition:width .45s cubic-bezier(.4,0,.2,1);
    box-shadow:0 0 12px ${p.accent}80;
  }

  /* навигация */
  .nav{
    position:fixed;
    right:14px;bottom:14px;
    display:flex;align-items:center;gap:6px;
    padding:5px;
    border-radius:100px;
    background:${p.bg}d9;
    border:1px solid ${p.fg}1f;
    backdrop-filter:blur(12px);
    -webkit-backdrop-filter:blur(12px);
    box-shadow:0 10px 40px ${p.bg}cc, inset 0 0 0 1px ${p.fg}08;
    z-index:10;
  }
  .nav button{
    width:38px;height:38px;
    border-radius:50%;border:none;
    background:transparent;color:${p.fg};
    font-size:20px;line-height:1;
    cursor:pointer;
    display:grid;place-items:center;
    transition:background .2s, color .2s, transform .1s;
  }
  .nav button:hover{background:${p.accent};color:${p.bg}}
  .nav button:active{transform:scale(.9)}
  .counter{
    font-size:13px;
    font-variant-numeric:tabular-nums;
    padding:0 10px;
    opacity:.75;
    min-width:52px;
    text-align:center;
    font-weight:500;
  }
  .counter b{color:${p.accent};font-weight:700}

  /* ─────────── АНИМАЦИИ ДИАГРАММ ─────────── */
  @keyframes diagIn{
    from{opacity:0;transform:translateY(10px) scale(.94)}
    to{opacity:1;transform:none}
  }
  @keyframes diagPop{
    0%{opacity:0;transform:scale(0)}
    60%{transform:scale(1.15)}
    100%{opacity:1;transform:scale(1)}
  }
  @keyframes diagGrow{
    from{opacity:0;transform:scaleY(0)}
    to{opacity:1;transform:scaleY(1)}
  }
  @keyframes diagDraw{
    from{opacity:0;stroke-dashoffset:1}
    15%{opacity:1}
    to{opacity:1;stroke-dashoffset:0}
  }
  @keyframes diagFade{
    from{opacity:0}
    to{opacity:1}
  }
  @keyframes orbit{
    to{stroke-dashoffset:-40}
  }

  /* начальное состояние — элементы скрыты */
  .slide .diag-item,
  .slide .diag-bar,
  .slide .diag-circle,
  .slide .diag-cell,
  .slide .diag-poly,
  .slide .diag-arrow,
  .slide .diag-arrowhead,
  .slide .diag-text,
  .slide .diag-axis,
  .slide .diag-line,
  .slide .diag-dashline,
  .slide .diag-orbit{opacity:0}

  .slide .diag-arrow,
  .slide .diag-line{stroke-dasharray:1;stroke-dashoffset:1}

  /* запуск анимаций при появлении слайда */
  .slide.on .diag-item{
    transform-box:fill-box;transform-origin:center;
    animation:diagIn .55s cubic-bezier(.2,.8,.2,1) both;
  }
  .slide.on .diag-bar{
    transform-box:fill-box;transform-origin:50% 100%;
    animation:diagGrow .65s cubic-bezier(.2,.8,.2,1) both;
  }
  .slide.on .diag-circle{
    transform-box:fill-box;transform-origin:center;
    animation:diagPop .55s cubic-bezier(.2,.8,.2,1) both;
  }
  .slide.on .diag-cell{
    transform-box:fill-box;transform-origin:center;
    animation:diagIn .55s cubic-bezier(.2,.8,.2,1) both;
  }
  .slide.on .diag-poly{
    transform-box:fill-box;transform-origin:center;
    animation:diagIn .55s cubic-bezier(.2,.8,.2,1) both;
  }
  .slide.on .diag-arrow{
    animation:diagDraw .55s cubic-bezier(.4,0,.2,1) both;
  }
  .slide.on .diag-arrowhead{
    animation:diagFade .3s ease-out both;
  }
  .slide.on .diag-text{
    animation:diagFade .35s ease-out both;
  }
  .slide.on .diag-axis{
    animation:diagFade .3s ease-out both;
  }
  .slide.on .diag-line{
    animation:diagDraw .7s cubic-bezier(.4,0,.2,1) both;
  }
  .slide.on .diag-dashline{
    animation:diagFade .5s ease-out both;
  }
  .slide.on .diag-orbit{
    opacity:1;
    animation:orbit 5s linear -.5s infinite;
  }

  @media (max-width:600px){
    .slide{padding:8vmin 6vmin}
    .nav{right:8px;bottom:8px}
    .nav button{width:34px;height:34px}
  }
  @media (prefers-reduced-motion:reduce){
    .slide{transition:none}
    .progress-fill{transition:none}
    .slide.on .diag-item,
    .slide.on .diag-bar,
    .slide.on .diag-circle,
    .slide.on .diag-cell,
    .slide.on .diag-poly,
    .slide.on .diag-arrowhead,
    .slide.on .diag-text,
    .slide.on .diag-axis{
      animation:none;opacity:1;transform:none;
    }
    .slide.on .diag-arrow,
    .slide.on .diag-line{
      animation:none;opacity:1;
      stroke-dasharray:none;stroke-dashoffset:0;
    }
    .slide.on .diag-dashline{animation:none;opacity:1}
    .slide.on .diag-orbit{animation:none;opacity:1}
  }
</style>
</head>
<body>
<div class="progress"><div class="progress-fill" id="pf"></div></div>
${slidesHtml}
<div class="nav">
  <button onclick="go(-1)" aria-label="Назад">‹</button>
  <span class="counter"><b id="cur">1</b> / <span id="tot">${p.slides.length}</span></span>
  <button onclick="go(1)" aria-label="Вперёд">›</button>
</div>
<script>
var slides = document.querySelectorAll(".slide");
var i = 0;
var pf = document.getElementById("pf");
function go(d){
  slides[i].classList.remove("on");
  i = (i + d + slides.length) % slides.length;
  slides[i].classList.add("on");
  document.getElementById("cur").textContent = i + 1;
  pf.style.width = ((i + 1) / slides.length * 100) + "%";
}
pf.style.width = (1 / slides.length * 100) + "%";
document.addEventListener("keydown", function(e){
  if(e.key === "ArrowRight") go(1);
  if(e.key === "ArrowLeft") go(-1);
});
</script>
</body>
</html>`;
};

export default function Prompts({ start, onTake, onClose }) {
  const [index, setIndex] = useState(start);
  const p = PROMPTS[index];
  return (
    <div className="prompts" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="prompts-box" role="dialog" aria-modal="true" aria-label="Промты для презентаций">
        <div className="prompts-left">
          <nav>
            {PROMPTS.map((x, i) => (
              <button type="button" key={x.name} aria-pressed={i === index} onClick={() => setIndex(i)}>
                {x.name}
              </button>
            ))}
          </nav>
          <pre>{promptText(p)}</pre>
          <button type="button" className="prompts-take" autoFocus onClick={() => onTake(promptText(p))}>
            Взять промт
          </button>
          <h3 className="warning_text"><i class='bx bx-info-circle' ></i> Данная функция позволит ИИ лучше понять суть оформления и запроса</h3>
        </div>
        <iframe title={`Пример: ${p.name}`} sandbox="allow-scripts" srcDoc={safe(example(p))} />
        <button type="button" className="prompts-close" aria-label="Закрыть" onClick={onClose}>×</button>
      </div>
    </div>
  );
}