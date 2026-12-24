# Модель процессора клавиатуры (Cortex-M0): выполняет настоящий код прошивки на компьютере. Клавиатуру не трогает.
import struct
M32 = 0xffffffff
class Halt(Exception): pass
class Cpu:
    def __init__(s, img, gif=b''):
        s.rom, s.ram, s.r = bytes(img), bytearray(0x8000), [0] * 16; s.n = s.z = s.c = s.v = 0; s.io = {}; s.log = []; s.hooks = {}; s.touched = set()
        s.flash = {}; s.erased = []; s.steps = 0; s.rom_writes = 0
        for i in range(0, len(gif), 4096): s.flash[0x500000 + i] = bytearray(gif[i:i + 4096])
        s.memo = {}
    def fl(s, a): p = s.flash.get(a & ~4095); return p[a & 4095] if p else 0xff
    def rd(s, a, n):
        if a + n <= len(s.rom): return int.from_bytes(s.rom[a:a + n], 'little')
        if 0x20000000 <= a and a + n <= 0x20008000: a -= 0x20000000; return int.from_bytes(s.ram[a:a + n], 'little')
        if 0x40000000 <= a < 0x50100000 or 0xe0000000 <= a: s.log.append(('r', a)); return s.io.get(a, 0)
        raise Halt('чтение мимо памяти %x из %x' % (a, s.r[15]))
    def wr(s, a, v, n):
        v &= (1 << 8 * n) - 1
        if a % n: raise Halt('невыровненная запись %x' % a)
        if 0x20000000 <= a and a + n <= 0x20008000: a -= 0x20000000; s.ram[a:a + n] = v.to_bytes(n, 'little'); s.touched.add(a); return
        if 0x40000000 <= a < 0x50100000 or 0xe0000000 <= a: s.log.append(('w', a, v)); return
        raise Halt('запись мимо памяти %x из %x' % (a, s.r[15]))
    def nz(s, v): s.n, s.z = v >> 31 & 1, int(v == 0); return v
    def add(s, a, b, c=0):
        t = a + b + c; v = t & M32; s.c = t >> 32; s.v = (~(a ^ b) & (a ^ v)) >> 31 & 1; return s.nz(v)
    def cond(s, c): return [s.z, 1 - s.z, s.c, 1 - s.c, s.n, 1 - s.n, s.v, 1 - s.v, s.c and not s.z, not s.c or s.z, s.n == s.v, s.n != s.v, not s.z and s.n == s.v, s.z or s.n != s.v][c]
    def call(s, a, *args, limit=400000):
        s.r[:len(args)] = args; s.r[13] = 0x20002d00; s.r[14] = 0xdead0001; s.r[15] = a; k = 0
        while s.r[15] != 0xdead0000:
            s.step(); k += 1
            if k > limit: raise Halt('зависло около %x' % s.r[15])
        s.steps += k; return s.r[0]
    def step(s):
        r, a = s.r, s.r[15]
        if a in s.hooks: s.hooks[a](s); r[15] = r[14] & ~1; return
        h = int.from_bytes(s.rom[a:a + 2], 'little'); pc = a + 4; nx = a + 2; t = h >> 11; d, m, k = h & 7, h >> 3 & 7, h >> 6 & 7; i5 = h >> 6 & 31; e, i8 = h >> 8 & 7, h & 255
        if t == 0:
            v = r[m]
            if i5: s.c = v >> (32 - i5) & 1
            r[d] = s.nz(v << i5 & M32)
        elif t == 1: i = i5 or 32; s.c = r[m] >> (i - 1) & 1; r[d] = s.nz(r[m] >> i)
        elif t == 2: i = i5 or 32; v = r[m] - (1 << 32) if r[m] >> 31 else r[m]; s.c = v >> (i - 1) & 1; r[d] = s.nz((v >> i) & M32)
        elif t == 3:
            b = k if h >> 10 & 1 else r[k]; r[d] = s.add(r[m], ~b & M32, 1) if h >> 9 & 1 else s.add(r[m], b)
        elif t == 4: r[e] = s.nz(i8)
        elif t == 5: s.add(r[e], ~i8 & M32, 1)
        elif t == 6: r[e] = s.add(r[e], i8)
        elif t == 7: r[e] = s.add(r[e], ~i8 & M32, 1)
        elif h >> 10 == 0x10:
            o, x, y = h >> 6 & 15, r[d], r[m]
            if o == 0: r[d] = s.nz(x & y)
            elif o == 1: r[d] = s.nz(x ^ y)
            elif o == 2:
                y &= 255
                if y: s.c = x >> (32 - y) & 1 if y <= 32 else 0
                r[d] = s.nz(x << y & M32 if y < 32 else 0)
            elif o == 3:
                y &= 255
                if y: s.c = x >> (y - 1) & 1 if y <= 32 else 0
                r[d] = s.nz(x >> y if y < 32 else 0)
            elif o == 4:
                y &= 255; q = x - (1 << 32) if x >> 31 else x
                if y: s.c = q >> min(y - 1, 31) & 1
                r[d] = s.nz(q >> min(y, 32) & M32)
            elif o == 5: r[d] = s.add(x, y, s.c)
            elif o == 6: r[d] = s.add(x, ~y & M32, s.c)
            elif o == 7:
                y &= 255
                if y: y &= 31; x = (x >> y | x << 32 - y) & M32; s.c = x >> 31
                r[d] = s.nz(x)
            elif o == 8: s.nz(x & y)
            elif o == 9: r[d] = s.add(0, ~y & M32, 1)
            elif o == 10: s.add(x, ~y & M32, 1)
            elif o == 11: s.add(x, y)
            elif o == 12: r[d] = s.nz(x | y)
            elif o == 13: r[d] = s.nz(x * y & M32)
            elif o == 14: r[d] = s.nz(x & ~y & M32)
            else: r[d] = s.nz(~y & M32)
        elif h >> 10 == 0x11:
            o = h >> 8 & 3; q = h & 7 | h >> 4 & 8; j = h >> 3 & 15; y = pc if j == 15 else r[j]; x = pc if q == 15 else r[q]
            if o == 3:
                if h & 128: r[14] = nx | 1
                nx = y & ~1
            elif o == 1: s.add(x, ~y & M32, 1)
            else:
                v = (x + y if o == 0 else y) & M32
                if q == 15: nx = v & ~1
                else: r[q] = v
        elif t == 9: r[e] = s.rd((pc & ~3) + i8 * 4, 4)
        elif h >> 12 == 5:
            o = h >> 9 & 7; q = r[m] + r[k] & M32
            if o == 0: s.wr(q, r[d], 4)
            elif o == 1: s.wr(q, r[d], 2)
            elif o == 2: s.wr(q, r[d], 1)
            elif o == 3: v = s.rd(q, 1); r[d] = v | 0xffffff00 if v >> 7 else v
            elif o == 7: v = s.rd(q, 2); r[d] = v | 0xffff0000 if v >> 15 else v
            else: r[d] = s.rd(q, {4: 4, 5: 2, 6: 1}[o])
        elif h >> 13 == 3 or h >> 12 == 8:
            n = 2 if h >> 12 == 8 else 1 if h >> 12 & 1 else 4; q = r[m] + i5 * n
            if h >> 11 & 1: r[d] = s.rd(q, n)
            else: s.wr(q, r[d], n)
        elif h >> 12 == 9:
            if h >> 11 & 1: r[e] = s.rd(r[13] + i8 * 4, 4)
            else: s.wr(r[13] + i8 * 4, r[e], 4)
        elif h >> 12 == 10: r[e] = (r[13] if h >> 11 & 1 else pc & ~3) + i8 * 4
        elif h >> 8 == 0xb0: r[13] += (-1 if h & 128 else 1) * (h & 127) * 4
        elif h >> 9 == 0x5a:
            l = [i for i in range(8) if h >> i & 1] + ([14] if h >> 8 & 1 else []); r[13] -= 4 * len(l)
            for i, q in enumerate(l): s.wr(r[13] + 4 * i, r[q], 4)
        elif h >> 9 == 0x5e:
            for q in [i for i in range(8) if h >> i & 1]: r[q] = s.rd(r[13], 4); r[13] += 4
            if h >> 8 & 1: nx = s.rd(r[13], 4) & ~1; r[13] += 4
        elif h >> 8 == 0xb2: v = r[m]; o = k & 3; r[d] = [(v & 0xffff) - (v >> 15 & 1) * 65536 & M32, (v & 255) - (v >> 7 & 1) * 256 & M32, v & 0xffff, v & 255][o]
        elif h >> 8 == 0xba: b = r[m].to_bytes(4, 'little'); r[d] = int.from_bytes(b, 'big') if k & 3 == 0 else (b[1] | b[0] << 8 | b[3] << 16 | b[2] << 24)
        elif h == 0xbf00 or h >> 4 in (0xb66, 0xb67): pass
        elif h >> 12 == 12:
            q = r[e]
            for i in range(8):
                if i8 >> i & 1:
                    if h >> 11 & 1: r[i] = s.rd(q, 4)
                    else: s.wr(q, r[i], 4)
                    q += 4
            if not (h >> 11 & 1 and i8 >> e & 1): r[e] = q
        elif h >> 12 == 13 and (h >> 8 & 15) < 14:
            if s.cond(h >> 8 & 15): nx = pc + 2 * (i8 - 256 if i8 > 127 else i8)
        elif t == 28: v = h & 0x7ff; nx = pc + 2 * (v - 2048 if v > 1023 else v)
        elif t == 30:
            q = int.from_bytes(s.rom[a + 2:a + 4], 'little'); nx = a + 4
            if q >> 14 == 3 and q >> 12 & 1:
                g = h >> 10 & 1; v = g << 24 | (1 ^ (q >> 13 & 1) ^ g) << 23 | (1 ^ (q >> 11 & 1) ^ g) << 22 | (h & 0x3ff) << 12 | (q & 0x7ff) << 1; r[14] = nx | 1; nx = pc + (v - (1 << 25) if v >> 24 else v)
            elif h != 0xf3bf: raise Halt('неизвестная команда %04x в %x' % (h, a))
        else: raise Halt('неизвестная команда %04x в %x' % (h, a))
        r[15] = nx
