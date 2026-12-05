// <node-graph>: nodes and edges drawn in SVG; a node can be chosen by pointer or keyboard.
//   properties: graph ({ nodes: [{ id, label }], edges: [{ from, to, label }] }), texts, selected (node id, read only)
//   attribute: layout ("force" | "circle")      event: node-select { id, label }
import { LocalizedComponent } from '../base/component.js';
import { layoutGraph } from './layout.js';

const NS = 'http://www.w3.org/2000/svg';
const RADIUS = 26;
const svg = (tag, attributes = {}, ...children) => {
    const element = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) {
        if (key.startsWith('on')) element.addEventListener(key.slice(2).toLowerCase(), value); else element.setAttribute(key, value);
    }
    element.append(...children);
    return element;
};

export class NodeGraph extends LocalizedComponent {
    static get observedAttributes() { return [...super.observedAttributes, 'layout']; }

    #graph = null;
    #selected = null;

    constructor() {
        super({ templateUrl: './node-graph.html', shadowDom: true }, import.meta.url);
        this.upgradeProperties('graph', 'texts');
    }

    get graph() { return this.#graph; }
    set graph(graph) { this.#graph = graph ?? null; this.#selected = null; this.update(); }
    get selected() { return this.#selected; }

    attributeChangedCallback(name, before, after) {
        super.attributeChangedCallback(name, before, after);
        if (name === 'layout') this.update();
    }

    render() {
        const canvas = this.$('#svg');
        const message = this.$('#empty');
        const empty = !this.#graph?.nodes?.length;
        message.textContent = this.t('empty');
        message.toggleAttribute('hidden', !empty);
        canvas.toggleAttribute('hidden', empty);            // SVG elements have no .hidden property: only the attribute works
        canvas.setAttribute('aria-label', this.t('label'));
        if (empty) return;

        const positions = layoutGraph(this.#graph, this.getAttribute('layout') ?? 'force');
        const edges = this.#graph.edges.filter(e => positions.has(e.from) && positions.has(e.to)).flatMap(edge => {
            const a = positions.get(edge.from), b = positions.get(edge.to);
            const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const x2 = b.x - ((b.x - a.x) / distance) * RADIUS, y2 = b.y - ((b.y - a.y) / distance) * RADIUS;
            return [
                svg('line', { class: 'edge', x1: a.x, y1: a.y, x2, y2 }),
                edge.label ? svg('text', { class: 'edge-label', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 4 }, edge.label) : null,
            ].filter(Boolean);
        });
        const focused = this.rootNode.activeElement?.dataset?.id;
        const nodes = this.#graph.nodes.map(node => {
            const { x, y } = positions.get(node.id);
            const label = node.label ?? node.id;
            const choose = () => { this.#selected = node.id; this.render(); this.send('node-select', { id: node.id, label }); };
            return svg('g', {
                class: 'node', 'data-id': node.id, transform: `translate(${x} ${y})`, tabindex: 0, role: 'button', 'aria-pressed': String(node.id === this.#selected),
                'aria-label': label, onClick: choose, onKeydown: event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } },
            }, svg('circle', { r: RADIUS }), svg('text', { y: 4 }, String(label).slice(0, 12)));
        });

        canvas.replaceChildren(
            svg('defs', {}, svg('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
                svg('path', { d: 'M0 0 L10 5 L0 10 z', fill: 'currentColor', opacity: '.5' }))),
            ...edges, ...nodes);
        if (focused) canvas.querySelector(`.node[data-id="${CSS.escape(focused)}"]`)?.focus();
    }
}

customElements.define('node-graph', NodeGraph);
