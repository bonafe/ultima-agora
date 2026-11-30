//The person's own switch for transcribing their speech (D-37). It ties together: the microphone, the engine (Whisper in the
//browser), the call (and the "being transcribed" flag everyone sees) and the transcript log (what is sent).
//
//  state: 'off' | 'loading' (model) | 'waiting' (microphone is off) | 'listening' | 'speaking' (a voice is heard now) | 'transcribing' | 'error'
//
//Rules: it never starts by itself (enable() is the person's choice).
//  Outside a call it opens the microphone itself, and the text stays on this device.
//  In a call with its microphone on, it listens to that one and the text goes to the call transcript.
//  In a call with its microphone off (nobody hears me), it goes on with its own microphone and the text stays on this device.
//  Leaving the call turns it off (the microphone is never reopened behind the person's back).
//Where a transcribed utterance went (the Whisper component marks each one). Phase 2: 'command' (the voice command model picked it up).
export const DESTINATIONS = { call: 'Enviado à chamada' };
const MAX_ENTRIES = 50;
const LANGUAGE_KEY = 'agora.transcription.language';
export const LANGUAGES = { pt: 'Português', en: 'English', es: 'Español', auto: 'Detectar' };

export class Transcriber {
    #engine; #client; #room; #storage;
    #enabled = false;
    #state = 'off';
    #progress = 0;
    #error = null;
    #language;
    #session = null;
    #track = null;
    #listeners = new Set();
    #utterances = new Set();
    #sendToLog = true;
    #entries = [];
    #version = 0;
    #nextEntry = 1;
    #stopRoom;
    #openMicrophone;
    #ownTrack = null;             // the microphone opened here, outside a call
    #opening = false;
    #refused = false;              // in a call, the browser refused our own microphone: do not ask again on every room event
    #wasInCall = false;

