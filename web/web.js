const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ExcelJS = require('./app/node_modules/exceljs');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const build_files = require('./docs');
const root = path.join(__dirname, '..');
try { for (const l of fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n')) {
  const m = l.match(/^(\w+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].trim(); } } catch {}
const { SMARTAPI_KEY, SMARTAPI_URL = 'https://smartapi.pro/v1', PORT = 3000, ALLOW_REGISTRATION = '1' } = process.env;
const dataDir = path.join(root, 'data');
const dbFile = path.join(dataDir, 'db.json'), bakFile = dbFile + '.bak';
const filesDir = path.join(dataDir, 'files'), backupDir = path.join(dataDir, 'backups');
for (const d of [filesDir, backupDir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
// Учётные записи: если основной файл повреждён, берём копию. Пустой базой поверх старой не пишем никогда.
function load() {
  const present = [dbFile, bakFile].filter(f => fs.existsSync(f));
  for (const f of present) {
    try {
      const data = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (!data.users || !data.sessions) continue;
      if (f !== dbFile) {
        if (fs.existsSync(dbFile)) fs.renameSync(dbFile, `${dbFile}.broken-${Date.now()}`);
        console.error('db.json повреждён или отсутствует, восстановлен из db.json.bak');
      }
      return data;
    } catch (e) { console.error(`Не удалось прочитать ${f}: ${e.message}`); }
  }
  if (present.length) throw new Error('База пользователей повреждена. Восстановите data/db.json из data/backups');
  return { users: {}, sessions: {} };
}
const db = load();
const save = () => {
  const fd = fs.openSync(dbFile + '.tmp', 'w', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(db)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  if (fs.existsSync(dbFile)) fs.copyFileSync(dbFile, bakFile);
  fs.renameSync(dbFile + '.tmp', dbFile);
  // одна копия в день, храним 14 последних
  const daily = path.join(backupDir, `db-${new Date().toISOString().slice(0, 10)}.json`);
  if (!fs.existsSync(daily)) {
    fs.copyFileSync(dbFile, daily);
    for (const old of fs.readdirSync(backupDir).sort().slice(0, -14)) fs.rmSync(path.join(backupDir, old));
  }
};
const TABLE = /\.(xlsx|csv|tsv)$/i;
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const QUOTA = 500 * 1024 * 1024; // место под файлы на одного пользователя
const stored = chats => chats.flatMap(c => c.messages.flatMap(m => m.files || [])).filter(f => f.id);
const fail = (message, code = 400) => Object.assign(new Error(message), { code });
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hash = (p, salt) => crypto.scryptSync(p, salt, 64).toString('hex');

/* ---------- Озвучка через Edge TTS (полный файл + кэш + ретрай) ---------- */
const VOICES = new Set([
  'ru-RU-SvetlanaNeural',
  'ru-RU-DariyaNeural',
  'ru-RU-DmitryNeural',
]);

const ttsCache = new Map();
const TTS_CACHE_MAX = 100;

async function synthesizeToFile(text, voice) {
  const key = voice + '\x00' + text;
  const cached = ttsCache.get(key);
  if (cached) return cached;

  let lastErr;

  for (let attempt = 1; attempt <= 2; attempt++) {
    // toFile ждёт ПАПКУ, внутри которой сам создаст audio.mp3
    const tmpDir = path.join(filesDir, `tts-${crypto.randomBytes(8).toString('hex')}`);
    const tts = new MsEdgeTTS();
    try {
      fs.mkdirSync(tmpDir, { recursive: true, mode: 0o700 });
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

      const result = await tts.toFile(tmpDir, text);
      const audioFilePath = typeof result === 'string'
        ? result
        : (result?.audioFilePath || path.join(tmpDir, 'audio.mp3'));

      const buf = fs.readFileSync(audioFilePath);
      if (!buf.length) throw new Error('TTS вернул пустой файл');

      if (ttsCache.size >= TTS_CACHE_MAX) {
        ttsCache.delete(ttsCache.keys().next().value);
      }
      ttsCache.set(key, buf);
      return buf;
    } catch (e) {
      lastErr = e;
      try { tts.close?.(); } catch {}
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  throw fail(`Ошибка синтеза речи: ${lastErr?.message || 'unknown'}`, 502);
}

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
  const book = new ExcelJS.Workbook(); await book.xlsx.load(buf);
  return book.worksheets.map(s => {
    const rows = [];
    s.eachRow({ includeEmpty: true }, r => rows.push(Array.from({ length: s.columnCount }, (_, i) => {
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
const SYSTEM = [
  'Таблицы в ответе оформляй в Markdown (не внутри блока кода). Дроби, корни, синусы и другие формулы пиши в LaTeX: $$\\frac{\\sqrt{2}}{2}$$, $$\\sin x$$. Внутри файлов LaTeX не используй, пиши символами: √, ², π.',
  'Значения в таблицах заменены выдуманными. Не считай итоги и не делай выводов о величинах по этим числам: для расчётов в Excel используй формулы.',
  'Ты умеешь создавать файлы: пользователь получит их для скачивания. Не говори, что не можешь отправить файл. Жирный текст оформляй как **текст**.',
  'Excel: блок ```xlsx Название, внутри только JSON {"sheets":[{"name":"Лист","rows":[["Заголовок","Сумма"],["Текст",100],["Итого","=SUM(B2:B2)"]]}]}. Формулы на английском, начинаются с =.',
  'Заполнить присланную таблицу .xlsx: блок ```xlsx Название с JSON {"fill":"data1","cells":{"B2":"значение"}}. Строка 1 в dataN.csv это строка 1 на листе, первая колонка это A.',
  'Word: блок ```docx Название, внутри обычный текст: заголовки #, списки -, **жирный**, таблицы | a | b |. Без блоков кода внутри.',
  'Другие текстовые файлы (txt, csv, html, py и т. д.): блок ```расширение Название, внутри содержимое файла. PDF и PowerPoint создавать нельзя.',
  'Ты умеешь писать код: оборачивай его в блоки ```язык … ``` (```js, ```python, ```ts и т.д.). Голосовой ассистент не читает вслух содержимое блоков кода — оно вырезается перед синтезом речи. Смело пиши код в блоках, а в обычном тексте коротко скажи словами, что делает код (например: «Вот функция проверки», «Добавил сортировку»). Не повторяй код словами и не объясняй его построчно — пояснения пиши комментариями внутри кода.',
].join('\n');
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
  if (route === 'POST /api/delete') {
    const gone = stored(user.data.chats.filter(c => c.id === body.id));
    user.data.chats = user.data.chats.filter(c => c.id !== body.id); save();
    for (const f of gone) fs.rmSync(path.join(filesDir, f.id), { force: true });
    return {};
  }
  if (route !== 'POST /api/chat') throw fail('Не найдено', 404);

  if (busy.has(user.email)) throw fail('Дождитесь предыдущего ответа', 429);
  busy.add(user.email);
  let saved = false, incoming = [];
  try {
    const old = user.data.chats.find(c => c.id === body.id);
    const chat = structuredClone(old || { id: body.id, title: '', messages: [], map: {}, count: 0 });
    const used = new Set(Object.values(chat.map));
    const content = String(body.content || '');
    const files = (body.files || []).map(f => {
      const name = String(f.name || 'file').slice(0, 200), data = String(f.data || '');
      return { name, data, id: crypto.randomBytes(16).toString('hex'), buf: Buffer.from(data, 'base64') };
    });
    incoming = files;
    if (!content && !files.length) throw fail('Пустое сообщение');
    if ([...stored(user.data.chats), ...files.map(f => ({ size: f.buf.length }))].reduce((n, f) => n + f.size, 0) > QUOTA)
      throw fail('Место для файлов закончилось: удалите старые чаты', 413);

    // Модели передаются только таблицы (с подменой значений). Остальные файлы остаются на сервере.
    let attached = '';
    chat.tables ||= {}; // dataN -> присланный .xlsx, чтобы его можно было заполнить
    for (const file of files.filter(f => TABLE.test(f.name))) for (const [sheet, [head = [], ...rows]] of (await tables(file)).entries()) {
      if (/\.xlsx$/i.test(file.name)) chat.tables[`data${chat.count + 1}`] = { id: file.id, sheet };
      const fakes = rows.map(r => r.map(v => fake(chat.map, used, v)));
      const out = [head, ...fakes.slice(0, 200)].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
      attached += `\n\ndata${++chat.count}.csv (строк всего: ${rows.length}, показано до 200):\n${out}`;
    }
    const ask = Boolean(content || attached); // только файлы без текста: сохраняем, модель не вызываем
    const hidden = files.filter(f => !TABLE.test(f.name)).length;
    const note = ask && hidden ? `\n\n(Пользователь приложил файлов: ${hidden}. Их содержимое тебе не передаётся.)` : '';
    chat.title ||= (content || files.map(f => f.name).join(', ')).slice(0, 40);
    chat.messages.push({ role: 'user', content, sent: ask ? maskText(content, chat.map) + attached + note : '',
      files: files.map(f => ({ id: f.id, name: f.name, size: f.buf.length })) });
    if (ask) {
      const r = await smart('/chat/completions', { model: body.model,
        messages: [{ role: 'system', content: SYSTEM },
          ...chat.messages.filter(m => m.sent).map(m => ({ role: m.role, content: m.sent }))] });
      const msg = r.choices?.[0]?.message;
      if (!msg?.content) throw fail('Модель вернула пустой ответ', 502);
      const think = msg.reasoning_content || msg.reasoning || '';
      const template = name => {
        const t = chat.tables[String(name).replace(/\.csv$/i, '')];
        if (!t) return null;
        const fresh = files.find(f => f.id === t.id);
        return { sheet: t.sheet, path: fresh ? fresh.tmp : path.join(filesDir, t.id) };
      };
      // присланные сейчас таблицы нужны на диске до того, как модель попросит их заполнить
      for (const f of files) { f.tmp = path.join(filesDir, f.id); fs.writeFileSync(f.tmp, f.buf, { mode: 0o600 }); }
      const made = await build_files(msg.content, t => unmask(t, chat.map), template);
      const output = made.files.map(f => ({ ...f, id: crypto.randomBytes(16).toString('hex') }));
      for (const f of output) fs.writeFileSync(path.join(filesDir, f.id), f.buf, { mode: 0o600 });
      chat.messages.push({ role: 'assistant', model: body.model, sent: msg.content,
        content: made.text, think: unmask(String(think), chat.map),
        files: output.map(f => ({ id: f.id, name: f.name, size: f.buf.length })) });
    }
    for (const f of files) fs.writeFileSync(path.join(filesDir, f.id), f.buf, { mode: 0o600 });
    user.data.chats = [chat, ...user.data.chats.filter(c => c.id !== chat.id)]; save(); saved = true;
    return view(chat);
  } finally {
    busy.delete(user.email);
    if (!saved) for (const f of incoming) fs.rmSync(path.join(filesDir, f.id), { force: true });
  }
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

    // скачивание: отдаём только файлы из чатов этого пользователя
    if (req.method === 'GET' && url.startsWith('/api/file/')) {
      if (!user) throw fail('Войдите в аккаунт', 401);
      const file = stored(user.data.chats).find(f => f.id === url.slice('/api/file/'.length));
      if (!file || !fs.existsSync(path.join(filesDir, file.id))) throw fail('Файл не найден', 404);
      const safe = encodeURIComponent(file.name.toWellFormed()).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16));
      res.writeHead(200, { 'Content-Type': IMAGES[path.extname(file.name).toLowerCase()] || 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${safe}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
      return fs.createReadStream(path.join(filesDir, file.id)).on('error', () => res.destroy()).pipe(res);
    }

    // TTS через GET: браузер забирает готовый MP3 по <audio src="/api/tts?...">
    if (req.method === 'GET' && url === '/api/tts') {
      if (!user) throw fail('Войдите в аккаунт', 401);
      const q = new URL(req.url, 'http://localhost').searchParams;
      const text = String(q.get('text') || '').slice(0, 20000).trim();
      const voice = String(q.get('voice') || 'ru-RU-SvetlanaNeural');
      if (!text) throw fail('Пустой текст', 400);
      if (!VOICES.has(voice)) throw fail('Неизвестный голос', 400);

      const audio = await synthesizeToFile(text, voice);
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': audio.length,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(audio);
      return;
    }

    if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) throw fail('Нужен JSON', 415);
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > (user ? 30e6 : 1e4)) throw fail('Слишком большой запрос', 413); chunks.push(c); }

    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};

    // Обратная совместимость для POST /api/tts
    if (req.method === 'POST' && url === '/api/tts') {
      if (!user) throw fail('Войдите в аккаунт', 401);
      const text = String(body.text || '').slice(0, 20000).trim();
      const voice = String(body.voice || 'ru-RU-SvetlanaNeural');
      if (!text) throw fail('Пустой текст', 400);
      if (!VOICES.has(voice)) throw fail('Неизвестный голос', 400);

      const audio = await synthesizeToFile(text, voice);
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': audio.length,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(audio);
      return;
    }

    out = await api(req, res, url, body, user, token);
  } catch (e) { status = e.code >= 400 && e.code < 600 ? e.code : 500; out = { error: e.message }; }
  if (!res.headersSent) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(out));
  } else if (!res.writableEnded) {
    res.end();
  }
}).listen(PORT, () => console.log(`BChat: http://localhost:${PORT}`));
