// Чем сейчас занят Клод. Только читает записи разговоров Claude Code на этом компьютере, ничего в них не меняет и никуда не посылает.
//   ask: ждёт ответа или разрешения, news: закончил, а ты ещё не прочитал, work: работает, sleep: всё остальное. Разговоров несколько: важнее то, что левее
const fs = require('node:fs'), path = require('node:path'), ROOT = path.join(require('node:os').homedir(), '.claude', 'projects'), MIN = 6e4;
const tail = (f, n = 3e5) => { const h = fs.openSync(f, 'r'); try { const { size } = fs.fstatSync(h), len = Math.min(n, size), b = Buffer.alloc(len); fs.readSync(h, b, 0, len, size - len); return b.toString('utf8').split('\n').slice(len < size ? 1 : 0); } finally { fs.closeSync(h); } };
// одна строка записи меняет то, что мы знаем о разговоре: k { at, end, asked, open }
function fold(k, l) {
  if (!/^\{"/.test(l) || !/"type":"(user|assistant)"/.test(l)) return k; let o; try { o = JSON.parse(l); } catch { return k; } if (o.isSidechain || o.isMeta || !o.message || (o.type !== 'user' && o.type !== 'assistant')) return k;
  const parts = Array.isArray(o.message.content) ? o.message.content : [{ type: 'text', text: String(o.message.content || '') }], at = Date.parse(o.timestamp) || 0;
  if (o.type === 'user') { if (parts.some((p) => p.type === 'text')) k.asked = false; if (parts.some((p) => p.type === 'tool_result')) k.open = null; k.at = at; k.end = false; return k; }
  for (const p of parts) if (p.type === 'tool_use') { k.open = p.name; if (/wrap_up$/.test(p.name)) k.asked = !!(p.input && p.input.ask); }
  k.at = at; k.end = o.message.stop_reason === 'end_turn'; return k;
}
const CARD = /start_session$|request_directory$|request_access$/; // эти вызовы показывают тебе карточку и ждут кнопку
const KEEP = { ask: 720, news: 720 }, ALONE = 30, RANK = ['ask', 'news', 'work']; // сколько минут напоминать (ALONE: «новое» без приложения Claude), что важнее
function judge(k, now) {
  if (!k.at) return null; const age = (now - k.at) / MIN, state = k.open === 'AskUserQuestion' || k.open === 'ExitPlanMode' || (CARD.test(k.open || '') && age > 0.15) ? 'ask' : k.end ? (k.asked ? 'ask' : 'news') : age < (k.open ? 12 : 4) ? 'work' : 'sleep';
  return { state: KEEP[state] && age > KEEP[state] ? 'sleep' : state, at: k.at, ended: !!k.end };
}
const read = (lines, now) => judge(lines.reduce(fold, {}), now), top = (all) => RANK.find((s) => all.includes(s)) || 'sleep';
const cache = new Map(); // разговор перечитываем, только когда он вырос
function talk(p) { const { mtimeMs, size } = fs.statSync(p); let c = cache.get(p); if (c?.mtimeMs !== mtimeMs || c.size !== size) cache.set(p, c = { mtimeMs, size, k: tail(p).reduce(fold, {}) }); return c; }
// chats: что прочитано, см. chitano.cjs. Без него «новое» гаснет само через полчаса
function now(chats, root = ROOT, t = Date.now()) {
  const all = []; for (const d of fs.readdirSync(root, { withFileTypes: true })) if (d.isDirectory()) for (const f of fs.readdirSync(path.join(root, d.name))) if (f.endsWith('.jsonl')) { try {
    const p = path.join(root, d.name, f); if (t - fs.statSync(p).mtimeMs > (KEEP.ask + 1) * MIN) continue; const s = judge(talk(p).k, t); if (!s) continue;
    all.push(chats?.byTalk.size ? chats.fix(f.slice(0, -6), s) : s.state === 'news' && t - s.at > ALONE * MIN ? 'sleep' : s.state);
  } catch {} }
  return top(all);
}
module.exports = { read, now, fold, judge, top, ROOT };
