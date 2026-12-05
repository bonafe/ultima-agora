//"Only mine" components (R-LAY-17..19): a component that only SHOWS something, opened as a personal window of the view.
//It is not in the shared document; this person's device remembers which ones were open and where.
import { h } from '../dom.js';

export const PRIVATE_TYPES = ['ultima-call-person', 'ultima-whisper', 'ultima-transcript'];
const PREFIX = 'mine:';
const CSS = new URL('./private_windows.css', import.meta.url).href;

const idOf = (type, config) => `${PREFIX}${type}:${config.userId ?? ''}`;

export class PrivateWindows {
    #view; #park; #workspace; #registry; #storage; #key;
    #windows = new Map();            //id -> { type, config, label, dock, element, component }
    #compact; #closed = false;
    #onChange;

    //view: <agora-workspace>; park: hidden element where a hidden window waits; compact(): one window at a time right now
    constructor({ view, park, workspace, registry, storage = globalThis.localStorage, compact = () => false }) {
        this.#view = view; this.#park = park; this.#workspace = workspace; this.#registry = registry; this.#storage = storage; this.#compact = compact;
        this.#key = `agora.mine.${workspace.id}.${workspace.user?.id ?? ''}`;
        this.#onChange = event => {
            const entry = this.#windows.get(event.detail.id);
            if (!entry || this.#closed) return;
            if (!event.detail.shown) this.#forget(event.detail.id);
            else this.save();
        };
        view.addEventListener('personal-change', this.#onChange);
    }

    get ids() { return [...this.#windows.keys()]; }

    async restore() {
        let saved = [];
        try { saved = JSON.parse(this.#storage?.getItem(this.#key) ?? '[]'); } catch { /* unreadable: start clean */ }
        for (const item of Array.isArray(saved) ? saved : []) {
            if (!PRIVATE_TYPES.includes(item?.type)) continue;
            try { await this.open(item.type, item.config ?? {}, item.label, item.dock ?? null); }
            catch (error) { console.warn('[mine] could not restore a window:', error.message); }
        }
    }

    async open(type, config = {}, label = null, dock = null) {
        if (!PRIVATE_TYPES.includes(type)) throw new Error(`"${type}" cannot be a private window`);
        const id = idOf(type, config);
        const known = this.#windows.get(id);
        if (known) { known.config = config; known.component?.applyConfig?.({ ...config }); this.#show(id, known); return id; }
        const manifest = this.#registry.getManifest(type);
        if (!manifest) throw new Error(`"${type}" is not registered`);
        const entry = { type, config, label: label ?? manifest.title, dock, element: null, component: null };
        this.#windows.set(id, entry);                                       // before loading: a second click must not open another
        await this.#registry.load(type);
        if (this.#closed || this.#windows.get(id) !== entry) return id;

        const component = entry.component = document.createElement(manifest.tag);
        const workspace = this.#workspace;
        const offered = { conference: workspace.conference, transcript: workspace.transcript, transcriber: workspace.transcriber };
        const services = Object.fromEntries(Object.entries(offered).filter(([name, service]) => service && manifest.capabilities?.includes(name === 'conference' ? 'conference' : 'transcript')));
        component.attach({ instanceId: id, manifest, config: { ...config }, services });
        entry.element = h('div', { class: 'private-window', 'data-private': id },
            h('link', { rel: 'stylesheet', href: CSS }),
            h('div', { class: 'private-bar' }, h('span', {}, '👁 Só você vê'),
                workspace.canCompose ? h('button', { type: 'button', class: 'share', onClick: () => this.share(id) }, 'Mostrar para todos') : null),
            component);
        this.#show(id, entry);
        component.onRole?.(workspace.role);
        return id;
    }

    #show(id, entry) {
        if (!entry.element) return;
        const view = this.#view;
        if (!view.isPersonalShown(id)) view.showPersonal(id, { title: entry.label, element: entry.element, park: this.#park, hideLabel: 'Fechar' });
        if (entry.dock) view.dockPersonal(id, entry.dock);
        else if (this.#compact()) view.dockPersonal(id, { side: 'center' });     // one window at a time: it joins the bar
        if (this.#compact()) queueMicrotask(() => view.showWindow(id));
        this.save();
    }

    //From "only mine" to the shared document: everybody sees it from now on
    share(id) {
        const entry = this.#windows.get(id);
        if (!entry || !this.#workspace.canCompose) return null;
        const instance = this.#workspace.addInstance(entry.type, { config: entry.config, label: entry.label });
        this.close(id);
        return instance;
    }

    //From the shared document to "only mine": it leaves everybody else's screen (undoable by whoever can compose)
    async privatize(instanceId) {
        const record = this.#workspace.instance(instanceId);
        if (!record || !this.#workspace.canCompose || !PRIVATE_TYPES.includes(record.type)) return;
        const { type, config, label } = record;
        this.#workspace.removeInstance(instanceId);
        await this.open(type, { ...config }, label);
    }

    close(id) {
        if (this.#view.isPersonalShown(id)) this.#view.hidePersonal(id);     // announces it, and #forget runs
        else this.#forget(id);
    }

    #forget(id) {
        const entry = this.#windows.get(id);
        if (!entry) return;
        this.#windows.delete(id);
        entry.component?.dispose?.();
        entry.element?.remove();
        this.save();
    }

    save() {
        if (this.#closed) return;
        const list = [...this.#windows].map(([id, { type, config, label, dock }]) => ({ type, config, label, dock: this.#view.personalDock?.(id) ?? dock }));
        try { this.#storage?.setItem(this.#key, JSON.stringify(list)); } catch { /* per-viewer convenience only */ }
    }

    //Leaving the workspace: the windows go away but stay remembered
    destroy() {
        if (this.#closed) return;
        this.save();
        this.#closed = true;
        this.#view.removeEventListener('personal-change', this.#onChange);
        for (const [id, entry] of this.#windows) {
            if (this.#view.isPersonalShown(id)) this.#view.hidePersonal(id);
            entry.component?.dispose?.();
            entry.element?.remove();
        }
        this.#windows.clear();
    }
}
