import { spectrumBars } from '../spectrum-bars/spectrum.js';

//How loud each person of the call is, right now, measured on THIS device from the audio it already has (my microphone and
//what arrives from the others). Nothing is sent anywhere. One monitor per room, running only while someone watches and I am
//in the call. `room`: { joined, localAudioTrack, participants: [{ self, mic, stream, user: { id } }] }.
const TICK_MS = 90;
const FLOOR = 0.015;             // below this it is background noise
const FULL = 0.2;                // an RMS this high is "as loud as it gets"

//0..1 from raw samples, with a square root so that a normal voice already moves visibly
export function levelOf(samples) {
    let sum = 0;
    for (const v of samples) sum += v * v;
    const rms = Math.sqrt(sum / (samples.length || 1));
    return rms <= FLOOR ? 0 : Math.min(1, Math.sqrt((rms - FLOOR) / (FULL - FLOOR)));
}

export class AudioLevels {
    #room; #Context; #context = null; #timer = null;
    #nodes = new Map();              //track -> { source, analyser, samples }
    #watchers = new Set();

    constructor(room, AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext) {
        this.#room = room;
        this.#Context = AudioContextClass;
    }

    //fn(Map userId -> level, my frequency bars or null) on every tick, and once with an empty map when the call ends.
    //Returns the function that stops it.
    watch(fn) {
        this.#watchers.add(fn);
        this.#timer ??= setInterval(() => this.tick(), TICK_MS);
        return () => {
            this.#watchers.delete(fn);
            if (this.#watchers.size) return;
            clearInterval(this.#timer);
            this.#timer = null;
            this.#release();
        };
    }

    tick() {
        if (!this.#room.joined || !this.#Context) {
            if (this.#context) { this.#release(); this.#tell(new Map()); }
            return;
        }
        const levels = new Map(), alive = new Set();
        let mine = null;
        for (const person of this.#room.participants) {
            const track = !person.mic ? null : person.self ? this.#room.localAudioTrack : person.stream?.getAudioTracks?.()[0];
            if (track) alive.add(track);
            const level = track ? this.#measure(track) : 0;
            if (track && person.self) mine = this.#bars(track);
            levels.set(person.user.id, Math.max(level, levels.get(person.user.id) ?? 0));       // two tabs of one person: the louder
        }
        for (const [track, node] of this.#nodes) if (!alive.has(track)) { node.source.disconnect?.(); this.#nodes.delete(track); }
        this.#tell(levels, mine);
    }

    //Frequency bars of the samples just measured (only mine are shown)
    #bars(track) {
        const node = this.#nodes.get(track);
        return node ? spectrumBars(node.samples, this.#context.sampleRate ?? 48000) : null;
    }

    #measure(track) {
        try {
            this.#context ??= new this.#Context();
            this.#context.resume?.()?.catch(() => {});
            let node = this.#nodes.get(track);
            if (!node) {
                const analyser = this.#context.createAnalyser();
                analyser.fftSize = 512;
                const source = this.#context.createMediaStreamSource(new MediaStream([track]));
                source.connect(analyser);                                  // never to the speakers: the <video> plays it
                this.#nodes.set(track, node = { source, analyser, samples: new Float32Array(analyser.fftSize) });
            }
            node.analyser.getFloatTimeDomainData(node.samples);
            return levelOf(node.samples);
        } catch (error) { console.warn('[conference] audio level unavailable:', error.message); return 0; }
    }

    #tell(levels, mine = null) { for (const fn of [...this.#watchers]) { try { fn(levels, mine); } catch (e) { console.error('[audio-levels] watcher error:', e); } } }

    #release() {
        this.#nodes.clear();
        this.#context?.close?.()?.catch(() => {});
        this.#context = null;
    }
}

const monitors = new WeakMap();
export function audioLevelsOf(room) {
    if (!monitors.has(room)) monitors.set(room, new AudioLevels(room));
    return monitors.get(room);
}

//Marks a circle (or any element) with how loud its person is: --voice (0..1) and the class "voiced"
export function paintVoice(element, level = 0) {
    element.style.setProperty('--voice', level.toFixed(2));
    element.classList.toggle('voiced', level > 0);
}
