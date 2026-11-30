import { AgoraComponent } from '../../core/components/agora_component.js';
import { h } from '../../ui/dom.js';
import { DESTINATIONS } from '../../transcription/transcriber.js';

const STATE_TEXT = {
    off: 'Desligado. A escuta só liga quando você pede.',
    loading: 'Carregando o reconhecimento de voz…',
    waiting: 'Ligado, esperando o microfone…',
    listening: 'Escutando…',
    speaking: 'Ouvindo você falar…',
    transcribing: 'Transcrevendo o que você disse…',
    error: 'Não foi possível escutar.',
};
const timeOf = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

//Live view of what Whisper hears from the person's own microphone, with the destination of each piece of text (what left the device
//and where to). Only the person's own speech is here, never anyone else's. Needs `this.transcriber`.
export default class UltimaWhisper extends AgoraComponent {
    #stop = null;
    #sticky = true;
    #started = false;                       // this window turned the listening on

    constructor() { super({ templateUrl: './ultima-whisper.html', shadowDom: true }, import.meta.url); }

    onLoad() {
        super.onLoad();
        const transcriber = this.transcriber;
        const root = this.rootNode;
        if (!transcriber) { this.#unavailable('A escuta não está disponível neste workspace.'); return; }
        const log = root.querySelector('#log');
        log.addEventListener('scroll', () => { this.#sticky = log.scrollHeight - log.scrollTop - log.clientHeight < 40; });
        root.querySelector('#toggle').addEventListener('click', () => {
            this.#started = !transcriber.enabled;
            if (transcriber.enabled) transcriber.disable(); else transcriber.enable();
        });
        root.querySelector('#send').addEventListener('change', event => transcriber.setSendToLog(event.target.checked));
        this.#stop = transcriber.onChange(() => this.#paint());
        this.#paint();
    }

    //Closing the window closes the microphone it opened (the call's microphone belongs to the call)
    onDispose() {
        this.#stop?.();
        if (this.#started && !this.transcriber?.callMicOn) this.transcriber?.disable();
    }

    #unavailable(message) {
        const notice = this.rootNode.querySelector('#notice');
        notice.textContent = message;
        notice.hidden = false;
        for (const id of ['#status', '#bar']) this.rootNode.querySelector(id).hidden = true;
    }

    #paint() {
        const transcriber = this.transcriber;
        if (!transcriber || !this.loaded) return;
        const root = this.rootNode;
        this.setAttribute('data-listening', transcriber.state);
        root.querySelector('#state').textContent = STATE_TEXT[transcriber.state] ?? transcriber.state;

        const problem = transcriber.error ?? (transcriber.supported ? null : transcriber.unsupportedReason);
        const notice = root.querySelector('#notice');
        notice.textContent = problem ?? '';
        notice.hidden = !problem;

        const toggle = root.querySelector('#toggle');
        toggle.textContent = transcriber.enabled ? 'Desligar' : transcriber.inCall ? 'Ligar escuta' : 'Ligar microfone';
        toggle.setAttribute('aria-pressed', String(transcriber.enabled));
        toggle.disabled = !transcriber.supported || (transcriber.inCall && !transcriber.canWrite);
        const send = root.querySelector('#send');
        send.checked = transcriber.sendToLog;
        send.disabled = !transcriber.canWrite;
        root.querySelector('#where').textContent = !transcriber.inCall ? 'Fora de chamada: o texto fica só neste aparelho.'
            : !transcriber.callMicOn ? 'Microfone da chamada desligado: ninguém te ouve, e o texto fica só neste aparelho.'
            : transcriber.sendToLog && transcriber.canWrite ? 'Microfone da chamada ligado: o que você disser é enviado.'
            : 'Em chamada, sem enviar: o texto fica só neste aparelho.';

        const log = root.querySelector('#log');
        const keepBottom = this.#sticky;
        const entries = transcriber.entries;
        log.replaceChildren(...(entries.length ? entries.map(entry => this.#entry(entry))
            : [h('p', { class: 'empty' }, transcriber.enabled ? 'Fale: o que eu entender aparece aqui quando você fizer uma pausa.' : 'Ligue o microfone e fale.')]));
        if (keepBottom) log.scrollTop = log.scrollHeight;
    }

    #entry(entry) {
        const out = entry.destinations.length > 0;
        const tag = out ? entry.destinations.map(d => `→ ${DESTINATIONS[d] ?? d}`).join(', ') : 'Só aqui (não enviado)';
        return h('article', { class: `entry${out ? ' out' : ''}`, 'data-id': entry.id },
            h('header', {}, h('span', { class: 'tag' }, tag), h('time', {}, timeOf(entry.startedAt))),
            h('p', {}, entry.text));
    }

    describeContext() { return { state: this.transcriber?.state ?? 'unavailable', heard: this.transcriber?.entries.length ?? 0 }; }
}
