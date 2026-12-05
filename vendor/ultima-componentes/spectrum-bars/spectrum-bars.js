// <spectrum-bars>: a few bars for the frequencies of a sound. It does not capture anything: the app feeds it.
//   properties: values (array of 0..1, low to high), texts      attribute: label (accessible name)
//   spectrum.js has spectrumBars(samples, sampleRate, count) to compute the values from raw samples.
import { LocalizedComponent } from '../base/component.js';

export class SpectrumBars extends LocalizedComponent {
    static get observedAttributes() { return [...super.observedAttributes, 'label']; }

    #values = [0, 0, 0, 0, 0];

    constructor() {
        super({ templateUrl: './spectrum-bars.html', shadowDom: true }, import.meta.url);
        this.upgradeProperties('values', 'texts');
    }

    get values() { return this.#values; }
    set values(values) { this.#values = Array.from(values ?? []); this.#paintBars(); }

    attributeChangedCallback(name, before, after) {
        super.attributeChangedCallback(name, before, after);
        if (name === 'label') this.update();
    }

    render() {
        const box = this.$('#bars');
        box.setAttribute('aria-label', this.getAttribute('label') ?? this.t('label'));
        this.#paintBars();
    }

    // Called many times a second: only heights change
    #paintBars() {
        const box = this.loaded && this.$('#bars');
        if (!box) return;
        while (box.children.length < this.#values.length) box.append(document.createElement('i'));
        while (box.children.length > this.#values.length) box.lastChild.remove();
        this.#values.forEach((value, i) => { box.children[i].style.height = `${Math.round(8 + Math.max(0, Math.min(1, value)) * 92)}%`; });
    }
}

customElements.define('spectrum-bars', SpectrumBars);
