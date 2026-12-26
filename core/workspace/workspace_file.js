//The workspace as a file the person keeps: what survives the browser's storage being cleared or the server going away
//for good (fundamentos-de-arquitetura, §3 and A13). Plain JSON, readable without this app: the document's snapshot as
//it is stored (layout, instances with their config, connections, meta), plus a manifest of what is NOT in the file.
//
//Format "ultima-agora/workspace", version 1. Documented in docs/formato-workspace.md.
export const WORKSPACE_FORMAT = 'ultima-agora/workspace';
export const WORKSPACE_FORMAT_VERSION = 1;

//What the document never holds, so a file never has it either: said in the file, so that nobody takes its absence for
//a loss (R-DOC-3: domain data stays where it lives; the document only points at it)
export const NOT_INCLUDED = [
    { what: 'chat', why: 'fica no servidor de sincronização, fora do documento' },
    { what: 'transcrição', why: 'fica no servidor de sincronização, fora do documento' },
    { what: 'gravações', why: 'ficam no servidor de sincronização' },
    { what: 'janelas só minhas', why: 'são deste aparelho, não do workspace' },
    { what: 'dados de domínio', why: 'o documento guarda referências, não cópias (R-DOC-3): abri-las exige acesso à origem' },
];

export function toWorkspaceFile({ meta, snapshot, now = new Date() }) {
    return {
        format: WORKSPACE_FORMAT,
        version: WORKSPACE_FORMAT_VERSION,
        exportedAt: now.toISOString(),
        workspace: { id: meta.id, title: meta.title ?? snapshot?.meta?.title ?? 'Sem título', createdAt: meta.createdAt ?? null, updatedAt: meta.updatedAt ?? null },
        notIncluded: NOT_INCLUDED,
        document: snapshot,
    };
}

export class WorkspaceFileError extends Error {
    constructor(message) { super(message); this.name = 'WorkspaceFileError'; }
}

//Text of a file -> { title, snapshot }. Every refusal says why, in words the person can act on.
export function parseWorkspaceFile(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new WorkspaceFileError('O arquivo não é um workspace exportado (não é JSON válido).'); }
    if (data?.format !== WORKSPACE_FORMAT) throw new WorkspaceFileError('O arquivo não é um workspace exportado do Ultima Agora.');
    if (!Number.isInteger(data.version) || data.version < 1) throw new WorkspaceFileError('O arquivo não diz a versão do formato.');
    if (data.version > WORKSPACE_FORMAT_VERSION) throw new WorkspaceFileError(`O arquivo usa a versão ${data.version} do formato, mais nova do que esta versão do app entende (${WORKSPACE_FORMAT_VERSION}). Atualize o app.`);
    const snapshot = data.document;
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new WorkspaceFileError('O arquivo não traz o conteúdo do workspace.');
    const title = String(data.workspace?.title ?? snapshot.meta?.title ?? 'Workspace importado');
    return { title, snapshot, exportedAt: data.exportedAt ?? null, sourceId: data.workspace?.id ?? null };
}

//A file name the person recognizes: the title, without characters file systems refuse
export function workspaceFileName(title, now = new Date()) {
    const safe = String(title || 'workspace').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'workspace';
    return `${safe} ${now.toISOString().slice(0, 10)}.agora.json`;
}
