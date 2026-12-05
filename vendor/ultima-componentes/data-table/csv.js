// Parses CSV (comma separated, optional "quoted, fields"; first line is the header) into a table:
// { columns: [{ key, title }], rows: [{ [key]: value }] }.
export function parseCsv(text) {
    const lines = String(text ?? '').split(/\r?\n/).filter(line => line.trim());
    const split = line => {
        const cells = [];
        let cell = '', quoted = false;
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (quoted) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
            else if (c === '"') quoted = true;
            else if (c === ',') { cells.push(cell.trim()); cell = ''; }
            else cell += c;
        }
        cells.push(cell.trim());
        return cells;
    };
    if (!lines.length) return { columns: [], rows: [] };
    const header = split(lines[0]);
    const columns = header.map(key => ({ key, title: key }));
    const rows = lines.slice(1).map(line => Object.fromEntries(split(line).map((value, i) => [header[i] ?? `col${i + 1}`, value])));
    return { columns, rows };
}
