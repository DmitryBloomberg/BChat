import React, { useEffect, useState } from 'react';

const HOW = [
  ['Прикрепите файл', 'Подойдёт таблица, документ или презентация. Напишите, что нужно получить: например, разобрать выручку и расходы, найти слабые места или собрать слайды для встречи. Чем точнее задача, тем меньше правок потом.'],
  ['Уточните детали', 'Первый вариант можно менять обычными словами. Попросите добавить слайды, заменить диаграмму, сократить текст или сделать тон строже. Специальные команды не нужны, пишите так, как объяснили бы коллеге.'],
  ['Заберите результат', 'Пролистайте презентацию прямо в окне просмотра и скачайте HTML-файл. Перед показом проверьте цифры и подписи и сверьте их с исходными таблицами.'],
];

const DATA = [
  ['Файлы компании', 'Вы отправляете файлы в чате нейросети.'],
  ['Наши серверы', 'Значения и названия компаний полностью заменяются на другие.'],
  ['Мощная модель', 'В сеть уходят данные, абсолютно не относящиеся к вашей компании.'],
];

// Схема: узлы кликаются, кнопка проигрывает весь путь
function Flow({ nodes, active, setActive }) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => {
      if (active < nodes.length - 1) setActive(active + 1);
      else setPlaying(false);
    }, 1800);
    return () => clearTimeout(timer);
  }, [playing, active, nodes.length, setActive]);

  return (
    <>
      <div className="flow">
        {nodes.map(([title], i) => (
          <React.Fragment key={title}>
            {i > 0 && <span className={i <= active ? 'wire on' : 'wire'} />}
            <button type="button" className={i <= active ? 'node on' : 'node'} aria-pressed={i === active}
              onClick={() => { setPlaying(false); setActive(i); }}>
              <b>{i + 1}</b>{title}
            </button>
          </React.Fragment>
        ))}
      </div>
      <p className="note" aria-live="polite">{nodes[active][1]}</p>
      <button type="button" className="play" onClick={() => { setActive(0); setPlaying(true); }}>
        {playing ? 'Идёт показ…' : 'Показать весь путь'}
      </button>
    </>
  );
}

export default function Blocks() {
  const [data, setData] = useState(0);
  const [company, setCompany] = useState('ООО «Ромашка»');
  const [sum, setSum] = useState('12 500 000');
  const [files, setFiles] = useState([]);
  const need = ['Данные', 'Таблицы'];
  const hidden = data > 0;

  return (
    <>
      <section className="block reveal">
        <h2>Как это работает</h2>
        <div>
          <p className="rise">Работа с чатом похожа на переписку с помощником: вы описываете задачу, смотрите на результат и поправляете его, пока всё не устроит.</p>
          {HOW.map(([title, text]) => (
            <article key={title} className="step rise"><h3>{title}</h3><p>{text}</p></article>
          ))}
        </div>
      </section>

      <section className="block reveal">
        <h2>Данные вашей компании</h2>
        <div>
          <Flow nodes={DATA} active={data} setActive={setData} />
          <div className="demo">
            <p>Наглядный пример замены. Введите выдуманные значения и переключайте этапы схемы.</p>
            <label>Компания<input value={company} onChange={(e) => setCompany(e.target.value)} /></label>
            <label>Сумма<input value={sum} onChange={(e) => setSum(e.target.value)} /></label>
            <output className={hidden ? 'masked' : ''}>
              {hidden ? 'Компания А' : company}: {hidden ? sum.replace(/\d/g, (d) => (Number(d) + 7) % 10) : sum} ₽
            </output>
          </div>
        </div>
      </section>

      <section className="block reveal">
        <h2>Перед показом презентации</h2>
        <div>
          <p className="rise">Прикрепите данные и таблицы рядом с HTML-файлом. Так во время встречи они будут под рукой, и на вопрос о любой цифре можно сразу открыть источник.</p>
          <p className="rise">Отметьте, что уже лежит в папке с презентацией:</p>
          {need.map((name) => (
            <label key={name} className="check rise">
              <input type="checkbox" checked={files.includes(name)}
                onChange={() => setFiles(files.includes(name) ? files.filter((f) => f !== name) : [...files, name])} />
              {name}
            </label>
          ))}
          <progress max={need.length} value={files.length} aria-label="Готовность к показу" />
          <p className="note">{files.length === need.length ? 'Всё на месте, можно показывать.' : `Осталось добавить: ${need.length - files.length}.`}</p>
        </div>
      </section>
    </>
  );
}