# Своя прошивка = заводская v1.10 + одна команда «играй отрезок». python -I patch.py заводская.bin новая.bin
# Меняем 8 байт в двух местах (там вызов нашего кода) и дописываем код в пустое место после заводского.
#   пакет часов 04 28: метка 5A это часы, как раньше; метка C5 это отрезок: [3] показать страницу, [4] с какого кадра, [5] сколько, [6..] задержки
import sys, struct, hashlib
SHA = 'a7d458754f3cc3aed7c8956f854148e081bc63f524da230a8ea8d3b3b3a4b5e9'
CODE = 0x19810                                  # заводской код кончается на 0x19808, дальше пусто
MEM, MAGIC = 0x20007000, 0x31C5A3E7             # память об отрезке: оперативная, выше стека. Заводская прошивка её не трогает, а quill-f75 пользуется ею на живых F75 Max
QUEUE, UI, HEAD, STATE, ANIM = 0x200001DC, 0x200001F4, 0x200020D7, 0x200000B9, 0x500100
MAXN = 24
class Asm:
    def __init__(s, base): s.org, s.o, s.L, s.fix, s.lit = base, [], {}, [], []
    def pc(s): return s.org + 2 * len(s.o)
    def w(s, h): s.o.append(h & 0xffff)
    def at(s, n): s.L[n] = s.pc()
    def movs(s, d, i): s.w(0x2000 | d << 8 | i)
    def cmpi(s, d, i): s.w(0x2800 | d << 8 | i)
    def addi(s, d, i): s.w(0x3000 | d << 8 | i)
    def subi(s, d, i): s.w(0x3800 | d << 8 | i)
    def cmp(s, a, b): s.w(0x4280 | b << 3 | a)
    def adds(s, d, a, b): s.w(0x1800 | b << 6 | a << 3 | d)
    def lsls(s, d, a, i): s.w(i << 6 | a << 3 | d)
    def ands(s, d, a): s.w(0x4000 | a << 3 | d)
    def mov(s, d, a): s.w(0x0000 | a << 3 | d)     # lsls #0
    def ldrb(s, d, a, i): s.w(0x7800 | i << 6 | a << 3 | d)
    def strb(s, d, a, i): s.w(0x7000 | i << 6 | a << 3 | d)
    def ldr(s, d, a, i): s.w(0x6800 | i // 4 << 6 | a << 3 | d)
    def str(s, d, a, i): s.w(0x6000 | i // 4 << 6 | a << 3 | d)
    def ldrbr(s, d, a, b): s.w(0x5C00 | b << 6 | a << 3 | d)
    def strbr(s, d, a, b): s.w(0x5400 | b << 6 | a << 3 | d)
    def push(s, m, lr=1): s.w(0xB400 | lr << 8 | m)
    def pop(s, m, pc=1): s.w(0xBC00 | pc << 8 | m)
    def bxlr(s): s.w(0x4770)
    def b(s, c, n): s.fix.append((len(s.o), c, n)); s.w(0)
    def bl(s, t): s.fix.append((len(s.o), 'bl', t)); s.w(0); s.w(0)
    def const(s, d, v): s.lit.append((len(s.o), d, v)); s.w(0)
    def done(s):
        if len(s.o) & 1: s.w(0xBF00)
        pool = {}
        for i, d, v in s.lit:
            if v not in pool: pool[v] = s.pc(); s.w(v & 0xffff); s.w(v >> 16)
            off = pool[v] - ((s.org + 2 * i + 4) & ~3); assert 0 <= off < 1024 and off % 4 == 0; s.o[i] = 0x4800 | d << 8 | off // 4
        for i, c, n in s.fix:
            t = s.L[n] if isinstance(n, str) else n; off = t - (s.org + 2 * i + 4)
            if c == 'bl': s.o[i:i + 2] = bl(s.org + 2 * i, t)
            elif c == 'al': assert -2048 <= off < 2048; s.o[i] = 0xE000 | off >> 1 & 0x7ff
            else: assert -256 <= off < 256; s.o[i] = 0xD000 | {'eq': 0, 'ne': 1, 'cs': 2, 'cc': 3, 'hi': 8, 'ls': 9}[c] << 8 | off >> 1 & 0xff
        return struct.pack('<%dH' % len(s.o), *s.o)
def bl(a, t):
    v = t - (a + 4); assert -(1 << 24) <= v < 1 << 24; s = v >> 24 & 1; i1, i2 = v >> 23 & 1, v >> 22 & 1
    return [0xF000 | s << 10 | v >> 12 & 0x3ff, 0xD000 | (1 ^ i1 ^ s) << 13 | (1 ^ i2 ^ s) << 11 | v >> 1 & 0x7ff]
def code():
    a = Asm(CODE)
    # 1. пакет пришёл, r0 = буфер. Вернуть «равно», если это часы: дальше работает заводской код
    a.at('packet'); a.ldrb(1, 0, 0x16); a.cmpi(1, 0x5A); a.b('eq', 'pk'); a.cmpi(1, 0xC5); a.b('ne', 'pk')
    a.push(0xF0); a.bl('segment'); a.movs(1, 1); a.cmpi(1, 0); a.pop(0xF0); a.at('pk'); a.bxlr()
    # 2. запомнить отрезок и показать. r5 = это уже играет, r7 = открыть страницу картинки, если открыта другая
    a.at('segment'); a.push(0); a.mov(6, 0); a.addi(6, 0x17); a.ldrb(7, 6, 0); a.ldrb(1, 6, 1); a.ldrb(2, 6, 2)
    a.subi(2, 1); a.cmpi(2, MAXN - 1); a.b('hi', 'out'); a.addi(2, 1); a.cmpi(1, 200); a.b('hi', 'out')
    a.const(3, MEM); a.movs(5, 0); a.ldr(0, 3, 0); a.const(4, MAGIC); a.cmp(0, 4); a.b('ne', 'new'); a.ldrb(0, 3, 4); a.cmp(0, 1); a.b('ne', 'new'); a.ldrb(0, 3, 5); a.cmp(0, 2); a.b('ne', 'new'); a.movs(5, 1)
    a.at('new'); a.strb(1, 3, 4); a.strb(2, 3, 5); a.str(4, 3, 0); a.movs(1, 0); a.addi(6, 3); a.addi(3, 6)
    a.at('cp'); a.ldrbr(0, 6, 1); a.strbr(0, 3, 1); a.addi(1, 1); a.cmp(1, 2); a.b('cc', 'cp')
    a.const(4, UI); a.ldrb(0, 4, 5); a.cmpi(0, 0x0D); a.b('eq', 'out'); a.cmpi(0, 0x0E); a.b('eq', 'out')      # идёт сброс или заливка: не мешать
    a.ldrb(1, 4, 0x10); a.cmpi(1, 0); a.b('eq', 'shown'); a.cmpi(7, 0); a.b('eq', 'out'); a.movs(0, 0x0C); a.strb(0, 4, 0x16); a.movs(0, 8); a.strb(0, 4, 0x17); a.b('al', 'out')  # всплыла громкость: вернёмся на картинку сами
    a.at('shown'); a.cmpi(0, 0x0C); a.b('ne', 'other'); a.cmpi(5, 0); a.b('ne', 'out'); a.b('al', 'show')
    a.at('other'); a.cmpi(7, 0); a.b('eq', 'out')
    a.at('show'); a.movs(0, 0x0C); a.strb(0, 4, 5); a.movs(0, 8); a.strb(0, 4, 7); a.const(1, QUEUE); a.movs(0, 0); a.strb(0, 1, 2); a.strb(0, 1, 3)
    a.bl('apply'); a.str(5, 4, 0x28); a.movs(0, 0x48); a.bl(0xFC86); a.at('out'); a.pop(0)
    # 3. отрезок из памяти в проигрыватель. r4 = UI; вернуть r5 = адрес первого кадра
    a.at('apply'); a.push(0); a.const(3, MEM); a.ldrb(0, 3, 4); a.lsls(0, 0, 15); a.const(5, ANIM); a.adds(5, 5, 0); a.ldrb(2, 3, 5); a.strb(2, 4, 0x0E); a.const(1, QUEUE); a.movs(0, 0); a.strb(0, 1, 0); a.str(5, 1, 4)
    a.const(1, HEAD + 1); a.addi(3, 6); a.at('dl'); a.subi(2, 1); a.ldrbr(0, 3, 2); a.strbr(0, 1, 2); a.cmpi(2, 0); a.b('ne', 'dl'); a.pop(0)
    # 4. страница картинки открылась сама (ручка, громкость, включение): поставить запомненный отрезок. После новой заливки забыть его
    a.at('page'); a.push(1); a.const(3, MEM); a.const(1, STATE); a.ldrb(1, 1, 0); a.cmpi(1, 3); a.b('ne', 'keep'); a.movs(1, 0); a.str(1, 3, 0)
    a.at('keep'); a.ldr(0, 3, 0); a.const(1, MAGIC); a.cmp(0, 1); a.b('ne', 'draw'); a.bl('apply'); a.at('draw'); a.pop(1, 0); a.bl(0xFC86); a.pop(0)
    return a.done(), a.L
def build(stock):
    assert hashlib.sha256(stock).hexdigest() == SHA, 'это не заводская v1.10'
    img, (c, L) = bytearray(stock), code()
    def put(a, old, new): assert img[a:a + len(old)] == old, hex(a); img[a:a + len(new)] = new
    put(0x3C20, bytes.fromhex('817d5a29'), struct.pack('<2H', *bl(0x3C20, L['packet'])))   # ldrb r1,[r0,#0x16]; cmp r1,#0x5a
    put(0x101B0, struct.pack('<2H', *bl(0x101B0, 0xFC86)), struct.pack('<2H', *bl(0x101B0, L['page'])))
    put(CODE, b'\xff' * len(c), c); return bytes(img)
if __name__ == '__main__':
    s = open(sys.argv[1], 'rb').read(); n = build(s); open(sys.argv[2], 'wb').write(n); d = [i for i in range(len(s)) if s[i] != n[i]]
    print('изменено байт:', len(d), 'из', len(s), '| новый код', hex(CODE), 'длина', len(code()[0]), '| sha256', hashlib.sha256(n).hexdigest())
