//Adapter: the shared <transcript-view> as a workspace component, fed by `this.transcript` (a TranscriptClient).
import { AgoraComponent } from '../../core/components/agora_component.js';
import '../../vendor/ultima-componentes/transcript-view/transcript-view.js';
import { colorFor } from '../../collaboration/presence/presence.js';

const TEXTS = {
    unavailable: 'A transcrição não está disponível neste workspace.',
    offline: 'Transcrição indisponível: este workspace não está ligado a um servidor de colaboração.',
    empty: 'Ninguém foi transcrito ainda. Na chamada, cada pessoa liga “Transcrever minha fala”.',
};

export default class UltimaTranscript extends AgoraComponent {
    constructor() {
        super({ templateUrl: './ultima-transcript.html', shadowDom: true }, import.meta.url);
    }

    get view() {
        const view = this.rootNode.querySelector('transcript-view');
        customElements.upgrade(view);
        return view;
    }

    onLoad() {
        super.onLoad();
        const view = this.view;
        view.texts = TEXTS;
        view.colorOf = colorFor;
        view.source = this.transcript ?? null;
    }

    onDispose() { if (this.loaded) this.view.source = null; }

    describeContext() { return { segments: this.transcript?.segments.length ?? 0 }; }
}
