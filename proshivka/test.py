# python test.py: гоняет заводскую и новую прошивку на модели процессора. Клавиатуру не трогает.
import sys, os, json, random, multiprocessing as mp
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from model import Cpu, Halt
H = os.path.dirname(os.path.abspath(__file__)); rd = lambda f: open(os.path.join(H, f), 'rb').read()
STOCK, NEW, GIF, CMD = rd('../zavodskaya/f75max-v1.10.bin'), rd('claude-v1.bin'), rd('kartinki.bin'), json.loads(rd('komandy.json'))
BUF, FLAG, UI, READY = 0x2000131C, 0x2000003C, 0x200001F4, 0x20000274
def board(img, gif=b''):
    c = Cpu(img, gif); c.draws = []; c.mcu = 0; c.spi = 0
    def ram(a, b): c.ram[a - 0x20000000:a - 0x20000000 + len(b)] = b
    def head(s): ram(0x20001F41, bytes(s.fl(s.r[0] + i) for i in range(s.r[1])))
    def erase(s): c.spi += 1; c.erased.append(s.r[0] & ~4095); s.flash[s.r[0] & ~4095] = bytearray(b'\xff' * 4096)
    def prog(s):
        c.spi += 1
        for i in range(s.r[2]): a = s.r[0] + i; s.flash.setdefault(a & ~4095, bytearray(b'\xff' * 4096))[a & 4095] &= s.rd(s.r[1] + i, 1)
    def draw(s): c.draws.append((s.r[0], s.r[1], s.r[2], s.r[3], s.rd(s.r[13], 4))); ram(READY, b'\1')
    def mcu(s): c.mcu += 1; s.log.append(('mcu', s.r[15], s.r[0], s.r[1])); s.r[0] = 0
    def skip(s): s.log.append(('call', s.r[15], s.r[0], s.r[1])); 
    def text(s): s.log.append(('text', s.r[15], s.r[0], s.r[1], s.r[2]))
    c.hooks = {0x6756: head, 0x678A: erase, 0x6816: prog, 0x67C0: skip, 0x6CE0: draw, 0x12918: text, 0x1295C: text, 0x6994: text, 0x13404: skip, 0x134D6: skip, 0x7DCA: skip, 0x7D98: skip, 0x12AEC: mcu, 0x12B6E: mcu, 0x12BFE: mcu, 0x1EDA: mcu, 0x1F7A: mcu}
    c.put = ram; ram(READY, b'\1'); return c
def usb(c, data): c.put(BUF, bytes(data) + bytes(64 - len(data))); f = c.ram[FLAG & 0xffff]; c.put(FLAG, bytes([f | 1])); c.call(0x44BE)
def get(c): f = c.ram[FLAG & 0xffff]; c.put(FLAG, bytes([f | 2])); c.call(0x44BE); return bytes(c.ram[BUF & 0xffff:(BUF & 0xffff) + 64])
def cmd(c, op, two=0, n=0): usb(c, [4, op, two, 0, 0, 0, 0, 0, n & 255, n >> 8]); return get(c)
def loop(c, ticks, ui=True):
    for _ in range(ticks): c.call(0x11FCA); c.call(0x107D6); c.call(0xEEF6); c.call(0xEEF6)
ui = lambda c, i: c.ram[(UI & 0xffff) + i]
def send(c, hexs): cmd(c, 0x28, 0, 1); usb(c, bytes.fromhex(hexs)); cmd(c, 2)
def fresh(page=1): c = board(NEW, GIF); c.put(UI + 5, bytes([page])); return c
seg = lambda id: [0x500100 + (CMD[id]['from'] + i) * 32768 for i in range(CMD[id]['count'])]
full = lambda c: [d[4] for d in c.draws if d[:4] == (0, 0, 128, 128)]
def runs(id, got):  # кадры идут по кругу и только из своего отрезка
    s = seg(id); assert got and set(got) <= set(s), (id, [hex(x) for x in got][:6]);
    k = [s.index(x) for x in got]; k = [x for i, x in enumerate(k) if i < 1 or x != k[i - 1]]; assert all((b - a) % len(s) == 1 for a, b in zip(k, k[1:])), k; return len(k)
