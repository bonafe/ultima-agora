import { AgoraComponent } from '../../core/components/agora_component.js';
import { h } from '../../ui/dom.js';
import { createTile, paintTile } from '../../vendor/ultima-componentes/video-tile/video-tile.js';
import { audioLevelsOf, paintVoice } from '../../vendor/ultima-componentes/audio-level/audio-levels.js';

const timeOf = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

//One person of the call as a window of its own. config.clientId says which CONNECTION (the call window); config.userId says
//which PERSON, and survives reconnections. With config.history it also lists what that person said in this call (R-LAY-20).
//It only reads the ConferenceRoom and the transcript, so it can be docked, floated or shown in another browser window.
export default class UltimaCallPerson extends AgoraComponent {
    #tile = null;
    #stops = [];
    #sticky = true;

    constructor() {
        super({ templateUrl: './ultima-call-person.html', shadowDom: true }, import.meta.url);
    }

    onLoad() {
        super.onLoad();
        const room = this.conference;
        this.#stops = [room?.on('change', () => this.#paint()), this.transcript?.onChange(() => this.#paint())].filter(Boolean);
        if (room) this.#stops.push(audioLevelsOf(room).watch(levels => { if (this.#tile) paintVoice(this.#tile.avatar, levels.get(this.#tile.element.dataset.user)); }));
        const said = this.rootNode.querySelector('#said');
        said.addEventListener('scroll', () => { this.#sticky = said.scrollHeight - said.scrollTop - said.clientHeight < 40; });
        this.#paint();
    }

    onConfig() { this.#paint(); }
    onDispose() { this.#stops.forEach(stop => stop()); }

    #person() {
        const people = this.conference?.participants ?? [];
        const connection = this.config.clientId && people.find(p => String(p.clientId) === this.config.clientId);
        if (connection || !this.config.userId) return connection || null;
        //the same person may be in twice (two devices): somebody else's connection before my own, with picture before without
        const rank = p => (p.self ? 2 : 0) + (p.cam ? 0 : 1);
        return people.filter(p => p.user.id === this.config.userId).sort((a, b) => rank(a) - rank(b))[0] ?? null;
    }

    #paint() {
        if (!this.loaded) return;
        const person = this.#person();
        const gone = this.rootNode.querySelector('#gone');
        gone.textContent = `${this.config.name || 'Esta pessoa'} não está na chamada.`;
        gone.toggleAttribute('hidden', !!person);
        const slot = this.rootNode.querySelector('#slot');
        slot.toggleAttribute('hidden', !person);
        this.#paintHistory();
        if (!person) return;
        this.#tile ??= createTile(person, { openable: !this.config.history });
        paintTile(this.#tile, person, this.config.history ? null : this.transcript);       // with the history below, no caption on top
        if (this.#tile.element.parentNode !== slot) slot.append(this.#tile.element);
    }

    #paintHistory() {
        const section = this.rootNode.querySelector('#history');
        section.toggleAttribute('hidden', !this.config.history);
        this.toggleAttribute('data-history', !!this.config.history);
        if (!this.config.history) return;
        const transcript = this.transcript;
        const session = transcript?.sessionId ?? null;
        const segments = session ? transcript.segments.filter(s => s.author.id === this.config.userId && (s.pending || s.sessionId === session)) : [];
        this.rootNode.querySelector('#said-title').textContent = `O que ${this.config.name || 'a pessoa'} disse nesta chamada`;
        const empty = !transcript ? 'A transcrição não está disponível.' : !session ? 'Entre na chamada para ver o que foi dito.' : 'Nada transcrito ainda. A pessoa precisa ligar a transcrição.';
        const said = this.rootNode.querySelector('#said');
        const bottom = this.#sticky;
        said.replaceChildren(...(segments.length
            ? segments.map(s => h('p', {}, h('time', { datetime: s.createdAt }, timeOf(s.createdAt)), ' ', s.body))
            : [h('p', { class: 'empty' }, empty)]));
        if (bottom) said.scrollTop = said.scrollHeight;
    }

    describeContext() { return { userId: this.config.userId, clientId: this.config.clientId }; }
}
