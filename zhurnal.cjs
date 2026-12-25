// Из журнала приложения Claude: какие разрешения Клод сейчас просит, какой чат открыт и когда ты какой открывал. Только читаем.
const fs = require('node:fs'), path = require('node:path'), START = 2e6; // сколько байт с конца прочесть при запуске
const names = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
function journals(env = process.env) {
  const l = env.LOCALAPPDATA || '', all = [path.join(l, 'Claude', 'Logs', 'main.log'), ...names(path.join(l, 'Claude-Data')).map((n) => path.join(l, 'Claude-Data', n, 'logs', 'main.log')), path.join(env.APPDATA || '', 'Claude', 'logs', 'main.log')];
  return all.flatMap((p) => { try { return [{ p, m: fs.statSync(p).mtimeMs }]; } catch { return []; } }).sort((a, b) => b.m - a.m)[0]?.p;
}
class Journal {
  constructor(find = journals) { this.find = find; this.p = null; this.from = 0; this.rest = ''; this.open = new Map(); this.front = null; this.seen = new Map(); } // open: номер запроса -> { chat, at }; front: открытый чат { chat, at }; seen: чат -> когда его открывали
  scan() {
    const p = this.find(); if (!p) return; let h; try { h = fs.openSync(p, 'r'); } catch { return; }
    try {
      const { size } = fs.fstatSync(h); if (p !== this.p) { this.p = p; this.from = Math.max(0, size - START); this.rest = ''; } if (size < this.from) { this.from = 0; this.rest = ''; } // журнал начали заново
      if (size === this.from) return; const b = Buffer.alloc(Math.min(size - this.from, 2 * START)), n = fs.readSync(h, b, 0, b.length, this.from); this.from += n; // latin1: режем где угодно, нужны только латинские буквы и цифры
      const l = (this.rest + b.toString('latin1', 0, n)).split('\n'); this.rest = l.pop(); l.forEach((s) => this.line(s));
    } catch {} finally { fs.closeSync(h); }
  }
  line(s) {
    if (/\] Starting app \{/.test(s)) { this.open.clear(); this.front = null; return; } // приложение перезапустили, старые вопросы пропали
    let m = /^(\S+) (\S+) \[info\] Emitted tool permission request (\S+) for .* in session (local_[\w-]+)/.exec(s); if (m) { this.open.set(m[3], { chat: m[4], at: Date.parse(m[1] + 'T' + m[2]) }); return; }
    m = /^(\S+) (\S+) .*setFocusedSession: sessionId=(null|local_[\w-]+)/.exec(s); if (m) { // при переходах приложение на миг называет соседний чат: меньше секунды не считаем
      const at = Date.parse(m[1] + 'T' + m[2]), f = this.front; if (f && at - f.at >= 1000) this.seen.set(f.chat, f.at); this.front = m[3] === 'null' ? null : { chat: m[3], at }; return;
    }
    m = /\] (?:Received permission response for ([\w-]+):|Permission request ([\w-]+) for .* aborted)/.exec(s); if (m) this.open.delete(m[1] || m[2]);
  }
  // когда чат открывали последний раз
  opened(chat, t) { return this.front?.chat === chat && t - this.front.at >= 1000 ? this.front.at : this.seen.get(chat) || 0; }
  // с какого времени чат просит разрешение, 0: не просит. edge: когда в нём начался или кончился последний ход; запрос из прошлого хода уже никто не ждёт
  asks(chat, edge) { for (const o of this.open.values()) if (o.chat === chat && o.at + 1000 >= edge) return o.at; return 0; }
}
module.exports = { Journal, journals };