    //engine: WhisperProvider (or anything with supported/load/start).  client: TranscriptClient.  room: ConferenceRoom.
    constructor({ engine, client, room, storage = globalThis.localStorage, openMicrophone = async () => (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks()[0] }) {
        this.#openMicrophone = openMicrophone;
        this.#engine = engine; this.#client = client; this.#room = room; this.#storage = storage;
        let saved = null;
        try { saved = storage?.getItem(LANGUAGE_KEY); } catch { /* storage blocked: the default is fine */ }
        this.#language = saved in LANGUAGES ? saved : 'pt';
        this.#stopRoom = room.on('change', () => this.#follow());
    }

    get state() { return this.#state; }
    get enabled() { return this.#enabled; }
    get progress() { return this.#progress; }
    get error() { return this.#error; }
    get language() { return this.#language; }
    get supported() { return this.#engine.supported; }
    get unsupportedReason() { return this.#engine.unsupportedReason; }
    //The latest utterances of this person, oldest first: { id, text, startedAt, durationMs, language, destinations: ['call'?] }.
    //destinations says where the text went OUT of this device; [] = it stayed here.
    get entries() { return this.#entries; }
    get inCall() { return Boolean(this.#room.joined); }
    //The call's microphone is on: only then can what is heard be sent to the call
    get callMicOn() { return Boolean(this.#room.joined && this.#room.localAudioTrack); }
    get canWrite() { return this.#client.canWrite; }

    onChange(fn) { this.#listeners.add(fn); return () => this.#listeners.delete(fn); }

    //What the person just said, once per finished utterance and only their own speech: { text, startedAt, durationMs, language }.
    //This is how voice commands listen (they never see anyone else's words).
    onUtterance(fn) { this.#utterances.add(fn); return () => this.#utterances.delete(fn); }
    //false = the text is used locally (commands) and is NOT sent to the call transcript (R-TRANS-4)
    get sendToLog() { return this.#sendToLog; }
    setSendToLog(value) { this.#sendToLog = value !== false; this.#set({ version: this.#version + 1 }); }
    #set(patch) {
        const before = `${this.#state}|${this.#progress}|${this.#error}|${this.#enabled}|${this.#version}`;      // disable() changes #version too
        if ('state' in patch) this.#state = patch.state;
        if ('progress' in patch) this.#progress = patch.progress;
        if ('error' in patch) this.#error = patch.error;
        if ('enabled' in patch) this.#enabled = patch.enabled;
        if ('version' in patch) this.#version = patch.version;
        if (before !== `${this.#state}|${this.#progress}|${this.#error}|${this.#enabled}|${this.#version}`) for (const fn of [...this.#listeners]) { try { fn(); } catch (e) { console.error('[transcriber] listener error:', e); } }
    }

    setLanguage(code) {
        if (!(code in LANGUAGES) || code === this.#language) return;
        this.#language = code;
        try { this.#storage?.setItem(LANGUAGE_KEY, code); } catch { /* per-viewer convenience only */ }
        this.#restartSession();
        this.#set({});
    }

    //The person asks to be transcribed, in a call or not.
    async enable() {
        if (this.#enabled) return;
        if (this.#room.joined && !this.#client.canWrite) { this.#set({ error: 'Seu papel não permite transcrever na chamada.' }); return; }
        if (!this.#engine.supported) { this.#set({ error: this.#engine.unsupportedReason }); return; }
        this.#wasInCall = Boolean(this.#room.joined);
        this.#set({ enabled: true, error: null, state: 'loading', progress: 0 });
        if (this.#wasInCall) this.#room.setTranscribing(true);            // everyone in the call sees who is being transcribed
        try { await this.#engine.load(fraction => this.#set({ progress: fraction })); }
        catch (error) {
            this.#room.setTranscribing(false);
            this.#set({ enabled: false, state: 'error', error: error.message });
            return;
        }
        if (!this.#enabled) return;                                         // turned off while the model was loading
        this.#set({ state: 'waiting', progress: 1 });
        this.#follow();
    }

    disable() {
        if (!this.#enabled && this.#state === 'off') return;
        this.#enabled = false;                                              // first: stopping flushes a last segment, and room events re-enter
        this.#stopSession();
        this.#closeMicrophone();
        this.#wasInCall = false;
        this.#refused = false;
        this.#room.setTranscribing(false);
        this.#entries = [];                                                  // what was heard stays on this device only while it is on
        this.#set({ state: 'off', error: null, version: this.#version + 1 });
    }

    //Keeps the session in line with the call and the microphone
    #follow() {
        if (!this.#enabled) return;
        const inCall = Boolean(this.#room.joined);
        if (this.#wasInCall && !inCall) { this.disable(); return; }
        if (inCall && !this.#wasInCall) {                                   // joined a call while listening
            this.#wasInCall = true;
            this.#room.setTranscribing(true);
            this.#set({ version: this.#version + 1 });
        }
        if (this.#state === 'loading') return;
        const track = this.#currentTrack();
        if (!track) {
            this.#stopSession();
            this.#set({ state: 'waiting' });
            if (!this.#refused) this.#openOwnMicrophone();
            return;
        }
        if (track === this.#track && this.#session) return;
        this.#restartSession();
        if (this.callMicOn) { this.#refused = false; this.#closeMicrophone(); }
    }

    //The call's microphone while it is on; otherwise the one opened here
    #currentTrack() { return (this.callMicOn ? this.#room.localAudioTrack : this.#ownTrack) ?? null; }

    async #openOwnMicrophone() {
        if (this.#opening) return;
        this.#opening = true;
        let track = null;
        try { track = await this.#openMicrophone(); }
        catch (error) {
            console.warn('[transcriber] could not open the microphone:', error.message);
            if (this.#enabled && !this.callMicOn) {
                const message = 'Não foi possível abrir o microfone. Permita o acesso no navegador.';
                if (this.#room.joined) { this.#refused = true; this.#set({ error: message }); }        // the call microphone may still be used
                else { this.disable(); this.#set({ state: 'error', error: message }); }
            }
        }
        this.#opening = false;
        if (!track) return;
        if (!this.#enabled || this.callMicOn) { track.stop(); return; }     // no longer wanted
        this.#ownTrack = track;
        this.#follow();
    }

    #closeMicrophone() {
        this.#ownTrack?.stop();
        this.#ownTrack = null;
    }

    #restartSession() {
        this.#stopSession();
        if (!this.#enabled || this.#state === 'loading') return;
        const track = this.#currentTrack();
        if (!track) return;
        this.#track = track;
        const fromCall = this.callMicOn && track === this.#room.localAudioTrack;     // fixed per session: what the call did not hear is never sent to it
        this.#set({ state: 'listening', version: this.#version + 1 });
        try {
            this.#session = this.#engine.start(track, {
                language: this.#language,
                onSegment: ({ text, startedAt, durationMs }) => {
                    const utterance = { text, startedAt, durationMs, language: this.#language };
                    for (const fn of [...this.#utterances]) { try { fn(utterance); } catch (e) { console.error('[transcriber] utterance listener error:', e); } }
                    const toCall = fromCall && this.#sendToLog && this.#client.canWrite;
                    if (toCall) this.#client.send(text, { startedAt, language: this.#language, durationMs });
                    if (!this.#enabled) return;
                    this.#entries = [...this.#entries, { id: this.#nextEntry++, ...utterance, destinations: toCall ? ['call'] : [] }].slice(-MAX_ENTRIES);
                    this.#set({ version: this.#version + 1 });
                },
                onState: state => { if (this.#enabled && this.#session) this.#set({ state: state === 'behind' ? 'transcribing' : state, error: state === 'error' ? 'Não foi possível ouvir o microfone para transcrever.' : this.#error }); },
            });
        } catch (error) { this.#set({ state: 'error', error: error.message }); }
    }

    #stopSession() {
        this.#session?.stop();
        this.#session = null;
        this.#track = null;
    }

    destroy() { this.#stopRoom(); this.#enabled = false; this.#stopSession(); this.#closeMicrophone(); this.#listeners.clear(); this.#utterances.clear(); }
}