# 1. все команды подряд: новая прошивка ведёт себя как заводская, если это не наша метка C5
def same(seed_ops):
    seed, ops = seed_ops; n = 0
    for op in ops:
        for v in range(6):
            r = random.Random(seed * 1000 + op * 10 + v); pk = [bytes(r.randrange(256) for _ in range(64)) for _ in range(3)]
            if op == 0x28: pk = [p[:2] + bytes([[0x5A, 0, 0xC4, 0xC6, 0x5B, 0xFF][v]]) + p[3:] for p in pk]
            res = []
            for img in (STOCK, NEW):
                c = board(img, GIF[:8192]); c.put(UI + 5, bytes([[1, 12, 2, 14, 3, 13][v]])); c.put(UI + 7, bytes([[0, 8, 3, 8, 2, 1][v]])); e = ''
                try:
                    cmd(c, op, [0, 1, 2][v % 3], [1, 2, 1, 3, 1, 9][v]); [usb(c, p) for p in pk]; get(c); cmd(c, 2); loop(c, 25)
                except Halt as x: e = str(x)
                m = bytes(c.ram[:0x2960]); res.append((m, c.log, c.draws, c.mcu, {k: bytes(b) for k, b in c.flash.items()}, e.split(' из ')[0]))
            assert res[0] == res[1], ('отличие', hex(op), v, [i for i in range(6) if res[0][i] != res[1][i]]); n += 1
    return n
# 2. вся жизнь экранчика: заливка настоящими командами, переключения, часы, громкость, чужая картинка
def life(_):
    out = []; c = board(NEW); c.put(UI + 5, b'\1'); assert cmd(c, 0x18)[3] == 1; n = len(GIF) // 4096; assert cmd(c, 0x72, 1, n)[3] == 1
    c.put(0x20007000, bytes.fromhex('e7a3c531') + b'\5\3' + b'\x20' * 8)                     # старая память об отрезке должна забыться
    for i in range(n): c.put(0x200002B4, GIF[i * 4096:(i + 1) * 4096]); c.put(0x20000030, b'\1'); c.call(0x44BE)
    assert b''.join(bytes(c.flash[0x500000 + i * 4096]) for i in range(n)) == GIF; assert c.erased == [0x500000 + i * 4096 for i in range(n)]; cmd(c, 2); c.draws.clear(); loop(c, 1200); runs('sleep', full(c)); out.append('заливка: %d страниц, ровно свои; сама играет «сплю»' % n)
    w = (c.mcu, c.spi); film = []
    for id in ('work', 'ask', 'news', 'urge', 'rage', 'offline', 'done', 'limit', 'full', 'sleep', 'work'):
        c.draws.clear(); send(c, CMD[id]['packet']); t = []
        for k in range(1000):
            m = len(c.draws); loop(c, 1)
            if len(c.draws) > m: t.append(k)
        cyc = runs(id, full(c)); assert t[0] < 3; gap = [b - a for a, b in zip(t[1:], t[2:])]; assert all(abs(g - CMD[id]['delay']) <= 2 for g in gap), (id, gap); film.append((id, full(c)[:12])); out.append('%s: показано за %d мс, %d кадров по %d мс' % (id, t[0] * 2 + 2, cyc, gap[0] * 2))
    a = c.ram[0x1DC]; m = len(c.draws); send(c, CMD['work']['soft']); assert c.ram[0x1DC] == a and len(c.draws) == m; out.append('напоминание не дёргает картинку')
    send(c, '00005a' + '1a0c18160b00' + '00' * 55); loop(c, 60); assert ui(c, 5) == 1; c.draws.clear(); send(c, CMD['ask']['soft']); loop(c, 300); assert not full(c)[1:] and ui(c, 5) == 1; send(c, CMD['ask']['packet']); c.draws.clear(); loop(c, 300); assert ui(c, 5) == 12 and set(full(c)) <= set(seg('ask')); out.append('часы работают; напоминание их не закрывает, новое состояние открывает картинку')
    c.call(0x12080); assert ui(c, 0x10); send(c, CMD['news']['packet']); assert ui(c, 0x16) == 12 and ui(c, 0x17) == 8; c.put(UI + 5, bytes([ui(c, 0x16)])); c.put(UI + 7, bytes([ui(c, 0x17)])); c.put(UI + 0x10, b'\0'); c.call(0x101B8); c.draws.clear(); loop(c, 900); assert set(full(c)) <= set(seg('news')) and full(c); out.append('после громкости возвращается последнее состояние')
    assert (c.mcu, c.spi) == w; out.append('за все переключения записей в постоянную память: 0')
    g = bytearray(b'\xff' * 73728); g[0] = 2; g[1] = g[2] = 60; cmd(c, 0x18); cmd(c, 0x72, 1, 18)
    for i in range(18): c.put(0x200002B4, g[i * 4096:(i + 1) * 4096]); c.put(0x20000030, b'\1'); c.call(0x44BE)
    cmd(c, 2); c.draws.clear(); loop(c, 400); assert set(full(c)) == {0x500100, 0x508100}; out.append('чужая картинка из программы AULA играет как обычно'); return out, film
