// <markdown-view>: shows a Markdown text safely (everything is escaped first; see markdown.js).
//   properties: source (the Markdown), texts
import { LocalizedComponent } from '../base/component.js';
import { renderMarkdown } from './markdown.js';

export class MarkdownView extends LocalizedComponent {
    #source = '';

    constructor() {
        super({ templateUrl: './markdown-view.html', shadowDom: true }, import.meta.url);
        this.upgradeProperties('source', 'texts');
    }

    get source() { return this.#source; }
    set source(source) { this.#source = String(source ?? ''); this.update(); }

    render() {
        this.$('#text').innerHTML = renderMarkdown(this.#source);
        const empty = this.$('#empty');
        empty.textContent = this.t('empty');
        empty.hidden = this.#source.trim() !== '';
    }
}

customElements.define('markdown-view', MarkdownView);
