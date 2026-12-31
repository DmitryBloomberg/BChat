const EXT = { javascript: "js", js: "js", jsx: "jsx", typescript: "ts", python: "py", py: "py", html: "html", css: "css", sql: "sql", bash: "sh", sh: "sh", json: "json", csv: "csv", svg: "svg" };
const LIMIT = 77 * 1024 * 1024;
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">`;

function File({ lang, code, n }) {
  const ext = EXT[lang.toLowerCase()] || "txt";
  const name = `file${n}.${ext}`;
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

export default function Answer({ text }) {
  // незакрытый блок тоже считается кодом
  const parts = text.split(/```([\w+-]*)[^\n]*\n([\s\S]*?)(?:```|$)/);
  let n = 0;
  return parts.map((p, i) => i % 3 === 0 ? <span key={i}>{p}</span>
    : i % 3 === 2 ? <File key={i} lang={parts[i - 1]} code={p} n={++n} /> : null);
}
