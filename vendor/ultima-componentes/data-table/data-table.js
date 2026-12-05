// <data-table>: a table of data with sorting and row selection.
//   properties: table ({ columns: [{ key, title }], rows: [object] }; csv.js turns CSV into this), texts
//   event: row-select { row }
import { LocalizedComponent } from '../base/component.js';
import { h } from '../base/dom.js';

export class DataTable extends LocalizedComponent {
    #table = { columns: [], rows: [] };
    #sort = null;               // { key, direction }
    #selected = null;           // the row object

    constructor() {
        super({ templateUrl: './data-table.html', shadowDom: true }, import.meta.url);
        this.upgradeProperties('table', 'texts');
    }

    get table() { return this.#table; }
    set table(table) { this.#table = table ?? { columns: [], rows: [] }; this.#selected = null; this.update(); }

    #rows() {
        const rows = [...this.#table.rows];
        if (!this.#sort) return rows;
        const { key, direction } = this.#sort;
        const collator = new Intl.Collator(this.locale, { numeric: true });
        return rows.sort((a, b) => collator.compare(String(a[key] ?? ''), String(b[key] ?? '')) * (direction === 'ascending' ? 1 : -1));
    }

    render() {
        const { columns } = this.#table;
        const empty = this.$('#empty');
        empty.textContent = this.t('empty');
        empty.hidden = columns.length > 0;
        const activate = fn => event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fn(); } };
        const select = row => { this.#selected = row; this.render(); this.send('row-select', { row }); };
        const sort = key => {
            const direction = this.#sort?.key === key && this.#sort.direction === 'ascending' ? 'descending' : 'ascending';
            this.#sort = { key, direction };
            this.#selected = null;
            this.render();
            this.$(`th[data-key="${CSS.escape(key)}"]`)?.focus();
        };
        const focused = this.rootNode.activeElement?.closest?.('tbody tr')?.rowIndex;
        const table = this.$('#table');
        table.setAttribute('aria-label', this.t('label'));
        table.replaceChildren(
            h('thead', {}, h('tr', {}, columns.map(column => h('th', {
                tabindex: 0, scope: 'col', 'data-key': column.key, title: this.t('sortBy', { column: column.title }),
                'aria-sort': this.#sort?.key === column.key ? this.#sort.direction : 'none',
                onClick: () => sort(column.key), onKeydown: activate(() => sort(column.key)),
            }, column.title)))),
            h('tbody', {}, this.#rows().map(row => h('tr', {
                tabindex: 0, 'aria-selected': row === this.#selected ? 'true' : 'false',
                onClick: () => select(row), onKeydown: activate(() => select(row)),
            }, columns.map(column => h('td', {}, String(row[column.key] ?? '')))))),
        );
        if (focused !== undefined) table.rows[focused]?.focus();
    }
}

customElements.define('data-table', DataTable);
