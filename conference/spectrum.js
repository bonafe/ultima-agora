//How much sound there is in each frequency band, for a tiny bar display. Adapted from ../musica
//(src/html/js/dominio/sinal/analisador_espectro.js, commit 1cdd4ed, same author): keep the two in step.
export const BARS = 5;
const FROM_HZ = 100, TO_HZ = 4000;       // from the low end of a voice to the brightness of consonants
const FLOOR_DB = -60, CEILING_DB = -12;

//Fast Fourier transform in place; the size must be a power of 2
function transform(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let size = 2; size <= n; size *= 2) {
        const step = -2 * Math.PI / size;
        for (let i = 0; i < n; i += size) {
            for (let k = 0; k < size / 2; k++) {
                const c = Math.cos(step * k), s = Math.sin(step * k), a = i + k, b = a + size / 2;
                const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
                re[b] = re[a] - tr; im[b] = im[a] - ti;
                re[a] += tr; im[a] += ti;
            }
        }
    }
}

//`count` values 0..1, low to high, in bands of equal width on a logarithmic scale
export function spectrumBars(samples, sampleRate, count = BARS) {
    const n = 2 ** Math.floor(Math.log2(samples.length));
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = samples[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));      // Hann window
    transform(re, im);
    const ratio = (TO_HZ / FROM_HZ) ** (1 / count);
    return Array.from({ length: count }, (_, band) => {
        const from = Math.max(1, Math.round(FROM_HZ * ratio ** band * n / sampleRate));
        const to = Math.min(n / 2, Math.max(from + 1, Math.round(FROM_HZ * ratio ** (band + 1) * n / sampleRate)));
        let peak = 0;
        for (let k = from; k < to; k++) peak = Math.max(peak, Math.hypot(re[k], im[k]));
        const db = 20 * Math.log10(peak * 4 / n || 1e-9);          // 4/n: a sine of amplitude 1 gives 0 dB
        return Math.max(0, Math.min(1, (db - FLOOR_DB) / (CEILING_DB - FLOOR_DB)));
    });
}
