//Adapter: the shared <chat-view> as a workspace component. Same component as a tab in the workspace or as the shell's
//drawer (R-CHAT-1): it only needs `this.chat`.
import { AgoraComponent } from '../../core/components/agora_component.js';
import '../../vendor/ultima-componentes/chat-view/chat-view.js';
import { colorFor } from '../../collaboration/presence/presence.js';

const TEXTS = {
    unavailable: 'O chat não está disponível neste workspace.',
    offline: 'Chat em tempo real indisponível: este workspace não está ligado a um servidor de colaboração.',
};

export default class UltimaChat extends AgoraComponent {
    constructor() {
        super({ templateUrl: './ultima-chat.html', shadowDom: true }, import.meta.url);
    }

    get view() {
        const view = this.rootNode.querySelector('chat-view');
        customElements.upgrade(view);
        return view;
    }

    onLoad() {
        super.onLoad();
        const view = this.view;
        view.texts = TEXTS;
        view.colorOf = colorFor;
        view.source = this.chat ?? null;
    }

    onRole() { if (this.loaded) this.view.update(); }
    onDispose() { if (this.loaded) this.view.source = null; }

    describeContext() { return { messages: this.chat?.messages.length ?? 0, unread: this.chat?.unread ?? 0 }; }
}
