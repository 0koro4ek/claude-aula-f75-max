// Чем сейчас занят Клод. Только читает записи разговоров Claude Code на этом компьютере, ничего в них не меняет и никуда не посылает.
//   rage и urge: ждёт ответа дольше RAGE и URGE минут, ask: ждёт ответа или разрешения, offline: ответ оборвался, чат сам не продолжит, done: закончил работу дольше LONG минут, news: закончил, а ты ещё не прочитал, work: работает, limit: лимит кончился, full: лимит вернулся, а ты ещё ничего не написал, sleep: всё остальное. Разговоров несколько: важнее то, что левее
const fs = require('node:fs'), path = require('node:path'), ROOT = path.join(require('node:os').homedir(), '.claude', 'projects'), MIN = 6e4;
const tail = (f, n = 3e5) => { const h = fs.openSync(f, 'r'); try { const { size } = fs.fstatSync(h), len = Math.min(n, size), b = Buffer.alloc(len); fs.readSync(h, b, 0, len, size - len); return b.toString('utf8').split('\n').slice(len < size ? 1 : 0); } finally { fs.closeSync(h); } };
// одна строка записи меняет то, что мы знаем о разговоре: k { at, end, asked, open, limit, ok }; limit { at, until }: отказ из-за лимита, ok: когда Клод последний раз ответил сам; began: когда ты дал эту работу, broke: последнее, что есть в чате, это обрыв связи
function fold(k, l) {
  if (!/^\{"/.test(l) || !/"type":"(user|assistant)"/.test(l)) return k; let o; try { o = JSON.parse(l); } catch { return k; } if (o.isSidechain || o.isMeta || !o.message || (o.type !== 'user' && o.type !== 'assistant')) return k;
  const parts = Array.isArray(o.message.content) ? o.message.content : [{ type: 'text', text: String(o.message.content || '') }], at = Date.parse(o.timestamp) || 0;
  k.broke = o.type === 'assistant' && !!o.isApiErrorMessage && o.error === 'server_error';
  if (!k.began || (o.type === 'user' && parts.some((p) => p.type === 'text') && (k.end || at - k.at > LONG * MIN))) k.began = at;
  if (o.type === 'user') { if (parts.some((p) => p.type === 'text')) k.asked = false; k.stuck = false; if (parts.some((p) => p.type === 'tool_result')) k.open = null; k.at = at; k.end = false; return k; }
  if (o.isApiErrorMessage) { const q = o.quotaLimits; if (o.error === 'rate_limit' && q?.status === 'rejected' && q.resetsAt) { k.limit = { at, until: q.resetsAt * 1e3 }; k.at = at; k.end = false; k.open = null; k.asked = false; k.stuck = true; return k; } } else k.ok = at;
  for (const p of parts) if (p.type === 'tool_use') { k.open = p.name; if (/wrap_up$/.test(p.name)) k.asked = !!(p.input && p.input.ask); }
  k.at = at; k.stuck = false; k.end = o.message.stop_reason === 'end_turn'; return k;
}
const CARD = /start_session$|request_directory$|request_access$/; // эти вызовы показывают тебе карточку и ждут кнопку
const KEEP = { ask: 720, news: 720, full: 10, offline: 120 }, ALONE = 30, URGE = 2, RAGE = 5, LONG = 10, RANK = ['rage', 'urge', 'ask', 'offline', 'done', 'news', 'limit', 'full', 'work']; // сколько минут напоминать (ALONE: «новое» без приложения Claude), что важнее
function judge(k, now) {
  if (!k.at) return null; const age = (now - k.at) / MIN, state = k.open === 'AskUserQuestion' || k.open === 'ExitPlanMode' || (CARD.test(k.open || '') && age > 0.15) ? 'ask' : k.broke && age > 0.5 ? 'offline' : k.end ? (k.asked ? 'ask' : 'news') : !k.stuck && age < (k.open ? 12 : 4) ? 'work' : 'sleep';
  return { state: KEEP[state] && age > KEEP[state] ? 'sleep' : state, at: k.at, long: k.at - k.began >= LONG * MIN };
}
// лимит общий на все чаты: limit держится до часа сброса, потом full, пока в каком-нибудь чате что-то не произойдёт. Клод снова ответил: ни того ни другого. Минута запаса: соседний чат мог договаривать уже начатое
const spent = (ks, t) => { const l = ks.map((k) => k.limit).filter(Boolean).sort((a, b) => b.at - a.at)[0]; return !l || ks.some((k) => k.ok > l.at + MIN) ? null : l.until > t ? 'limit' : ks.some((k) => k.at > l.until) || t - l.until > KEEP.full * MIN ? null : 'full'; };
const read = (lines, now) => judge(lines.reduce(fold, {}), now), top = (all) => RANK.find((s) => all.includes(s)) || 'sleep';
const cache = new Map(); // разговор перечитываем, только когда он вырос
function talk(p) { const { mtimeMs, size } = fs.statSync(p); let c = cache.get(p); if (c?.mtimeMs !== mtimeMs || c.size !== size) cache.set(p, c = { mtimeMs, size, k: tail(p).reduce(fold, {}) }); return c; }
// chats: что прочитано, см. chitano.cjs. Без него «новое» гаснет само через полчаса
function now(chats, root = ROOT, t = Date.now()) {
  const all = [], ks = []; for (const d of fs.readdirSync(root, { withFileTypes: true })) if (d.isDirectory()) for (const f of fs.readdirSync(path.join(root, d.name))) if (f.endsWith('.jsonl')) { try {
    const p = path.join(root, d.name, f); if (t - fs.statSync(p).mtimeMs > (KEEP.ask + 1) * MIN) continue; const { k } = talk(p); ks.push(k); const s = judge(k, t); if (!s) continue;
    const is = chats?.byTalk.size ? chats.fix(f.slice(0, -6), s) : s.state === 'news' && t - s.at > ALONE * MIN ? 'sleep' : s.state; const wait = (t - s.at) / MIN; all.push(is === 'news' && s.long ? 'done' : is !== 'ask' ? is : wait >= RAGE ? 'rage' : wait >= URGE ? 'urge' : 'ask');
  } catch {} }
  const l = spent(ks, t); if (l) all.push(l); return top(all);
}
module.exports = { read, now, fold, judge, top, ROOT };
