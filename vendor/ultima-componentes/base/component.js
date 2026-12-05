// Base of the shared components: ReactiveComponent plus what every one of them owes (premises P3 and P5).
//   - texts from ./i18n/{pt-BR,en}.json next to the component; the language is the `lang` of the nearest
//     ancestor (crossing shadow roots); the host app may override any text with the `texts` property
//   - the host element is a size container, so `@container` rules answer to the box, not to the screen
// A subclass paints in render(), called once the template and the dictionary are there and again on every
// change of data, language or texts (call this.update() after changing data).
import { ReactiveComponent } from '../vendor/ultima/reactive_component.js';

export const DEFAULT_LOCALE = 'pt-BR';
const dictionaries = new Map();

export function localeFor(element) {
    let node = element;
    while (node) {
        const found = node.closest('[lang]');
        if (found) return /^en\b/i.test(found.lang) ? 'en' : DEFAULT_LOCALE;
        node = node.getRootNode().host;
    }
    return DEFAULT_LOCALE;
}

function load(url) {
    if (!dictionaries.has(url)) {
        dictionaries.set(url, fetch(url).then(response => (response.ok ? response.json() : {})).catch(() => { dictionaries.delete(url); return {}; }));
    }
    return dictionaries.get(url);
}

export const fill = (text, params = {}) => String(text).replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match);

export class LocalizedComponent extends ReactiveComponent {
    #metaUrl;
    #dictionary = {};
    #texts = {};
    #locale = DEFAULT_LOCALE;
    #run = 0;
    #ready;
    #resolveReady;
    #langObserver = new MutationObserver(() => { if (localeFor(this) !== this.#locale) this.#translate(); });

    constructor(config, metaUrl) {
        super(config, metaUrl);
        this.#metaUrl = metaUrl;
        this.#ready = new Promise(resolve => { this.#resolveReady = resolve; });
    }

    get texts() { return this.#texts; }
    set texts(value) { this.#texts = value ?? {}; this.update(); }

    get locale() { return this.#locale; }
    whenReady() { return this.#ready; }

    t(key, params) { return fill(this.#texts[key] ?? this.#dictionary[key] ?? key, params); }

    connectedCallback() {
        super.connectedCallback?.();
        this.#langObserver.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['lang'] });
        if (this.loaded) this.#translate();
    }

    disconnectedCallback() {
        super.disconnectedCallback?.();
        this.#langObserver.disconnect();
    }

    onLoad() {
        super.onLoad();
        const style = document.createElement('style');
        style.textContent = ':host { container-type: inline-size; }';
        this.rootNode.prepend(style);
        this.#translate();
    }

    async #translate() {
        const run = ++this.#run;
        const locale = localeFor(this);
        const dictionary = await load(new URL(`./i18n/${locale}.json`, this.#metaUrl).href);
        if (run !== this.#run) return;              // a newer language won
        this.#locale = locale;
        this.#dictionary = dictionary;
        this.#resolveReady();
        this.update();
    }

    update() {
        if (!this.loaded || !this.#run) return;
        this.render();
    }

    render() {}

    $(selector) { return this.rootNode.querySelector(selector); }

    send(name, detail) { return this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, cancelable: true, detail })); }

    // Defines properties set before the element was upgraded
    upgradeProperties(...names) {
        for (const name of names) {
            if (!Object.hasOwn(this, name)) continue;
            const value = this[name];
            delete this[name];
            this[name] = value;
        }
    }
}
