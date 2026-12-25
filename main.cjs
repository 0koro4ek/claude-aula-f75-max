// Клод на экранчике AULA F75 Max: картинка меняется вслед за тем, чем он занят. Нужна наша прошивка (папка proshivka) и залитый файл картинок.
//   node main.cjs --dry   вхолостую: пишет, что показал бы
//   node main.cjs --pokaz показать на экранчике все сцены по очереди, программа должна работать
//   node main.cjs --stop  остановить запущенную
//   node main.cjs --go    по-настоящему: шлёт короткую команду, в память клавиатуры ничего не пишется
const path = require('node:path'), { spawn } = require('node:child_process'), { STATES, ORDER, packet, ready } = require('./art.cjs'), { now } = require('./state.cjs'), { Chats, screen } = require('./chitano.cjs');
const HOLD = { rage: 1e3, urge: 1e3, ask: 1e3, offline: 2e3, done: 2e3, news: 2e3, limit: 2e3, full: 2e3, work: 1e3, team: 0, dance: 0, sleep: 8e3 }, REMIND = 30e3; // HOLD: сколько состояние должно продержаться; REMIND: как часто напоминать на случай, если клавиатуру переподключили
const LONG = 180e3, EVERY = 60e3, SCENE = [['team', 6], ['dance', 6]].map(([id, n]) => [id, n * STATES[id].ms * STATES[id].frames]); // работа дольше LONG: каждую EVERY вторая сцена, шесть раз постучали и два полных круга прошли
const PLAIN = { rage: 'ask', urge: 'ask', done: 'news', team: 'work', dance: 'work' }; // чем заменить состояние, пока его кадры не залиты
class Mix {
  next(state, t) {
    if (state !== 'work') { this.since = null; return state; } this.since ??= t; let d = t - this.since - LONG; if (d < 0) return state; d %= EVERY;
    for (const [id, ms] of SCENE) { if (d < ms) return id; d -= ms; } return state;
  }
}
class Turn {
  constructor() { this.on = null; this.want = null; this.since = 0; this.last = 0; this.lost = false; }
  // что послать сейчас: { id, force } или null. force открывает картинку поверх часов, напоминание их не трогает
  next(state, t) { if (state !== this.want) { this.want = state; this.since = t; } if (state !== this.on && t - this.since >= (state === 'work' && HOLD[this.on] === 0 ? 0 : HOLD[state])) return { id: state, force: true }; return this.on && t - this.last >= (this.lost ? 3e3 : REMIND) ? { id: this.on, force: this.lost } : null; }
  done(id, t, ok) { this.last = t; this.lost = !ok; if (ok) { if (this.on !== id) this.last = t - REMIND + 1500; this.on = id; } // после смены повторить через полторы секунды: клавиатура могла рисовать кадр и пропустить
     else if (this.on === null) this.since = t; }
}
function bridge() {
  let p, wait = null; const up = () => { p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'most.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); let b = ''; p.stdout.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const s = b.slice(0, i).trim(); b = b.slice(i + 1); wait?.(s); wait = null; } }); p.stdin.on('error', () => {}); p.on('exit', () => { p = null; wait?.('error'); wait = null; }); };
  return ({ id, force }) => new Promise((ok) => { if (!p) up(); wait = ok; p.stdin.write(packet(id, force).toString('hex') + '\n'); });
}
function watch(send, turn = new Turn(), say = (s) => console.log(new Date().toLocaleTimeString('ru'), s)) {
  let busy = false, told = ''; const chats = new Chats(), mix = new Mix(), atScreen = screen(); let s, looked = 0; // разговоры смотрим дважды в секунду, а сцены меняем точнее, чтобы круг кончался вовремя
  const state = () => { const t = Date.now(); if (t - looked >= 500) { looked = t; chats.look(t, atScreen()); s = now(chats); } const m = mix.next(s, t); return ready(m) ? m : PLAIN[m] || 'sleep'; }; say('слежу, сейчас: ' + state());
  const parade = ORDER.filter((id) => ready(id)).flatMap((id) => id === 'dance' ? [id] : id === 'team' ? ['work', id] : id === 'work' ? [] : [id]); let from = -1e9; // показ: по четыре секунды на сцену
  watch.pokaz = () => { from = Date.now(); };
  return setInterval(async () => { if (busy) return; const id = parade[Math.floor((Date.now() - from) / 4e3)], m = id ? (id === turn.on ? null : { id, force: true }) : turn.next(state(), Date.now()); if (!m) return; busy = true; const was = turn.on, r = await send(m); turn.done(m.id, Date.now(), r === 'ok'); busy = false; if (r === 'ok' ? was !== m.id : r !== told) say(r === 'ok' ? 'на экранчике: ' + m.id : { none: 'клавиатуры на проводе нет', busy: 'клавиатура занята' }[r] || r); told = r; }, 50);
}
if (require.main === module) { const how = process.argv[2]; const net = require('node:net'), PIPE = '\\\\.\\pipe\\claude-aula'; // по этому имени видно, что программа уже запущена, и по нему же её просят закончить
  if (how === '--go') net.createServer((c) => c.on('error', () => {}).on('data', (d) => { if (String(d) === 'stop') process.exit(0); if (String(d) === 'pokaz') { watch.pokaz(); c.end(); } })).on('error', () => { console.log('уже запущена'); process.exit(0); }).listen(PIPE, () => watch(bridge()));
  else if (how === '--stop') net.connect(PIPE, function () { this.write('stop'); }).on('error', () => {}).on('close', () => console.log('остановлена'));
  else if (how === '--pokaz') net.connect(PIPE, function () { this.write('pokaz'); }).on('error', () => console.log('программа экранчика не запущена')).on('close', (bad) => bad || console.log('смотри на экранчик'));
  else if (how === '--dry') watch(async () => 'ok'); else console.log('node main.cjs --dry или --go'); }
module.exports = { Turn, Mix, HOLD };
