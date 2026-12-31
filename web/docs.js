// Превращает блоки ```xlsx и ```docx из ответа модели в настоящие файлы.
const ExcelJS = require('./app/node_modules/exceljs');
let D; // загружается при первом Word-файле: без библиотеки чат продолжает отвечать

const BLOCK = /```(xlsx|docx)[ \t]*([^\n]*)\n([\s\S]*?)```/g;

// unmask возвращает настоящие значения вместо выдуманных, формулой считается только то, что так написала модель
function cell(value, unmask) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  const raw = String(value);
  if (raw.startsWith('=')) return { formula: unmask(raw.slice(1)) };
  const text = unmask(raw);
  const plain = text.replace(/[ \u00a0]/g, '').replace(',', '.');
  return /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(plain) && /^-?(\d+|\d{1,3}([ \u00a0]\d{3})+)([.,]\d+)?$/.test(text) ? Number(plain) : text;
}

async function excel(source, unmask, template) {
  const spec = JSON.parse(source);
  const book = new ExcelJS.Workbook();
  if (spec.fill) { // заполнение присланной таблицы: оформление сохраняется
    const found = template(spec.fill);
    if (!found) throw new Error('Шаблон не найден');
    await book.xlsx.readFile(found.path);
    const sheet = book.worksheets[found.sheet];
    for (const [address, value] of Object.entries(spec.cells)) sheet.getCell(address).value = cell(value, unmask);
  } else {
    spec.sheets.forEach((s, n) => {
      const name = unmask(String(s.name || '')).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || `Лист ${n + 1}`;
      const sheet = book.addWorksheet(book.getWorksheet(name) ? `${name} ${n + 1}` : name);
      s.rows.forEach(r => sheet.addRow(r.map(v => cell(v, unmask))));
      sheet.getRow(1).font = { bold: true };
      sheet.columns.forEach(column => {
        let width = 10;
        column.eachCell(c => { width = Math.max(width, String(c.value?.formula ? '' : c.value ?? '').length + 2); });
        column.width = Math.min(width, 60);
      });
      sheet.eachRow(r => r.eachCell(c => {
        c.alignment = { wrapText: true, vertical: 'top' };
        c.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
      }));
    });
  }
  book.calcProperties.fullCalcOnLoad = true;
  return Buffer.from(await book.xlsx.writeBuffer());
}

const runs = (text, bold) => text.split(/\*\*(.+?)\*\*/).map((t, i) => new D.TextRun({ text: t, bold: bold || i % 2 === 1 }));
const row = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

async function word(source, unmask) {
  D ||= require('./app/node_modules/docx');
  const lines = unmask(source).split(/\r?\n/), body = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (line.trim().startsWith('|')) {
      const rows = [];
      for (; i < lines.length && lines[i].trim().startsWith('|'); i++)
        if (!/^[\s|:-]+$/.test(lines[i])) rows.push(row(lines[i]));
      i--;
      if (!rows.length) continue;
      const width = Math.max(...rows.map(r => r.length));
      body.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE },
        columnWidths: Array(width).fill(Math.floor(9000 / width)),
        rows: rows.map((r, n) => new D.TableRow({ tableHeader: n === 0,
          children: Array.from({ length: width }, (_, k) => new D.TableCell({ children: [new D.Paragraph({ children: runs(r[k] || '', n === 0) })] })) })) }));
    } else if ((m = line.match(/^(#{1,3})\s+(.*)/))) body.push(new D.Paragraph({ heading: D.HeadingLevel[`HEADING_${m[1].length}`], children: runs(m[2]) }));
    else if ((m = line.match(/^\s*[-*]\s+(.*)/))) body.push(new D.Paragraph({ bullet: { level: 0 }, children: runs(m[1]) }));
    else body.push(new D.Paragraph({ children: runs(line) }));
  }
  return D.Packer.toBuffer(new D.Document({ sections: [{ children: body }] }));
}

async function build(reply, unmask, template) {
  const files = [];
  let text = '', last = 0;
  for (const m of reply.matchAll(BLOCK)) {
    const [block, type, title, source] = m;
    text += unmask(reply.slice(last, m.index)); last = m.index + block.length;
    const base = unmask(title).replace(/\.(xlsx|docx)\s*$/i, '').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 100);
    try {
      const buf = type === 'xlsx' ? await excel(source, unmask, template) : await word(source, unmask);
      files.push({ name: `${base || (type === 'xlsx' ? 'Таблица' : 'Документ')}.${type}`, buf });
    } catch (e) {
      console.error(`Файл ${type} не создан: ${e.message}`);
      text += `Не удалось создать файл .${type}, попросите сделать его ещё раз.`;
    }
  }
  return { text: (text + unmask(reply.slice(last))).trim(), files };
}

module.exports = build;
