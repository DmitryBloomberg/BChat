import { useState } from "react";

const stages = [
  ["prepare", "Подготовка запроса", "Сервер подготавливает сообщение и контекст беседы."],
  ["model", "Формирование ответа", "Запрос отправлен модели. Ожидаем её ответ."],
  ["format", "Оформление текста", "Сервер обрабатывает ответ и создаёт вложения, если они есть."],
  ["text", "Текст получен", "Ответ сохранён и доступен в чате."],
  ["audio", "Подготовка голоса", "Supertonic создаёт аудиозапись ответа."],
  ["ready", "Аудиозапись получена", "Текст и голосовая запись готовы."],
];

export default function AnswerProgress({ stage, failed, onReplay, onDownload, onRetry }) {
  const [expanded, setExpanded] = useState(true);
  const current = Math.max(0, stages.findIndex(([id]) => id === stage));
  const complete = stage === "ready" && !failed;
  return (
    <section className="answer-progress" aria-label="Этапы ответа">
      <button type="button" className="answer-progress-toggle" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}>
        <span className={complete ? "progress-indicator done" : failed ? "progress-indicator failed" : "progress-indicator"} />
        <span>{failed ? "Обработка прервана" : complete ? "Ответ готов" : stages[current][1]}</span>
        <span className="progress-chevron" aria-hidden="true">{expanded ? "▴" : "▾"}</span>
      </button>
      {expanded && <ol className="answer-progress-list">
        {stages.map(([id, title, description], index) => {
          const state = index < current || complete ? "done" : index === current ? (failed ? "failed" : "active") : "pending";
          return <li key={id} className={state}>
            <span className="progress-step-mark" aria-hidden="true">{state === "done" ? "✓" : state === "failed" ? "!" : index + 1}</span>
            <div><span>{title}</span>{(state === "active" || state === "done" || state === "failed") && <small>{description}</small>}</div>
          </li>;
        })}
      </ol>}
      {expanded && complete && onReplay && <div className="progress-actions">
        <button type="button" onClick={onReplay}>Прослушать</button>
        <button type="button" onClick={onDownload}>Скачать аудио</button>
      </div>}
      {expanded && failed && onRetry && <div className="progress-actions">
        <button type="button" onClick={onRetry}>Повторить озвучку</button>
      </div>}
    </section>
  );
}
