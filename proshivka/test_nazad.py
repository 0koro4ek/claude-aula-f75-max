import os, sys, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from model import Cpu, Halt
H = os.path.dirname(os.path.abspath(__file__)); S, N = [open(os.path.join(H, f), 'rb').read() for f in ('../zavodskaya/f75max-v1.10.bin', 'claude-v1.bin')]
d = [i for i in range(len(S)) if S[i] != N[i]]; assert all(0x3C20 <= i < 0x3C24 or 0x101B0 <= i < 0x101B4 or 0x19810 <= i < 0x19924 for i in d), 'лишние байты'
for img in (S, N):
    for face, want in ((0, 1), (3, 1), (1, 0)):
        c = Cpu(img); c.ram[0x12F4:0x12FC] = bytes([0x21, 9, 0, 3, face, 0, 64, 0]); c.call(0x1B76); assert (c.ram[0x1308 + 0x12] == 1) == bool(want), face
    c = Cpu(img); c.ram[0x1308 + 0x12] = 2; c.ram[0x131C:0x1324] = bytes.fromhex('aa42895aff7162cc'); hit = []
    for a in (0x125C, 0x8D42, 0x8D60, 0x60C6, 0x3ADA, 0x3BD0): c.hooks[a] = lambda s: None
    c.r[13] = 0x20002D00; c.r[6] = 0x4005C000; c.r[15] = 0x18B4
    for _ in range(3000):
        if c.r[15] == 0x152: hit.append(c.r[0]); break
        c.step()
    assert hit == [0x1FFF0301], hit
print('изменены только три места, байт:', len(d), '| вход в загрузчик по проводу цел в обеих, через разъём 3 тоже')
