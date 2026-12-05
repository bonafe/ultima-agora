// <chat-view>: a conversation: messages in safe Markdown, mentions, editing and sending.
//   property source: { messages, me: { id, name }, canWrite, available(), hasMore, loadOlder(), send(text), edit(id, text),
//                      remove(id), retry(clientId), discard(clientId), mentionsMe(message), lastRead, markRead(),
//                      ready (promise), onChange(fn) -> stop }
//   properties colorOf(id) and texts
import { LocalizedComponent } from '../base/component.js';
import { h } from '../base/dom.js';
import { colorFor } from '../base/color.js';
import { renderMarkdown } from '../markdown-view/markdown.js';

export class ChatView extends LocalizedComponent {
    #source = null;
    #editing = null;                        // message id being edited (view state)
    #stop = null;
    #divider = null;                        // seq of the last message read when the view opened: where the new ones start
    #sticky = true;                         // follow new messages while the reader is at the bottom
    colorOf = colorFor;

    constructor() {
        super({ templateUrl: './chat-view.html', shadowDom: true }, import.meta.url);
        this.upgradeProperties('source', 'texts');
    }

    get source() { return this.#source; }
    set source(source) {
        this.#source = source ?? null;
        this.#divider = source?.lastRead ?? null;
        this.#listen();
        source?.ready?.then(() => { if (this.#source !== source) return; this.#divider = source.lastRead; this.update(); this.#markRead(); });
        this.update();
    }

    #listen() {
        this.#stop?.();
        this.#stop = this.isConnected ? this.#source?.onChange(() => this.update()) ?? null : null;
    }

    connectedCallback() { super.connectedCallback(); this.#listen(); this.update(); }
    disconnectedCallback() { super.disconnectedCallback(); this.#stop?.(); this.#stop = null; }

    onLoad() {
        super.onLoad();
        const text = this.$('#text');
        this.$('#composer').addEventListener('submit', event => { event.preventDefault(); this.#submit(); });
        text.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); this.#submit(); } });
        const log = this.$('#log');
        log.addEventListener('scroll', () => { this.#sticky = log.scrollHeight - log.scrollTop - log.clientHeight < 40; });
        this.addEventListener('focusin', () => this.#markRead());
        log.addEventListener('pointerdown', () => this.#markRead());
    }

    #labels() {
        this.$('label').textContent = this.t('write');
        this.$('#text').placeholder = this.t('writeHint');
        this.$('#send').textContent = this.t('send');
        this.$('#log').setAttribute('aria-label', this.t('log'));
    }

    #time(iso) { return new Date(iso).toLocaleTimeString(this.locale, { hour: '2-digit', minute: '2-digit' }); }

    //Read only counts when the chat is actually in front of the person
    get #visible() { return this.isConnected && this.getClientRects().length > 0 && document.visibilityState === 'visible'; }
    #markRead() { if (this.#visible) this.#source?.markRead(); }

    #notice(message) {
        const box = this.rootNode.querySelector('#notice');
        box.textContent = message ?? '';
        box.toggleAttribute('hidden', !message);
    }

    #submit() {
        const chat = this.#source;
        const text = this.rootNode.querySelector('#text');
        const body = text.value.trim();
        if (!body) return;
        try { chat.send(body); text.value = ''; this.#sticky = true; this.#notice(null); }
        catch (error) { this.#notice(error.message); }
    }

    #body(message) {
        let html = renderMarkdown(message.body);                              // escaped first: no input becomes markup 
        const me = this.#source.me.name.toLowerCase();
        for (const token of new Set([me.replace(/\s+/g, ''), me.split(/\s+/)[0]])) {
            const safe = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            html = html.replace(new RegExp(`(^|[\\s>(])(@${safe})(?![\\p{L}\\p{N}_.-])`, 'giu'), '$1<mark>$2</mark>');
        }
        const element = h('div', { class: 'body' });
        element.innerHTML = html;
        return element;
    }

    render() {
        const chat = this.#source;
        const root = this.rootNode;
        this.#labels();
        if (!chat) { this.#notice(this.t('unavailable')); root.querySelector('#composer').hidden = true; return; }
        const log = root.querySelector('#log');
        const composer = root.querySelector('#composer');

        if (!chat.available()) { this.#notice(this.t('offline')); composer.hidden = true; }
        else if (!chat.canWrite) { this.#notice(this.t('readOnly')); composer.hidden = true; }
        else { composer.hidden = false; this.#notice(null); }

        const messages = chat.messages;
        const nodes = [];
        if (chat.hasMore) nodes.push(h('button', { class: 'older', type: 'button', onClick: () => chat.loadOlder() }, this.t('older')));
        if (!messages.length) nodes.push(h('p', { class: 'empty' }, this.t('empty')));
        let dividerShown = false;
        for (const message of messages) {
            if (!dividerShown && this.#divider !== null && message.seq > this.#divider && message.author.id !== chat.me.id && !message.pending) {
                nodes.push(h('div', { class: 'divider', role: 'separator' }, this.t('fresh')));
                dividerShown = true;
            }
            nodes.push(this.#messageNode(message));
        }
        const keepBottom = this.#sticky;
        log.replaceChildren(...nodes);
        if (keepBottom) log.scrollTop = log.scrollHeight;
    }

    #messageNode(message) {
        const chat = this.#source;
        const mine = message.author.id === chat.me.id;
        const state = message.pending === 'failed' ? h('span', { class: 'state failed' }, message.error ?? this.t('failed'))
            : message.pending ? h('span', { class: 'state' }, this.t(message.pending === 'sending' ? 'sending' : 'pending')) : null;
        const classes = ['message', mine ? 'mine' : '', message.pending ? 'pending' : '', !mine && chat.mentionsMe(message) ? 'mentions-me' : ''].filter(Boolean).join(' ');

        let content;
        if (message.deletedAt) content = h('p', { class: 'body deleted' }, this.t('removed'));
        else if (this.#editing === message.id) content = this.#editor(message);
        else content = this.#body(message);

        const canAct = !message.pending && !message.deletedAt && this.#editing !== message.id && chat.canWrite;
        const actions = canAct ? h('span', { class: 'actions' },
            mine ? h('button', { type: 'button', onClick: () => { this.#editing = message.id; this.update(); } }, this.t('edit')) : null,
            mine ? h('button', { type: 'button', onClick: () => this.#run(() => chat.remove(message.id)) }, this.t('remove')) : null) : null;

        return h('article', { class: classes, 'data-id': message.id, 'aria-label': `${message.author.name}, ${this.#time(message.createdAt)}` },
            h('header', {},
                h('span', { class: 'author', style: `color:${this.colorOf(message.author.id)}` }, mine ? this.t('you') : message.author.name),
                h('time', { datetime: message.createdAt }, this.#time(message.createdAt)),
                message.editedAt && !message.deletedAt ? h('span', { class: 'state' }, this.t('edited')) : null,
                state, actions),
            content,
            message.pending === 'failed' ? h('div', { class: 'failed-actions' },
                h('button', { type: 'button', onClick: () => chat.retry(message.clientId) }, this.t('retry')),
                h('button', { type: 'button', onClick: () => chat.discard(message.clientId) }, this.t('discard'))) : null);
    }

    #editor(message) {
        const field = h('textarea', { rows: 2, '.value': message.body, 'aria-label': this.t('editMessage') });
        const save = () => { const body = field.value.trim(); if (body && body !== message.body) this.#run(() => this.#source.edit(message.id, body)); this.#editing = null; this.update(); };
        field.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); save(); }
            if (event.key === 'Escape') { this.#editing = null; this.update(); }
        });
        queueMicrotask(() => field.focus());
        return h('div', { class: 'edit' }, field, h('div', { class: 'row' },
            h('button', { type: 'button', onClick: save }, this.t('save')),
            h('button', { type: 'button', onClick: () => { this.#editing = null; this.update(); } }, this.t('cancel'))));
    }

    #run(action) { try { action(); this.#notice(null); } catch (error) { this.#notice(error.message); } }
}

customElements.define('chat-view', ChatView);
