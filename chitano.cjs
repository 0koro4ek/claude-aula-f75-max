// Что ты уже прочитал. Приложение Claude само пишет в журнал, когда ты открыл какой чат. Только читаем, ничего в этих записях не меняем.
//   Чат прочитан, если ты открыл его после ответа или ответ пришёл, пока чат был перед глазами (окно приложения впереди и ты у компьютера).
//   Формат записей внутренний: если он поменяется, «новое» будет гаснуть по времени, как без приложения.
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process'), { Journal } = require('./zhurnal.cjs');
const names = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
function folders(env = process.env) {
  const roots = names(path.join(env.LOCALAPPDATA || '', 'Claude-Data')).map((n) => path.join(env.LOCALAPPDATA, 'Claude-Data', n)); if (env.APPDATA) roots.push(path.join(env.APPDATA, 'Claude'));
  return roots.flatMap((r) => { const base = path.join(r, 'claude-code-sessions'); return names(base).flatMap((a) => names(path.join(base, a)).map((o) => path.join(base, a, o))); });
}
class Chats {
  // start: всё, что закончилось до запуска программы, считаем прочитанным, иначе старое всплыло бы разом
  constructor(start = Date.now(), find = folders, journal = new Journal()) { this.start = start; this.find = find; this.journal = journal; this.files = new Map(); this.byTalk = new Map(); this.read = new Map(); this.scanned = -1e9; }
  scan(t) {
    if (t - this.scanned < 1000) return; this.scanned = t; this.byTalk.clear(); this.journal.scan();
    for (const dir of this.find()) for (const n of names(dir)) if (/^local_.*\.json$/.test(n)) {
      const p = path.join(dir, n); try {
        const { mtimeMs } = fs.statSync(p); let c = this.files.get(p);
        if (c?.mtimeMs !== mtimeMs) { const o = JSON.parse(fs.readFileSync(p, 'utf8')); c = { mtimeMs, id: o.sessionId, talk: o.cliSessionId, archived: o.isArchived === true, focus: o.lastFocusedAt || 0, edge: o.lastTurnEdgeAt || 0 }; this.files.set(p, c); }
        if (c.talk) this.byTalk.set(c.talk, c);
      } catch {} // файл как раз переписывают: остаётся то, что прочтём через секунду
    }
  }
  // atScreen: приложение впереди и ты у компьютера, значит чат, открытый последним, ты сейчас видишь
  look(t, atScreen) {
    this.scan(t); this.t = t; if (!atScreen) return; let top; if (this.journal.front) top = { id: this.journal.front.chat }; else for (const c of this.byTalk.values()) if (!c.archived && c.focus && (!top || c.focus > top.focus)) top = c; if (top) this.read.set(top.id, Math.max(t, this.read.get(top.id) || 0));
  }
  isRead(c, at) { return Math.max(this.start, c.focus, this.journal.opened(c.id, this.t), this.read.get(c.id) || 0) >= at; }
  // поправка к тому, что видно по записи разговора: s { state, at }
  fix(talk, s) {
    if (!this.byTalk.size) return s.state; const c = this.byTalk.get(talk);
    if (!c) return s.state === 'news' || s.state === 'offline' ? 'sleep' : s.state; if (c.archived) return 'sleep'; const since = this.journal.asks(c.id, c.edge); if (since) { s.at = since; return 'ask'; } // не чат приложения (скрипт, терминал): «прочитано» узнать не у кого
    return s.state === 'news' && this.isRead(c, s.at) ? 'sleep' : s.state; // вопрос держится и прочитанный, пока ты не напишешь в этот чат
  }
}
// спрашивает у Windows, впереди ли окно приложения и давно ли ты трогал мышь или клавиши. Возвращает функцию: смотришь ли ты сейчас
function screen() {
  let is = false; const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'okno.ps1'), '-Hozyain', process.pid], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  p.stdout.on('data', (d) => { const s = String(d).trim(); if (s) is = s.endsWith('1'); }); p.on('exit', () => { is = false; }); p.on('error', () => {}); return () => is;
}
module.exports = { Chats, folders, screen };
