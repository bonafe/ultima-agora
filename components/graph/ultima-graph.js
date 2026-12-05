//Adapter: the shared <node-graph> as a workspace component (the "graph" input and the "selectedNode" output).
import { AgoraComponent } from '../../core/components/agora_component.js';
import '../../vendor/ultima-componentes/node-graph/node-graph.js';

export default class UltimaGraph extends AgoraComponent {
    #graph = null;

    constructor() {
        super({ templateUrl: './ultima-graph.html', shadowDom: true }, import.meta.url);
    }

    get #view() {
        const view = this.rootNode.querySelector('node-graph');
        customElements.upgrade(view);
        return view;
    }

    onLoad() {
        super.onLoad();
        const view = this.#view;
        view.texts = { empty: 'Conecte um grafo a este componente (inspetor → Conexões).' };
        view.addEventListener('node-select', event => this.emit('selectedNode', event.detail));
        view.setAttribute('layout', this.config.layout);
        view.graph = this.#graph;
    }

    onConfig() { if (this.loaded) this.#view.setAttribute('layout', this.config.layout); }
    onInput(port, value) {
        if (port !== 'graph') return;
        this.#graph = value ?? null;
        if (this.loaded) this.#view.graph = this.#graph;
    }

    describeContext() {
        return { nodes: this.#graph?.nodes.length ?? 0, edges: this.#graph?.edges.length ?? 0, selected: this.loaded ? this.#view.selected : null };
    }
}
