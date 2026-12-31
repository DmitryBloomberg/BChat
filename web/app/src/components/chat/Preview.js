import { useEffect, useState } from "react";

export const CAN_PREVIEW = /\.(html?|svg|docx|xlsx)$/i;
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">`;
// политика идёт после doctype, иначе страница отрисуется в режиме совместимости
export const safe = (html) => {
  const doctype = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? "<!doctype html>";
  return doctype + CSP + html.replace(/^\s*<!doctype[^>]*>/i, "");
};

async function readDocx(data) {
  const { renderAsync } = await import("docx-preview");
  const body = document.createElement("div"), styles = document.createElement("div");
  await renderAsync(data, body, styles, { useBase64URL: true });
  return { html: styles.innerHTML + body.innerHTML, text: [...body.querySelectorAll("p")].map((p) => p.textContent).join("\n") };
}

async function readXlsx(data) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data);
  return { sheets: book.worksheets.map((s) => {
    const rows = [];
    for (let r = 1; r <= Math.min(s.rowCount, 1000); r++) {
      rows.push(Array.from({ length: s.columnCount }, (_, i) => {
        const c = s.getRow(r).getCell(i + 1);
        if (c.formula) return String(c.result ?? `=${c.formula}`);
        return c.value instanceof Date ? c.value.toISOString().slice(0, 10) : c.text;
      }));
    }
    return { name: s.name, rows, cut: s.rowCount > 1000 };
  }) };
}

// navigator.clipboard не работает по http (обычный VPS без сертификата), поэтому есть запасной путь
async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy");
}

export default function Preview({ file, onClose }) {
  const { name, code, id } = file;
  const kind = /\.docx$/i.test(name) ? "docx" : /\.xlsx$/i.test(name) ? "xlsx" : "web";
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("view");
  const [sheet, setSheet] = useState(0);
  const [wide, setWide] = useState(false);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (kind === "web") return;
    let alive = true;
    fetch(`/api/file/${id}`)
      .then((r) => { if (!r.ok) throw new Error(); return r.arrayBuffer(); })
      .then(kind === "docx" ? readDocx : readXlsx)
      .then((d) => alive && setDoc(d), () => alive && setError("Не удалось открыть файл. Попробуйте скачать его."));
    return () => { alive = false; };
  }, [id, kind]);

  const table = doc?.sheets?.[sheet];
  const value = kind === "web" ? code : kind === "docx" ? doc?.text : table?.rows.map((r) => r.join("\t")).join("\n");
  const copy = () => copyText(value).then(() => "Скопировано", () => "Не получилось").then((m) => {
    setCopied(m);
    setTimeout(() => setCopied(""), 2000);
  });
  const download = () => {
    const a = document.createElement("a");
    a.href = id ? `/api/file/${id}` : URL.createObjectURL(new Blob([code]));
    a.download = name;
    a.click();
    if (!id) setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <aside className={`preview${wide ? " wide" : ""}`} aria-label={`Файл ${name}`}>
      <header>
        <strong title={name}>{name}</strong>
        {kind === "web" && <div className="preview-switch">
          {[["view", "Просмотр"], ["code", "Код"]].map(([key, label]) =>
            <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>}
        <button type="button" onClick={copy} disabled={!value}>{copied || "Копировать"}</button>
        <button type="button" onClick={download}>Скачать</button>
        <button type="button" onClick={() => setWide(!wide)}>{wide ? "Свернуть" : "На весь экран"}</button>
        <button type="button" aria-label="Закрыть" onClick={onClose}>×</button>
      </header>
      {table && doc.sheets.length > 1 && <nav>
        {doc.sheets.map((s, i) => <button type="button" key={s.name} aria-pressed={sheet === i} onClick={() => setSheet(i)}>{s.name}</button>)}
      </nav>}
      <div className="preview-body">
        {error ? <p role="alert">{error}</p>
          : kind === "web" ? (tab === "code" ? <pre>{code}</pre> : <iframe title={name} sandbox="allow-scripts" srcDoc={safe(code)} />)
          : !doc ? <p>Открываю файл…</p>
          : kind === "docx" ? <iframe title={name} sandbox="" srcDoc={safe(doc.html)} />
          : <>
              <table><tbody>{table?.rows.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table>
              {table?.cut && <p>Показаны первые 1000 строк, остальные есть в скачанном файле.</p>}
            </>}
      </div>
    </aside>
  );
}
