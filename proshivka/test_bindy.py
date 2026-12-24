# запись биндов на модели: куда пишет прошивка и что именно. python -X utf8 test_bindy.py
import runpy, os, sys
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); T = runpy.run_path(os.path.join(H, 'test.py'))
t = bytearray(576); t[220:224] = bytes([2, 0, 0x2A, 0]); t[472:476] = bytes([2, 0, 0x46, 0]); t[-2:] = b'\xaa\x55'
for fin in (0, 1):
    c = T['board'](T['NEW']); mem = {}; calls = []
    def prog(s): # запись слов во внутреннюю память: разбираем по регистрам
        calls.append((hex(s.r[15]), [hex(x) for x in s.r[:4]])); s.r[0] = 0
    for a in (0x12AEC, 0x12B6E, 0x12BFE, 0x1EDA, 0x1F7A): c.hooks[a] = prog
    print('18:', T['cmd'](c, 0x18)[:4].hex(), '11:', T['cmd'](c, 0x11, 0, 9)[:4].hex())
    for i in range(9): T['usb'](c, t[i * 64:i * 64 + 64])
    T['get'](c); print('02:', T['cmd'](c, 2)[:4].hex()); T['loop'](c, 5)
    if fin: print('F0:', T['cmd'](c, 0xF0)[:4].hex()); T['loop'](c, 5)
    for k in calls: print('  ', k)
    print('  счётчик', c.mcu, 'экран', c.spi, 'страница', c.ram[0x1F9])
