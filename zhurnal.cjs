// Какие разрешения Клод сейчас просит. Приложение пишет в свой журнал и запрос, и чем он кончился. Только читаем.
const fs = require('node:fs'), path = require('node:path'), START = 2e6; // сколько байт с конца прочесть при запуске
const names = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
function journals(env = process.env) {
  const l = env.LOCALAPPDATA || '', all = [path.join(l, 'Claude', 'Logs', 'main.log'), ...names(path.join(l, 'Claude-Data')).map((n) => path.join(l, 'Claude-Data', n, 'logs', 'main.log')), path.join(env.APPDATA || '', 'Claude', 'logs', 'main.log')];
  return all.flatMap((p) => { try { return [{ p, m: fs.statSync(p).mtimeMs }]; } catch { return []; } }).sort((a, b) => b.m - a.m)[0]?.p;
}
class Journal {
  constructor(find = journals) { this.find = find; this.p = null; this.from = 0; this.rest = ''; this.open = new Map(); } // open: номер запроса -> { chat, at }
  scan() {
    const p = this.find(); if (!p) return; let h; try { h = fs.openSync(p, 'r'); } catch { return; }
    try {
      const { size } = fs.fstatSync(h); if (p !== this.p) { this.p = p; this.from = Math.max(0, size - START); this.rest = ''; } if (size < this.from) { this.from = 0; this.rest = ''; } // журнал начали заново
      if (size === this.from) return; const b = Buffer.alloc(Math.min(size - this.from, 2 * START)), n = fs.readSync(h, b, 0, b.length, this.from); this.from += n; // latin1: режем где угодно, нужны только латинские буквы и цифры
      const l = (this.rest + b.toString('latin1', 0, n)).split('\n'); this.rest = l.pop(); l.forEach((s) => this.line(s));
    } catch {} finally { fs.closeSync(h); }
  }
  line(s) {
    if (/\] Starting app \{/.test(s)) return this.open.clear(); // приложение перезапустили, старые вопросы пропали
    let m = /^(\S+) (\S+) \[info\] Emitted tool permission request (\S+) for .* in session (local_[\w-]+)/.exec(s); if (m) { this.open.set(m[3], { chat: m[4], at: Date.parse(m[1] + 'T' + m[2]) }); return; }
    m = /\] (?:Received permission response for ([\w-]+):|Permission request ([\w-]+) for .* aborted)/.exec(s); if (m) this.open.delete(m[1] || m[2]);
  }
  // просит ли чат разрешение. edge: когда в нём начался или кончился последний ход; запрос из прошлого хода уже никто не ждёт
  asks(chat, edge) { for (const o of this.open.values()) if (o.chat === chat && o.at + 1000 >= edge) return true; return false; }
}
module.exports = { Journal, journals };