# 3. мусор под нашей меткой и длинная случайная жизнь
def junk(seed):
    r = random.Random(seed); c = fresh(12); c.put(UI + 7, b'\x08'); low = 1 << 32
    ok = {*range(0x7000, 0x7000 + 6 + 24), *range(0x1DC, 0x1E4), *range(0x1F4, 0x220), *range(0x2041, 0x20A5), *range(0x20A5, 0x20D7), *range(0x20D8, 0x20D8 + 24), *range(0x3C, 0x3D), *range(0xB8, 0xE0), *range(0x131C, 0x135C), 0x274, *range(0x2960, 0x2D60)}
    for k in range(60):
        p = bytearray(r.randrange(256) for _ in range(64)); p[2] = 0xC5; cmd(c, 0x28, 0, 1); c.put(UI + 5, bytes([r.choice([1, 2, 12, 12, 13, 14])])); c.put(UI + 0x10, bytes([r.choice([0, 0, 0, 2, 3])])); c.touched.clear(); usb(c, p); bad = c.touched - ok; assert not bad, [hex(x) for x in bad]; cmd(c, 2); assert c.ram[0x1DC] < 25 and ui(c, 0xE) <= 24
    assert c.mcu == c.spi == 0
    c = fresh(12); c.put(UI + 7, b'\x08'); c.call(0x1018A); cur = 'sleep'
    for k in range(40):
        q = r.random(); nid = r.choice(list(CMD)); send(c, CMD[nid]['packet' if q < .8 else 'soft']); cur = nid; loop(c, r.randrange(3, 60)); c.draws.clear(); loop(c, 260); assert full(c) and set(full(c)) <= set(seg(cur)), (k, cur)
    assert c.mcu == c.spi == 0; return 100
# 4. вторая сцена целиком: работаю, трое стучат, ходят по кругу, снова работаю. Команды в те же мгновения, что шлёт main.cjs. Прошивка начинает отрезок со второго кадра и кончает первым
def scene(_):
    c = fresh(12); c.put(UI + 7, b'\x08'); w = (c.mcu, c.spi); film, now = [], 0; one = lambda id: CMD[id]['delay'] * CMD[id]['count']
    for id, laps in (('work', 4), ('team', 6), ('dance', 6), ('work', 4)):
        m = len(c.draws); send(c, CMD[id]['packet']); got = []
        for k in range(laps * one(id)):
            n = len(c.draws); loop(c, 1); got += [(now + k, d[4]) for d in c.draws[n:] if d[:4] == (0, 0, 128, 128)]
        now += laps * one(id); n = runs(id, [a for _, a in got]); assert got[0][1] == seg(id)[1] and got[-1][1] == seg(id)[0] and abs(n - laps * CMD[id]['count']) <= 1, (id, n); film += [(t * 2, (a - 0x500100) // 32768) for t, a in got]
    assert (c.mcu, c.spi) == w; return film, now * 2
if __name__ == '__main__':
    with mp.Pool(4) as p:
        A = p.map_async(same, [(1, list(range(i, 256, 16))) for i in range(16)], 1); B = p.map_async(junk, range(6), 1); L = p.map_async(life, [0], 1); S = p.map_async(scene, [0], 1)
        out, film = L.get()[0]; print('\n'.join(out)); print('мусор и случайные переключения:', sum(B.get())); print('сравнение с заводской, одинаково:', sum(A.get()))
        film2, ms = S.get()[0]; print('вторая сцена целиком: %d кадров за %.1f с, каждый круг доигран до конца' % (len(film2), ms / 1000)); json.dump([film2, ms], open(os.path.join(H, 'scena.json'), 'w'))
        json.dump(film, open(os.path.join(H, 'film.json'), 'w'))
