import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import logo from './logo.png';
import Star3D from './Star3D';
import Blocks from './Blocks';
import './style.css';

// Цифры в примере условные
const t = (x, y, s, size = 30, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${s}</text>`;
const mid = 'text-anchor="middle"';
const quarters = ['I кв.', 'II кв.', 'III кв.', 'IV кв.'];

const bars = (values) => values.map((v, i) => {
  const x = 190 + i * 320;
  const h = v * 10;
  return `<rect x="${x}" y="${770 - h}" width="220" height="${h}" rx="10" fill="url(#bar)"/>`
    + t(x + 110, 745 - h, `${v} млн`, 40, mid) + t(x + 110, 820, quarters[i], 28, `${mid} fill="#9aa8c7"`);
}).join('');

const donut = (parts) => {
  let start = 0;
  return parts.map(([name, v], i) => {
    const color = ['#1557ff', '#38b6ff', '#a9dcff', '#ffb45c'][i];
    const ring = `<circle cx="480" cy="550" r="200" fill="none" stroke="${color}" stroke-width="90" pathLength="100" stroke-dasharray="${v - 0.6} ${100 - v + 0.6}" stroke-dashoffset="${-start}" transform="rotate(-90 480 550)"/>`;
    start += v;
    return `${ring}<circle cx="900" cy="${400 + i * 100}" r="14" fill="${color}"/>${t(940, 412 + i * 100, `${name}: ${v}%`, 40)}`;
  }).join('') + t(480, 565, '102 млн', 48, mid);
};

const boxes = (items, y) => items.map(([title, text], i) => {
  const x = 100 + i * 360;
  return `<rect x="${x}" y="${y}" width="320" height="200" rx="24" fill="#08122e" fill-opacity=".8" stroke="#4d8dff"/>`
    + t(x + 160, y + 85, title, 36, mid) + t(x + 160, y + 140, text, 27, `${mid} fill="#9aa8c7"`)
    + (i < items.length - 1 ? `<path d="M${x + 325} ${y + 100}h30m-10 -10l10 10l-10 10" fill="none" stroke="#fff" stroke-width="3"/>` : '');
}).join('');

const stripes = Array.from({ length: 14 }, (_, i) =>
  `<rect x="${700 + i * 62}" y="40" width="62" height="820" fill="url(#glass)" stroke="#fff" stroke-opacity=".1"/>`).join('');

const slides = [
  ['', '', t(230, 340, 'ФИНАНСЫ', 130, 'fill="#c9d2e8"') + t(520, 480, 'КОМПАНИИ', 130, 'font-weight="700" font-style="italic"')
    + `<rect x="610" y="580" width="380" height="100" rx="50" fill="#0b1a4a" stroke="#4d8dff"/>` + t(800, 643, 'ИТОГИ ГОДА', 36, mid)],
  ['Выручка', 'растёт каждый квартал', bars([28, 32, 36, 44])],
  ['Расходы', 'по кварталам', bars([22, 24, 26, 30])],
  ['Структура', 'расходов за год', donut([['Персонал', 40], ['Производство', 25], ['Маркетинг', 20], ['Прочее', 15]])],
  ['Прибыль', 'за год 38 млн', `<path d="M250 690L620 610L990 530L1360 370" fill="none" stroke="#38b6ff" stroke-width="8"/>`
    + [[250, 690, 6], [620, 610, 8], [990, 530, 10], [1360, 370, 14]].map(([x, y, v], i) =>
      `<circle cx="${x}" cy="${y}" r="14" fill="#fff"/>` + t(x, y - 40, `${v} млн`, 40, mid) + t(x, 810, quarters[i], 28, mid)).join('')],
  ['Динамика', 'IV квартала к I кварталу', stripes + t(100, 600, '+57%', 260, 'font-weight="700"') + t(110, 690, 'рост выручки', 48)],
  ['Как из выручки', 'получается прибыль', boxes([['Выручка', '140 млн'], ['Расходы', '102 млн'], ['Прибыль', '38 млн'], ['Маржа', '27%']], 420)],
  ['Риски', 'вероятность и влияние', `<path d="M300 320V800H1400M850 320V800M300 560H1400" fill="none" stroke="#fff" stroke-opacity=".3"/>`
    + [[520, 430, 'Курс валют'], [1120, 430, 'Рост затрат'], [520, 670, 'Сбои поставок'], [1120, 670, 'Отток клиентов']].map(([x, y, s]) =>
      `<circle cx="${x}" cy="${y - 45}" r="16" fill="#ffb45c"/>` + t(x, y + 20, s, 36, mid)).join('')
    + t(850, 850, 'Вероятность →', 26, mid) + t(260, 560, 'Влияние →', 26, `${mid} transform="rotate(-90 260 560)"`)],
  ['План', 'на следующий год', boxes([['I квартал', 'Аудит расходов'], ['II квартал', 'Новые каналы'], ['III квартал', 'Автоматизация'], ['IV квартал', 'Цель: 168 млн']], 420)],
  ['Следующие', 'шаги', boxes([['1. Бюджет', 'Согласовать'], ['2. Команда', 'Назначить'], ['3. Сроки', 'Зафиксировать'], ['4. Контроль', 'Раз в месяц']], 420)],
];

const slide = ([bold, rest, body], n) => `<section><svg viewBox="0 0 1600 900" fill="#fff">
<rect width="1600" height="900" fill="#02040c"/>
<ellipse cx="${n % 2 ? 1300 : 850}" cy="${n % 3 ? 150 : 700}" rx="520" ry="300" fill="url(#glow)"/>
<ellipse cx="200" cy="880" rx="420" ry="220" fill="url(#warm)"/>
<g fill="none" stroke="#fff" stroke-opacity=".18"><path d="M40 40H1560V860H40ZM1500 0V900M0 100H1600"/><circle cx="800" cy="450" r="330"/>${n ? '' : '<circle cx="300" cy="450" r="260"/><circle cx="1300" cy="450" r="260"/>'}</g>
${t(100, 190, bold.toUpperCase(), 62, 'font-weight="700" font-style="italic"')}${t(100, 260, rest.toUpperCase(), 52)}
${body}${t(1530, 80, n + 1, 24, mid)}</svg></section>`;

const stop = (color, offset, opacity = 1) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`;
const deck = `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html{scroll-snap-type:y mandatory}body{margin:0;background:#000;font-family:Onest,system-ui,sans-serif}
svg{display:block;width:100%;height:100vh;scroll-snap-align:start}</style>
<svg style="position:absolute;width:0;height:0"><defs>
<radialGradient id="glow">${stop('#4cc3ff', 0)}${stop('#1557ff', 0.35, 0.8)}${stop('#1557ff', 1, 0)}</radialGradient>
<radialGradient id="warm">${stop('#ffb45c', 0, 0.5)}${stop('#ffb45c', 1, 0)}</radialGradient>
<linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">${stop('#7fd4ff', 0)}${stop('#1557ff', 0.5)}${stop('#1557ff', 1, 0.2)}</linearGradient>
<linearGradient id="glass">${stop('#000', 0, 0.5)}${stop('#38b6ff', 0.7, 0.35)}${stop('#fff', 1, 0.05)}</linearGradient>
</defs></svg>${slides.map(slide).join('')}<script>
let pause = 0; // листаем каждые 3 секунды, после действий зрителя ждём 8
['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((e) =>
  addEventListener(e, () => { pause = Date.now() + 8000; }, { passive: true }));
setInterval(() => {
  if (Date.now() < pause) return;
  const next = Math.round(scrollY / innerHeight) + 1;
  scrollTo({ top: next < document.querySelectorAll('section').length ? next * innerHeight : 0, behavior: 'smooth' });
}, 3000);
</script></html>`;

function Site() {
  const [file, setFile] = useState(null);

  return (
    <div className="site">
      <header className="bar">
        <span className="brand"><img src={logo} alt="" />Butovsky AI-Chat</span>
        <Link to="/login" className="btn btn-line">Войти</Link>
      </header>

      <main>
        <section className="hero">
          <div>
            <h1>Задайтесь идеей — AI-модель реализует всё в лучшем виде</h1>
            <p>Чат с искусственным интеллектом: вопросы, идеи и тексты в одном окне.</p>
            <Link to="/chat" className="btn">Перейти в чат</Link>
          </div>
          <Star3D />
        </section>

        <section className="window" aria-label="Пример работы чата">
          <div className="demo-chat">
            <p className="me"><span className="tag">аналистика_финансов.xls</span>Проанализируй аналитику и сделай красивую презентацию в формате HTML</p>
            <p>Изучаю аналитику и готовлю презентацию с диаграммами и схемами.</p>
            <p className="me">Добавь 10+ слайдов</p>
            <details>
              <summary>Размышлял 4 секунды</summary>
              <p>Разложу выручку, расходы, риски и план по отдельным слайдам.</p>
            </details>
            <p>Готово: 10 слайдов. Листайте презентацию в окне просмотра.</p>

            <div className="composer">
              {file && (
                <button type="button" className="tag" onClick={() => setFile(null)}>
                  {file.name} ×
                </button>
              )}
              <div>
                <label className="clip">
                  +
                  <input
                    type="file"
                    accept=".xls,.xlsx,.ppt,.pptx,.pdf"
                    aria-label="Прикрепить файл"
                    onChange={(e) => {
                      setFile(e.target.files[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>
                <span>Напишите сообщение…</span>
                <Link to="/chat" className="send" aria-label="Перейти в чат">↑</Link>
              </div>
            </div>
          </div>

          <div className="view">
            <div className="view-head">
              <span>presentation.html</span>
              <a href={`data:text/html;charset=utf-8,${encodeURIComponent(deck)}`} download="presentation.html">Скачать</a>
            </div>
            <iframe title="Пример презентации" srcDoc={deck} sandbox="allow-scripts" />
          </div>
        </section>

        <Blocks />
      </main>

      <footer>© {new Date().getFullYear()} Butovsky AI-Chat</footer>
    </div>
  );
}

export default Site;
