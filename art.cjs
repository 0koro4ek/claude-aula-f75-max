// Картинки для экранчика: Клод во всех состояниях. Рисуем на поле 64 на 64 и увеличиваем вдвое, экран 128 на 128.
// Новое состояние = ещё одна запись в STATES: ms на кадр, сколько кадров, draw(q, i) рисует кадр i. Все состояния заливаются один раз, дальше переключаются командой без записи.
const FONT = require('./letters.json'), N = 64;
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
class Pix {
  constructor(bg) { this.d = Array(N * N).fill(hex(bg)); }
  r(x, y, w, h, c) { const v = hex(c); for (let j = Math.round(y); j < Math.round(y) + h; j++) for (let i = Math.round(x); i < Math.round(x) + w; i++) if (i >= 0 && j >= 0 && i < N && j < N) this.d[j * N + i] = v; }
  disc(x, y, a, c) { for (let j = -a; j <= a; j++) for (let i = -a; i <= a; i++) if (i * i + j * j <= a * a + 1) this.r(x + i, y + j, 1, 1, c); }
  text(s, y, c, sh = '#0a0608') { let x = Math.round((N - s.length * 6 + 1) / 2); for (const ch of s) { (FONT[ch] || []).forEach((col, i) => { for (let j = 0; j < 8; j++) if (col >> j & 1) { this.r(x + i, y + j + 1, 1, 1, sh); this.r(x + i, y + j, 1, 1, c); } }); x += 6; } }
}
const O = '#d97757', L = '#f0a080', D = '#a04c34', K = '#1c1014', ORANGE = [O, L, D];
// сам Клод: x, y верх туловища. eyes: open, shut, up; arms: на сколько пикселей поднята левая и правая рука; step: какие ноги приподняты; skin: цвет, свет, тень
function claude(q, x, y, { eyes = 'open', arms = [0, 0], step = 0, low = 0, skin: [O, L, D] = ORANGE } = {}) {
  for (const [i, a] of [3, 8, 18, 23].entries()) q.r(x + a, y + 17, 3, 5 - low - (step && i % 2 === step - 1 ? 2 : 0), D);
  q.r(x - 4, y + 8 - arms[0], 5, 5, O); q.r(x + 28, y + 8 - arms[1], 5, 5, O); q.r(x - 4, y + 8 - arms[0], 5, 1, L); q.r(x + 28, y + 8 - arms[1], 5, 1, L);
  for (const [a, up] of [[x - 4, arms[0]], [x + 28, arms[1]]]) if (up > 5) q.r(a, y + 8 - up, 5, up + 3, O); // поднятая рука растёт от плеча
  q.r(x, y, 29, 18, O); q.r(x, y, 29, 2, L); q.r(x, y + 15, 29, 3, D);
  if (eyes === 'none') return; if (eyes === 'tired') { for (const a of [7, 19]) { q.r(x + a - 1, y + 7, 5, 1, K); q.r(x + a, y + 8, 3, 2, K); } } else if (eyes === 'shut') { q.r(x + 6, y + 8, 5, 1, K); q.r(x + 18, y + 8, 5, 1, K); } else { const u = eyes === 'up' ? -2 : eyes === 'down' ? 2 : 0; for (const a of [7, 19]) { q.r(x + a, y + 5 + u, 3, 5, K); q.r(x + a, y + 5 + u, 1, 1, '#ffffff'); } }
}
// маленький Клод и его ноутбук, для сцен, где их трое. arms: на сколько поднята каждая рука; step: идёт, какие ноги приподняты
const SEATS = [[24, 6], [42, 31], [7, 31]];
function mini(q, x, y, arms, step = 0) {
  if (step) for (const [k, a] of [1, 4, 9, 12].entries()) q.r(x + a, y + 10, 2, k % 2 === step - 1 ? 2 : 3, D);
  q.r(x, y, 15, 10, O); q.r(x, y, 15, 1, L); if (step) q.r(x, y + 9, 15, 1, D); q.r(x + 3, y + 3, 2, 3, K); q.r(x + 10, y + 3, 2, 3, K); q.r(x - 2, y + 6 - arms[0], 3, 3, O); q.r(x + 14, y + 6 - arms[1], 3, 3, O);
}
const laptop = (q, x, y) => { q.r(x - 1, y + 9, 17, 7, '#3a4a58'); q.r(x - 1, y + 9, 17, 1, '#8aa0b0'); q.r(x + 6, y + 11, 3, 3, O); q.r(x - 3, y + 16, 21, 2, '#b0c4d0'); };
const brows = (q, x, y) => { for (let n = 0; n < 4; n++) { q.r(x + 6 + n, y + 3 + (n >> 1), 2, 2, K); q.r(x + 21 - n, y + 3 + (n >> 1), 2, 2, K); } }; // сердитые брови
const STATES = {
  work: { ms: 170, frames: 4, draw(q, i) { // стучит по ноутбуку, строчки бегут
    q.r(0, 0, 64, 64, '#0c7a3c'); const C = ['#b8ffd0', '#4fd884', '#e8ffe8', '#2fb866'];
    for (let j = 0; j < 6; j++) { const n = (j + i) % 8, y = 3 + j * 4; q.r(5 + (n % 3) * 3, y, 8 + n * 5 % 14, 2, C[n % 4]); q.r(40 + (n % 2) * 4, y, 6 + n * 3 % 11, 2, C[(n + 1) % 4]); }
    claude(q, 18, 18 + (i % 2), { eyes: 'down', arms: i % 2 ? [-3, -5] : [-5, -3] }); q.r(12, 37, 40, 12, '#3a4a58'); q.r(12, 37, 40, 1, '#8aa0b0'); q.r(30, 41, 4, 4, O); q.r(8, 49, 48, 3, '#6a7e8c'); q.r(8, 49, 48, 1, '#b0c4d0'); q.text('РАБОТАЮ', 54, '#ffffff', '#043818');
  } },
  ask: { ms: 260, frames: 4, draw(q, i) { // машет рукой, над головой вопрос
    q.r(0, 0, 64, 64, '#f0b400'); q.disc(32, 34, 25 + (i % 2), '#ffd84a'); const up = [0, 1, 2, 1][i];
    q.r(36, 2 - up + 2, 20, 17, '#ffffff'); q.r(39, 21 - up, 4, 3, '#ffffff'); q.r(42, 6 - up, 8, 2, '#d8442a'); q.r(48, 8 - up, 3, 4, '#d8442a'); q.r(45, 11 - up, 3, 3, '#d8442a'); q.r(45, 16 - up, 3, 2, '#d8442a');
    claude(q, 14, 28, { eyes: 'up', arms: [[9, 12, 14, 12][i], 0] }); q.text('ЖДУ ТЕБЯ', 54, '#3a1600', '#ffe890');
  } },
  news: { ms: 300, frames: 4, draw(q, i) { // держит письмо, вокруг мягкий свет
    q.r(0, 0, 64, 64, '#a80c6c'); q.disc(32, 15, 13 + [0, 1, 2, 1][i], '#c83090'); q.disc(32, 15, 10 + [0, 1, 1, 0][i], '#e860b4');
    const y = 7 - [0, 1, 1, 0][i]; q.r(21, y, 22, 15, '#fff8e8'); for (let j = 0; j < 8; j++) { q.r(21 + j, y + j, 2, 1, '#b89c78'); q.r(41 - j, y + j, 2, 1, '#b89c78'); } q.r(21, y + 14, 22, 1, '#b89c78'); q.disc(43, y + 1, 4, '#ff4a4a'); q.r(43, y - 1, 1, 3, '#ffffff'); q.r(43, y + 3, 1, 1, '#ffffff');
    claude(q, 18, 29, { eyes: 'up', arms: [7 + (i === 1 || i === 2), 7 + (i === 1 || i === 2)] }); q.text('НОВОЕ!', 54, '#ffffff', '#4a0430');
  } },
  sleep: { ms: 500, frames: 4, draw(q, i) { // спит под луной
    q.r(0, 0, 64, 64, '#0c1660'); q.disc(12, 12, 7, '#f4e8b8'); q.disc(15, 10, 6, '#0c1660'); for (const [a, b] of [[30, 6], [56, 26], [6, 30], [40, 14]]) q.r(a, b, 1, 1, '#8a9ac8');
    claude(q, 16, 28 + [0, 1, 1, 0][i], { eyes: 'shut', low: [0, 1, 1, 0][i], arms: [-4, -4] });
    for (let n = 0; n <= Math.min(i, 2); n++) { const x = 44 + n * 5, y = 22 - n * 7, s = 3 + n; q.r(x, y, s, 1, '#c0d0ff'); for (let j = 1; j < s - 1; j++) q.r(x + s - 1 - j, y + j, 1, 1, '#c0d0ff'); q.r(x, y + s - 1, s, 1, '#c0d0ff'); } q.text('СПЛЮ', 54, '#a8b8ff', '#040828');
  } },
  limit: { ms: 220, frames: 8, draw(q, i) { // сел вместе с батарейкой: выцвел, оседает, вздрагивает. Цветная тут одна красная полоска
    q.r(0, 0, 64, 64, '#8c9298'); q.r(0, 50, 64, 14, '#70767c'); const down = [0, 0, 1, 2, 3, 4, 4, 4][i], on = i % 4 < 2;
    q.r(17, 4, 28, 16, '#24282c'); q.r(45, 9, 3, 6, '#24282c'); q.r(19, 6, 24, 12, '#d4d8dc'); q.r(20, 7, 5, 10, on ? '#ff1c1c' : '#a8acb0'); if (on) q.r(20, 7, 5, 2, '#ff8a80');
    claude(q, 18, 28 + down, { eyes: i < 2 ? 'open' : i < 5 ? 'tired' : 'shut', low: down, arms: [-4 - (down >> 1), -4 - (down >> 1)], skin: ['#b4b0ac', '#d0ccc8', '#7c7874'] });
    if (i > 1 && i < 7) { const y = 25 + (i - 2) * 4; q.r(51, y, 2, 1, '#e8f4ff'); q.r(50, y + 1, 4, 3, '#e8f4ff'); q.r(51, y + 4, 2, 1, '#e8f4ff'); } q.text('ЛИМИТ', 54, '#ffffff', '#24282c');
  } },
  full: { ms: 180, frames: 4, draw(q, i) { // лимит обновился: полная батарейка, прыгает
    q.r(0, 0, 64, 64, '#00a8b8'); const up = [0, 3, 5, 3][i]; q.r(17, 3, 28, 14, '#04343c'); q.r(45, 7, 3, 6, '#04343c'); q.r(19, 5, 24, 10, '#e0fcff'); for (let n = 0; n < 4; n++) q.r(20 + n * 6, 6, 4, 8, n <= i ? '#20d048' : '#a8e0e0');
    q.r(20, 51, 24 - up, 1, '#007480'); claude(q, 18, 30 - up, { eyes: 'up', arms: [6 + up, 6 + up] }); q.text('Я ТУТ!', 54, '#ffffff', '#04343c');
  } },
  urge: { ms: 230, frames: 4, draw(q, i) { // две минуты без ответа: хмурится и топает
    q.r(0, 0, 64, 64, '#e86400'); q.disc(32, 34, 25, '#ffc050'); const up = i % 2;
    q.r(19, 3 - up, 26, 17, '#ffffff'); q.r(30, 20 - up, 4, 3, '#ffffff'); q.r(23, 6 - up, 8, 2, '#d8442a'); q.r(29, 8 - up, 3, 4, '#d8442a'); q.r(26, 11 - up, 3, 3, '#d8442a'); q.r(26, 16 - up, 3, 2, '#d8442a'); q.r(37, 6 - up, 3, 8, '#d8442a'); q.r(37, 16 - up, 3, 2, '#d8442a');
    claude(q, 18, 29, { arms: [-1, i % 2 ? 4 : 1], step: i % 2 ? 1 : 0 }); brows(q, 18, 29); q.r(0, 53, 64, 11, '#e86400'); q.text('НУ ЖЕ!', 54, '#ffffff', '#5a2000');
  } },
  rage: { ms: 130, frames: 4, draw(q, i) { // пять минут без ответа: побагровел, трясётся, пар из ушей
    q.r(0, 0, 64, 64, '#b80c0c'); q.disc(32, 34, 25 + i % 2, '#ff9a1c'); const s = [-2, 1, 2, -1][i], up = i % 2, x = 18 + s, y = 28 + up;
    q.r(22, 1 + up, 20, 19, '#ffffff'); q.r(30, 20 + up, 4, 3, '#ffffff'); for (const a of [26, 34]) { q.r(a, 4 + up, 4, 8, '#b80c0c'); q.r(a, 14 + up, 4, 3, '#b80c0c'); }
    for (const [a, d] of [[12, -1], [51, 1]]) for (let n = 0; n < 3; n++) { const k = (n * 4 + i * 3) % 12; q.disc(a + d * (k >> 1), 25 - k, k < 5 ? 1 : 2, '#ffffff'); }
    claude(q, x, y, { arms: i % 2 ? [14, 7] : [7, 14], step: 1 + i % 2, skin: ['#dc3c28', '#ff8468', '#8c1c10'] }); brows(q, x, y); q.r(x + 8, y + 11, 13, 4, K); for (let n = 0; n < 4; n++) q.r(x + 9 + n * 3, y + 11 + n % 2 * 2, 2, 2, '#ffffff'); q.r(0, 53, 64, 11, '#b80c0c'); q.text('ОТВЕТЬ!', 54, '#ffffff', '#4a0404');
  } },
  offline: { ms: 340, frames: 6, draw(q, i) { // связь пропала, чат встал: свет погас, в темноте одни глаза, вилка выдернута
    q.r(0, 0, 64, 64, '#000000'); const G = '#7c848c'; q.r(0, 13, 17, 2, '#3c4248'); q.r(17, 10, 7, 8, G); q.r(24, 11, 4, 2, G); q.r(24, 15, 4, 2, G); q.r(38, 9, 9, 10, G); q.r(38, 11, 3, 2, '#000000'); q.r(38, 15, 3, 2, '#000000'); q.r(47, 13, 17, 2, '#3c4248');
    claude(q, 18, 29, { arms: [-2, -2], skin: ['#2c1c16', '#46302a', '#1a100c'] }); const look = [-1, -1, 0, 1, 1, 0][i], shut = i === 5; for (const a of [7, 19]) { q.r(18 + a, 34, 3, 5, '#2c1c16'); q.r(17 + a + look, shut ? 36 : 34, 4, shut ? 1 : 5, '#ffffff'); if (!shut) q.r(18 + a + look * 2, 36, 2, 2, '#000000'); } q.text('НЕТ СВЯЗИ', 54, '#a8b0b8', '#000000');
  } },
  done: { ms: 140, frames: 6, draw(q, i) { // закончил долгую работу: прыгает, сыплется конфетти
    q.r(0, 0, 64, 64, '#ffffff'); const C = ['#e8283c', '#1c78e8', '#f0a800', '#18a848', '#b020c0']; for (let n = 0; n < 20; n++) q.r(n * 23 % 62, (n * n * 7 + n * 13 + i * 9) % 54, 2, n % 2 ? 2 : 3, C[n % 5]);
    const up = [0, 3, 6, 7, 5, 2][i], x = 18, y = 30 - up; q.disc(32, 11, 9, '#18a848'); for (let n = 0; n < 4; n++) q.r(27 + n, 10 + n, 2, 3, '#ffffff'); for (let n = 0; n < 6; n++) q.r(31 + n, 12 - n, 2, 3, '#ffffff');
    claude(q, x, y, { eyes: 'none', arms: [8 + (up >> 1), 8 + (up >> 1)] }); for (const a of [6, 18]) { q.r(x + a, y + 7, 1, 2, K); q.r(x + a + 1, y + 6, 3, 1, K); q.r(x + a + 4, y + 7, 1, 2, K); } q.r(x + 12, y + 10, 5, 2, K); q.r(0, 53, 64, 11, '#ffffff'); q.text('ГОТОВО!', 54, '#0c7a3c', '#d8e8dc');
  } },
  team: { ms: 170, frames: 4, draw(q, i) { // вторая сцена к work: работа затянулась, трое стучат по ноутбукам
    q.r(0, 0, 64, 64, '#0c7a3c'); for (const [n, [x, y]] of SEATS.entries()) { const a = (i + n) % 2; mini(q, x, y + a, [a ? 1 : -1, a ? -1 : 1]); laptop(q, x, y); } q.text('РАБОТАЮ', 54, '#ffffff', '#043818');
  } },
  dance: { ms: 120, frames: 8, draw(q, i) { // те же трое меняются местами по кругу. Отрезок это треть круга: Клоды одинаковые, дальше всё повторяется
    q.r(0, 0, 64, 64, '#0c7a3c'); const all = SEATS.map(([x, y]) => ({ y: y + 18, draw: () => laptop(q, x, y) }));
    for (let n = 0; n < 3; n++) { const w = (-90 + 120 * n + 120 * i / 8) * Math.PI / 180, x = 24.5 + 17.5 * Math.cos(w) / Math.cos(Math.PI / 6), y = 22.7 + 16.7 * Math.sin(w) - i % 2; all.push({ y: y + 13, draw: () => mini(q, x, y, [i % 2 ? 2 : 0, i % 2 ? 0 : 2], 1 + i % 2) }); }
    all.sort((a, b) => a.y - b.y).forEach((o) => o.draw()); q.text('РАБОТАЮ', 54, '#ffffff', '#043818');
  } },
};
const frames = (id) => Array.from({ length: STATES[id].frames }, (_, i) => { const q = new Pix('#000000'); STATES[id].draw(q, i); return q.d; });
const ORDER = ['sleep', 'work', 'ask', 'news', 'limit', 'full', 'team', 'dance', 'urge', 'rage', 'offline', 'done']; // новое дописывать в конец: у залитых кадров не сдвинутся места; порядок отрезков в памяти экранчика; первый клавиатура играет сама, пока компьютер не сказал другого
const MS = {}; for (const id of ORDER) MS[id] = STATES[id].ms;
// файл для экранчика, один на все состояния: 256 байт заголовка (сколько кадров у первого отрезка, задержки по 2 мс), дальше все кадры RGB565 подряд, хвост дополнен до целой страницы 4096
function blob() {
  const head = Buffer.alloc(256), out = [head]; head[0] = STATES[ORDER[0]].frames; for (let i = 0; i < head[0]; i++) head[1 + i] = MS[ORDER[0]] / 2;
  for (const id of ORDER) for (const f of frames(id)) { const b = Buffer.alloc(32768); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const [r, g, l] = f[(y >> 1) * N + (x >> 1)]; b.writeUInt16LE(r >> 3 << 11 | g >> 2 << 5 | l >> 3, (y * 128 + x) * 2); } out.push(b); }
  const b = Buffer.concat(out); return Buffer.concat([b, Buffer.alloc((4096 - b.length % 4096) % 4096, 0xff)]);
}
// отрезок состояния: с какого кадра, сколько, задержки
const part = (id) => { let from = 0; for (const o of ORDER) { if (o === id) break; from += STATES[o].frames; } return { from, count: STATES[id].frames, delay: MS[id] / 2 }; };
// 64 байта новой команды прошивки: метка C5, показать ли страницу, если открыта другая, отрезок и задержки
const packet = (id, force = true) => { const { from, count, delay } = part(id), b = Buffer.alloc(64); b[2] = 0xc5; b[3] = force ? 1 : 0; b[4] = from; b[5] = count; b.fill(delay, 6, 6 + count); return b; };
// залиты ли кадры этого состояния: screen.ps1 после заливки пишет в zalito.txt, сколько страниц ушло. Нет файла: первые 16 кадров. Незалитое показывать нельзя, там мусор
const ready = (id, file = require('node:path').join(__dirname, 'zalito.txt')) => { let n = 16; try { n = Math.floor((+require('node:fs').readFileSync(file, 'utf8') * 4096 - 256) / 32768) || 16; } catch {} const { from, count } = part(id); return from + count <= n; };
module.exports = { STATES, ORDER, frames, blob, part, packet, ready, N, Pix, claude, O };
