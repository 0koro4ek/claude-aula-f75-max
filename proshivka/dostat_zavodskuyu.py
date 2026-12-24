# Достаёт заводскую прошивку v1.10 из программы обновления для F75 Max. Саму программу не запускает.
#   python -I proshivka/dostat_zavodskuyu.py обновлятор.exe zavodskaya/f75max-v1.10.bin
import sys, struct, hashlib
STOCK = 'a7d458754f3cc3aed7c8956f854148e081bc63f524da230a8ea8d3b3b3a4b5e9'; sys.stdout.reconfigure(encoding='utf-8')
def image(d):
    u = struct.unpack_from
    if len(d) == 0x40000: return d
    pe = u('<I', d, 0x3c)[0]; assert d[:2] == b'MZ' and d[pe:pe + 4] == b'PE\0\0', 'это не программа Windows'
    n, opt, o = u('<H', d, pe + 6)[0], u('<H', d, pe + 20)[0], pe + 24; rva = u('<I', d, o + (96 if u('<H', d, o)[0] == 0x10b else 112) + 16)[0]
    secs = [u('<IIII', d, o + opt + 40 * i + 8) for i in range(n)]; off = lambda r: next(r - va + ra for vs, va, rs, ra in secs if va <= r < va + max(vs, rs)); base = off(rva)
    def walk(p, path):
        for i in range(sum(u('<HH', d, base + p + 12))):
            k, ptr = u('<II', d, base + p + 16 + 8 * i); k &= 0x7fffffff
            if ptr >> 31: yield from walk(ptr & 0x7fffffff, path + [k])
            else: r, s = u('<II', d, base + ptr); yield path + [k], off(r), s
    return next(d[a:a + s] for path, a, s in walk(0, []) if path[:2] == [10, 4000])
img = bytearray(image(open(sys.argv[1], 'rb').read())); ok = lambda: hashlib.sha256(img).hexdigest() == STOCK
if not ok() and len(img) == 0x40000: img[0x13CDD], img[0x13CE5] = 0xE6, 0xAF   # в обновляторе сообщества поменяны местами Fn и Ctrl: возвращаем заводские два байта
if not ok(): sys.exit('это не заводская v1.10, файл не записан')
open(sys.argv[2], 'wb').write(img); print('заводская v1.10 проверена и записана')
