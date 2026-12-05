// <transcript-view>: what was said, person by person, with search, copy and download.
//   property source: { segments: [{ id, author: { id, name }, body, createdAt, pending }], me: { id }, pending (count),
//                      hasMore, loadOlder(), available(), export() -> text, onChange(fn) -> stop }
//   properties colorOf(id) and texts
import { LocalizedComponent } from '../base/component.js';
import { h } from '../base/dom.js';
import { colorFor } from '../base/color.js';

export class TranscriptView extends LocalizedComponent {
    #source = null;
    #stop = null;
    #sticky = true;                         // follow new lines while the reader is at the bottom
    colorOf = colorFor;

    constructor() {
        super({ templateUrl: './transcript-view.html', shadowDom: true }, import.meta.url);
        this.upgradeProperties('source', 'texts');
    }

    get source() { return this.#source; }
    set source(source) { this.#source = source ?? null; this.#listen(); this.update(); }

    #listen() {
        this.#stop?.();
        this.#stop = this.isConnected ? this.#source?.onChange(() => this.update()) ?? null : null;
    }

    connectedCallback() { super.connectedCallback(); this.#listen(); this.update(); }
    disconnectedCallback() { super.disconnectedCallback(); this.#stop?.(); this.#stop = null; }

    onLoad() {
        super.onLoad();
        const log = this.$('#log');
        log.addEventListener('scroll', () => { this.#sticky = log.scrollHeight - log.scrollTop - log.clientHeight < 40; });
        this.$('#search').addEventListener('input', () => this.update());
        this.$('#copy').addEventListener('click', () => this.#copy());
        this.$('#download').addEventListener('click', () => this.#download());
    }

    #labels() {
        this.$('label').textContent = this.t('search');
        this.$('#search').placeholder = this.t('searchHint');
        this.$('#copy').textContent = this.t('copy');
        this.$('#download').textContent = this.t('download');
        this.$('#log').setAttribute('aria-label', this.t('log'));
    }

    #time(iso) { return new Date(iso).toLocaleTimeString(this.locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }

    async #copy() {
        const button = this.rootNode.querySelector('#copy');
        try { await navigator.clipboard.writeText(this.#source.export()); button.textContent = this.t('copied'); }
        catch { button.textContent = this.t('copyFailed'); }
        setTimeout(() => { button.textContent = this.t('copy'); }, 1500);
    }

    #download() {
        const url = URL.createObjectURL(new Blob([this.#source.export() + '\n'], { type: 'text/plain;charset=utf-8' }));
        const link = h('a', { href: url, download: this.t('fileName', { date: new Date().toISOString().slice(0, 10) }) });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    render() {
        const root = this.rootNode;
        const transcript = this.#source;
        this.#labels();
        if (!transcript) {
            const notice = root.querySelector('#notice');
            notice.textContent = this.t('unavailable');
            notice.hidden = false;
            root.querySelector('#bar').hidden = true;
            return;
        }
        root.querySelector('#bar').hidden = false;
        const log = root.querySelector('#log');
        const query = root.querySelector('#search').value.trim().toLowerCase();
        const segments = transcript.segments.filter(s => !query || s.body.toLowerCase().includes(query) || s.author.name.toLowerCase().includes(query));

        const notice = root.querySelector('#notice');
        const message = !transcript.available() ? this.t('offline')
            : transcript.pending ? this.t('waiting', { count: transcript.pending }) : null;
        notice.textContent = message ?? '';
        notice.hidden = !message;
        for (const id of ['#copy', '#download']) root.querySelector(id).disabled = !transcript.segments.length;

        const nodes = [];
        if (transcript.hasMore && !query) nodes.push(h('button', { class: 'older', type: 'button', onClick: () => transcript.loadOlder() }, this.t('older')));
        if (!segments.length) nodes.push(h('p', { class: 'empty' }, this.t(query ? 'notFound' : 'empty')));
        for (const segment of segments) {
            const mine = segment.author.id === transcript.me.id;
            nodes.push(h('article', { class: `segment${segment.pending ? ' pending' : ''}`, 'data-id': segment.id },
                h('header', {},
                    h('span', { class: 'author', style: `color:${this.colorOf(segment.author.id)}` }, mine ? this.t('you') : segment.author.name),
                    h('time', { datetime: segment.createdAt }, this.#time(segment.createdAt)),
                    segment.pending ? h('span', { class: 'state' }, this.t('pending')) : null),
                h('p', {}, ...this.#highlight(segment.body, query))));
        }
        const keepBottom = this.#sticky;
        log.replaceChildren(...nodes);
        if (keepBottom) log.scrollTop = log.scrollHeight;
    }

    //Text with the search hits in <mark>, built from text nodes (nothing a person said becomes markup)
    #highlight(text, query) {
        if (!query) return [text];
        const parts = [];
        const lower = text.toLowerCase();
        let from = 0;
        for (let at = lower.indexOf(query); at !== -1; at = lower.indexOf(query, from)) {
            parts.push(text.slice(from, at), h('mark', {}, text.slice(at, at + query.length)));
            from = at + query.length;
        }
        parts.push(text.slice(from));
        return parts;
    }
}

customElements.define('transcript-view', TranscriptView);
