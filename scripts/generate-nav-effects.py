# Navigasyon ses efektlerini sentezler (assets/navigation/effects). Çalıştır: python scripts/generate-nav-effects.py (wav üretir;
# start/reroute/arrival için: ffmpeg -i x.wav -codec:a libmp3lame -b:a 96k -ac 1 x.mp3). Gerekli: numpy.
import numpy as np, wave
SR = 44100
def note(freq, dur, kind='marimba', amp=1.0):
    t = np.arange(int(SR * dur)) / SR
    if kind == 'marimba':
        parts = [(1, 1.0, 5.5), (3.93, 0.32, 14), (9.2, 0.07, 30)]
    elif kind == 'glass':
        parts = [(1, 1.0, 3.2), (2.76, 0.28, 6.5), (5.4, 0.1, 11), (2.0, 0.12, 4.5)]
    else:  # tick
        parts = [(1, 1.0, 28), (2.6, 0.35, 45)]
    y = sum(a * np.sin(2 * np.pi * freq * m * t) * np.exp(-d * t) for m, a, d in parts)
    att = np.minimum(1, t / 0.006)
    return amp * y * att
def place(track, sig, at):
    i = int(at * SR); track[i:i + len(sig)] += sig[: len(track) - i]
def room(y):
    # kısa, yumuşak oda yansıması (birkaç gecikme)
    out = y.copy()
    for ms, g in [(23, 0.18), (37, 0.13), (53, 0.09), (71, 0.06)]:
        d = int(SR * ms / 1000); out[d:] += g * y[:-d]
    return out
def write(name, y, peak_db=-4.0):
    y = room(y)
    fade = int(SR * 0.03); y[-fade:] *= np.linspace(1, 0, fade)
    y = y / np.max(np.abs(y)) * 10 ** (peak_db / 20)
    with wave.open(name, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((y * 32767).astype('<i2').tobytes())
hz = lambda n: 440 * 2 ** ((n - 69) / 12)  # MIDI
def make(total, notes, kind, peak=-4.0, name=''):
    tr = np.zeros(int(SR * total))
    for at, midi, dur, amp in notes: place(tr, note(hz(midi), dur, kind, amp), at)
    write(name, tr, peak)
# Başlangıç: yükselen iki nota (E5 → B5), marimba
make(0.75, [(0, 76, 0.7, 0.9), (0.11, 83, 0.62, 1.0)], 'marimba', -4, 'start.wav')
# Yeniden rota: nötr iki nota (G5, D5), yumuşak
make(0.6, [(0, 79, 0.55, 0.85), (0.1, 74, 0.5, 0.9)], 'marimba', -6, 'reroute.wav')
# Varış: majör arpej (C5 E5 G5 C6), cam
make(1.6, [(0, 72, 1.4, 0.8), (0.12, 76, 1.3, 0.8), (0.24, 79, 1.25, 0.85), (0.38, 84, 1.2, 0.75)], 'glass', -4, 'arrival.wav')
# Hız aşımı: iki hızlı tekrar (A5 A5), cam — dikkat çeker ama sert değil
make(0.6, [(0, 81, 0.4, 1.0), (0.16, 81, 0.42, 1.0)], 'glass', -3, 'speed-chime.wav')
# GPS geri geldi: yumuşak yükselen (D5 → A5)
make(0.7, [(0, 74, 0.6, 0.85), (0.09, 81, 0.58, 0.9)], 'glass', -7, 'gps-back.wav')
# Trafik ışığı: tek hafif tık (C6)
make(0.25, [(0, 84, 0.22, 1.0)], 'tick', -8, 'signal-tick.wav')
