const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ExcelJS = require('./app/node_modules/exceljs');
const root = path.join(__dirname, '..');
try { for (const l of fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n')) {
  const m = l.match(/^(\w+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].trim(); } } catch {}
const { SMARTAPI_KEY, SMARTAPI_URL = 'https://smartapi.pro/v1', PORT = 3000, ALLOW_REGISTRATION = '1' } = process.env;
const dbFile = path.join(root, 'data', 'db.json');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile)) : { users: {}, sessions: {} };
const save = () => { fs.writeFileSync(dbFile + '.tmp', JSON.stringify(db), { mode: 0o600 }); fs.renameSync(dbFile + '.tmp', dbFile); };
const fail = (message, code = 400) => Object.assign(new Error(message), { code });
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hash = (p, salt) => crypto.scryptSync(p, salt, 64).toString('hex');

/* ---------- подмена данных ---------- */
function csv(text) {
  const first = text.split('\n')[0];
  const sep = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') cell += text[++i]; else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter(r => r.some(Boolean));
}
async function tables(file) {
  const buf = Buffer.from(file.data, 'base64');
  if (/\.(csv|tsv)$/i.test(file.name)) {
    let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1251').decode(buf); }
    return [csv(text.replace(/^\uFEFF/, ''))];
  }
  if (!/\.xlsx$/i.test(file.name)) throw fail('Принимаются только таблицы .xlsx, .csv и .tsv: другие файлы нельзя обезличить');
  const book = new ExcelJS.Workbook(); await book.xlsx.load(buf);
  return book.worksheets.map(s => {
    const rows = [];
    s.eachRow(r => rows.push(Array.from({ length: s.columnCount }, (_, i) => {
      const c = r.getCell(i + 1), v = c.value?.result ?? c.value;
      return v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'number' ? String(v) : c.text;
    })));
    return rows;
  });
}
// map: настоящее значение -> выдуманное. Хранится только на сервере.
function fake(map, used, value) {
  const real = String(value).trim();
  if (!real) return '';
  if (!map[real]) {
    let f;
    do f = /^-?[\d\s]+([.,]\d+)?%?$/.test(real) ? String(crypto.randomInt(100000, 1000000)) : `V_${crypto.randomInt(1, 1e7)}`;
    while (used.has(f));
    used.add(f); map[real] = f;
  }
  return map[real];
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function maskText(text, map) {
  text = text.replace(/[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d ()-]{8,}\d/g, v => fake(map, new Set(Object.values(map)), v));
  const keys = Object.keys(map).filter(k => k.length > 1).sort((a, b) => b.length - a.length);
  return keys.length ? text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(${keys.map(esc).join('|')})(?![\\p{L}\\p{N}_])`, 'gu'), k => map[k]) : text;
}
function unmask(text, map) {
  const back = new Map(Object.entries(map).map(([r, f]) => [f, r]));
  return text.replace(/V_\d+|(?<!\d)\d{6}(?!\d)/g, f => back.get(f) ?? f);
}

/* ---------- SmartAPI ---------- */
async function smart(url, body) {
  if (!SMARTAPI_KEY) throw fail('Не задан SMARTAPI_KEY в файле .env', 500);
  const res = await fetch(SMARTAPI_URL + url, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(300000),
    headers: { Authorization: `Bearer ${SMARTAPI_KEY}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw fail(`SmartAPI ответил ${res.status}: ${text.slice(0, 200)}`, 502);
  try { return JSON.parse(text); } catch { throw fail('SmartAPI вернул не JSON. Проверьте SMARTAPI_URL', 502); }
}
const SYSTEM = 'Значения в таблицах заменены выдуманными. Не считай итоги и не делай выводов о величинах по этим числам: для расчётов напиши код, который читает data1.csv, data2.csv и т. д. Любой код помещай в блоки ``` с указанием языка.';
const view = c => ({ id: c.id, title: c.title, messages: c.messages.map(({ sent, ...m }) => m) });
const busy = new Set();

async function api(req, res, url, body, user, token) {
  const route = `${req.method} ${url}`;
  const login = email => {
    const t = crypto.randomBytes(32).toString('hex');
    db.sessions[sha(t)] = { email, until: Date.now() + 30 * 864e5 }; save();
    res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`);
    return { email };
  };
  if (route === 'POST /api/register' || route === 'POST /api/login') {
    const email = String(body.email || '').trim().toLowerCase(), password = String(body.password || '');
    const found = Object.hasOwn(db.users, email) && db.users[email];
    if (url === '/api/login') {
      if (!found || hash(password, found.salt) !== found.hash) throw fail('Неверная почта или пароль', 401);
      return login(email);
    }
    if (ALLOW_REGISTRATION !== '1') throw fail('Регистрация отключена', 403);
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) throw fail('Нужны почта и пароль от 8 символов');
    if (found) throw fail('Такая почта уже зарегистрирована', 409);
    const salt = crypto.randomBytes(16).toString('hex');
    db.users[email] = { salt, hash: hash(password, salt), models: [], model: '', chats: [] };
    return login(email);
  }
  if (!user) throw fail('Войдите в аккаунт', 401);
  if (route === 'POST /api/logout') { delete db.sessions[token]; save(); return {}; }
  if (route === 'GET /api/me') return { email: user.email, models: user.data.models, model: user.data.model, chats: user.data.chats.map(view) };
  if (route === 'GET /api/models') { const r = await smart('/models'); return (r.data || r).map(m => m.id).sort(); }
  if (route === 'POST /api/settings') { user.data.models = body.models; user.data.model = body.model; save(); return {}; }
  if (route === 'POST /api/delete') { user.data.chats = user.data.chats.filter(c => c.id !== body.id); save(); return {}; }
  if (route !== 'POST /api/chat') throw fail('Не найдено', 404);

  if (busy.has(user.email)) throw fail('Дождитесь предыдущего ответа', 429);
  busy.add(user.email);
  try {
    const old = user.data.chats.find(c => c.id === body.id);
    const chat = structuredClone(old || { id: body.id, title: '', messages: [], map: {}, count: 0 });
    const used = new Set(Object.values(chat.map));
    let attached = '';
    for (const file of body.files || []) for (const [head = [], ...rows] of await tables(file)) {
      const fakes = rows.map(r => r.map(v => fake(chat.map, used, v)));
      const out = [head, ...fakes.slice(0, 200)].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
      attached += `\n\ndata${++chat.count}.csv (строк всего: ${rows.length}, показано до 200):\n${out}`;
    }
    const content = String(body.content || '');
    const names = (body.files || []).map(f => f.name);
    chat.title ||= (content || names.join(', ')).slice(0, 40);
    chat.messages.push({ role: 'user', content, files: names, sent: maskText(content, chat.map) + attached });
    const r = await smart('/chat/completions', { model: body.model,
      messages: [{ role: 'system', content: SYSTEM }, ...chat.messages.map(m => ({ role: m.role, content: m.sent }))] });
    const msg = r.choices?.[0]?.message;
    if (!msg?.content) throw fail('Модель вернула пустой ответ', 502);
    const think = msg.reasoning_content || msg.reasoning || '';
    chat.messages.push({ role: 'assistant', model: body.model, sent: msg.content,
      content: unmask(msg.content, chat.map), think: unmask(String(think), chat.map) });
    user.data.chats = [chat, ...user.data.chats.filter(c => c.id !== chat.id)]; save();
    return view(chat);
  } finally { busy.delete(user.email); }
}

const build = path.join(__dirname, 'app', 'build');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json' };
http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (!url.startsWith('/api/')) {
    let file = path.join(build, path.normalize(url));
    if (!file.startsWith(build) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(build, 'index.html');
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    return fs.createReadStream(file).on('error', () => res.end()).pipe(res);
  }
  let status = 200, out;
  try {
    const token = sha(req.headers.cookie?.match(/(?:^|; )sid=(\w+)/)?.[1] || '');
    const s = db.sessions[token];
    const user = s && s.until > Date.now() ? { email: s.email, data: db.users[s.email] } : null;
    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) throw fail('Нужен JSON', 415);
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > (user ? 30e6 : 1e4)) throw fail('Слишком большой запрос', 413); chunks.push(c); }
    out = await api(req, res, url, chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}, user, token);
  } catch (e) { status = e.code >= 400 && e.code < 600 ? e.code : 500; out = { error: e.message }; }
  res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
}).listen(PORT, () => console.log(`BChat: http://localhost:${PORT}`));
