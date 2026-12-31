import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkBreaks from "remark-breaks";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

const EXT = { javascript: "js", js: "js", jsx: "jsx", typescript: "ts", python: "py", py: "py", html: "html", css: "css", sql: "sql", bash: "sh", sh: "sh", json: "json", csv: "csv", svg: "svg" };
const LIMIT = 77 * 1024 * 1024;
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">`;

function File({ lang, title, code, n }) {
  const ext = EXT[lang.toLowerCase()] || lang.toLowerCase() || "txt";
  const base = title.trim().replace(/[\\/:*?"<>|]/g, "_");
  const name = !base ? `file${n}.${ext}` : base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([code]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const small = new Blob([code]).size < LIMIT;
  return (
    <div className="code-file">
      <header><span>{name}</span><button type="button" onClick={download}>Скачать</button></header>
      {small && (ext === "html" || ext === "svg") && <iframe title={name} sandbox="allow-scripts" srcDoc={CSP + code} />}
      {small && <details open={code.length < 3000}><summary>Код</summary>
        <pre>{code.slice(0, 200000)}{code.length > 200000 && "\n… полностью — в скачанном файле"}</pre></details>}
    </div>
  );
}

// **текст** и заголовки # показываются жирным
export const rich = (text) => text.split(/\*\*(.+?)\*\*|^#{1,6}[ \t]+(.+)$/m)
  .map((t, i) => i % 3 === 0 ? t : t && <strong key={i}>{t.replace(/\*\*/g, "")}</strong>);

// \( \), \[ \] и $x^2$ приводим к $$…$$; одиночный $ в суммах денег не трогаем. Внутри `кода` ничего не меняем
const math = (text) => text.split(/(`[^`\n]*`)/).map((p, i) => i % 2 ? p : p
  .replace(/\\\[([\s\S]+?)\\\]/g, (_, f) => `\n$$\n${f.trim()}\n$$\n`)
  .replace(/\\\(([\s\S]+?)\\\)/g, (_, f) => `$$${f.trim()}$$`)
  .replace(/(?<![$\\])\$(?![$\s])([^$\n]*[\\^_=][^$\n]*?)(?<![\s\\])\$(?![$\d])/g, (_, f) => `$$${f}$$`)).join("");

const PARTS = {
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
  table: ({ node, ...props }) => <div className="md-table"><table {...props} /></div>,
};
function Text({ text }) {
  // картинки по чужим ссылкам не загружаем: через них могут утечь данные
  return <div className="md"><Markdown remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }], remarkBreaks]}
    rehypePlugins={[rehypeKatex]} disallowedElements={["img"]} components={PARTS}>{math(text)}</Markdown></div>;
}

export default function Answer({ text }) {
  // незакрытый блок тоже считается кодом
  const parts = text.split(/```([\w+-]*)([^\n]*)\n([\s\S]*?)(?:```|$)/);
  let n = 0;
  return parts.map((p, i) => i % 4 === 0 ? <Text key={i} text={p} />
    : i % 4 === 3 ? <File key={i} lang={parts[i - 2]} title={parts[i - 1]} code={p} n={++n} /> : null);
}
