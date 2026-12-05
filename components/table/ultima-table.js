//Adapter: the shared <data-table> as a workspace component. Config and ports here; the table itself,
//CSV parsing and sorting live in vendor/ (ultima-componentes).
import { AgoraComponent } from '../../core/components/agora_component.js';
import '../../vendor/ultima-componentes/data-table/data-table.js';
import { parseCsv } from '../../vendor/ultima-componentes/data-table/csv.js';

export default class UltimaTable extends AgoraComponent {
    #incoming;                      //Table arriving on the "rows" input; wins over the configured CSV while connected

    constructor() {
        super({ templateUrl: './ultima-table.html', shadowDom: true }, import.meta.url);
    }

    get #view() {
        const view = this.rootNode.querySelector('data-table');
        customElements.upgrade(view);
        return view;
    }

    onLoad() {
        super.onLoad();
        const view = this.#view;
        view.texts = { empty: 'Sem dados. Cole um CSV no inspetor ou conecte uma tabela à entrada.' };
        view.addEventListener('row-select', event => this.emit('selectedRow', event.detail.row));
        this.#refresh();
    }

    onConfig() { this.#refresh(); }
    onInput(port, value) { if (port === 'rows') { this.#incoming = value; this.#refresh(); } }

    get #table() { return this.#incoming ?? parseCsv(this.config.data); }

    #refresh() {
        if (!this.loaded) return;
        this.#view.table = this.#table;
        this.emit('table', this.#table);
        //Output values are runtime state, not stored in the document: derive "graph" whenever the data
        //changes, so a reopened workspace has it again without anyone running the action
        try { this.emit('graph', this.#buildGraph()); } catch { /* the data has no from/to columns: no graph to offer */ }
    }

    //Rows become edges between the values of the from/to columns. Throws a readable error when the
    //configured columns are not in the table.
    #buildGraph() {
        const { fromColumn, toColumn, labelColumn } = this.config;
        const table = this.#table;
        const keys = table.columns.map(c => c.key);
        for (const column of [fromColumn, toColumn]) {
            if (!keys.includes(column)) throw new Error(`A tabela não tem a coluna "${column}". Ajuste as colunas de origem/destino no inspetor.`);
        }
        const ids = new Set();
        const edges = [];
        for (const row of table.rows) {
            const from = String(row[fromColumn] ?? '').trim();
            const to = String(row[toColumn] ?? '').trim();
            if (!from || !to) continue;
            ids.add(from); ids.add(to);
            edges.push({ from, to, ...(row[labelColumn] ? { label: String(row[labelColumn]) } : {}) });
        }
        return { nodes: [...ids].map(id => ({ id, label: id })), edges };
    }

    //Action "showGraph"; its result is also what the "graph" output carries
    onAction(name) { return name === 'showGraph' ? this.#buildGraph() : undefined; }

    describeContext() { return { columns: this.#table.columns.map(c => c.key), rows: this.#table.rows.length }; }
}
