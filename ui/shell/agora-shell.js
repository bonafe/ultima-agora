//The Agora application shell: toolbar, palette, workspace and inspector around one open workspace.
//Everything it knows about the outside world comes from the host (identity, catalog, store) and the registry.
import { audioLevelsOf, paintVoice } from '../../vendor/ultima-componentes/audio-level/audio-levels.js';
import { createSelfView } from '../../vendor/ultima-componentes/self-view/self-view.js';
//the shared self view plus how it looks in my circle and in the phone's mini-bar
const SELF_VIEW_CSS = new URL('../call/self_view.css', import.meta.url).href;
import { PrivateWindows } from '../mine/private_windows.js';
import { ReactiveComponent } from '../../vendor/ultima/reactive_component.js';
import { Workspace } from '../../core/workspace/workspace.js';
import { applyTemplate } from '../../core/workspace/templates.js';
import { WELCOME, WELCOME_TEMPLATE_NAME } from '../welcome/welcome_template.js';
import { h } from '../dom.js';
import '../palette/agora-palette.js';
import '../workspace/agora-workspace.js';
import '../inspector/agora-inspector.js';
import '../call/agora-call.js';
import '../voice/agora-voice.js';
import '../invite/agora-invite.js';
import { VoiceCommandService } from '../../voice/service.js';
import { createInterpreter } from '../../voice/interpreters/select.js';
import { createCommandRegistry } from '../../core/commands/catalog.js';
import { loadTheme } from '../settings/agora-settings.js';
import { CallMemory, resumeMediaOnGesture } from '../call/call_memory.js';
import { workspaceFileName } from '../../core/workspace/workspace_file.js';

const STATUS_TEXT = { synced: 'Salvo', saving: 'Salvando…', error: 'Erro', offline: 'Offline (salvo aqui)', connecting: 'Conectando…' };
const ROLE_TEXT = { owner: 'Dono', editor: 'Editor', participant: 'Participante', viewer: 'Somente leitura' };
const ROLE_NOTICE = {
    participant: 'Você é participante: pode escrever nas notas, mas não alterar a composição do workspace.',
    viewer: 'Você tem acesso somente leitura a este workspace.',
};
const CALL_WINDOW = 'shell:call';
const COMPACT_AT = 720;               //px of the shell's own width below which it is a phone-style shell (R-LAY-13)
//The mini-bar is drawn inside the workspace's shadow root (above its bar), so it brings its own styles
const MINI_CSS = `.call-mini { display: flex; align-items: center; gap: .25rem; padding: .25rem .5rem; background: color-mix(in srgb, #3aa655 18%, var(--agora-surface, #fff)); border-top: 1px solid #3aa655; color: var(--agora-text, inherit); }
.call-mini[hidden] { display: none; }
.call-mini button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--agora-border, #ccc); border-radius: .4rem; min-height: 2.5rem; min-width: 2.5rem; cursor: pointer; }
.call-mini .mini-info { flex: 1; text-align: left; border: 0; padding: 0 .25rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.call-mini .mini-btn.off { opacity: .55; }
.call-mini .mini-btn[data-act="leave"] { border-color: #d9381e; }
.call-mini button:focus-visible { outline: 2px solid var(--agora-accent, #2a6df4); outline-offset: 1px; }
`;
const PANES = [['#palette-pane', '#toggle-palette'], ['#inspector-pane', '#toggle-inspector'], ['#chat-pane', '#chat-toggle']];
const hashFor = id => `#/workspace/${id}`;
const idFromHash = () => /^#\/workspace\/(.+)$/.exec(location.hash)?.[1] ?? null;
const isTextField = element => element?.matches?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');

export class AgoraShell extends ReactiveComponent {
    #host = null;
    #registry = null;
    #workspace = null;
    #meta = null;
    #cleanup = [];
    #touchTimer = null;
    #chatElement = null;
    #callElement = null;
    #mine = null;                           // the "only mine" windows of this workspace (R-LAY-17)
    #selfChip = null;                       // kept between repaints: moving a <video> would pause it
    #selfViews = [];                        // my camera and microphone, in my circle and in the mini-bar
    #callRoom = null;
    #callMemory = new CallMemory();         // back in the call after a reload (this tab only)
    #compact = false;
    #pipWas = null;                     //was the call window shown before the automatic Picture-in-Picture took it?
    #callFull = false;                  //compact: the call fills the screen (else it is a mini-bar, or hidden)
    #mini = null;
    #baseTitle = 'Ultima Agora';

    constructor() {
        super({ templateUrl: './agora-shell.html', shadowDom: true }, import.meta.url);
    }

    get workspace() { return this.#workspace; }

    #$(selector) { return this.rootNode.querySelector(selector); }

    //Shows a message under the toolbar. kind: 'error' | 'warning' | 'info'
    notify(message, kind = 'error', action = null) {
        const banner = this.#$('#banner');
        banner.replaceChildren(message, ...(action ? [' ', h('button', { type: 'button', onClick: action.onClick }, action.label)] : []));
        banner.className = kind;
        banner.hidden = !message;
    }

    async init({ host, registry }) {
        await this.whenLoaded();
        this.#host = host;
        this.#registry = registry;
        this.#$('agora-palette').registry = registry;
        this.#applyTheme(loadTheme());
        this.#wire();
        if (host.persistent === false) this.notify('Armazenamento do navegador indisponível (janela anônima ou dados de site bloqueados). Seu trabalho NÃO será salvo ao recarregar.', 'warning');
        const open = () => this.#openFromHash().catch(error => {
            console.error('[agora-shell] could not open the workspace:', error);
            this.notify(`Não foi possível abrir o workspace: ${error.message}. Detalhes no Console (F12).`);
        });
        addEventListener('hashchange', open);
        await open();
    }

    #wire() {
        const on = (selector, event, fn) => this.#$(selector).addEventListener(event, fn);
        on('#new', 'click', async () => { location.hash = hashFor((await this.#host.create()).id); });
        this.#$('#welcome').hidden = typeof this.#host.clearSeed !== 'function';      //only hosts that can seed a workspace offer it
        on('#welcome', 'click', async () => { location.hash = hashFor((await this.#createWelcome()).id); });
        on('#duplicate', 'click', async () => { if (this.#meta) location.hash = hashFor((await this.#host.duplicate(this.#meta.id)).id); });
        on('#archive', 'click', async () => {
            if (!this.#meta) return;
            await this.#host.archive(this.#meta.id);
            location.hash = '';
        });
        //The workspace as a file that stays with the person (fundamentos-de-arquitetura §3): it survives cleared browser
        //storage and a server that went away, and opens elsewhere as a new workspace
        const canFile = typeof this.#host.exportWorkspace === 'function' && typeof this.#host.importWorkspace === 'function';
        this.#$('#export').hidden = this.#$('#import').hidden = !canFile;
        on('#export', 'click', async () => {
            if (!this.#meta) return;
            try {
                const file = await this.#host.exportWorkspace(this.#meta.id);
                const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' })), download: workspaceFileName(file.workspace.title) });
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(link.href), 10000);
                this.notify(`Workspace exportado. O arquivo não inclui: ${file.notIncluded.map(n => n.what).join(', ')}.`, 'info');
            } catch (error) { this.notify(`Não foi possível exportar: ${error.message}`); }
        });
        on('#import', 'click', () => this.#$('#import-file').click());
        on('#import-file', 'change', async event => {
            const input = event.target;
            const chosen = input.files?.[0];
            input.value = '';
            if (!chosen) return;
            try {
                const meta = await this.#host.importWorkspace(await chosen.text());
                location.hash = hashFor(meta.id);
                this.notify(`"${meta.title}" importado como um novo workspace.`, 'info');
            } catch (error) { this.notify(`Não foi possível importar: ${error.message}`); }
        });
        on('#workspaces', 'change', event => { location.hash = hashFor(event.target.value); });
        on('#title', 'change', async event => {
            const title = event.target.value.trim() || 'Sem título';
            try { this.#workspace?.setTitle(title); } catch (error) { this.notify(error.message); return; }
            if (this.#meta) this.#meta = await this.#host.rename(this.#meta.id, title);
            await this.#refreshList();
        });
        on('#chat-toggle', 'click', () => this.#toggleChat());
        on('#call-toggle', 'click', () => this.#toggleCall());
        on('#voice-toggle', 'click', event => {
            const hidden = this.#$('agora-voice').toggleAttribute('hidden');
            event.currentTarget.setAttribute('aria-pressed', String(!hidden));
            if (!hidden) this.#$('agora-voice').rootNode?.querySelector('#text')?.focus();
        });
        on('#invite', 'click', () => { if (this.#meta) this.#$('agora-invite').open({ link: this.#inviteLink(this.#meta.id) }); });
        on('#settings', 'click', () => this.#$('agora-settings').open({ host: this.#host }));
        this.rootNode.addEventListener('theme-change', event => this.#applyTheme(event.detail.theme));
        //After "limpar este dispositivo" nothing local remains, so start over (online: back through the host's own entry)
        this.rootNode.addEventListener('device-cleared', () => location.reload());
        on('#undo', 'click', () => this.#workspace?.canCompose && this.#workspace.doc.undo());
        on('#redo', 'click', () => this.#workspace?.canCompose && this.#workspace.doc.redo());
        for (const [button, pane] of [['#toggle-palette', '#palette-pane'], ['#toggle-inspector', '#inspector-pane']]) {
            on(button, 'click', event => {
                const hidden = this.#$(pane).toggleAttribute('hidden');
                event.currentTarget.setAttribute('aria-pressed', String(!hidden));
                this.#panesChanged(hidden ? null : pane);
            });
        }
        on('#scrim', 'click', () => this.#closePanes());
        on('#menu', 'click', event => {
            const open = this.#$('header').toggleAttribute('data-open');
            event.currentTarget.setAttribute('aria-expanded', String(open));
        });
        on('#call-min', 'click', () => this.#minimizeCall());
        this.rootNode.addEventListener('compact-add', () => this.#openPane('#palette-pane'));
        this.#mini = this.#buildMini();
        this.#$('agora-workspace').compactAt = 0;                 //until the shell measures itself: the desktop presentation
        new ResizeObserver(() => {
            const compact = this.clientWidth > 0 && this.clientWidth < COMPACT_AT;
            if (compact !== this.#compact) this.#setCompact(compact);
        }).observe(this);
        this.rootNode.addEventListener('palette-add', event => {
            if (!this.#workspace) { this.notify('Nenhum workspace aberto ainda.'); return; }
            try { this.#workspace.addInstance(event.detail.type); if (this.#compact) this.#closePanes(); } catch (error) {
                console.error('[agora-shell] could not add component:', error);
                this.notify(`Não foi possível adicionar o componente: ${error.message}`);
            }
        });
        this.rootNode.addEventListener('open-person', event => this.#openPerson(event));
        this.rootNode.addEventListener('make-private', event => this.#mine?.privatize(event.detail.id).catch(error => this.notify(error.message, 'warning')));
        this.rootNode.addEventListener('personal-change', event => { if (event.detail.id === CALL_WINDOW) this.#$('#call-toggle').setAttribute('aria-pressed', String(event.detail.shown)); });
        this.rootNode.addEventListener('view-notice', event => this.notify(event.detail.message, 'warning'));
        this.rootNode.addEventListener('instance-selected', event => { this.#$('agora-inspector').selectedId = event.detail.id; });
        //Ctrl+Z / Ctrl+Shift+Z, unless the user is typing (text fields have their own undo)
        addEventListener('keydown', event => {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || isTextField(event.composedPath()[0])) return;
            event.preventDefault();
            if (!this.#workspace?.canCompose) return;
            if (event.shiftKey) this.#workspace.doc.redo(); else this.#workspace.doc.undo();
        });
    }

    //'auto' follows the system; 'light'/'dark' force it (the CSS keys off data-theme on the shell)
    #applyTheme(theme) {
        if (theme === 'light' || theme === 'dark') this.dataset.theme = theme; else delete this.dataset.theme;
    }

    async #openFromHash() {
        let id = idFromHash();
        //?template=boas-vindas (from the site): a fresh welcome workspace, then the parameter goes away so a reload does not make another
        const params = new URLSearchParams(location.search);
        if (params.get('template') === WELCOME_TEMPLATE_NAME && typeof this.#host.clearSeed === 'function') {
            params.delete('template');
            const query = params.toString();
            history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${hashFor((await this.#createWelcome()).id)}`);
            id = idFromHash();
        }
        if (id && !(await this.#host.get(id)) && this.#host.syncEnabled) await this.#host.adopt(id);      //a shared link: the content arrives through the sync
        if (!id || !(await this.#host.get(id)) || (await this.#host.get(id)).archivedAt) {
            const first = (await this.#host.list())[0] ?? (typeof this.#host.clearSeed === 'function' ? await this.#createWelcome() : await this.#host.create('Meu primeiro workspace'));
            id = first.id;
            history.replaceState(null, '', hashFor(id));
        }
        await this.#open(id);
    }

    //The address that opens this workspace on another device: the sync server it uses (?sync=) and the workspace id. Nothing else
    //(a one-off ?template= must not be passed along).
    #inviteLink(id) {
        const url = new URL(location.href);
        url.searchParams.delete('template');
        url.hash = hashFor(id);
        return url.toString();
    }

    #createWelcome() { return this.#host.create(WELCOME.title, { seed: WELCOME_TEMPLATE_NAME }); }

    async #open(id) {
        this.#cleanup.forEach(stop => stop());
        this.#cleanup = [];

        this.#meta = await this.#host.get(id);
        const doc = await this.#host.openDocument(this.#meta);
        const workspace = new Workspace({ doc, registry: this.#registry, user: this.#host.identity, domain: this.#host.domain ?? null, id });
        this.#workspace = workspace;

        //A workspace created from a template is filled in once, by the person who created it, before anything is shown
        if (this.#meta.seed === WELCOME_TEMPLATE_NAME) {
            if (workspace.canCompose && workspace.instances().length === 0) applyTemplate(workspace, WELCOME);
            await this.#host.clearSeed(id);
            this.#meta = await this.#host.get(id);
        }

        //The document is the source of truth for the title; the catalog only mirrors it for the list.
        //Only the creator seeds it: someone who adopted a shared workspace has not received the content yet,
        //and writing a title now would overwrite the real one when the sync arrives.
        if (!doc.get('meta.title') && this.#meta.ownerId === this.#host.identity.id && workspace.canCompose) workspace.setTitle(this.#meta.title);

        const me = this.#host.identity;
        doc.presence.setLocal({ user: { id: me.id, name: me.name, color: me.color, kind: me.kind }, focus: null, activity: null });

        this.#$('agora-workspace').workspace = workspace;
        this.#$('agora-inspector').workspace = workspace;
        this.#$('agora-inspector').selectedId = null;

        const showTitle = () => {
            const title = doc.get('meta.title') || this.#meta.title;
            this.#$('#title').value = title;
            this.#baseTitle = `${title} — Ultima Agora`;
            this.#paintUnread();
            if (title !== this.#meta.title) {                       //keep the catalog's copy in step with the document
                this.#host.rename(id, title).then(meta => { this.#meta = meta; return this.#refreshList(); }).catch(() => {});
            }
        };
        const applyRole = () => {
            this.#$('agora-palette').canAdd = workspace.canCompose;
            this.#$('#title').disabled = !workspace.canCompose;
            for (const button of ['#new', '#duplicate', '#archive', '#export', '#import']) this.#$(button).disabled = false;
            const role = this.#$('#role');
            role.hidden = workspace.role === 'owner';
            role.textContent = ROLE_TEXT[workspace.role] ?? workspace.role;
            this.notify(ROLE_NOTICE[workspace.role] ?? '', 'warning');
            this.#refreshHistory();
        };
        const showStatus = status => { this.#$('#status').textContent = STATUS_TEXT[status] ?? status; };
        const showPeers = () => this.#paintPeers(doc);

        this.#$('#invite').hidden = !this.#host.syncEnabled;       // without a sync server nobody else can open it: no link to give
        showTitle(); applyRole(); showStatus(doc.status); showPeers();
        this.#cleanup.push(
            doc.onHistory(() => this.#refreshHistory()),
            doc.onChange('meta.title', showTitle),
            doc.onChange('', () => {
                clearTimeout(this.#touchTimer);
                this.#touchTimer = setTimeout(() => this.#host.touch(id).catch(() => {}), 1000);
            }),
            doc.onStatus(showStatus),
            workspace.onRole(() => { applyRole(); this.#paintPeers(doc); }),
            doc.onControl(message => {
                if (message.type === 'closed' && message.code === 4403) {
                    this.notify(`O servidor recusou alterações feitas neste dispositivo (seu papel: ${ROLE_TEXT[workspace.role] ?? workspace.role}).`, 'error', {
                        label: 'Descartar alterações locais',
                        onClick: async () => { await this.#host.discardLocal(id); location.reload(); },
                    });
                }
            }),
            doc.presence.onPeers(showPeers),
            () => workspace.transcriber?.disable(),                 // leaving the workspace closes a microphone opened outside a call
        );
        //Only after subscribing: mounting takes a while, and the sync may finish (or the role arrive) in the meantime
        await this.#mountChat(workspace);
        await this.#mountCall(workspace);
        await this.#mountVoice(workspace);
        const mine = this.#mine = new PrivateWindows({ view: this.#$('agora-workspace'), park: this.#$('#call-pane-mine'), workspace, registry: this.#registry, compact: () => this.#compact });
        const remember = () => mine.save();                                       // where they were docked
        addEventListener('pagehide', remember);
        this.#cleanup.push(() => { removeEventListener('pagehide', remember); mine.destroy(); });
        await mine.restore();
        await this.#refreshList();
    }

    // ---- voice commands: the person's own switch; typed commands work without a microphone (R-VOICE-2) ----

    async #mountVoice(workspace) {
        const bar = this.#$('agora-voice');
        await bar.whenLoaded();
        //Which interpreter: rules only unless the person asked for a model with ?model=remote|local|auto (voice/interpreters/select.js).
        //A model only ever suggests what the rules did not understand, and one that fails just leaves the rules' "não entendi".
        const commands = createCommandRegistry();
        const mode = new URLSearchParams(location.search).get('model') ?? 'off';
        let warned = false;
        const interpreter = await createInterpreter({
            mode, commands, workspaceId: workspace.id, endpoint: this.#host.decisionEndpoint?.(workspace.id) ?? null,
            onError: error => { console.warn('[voice] model:', error.message); if (!warned) { warned = true; this.notify(`Modelo de comandos indisponível (${error.message}). Continuo só com as regras.`, 'warning'); } },
        });
        const service = new VoiceCommandService({ workspace, commands, interpreter });
        bar.bind({ workspace, service });
        this.#cleanup.push(() => bar.unbind());
    }

    // ---- chat drawer: the same ultima-chat component, docked ----

    async #mountChat(workspace) {
        const pane = this.#$('#chat-pane');
        this.#chatElement?.dispose?.();
        this.#chatElement = null;
        pane.replaceChildren();
        pane.setAttribute('hidden', '');
        this.#$('#chat-toggle').setAttribute('aria-pressed', 'false');
        const chat = workspace.chat;
        this.#$('#chat-toggle').toggleAttribute('hidden', !chat);
        if (!chat || !this.#registry.has('ultima-chat')) { this.#paintUnread(); return; }

        await this.#registry.load('ultima-chat');
        const manifest = this.#registry.getManifest('ultima-chat');
        const element = document.createElement(manifest.tag);
        element.attach({ instanceId: 'shell-chat', manifest, config: {}, services: { chat } });
        pane.append(element);
        this.#chatElement = element;
        this.#cleanup.push(chat.onChange(() => this.#paintUnread()), workspace.onRole(() => element.onRole?.(workspace.role)));
        this.#paintUnread();
    }

    // ---- call window: a personal window (floats, goes to another browser window, hides) with a workspace of its own inside.
    //While hidden it is parked in #call-pane, so the call goes on ----

    async #mountCall(workspace) {
        const pane = this.#$('#call-pane');
        this.#callRoom?.leave();                                  // switching workspace ends the call: it belongs to the workspace (R-SES-3)
        this.#callElement?.dispose?.();
        this.#selfViews.forEach(view => view.dispose());
        this.#selfViews = [];
        this.#callElement = this.#callRoom = null;
        pane.replaceChildren();
        this.#callFull = false;
        this.#$('#call-full').hidden = true;
        this.#$('#call-toggle').setAttribute('aria-pressed', 'false');
        const room = workspace.conference;
        this.#$('#call-toggle').toggleAttribute('hidden', !room);
        if (!room || !this.#registry.has('ultima-conference') || !this.#registry.has('ultima-transcript')) return;

        const element = document.createElement('agora-call');
        pane.append(element);
        element.addEventListener('open-person', event => this.#openPerson(event));       // also when the call is in another window
        await element.init({ parent: workspace, registry: this.#registry });
        this.#callElement = element;
        this.#callRoom = room;
        this.#selfViews = [createSelfView(room), createSelfView(room)];
        this.#selfChip?.append(this.#selfViews[0].element);
        this.#mini.prepend(this.#selfViews[1].element);
        this.#cleanup.push(audioLevelsOf(room).watch((levels, mine) => this.#paintVoices(levels, mine)));
        this.#cleanup.push(room.on('change', () => this.#paintCall()), workspace.onRole(() => element.onRole?.(workspace.role)));
        this.#paintCall();
        this.#watchAutoPip(element);
        //Not awaited: the browser may ask again for the microphone, and the workspace must not wait for the answer
        this.#rejoinCall(workspace, room).catch(error => this.notify(`Não foi possível voltar para a chamada: ${error.message}`, 'warning'));
    }

    //The page was reloaded (or the phone's browser dropped the tab) during a call: back in, mic and camera as they were
    async #rejoinCall(workspace, room) {
        const wanted = this.#callMemory.pending(workspace.id);
        this.#cleanup.push(this.#callMemory.watch(room, workspace.id));
        if (!wanted || room.joined || !room.supported) return;
        const { errors } = await room.join(wanted);
        if (this.#callRoom !== room) return;                     // another workspace was opened meanwhile
        this.#cleanup.push(resumeMediaOnGesture(this.rootNode));
        if (!this.#compact && !this.#$('agora-workspace').isPersonalShown(CALL_WINDOW)) this.#toggleCall();
        const trouble = errors.length ? ` ${errors[0].message}` : '';
        this.notify(`Você voltou para a chamada.${trouble}`, errors.length ? 'warning' : 'info', { label: 'Sair da chamada', onClick: () => { room.leave(); this.notify(''); } });
    }

    //Like Google Meet: leaving the tab during a call puts the call in a Picture-in-Picture window (Chrome/Edge calls the
    //`enterpictureinpicture` Media Session action when the page is capturing; it counts as the user gesture). Coming back
    //puts the call where it was before.
    #watchAutoPip(element) {
        const session = navigator.mediaSession;
        if (!session) return;
        const view = this.#$('agora-workspace');
        const start = async () => {
            if (this.#compact || this.#callElement !== element || !view.pipAvailable) return;
            this.#pipWas ??= view.isPersonalShown(CALL_WINDOW);
            if (!this.#pipWas) view.showPersonal(CALL_WINDOW, { title: 'Chamada', element, park: this.#$('#call-pane') });
            if (!await view.pip(CALL_WINDOW)) this.#pipBack();
        };
        const back = () => { if (!document.hidden) this.#pipBack(); };
        try { session.setActionHandler('enterpictureinpicture', start); } catch { return; }      // not supported: the menu item still works
        document.addEventListener('visibilitychange', back);
        this.#cleanup.push(() => {
            document.removeEventListener('visibilitychange', back);
            try { session.setActionHandler('enterpictureinpicture', null); } catch { /* gone */ }
        });
    }

    #pipBack() {
        const view = this.#$('agora-workspace');
        const was = this.#pipWas;
        this.#pipWas = null;
        if (was === null) return;
        view.hidePersonal(CALL_WINDOW);
        if (was && this.#callElement) view.showPersonal(CALL_WINDOW, { title: 'Chamada', element: this.#callElement, park: this.#$('#call-pane') });
    }

    //Clicking someone's picture opens that person as a window only I see (R-LAY-20)
    #openPerson(event) {
        event.stopPropagation();
        const { userId, name, clientId = '' } = event.detail;
        if (!this.#mine || !userId) return;
        if (this.#callFull) this.#minimizeCall();
        this.#mine.open('ultima-call-person', { userId, clientId, name, history: true }, name)
            .catch(error => this.notify(`Não foi possível abrir ${name}: ${error.message}`, 'warning'));
    }

    #toggleCall() {
        const view = this.#$('agora-workspace');
        if (!this.#callElement) return;
        if (this.#compact) { if (this.#callFull) this.#minimizeCall(); else this.#expandCall(); return; }
        if (view.isPersonalShown(CALL_WINDOW)) view.hidePersonal(CALL_WINDOW);
        else view.showPersonal(CALL_WINDOW, { title: 'Chamada', element: this.#callElement, park: this.#$('#call-pane') });
    }

    // ---- small screens: panes are sheets, the call is full screen or a mini-bar above the workspace's bar ----

    #setCompact(compact) {
        this.#compact = compact;
        this.toggleAttribute('compact', compact);
        const view = this.#$('agora-workspace');
        this.#$('header').removeAttribute('data-open');
        this.#$('#menu').setAttribute('aria-expanded', 'false');
        //The shell decides, by ITS width, whether the workspace shows one window at a time: the palette and the inspector
        //take ~500px, so on a normal desktop window the workspace alone is narrow and must still have tabs, drag and float.
        view.compactAt = compact ? Infinity : 0;
        if (compact) {
            this.#closePanes();
            if (view.isPersonalShown(CALL_WINDOW)) { view.hidePersonal(CALL_WINDOW); this.#expandCall(); }
            view.compactAccessory = this.#mini;
        } else {
            for (const [pane, button] of PANES.slice(0, 2)) { this.#$(pane).removeAttribute('hidden'); this.#$(button).setAttribute('aria-pressed', 'true'); }
            this.#panesChanged(null);
            view.compactAccessory = null;
            if (this.#callFull) { this.#minimizeCall(); view.showPersonal(CALL_WINDOW, { title: 'Chamada', element: this.#callElement, park: this.#$('#call-pane') }); }
        }
        this.#paintMini();
    }

    //Opens one pane and closes the others: on a small screen a sheet at a time
    #openPane(pane) {
        for (const [id, button] of PANES) {
            this.#$(id).toggleAttribute('hidden', id !== pane);
            this.#$(button).setAttribute('aria-pressed', String(id === pane));
        }
        this.#panesChanged(pane);
    }

    #closePanes() {
        for (const [id, button] of PANES) { this.#$(id).setAttribute('hidden', ''); this.#$(button).setAttribute('aria-pressed', 'false'); }
        this.#panesChanged(null);
    }

    //`opened`: the pane that was just opened, or null. On a small screen it is the only one, and a scrim closes it.
    #panesChanged(opened) {
        if (this.#compact && opened) for (const [id, button] of PANES) if (id !== opened) { this.#$(id).setAttribute('hidden', ''); this.#$(button).setAttribute('aria-pressed', 'false'); }
        this.#$('#scrim').hidden = !(this.#compact && PANES.some(([id]) => !this.#$(id).hasAttribute('hidden')));
    }

    #expandCall() {
        if (!this.#callElement) return;
        this.#callFull = true;
        this.#closePanes();
        this.#$('#call-full-body').append(this.#callElement);
        this.#$('#call-full').hidden = false;
        this.#$('#call-toggle').setAttribute('aria-pressed', 'true');
        this.#paintMini();
    }

    #minimizeCall() {
        if (!this.#callFull) return;
        this.#callFull = false;
        this.#$('#call-pane').append(this.#callElement);                 //parked: the call goes on
        this.#$('#call-full').hidden = true;
        this.#$('#call-toggle').setAttribute('aria-pressed', 'false');
        this.#paintMini();
    }

    //The mini-bar: who is talking, mute, camera, leave, back to full screen. Only while I am in the call and it is minimized.
    #buildMini() {
        const act = async (what) => {
            const room = this.#callRoom;
            if (!room) return;
            const me = room.participants.find(p => p.self);
            try {
                if (what === 'mic') await room.setMic(!me?.mic);
                else if (what === 'cam') await room.setCam(!me?.cam);
                else if (what === 'leave') room.leave();
                else this.#expandCall();
            } catch (error) { this.notify(error.message, 'warning'); }
        };
        const button = (id, label, text) => h('button', { type: 'button', class: 'mini-btn', 'data-act': id, 'aria-label': label, onClick: () => act(id) }, text);
        return h('div', { class: 'call-mini', role: 'group', 'aria-label': 'Chamada em andamento', hidden: true },
            h('style', {}, MINI_CSS), h('link', { rel: 'stylesheet', href: SELF_VIEW_CSS }),
            h('button', { type: 'button', class: 'mini-info', 'aria-label': 'Abrir a chamada', onClick: () => act('open') }, h('span', { class: 'mini-text', role: 'status' })),
            button('mic', 'Microfone', '🎤'), button('cam', 'Câmera', '📹'), button('leave', 'Sair da chamada', '📞'));
    }

    #paintMini() {
        const mini = this.#mini, room = this.#callRoom;
        if (!mini) return;
        const show = this.#compact && !this.#callFull && !!room?.joined;
        mini.hidden = !show;
        if (!show) return;
        const people = room.participants;
        const me = people.find(p => p.self);
        const talking = people.filter(p => p.speaking && p.mic && !p.self).map(p => p.user.name);
        mini.querySelector('.mini-text').textContent = talking.length ? `${talking.join(', ')} falando` : `Chamada · ${people.length} pessoa${people.length === 1 ? '' : 's'}`;
        for (const [act, on] of [['mic', me?.mic], ['cam', me?.cam]]) {
            const b = mini.querySelector(`[data-act="${act}"]`);
            b.setAttribute('aria-pressed', String(!!on));
            b.classList.toggle('off', !on);
        }
    }

    //Count on the button = people in the call; green border = I am in it
    #paintCall() {
        const room = this.#callRoom;
        const count = room ? room.participants.length : 0;
        const badge = this.#$('#call-badge');
        badge.textContent = String(count);
        badge.toggleAttribute('hidden', count === 0);
        this.#$('#call-toggle').classList.toggle('live', !!room?.joined);
        this.#paintMini();
        this.#paintSelf();
        const label = room?.joined ? `Chamada: você está na chamada com ${count} pessoa(s)` : count ? `Chamada: ${count} pessoa(s) na chamada` : 'Chamada de áudio e vídeo';
        this.#$('#call-toggle').setAttribute('aria-label', label);
        this.#$('#call-toggle').title = label;
    }

    #toggleChat() {
        const pane = this.#$('#chat-pane');
        const open = pane.hasAttribute('hidden');
        pane.toggleAttribute('hidden', !open);
        this.#$('#chat-toggle').setAttribute('aria-pressed', String(open));
        this.#panesChanged(open ? '#chat-pane' : null);
        if (open) { this.#workspace?.chat?.markRead(); this.#chatElement?.rootNode.querySelector('#text')?.focus(); }
        this.#paintUnread();
    }

    //Unread count on the button and in the tab title; mentions get their own colour (and are announced to screen readers)
    #paintUnread() {
        const chat = this.#workspace?.chat;
        const open = !this.#$('#chat-pane').hasAttribute('hidden');
        const unread = chat && !open ? chat.unread : 0;
        const mentions = chat && !open ? chat.unreadMentions : 0;
        const badge = this.#$('#chat-badge');
        badge.textContent = unread > 99 ? '99+' : String(unread);
        badge.toggleAttribute('hidden', unread === 0);
        badge.classList.toggle('mention', mentions > 0);
        const label = unread ? `Chat: ${unread} mensagem(ns) não lida(s)${mentions ? `, ${mentions} mencionando você` : ''}` : 'Chat';
        this.#$('#chat-toggle').setAttribute('aria-label', label);
        this.#$('#chat-toggle').title = label;
        document.title = unread ? `(${unread}) ${this.#baseTitle}` : this.#baseTitle;
    }

    #refreshHistory() {
        const doc = this.#workspace?.doc;
        this.#$('#undo').disabled = !doc?.canUndo || !this.#workspace.canCompose;
        this.#$('#redo').disabled = !doc?.canRedo || !this.#workspace.canCompose;
    }

    //One chip per distinct person (a person with two tabs open counts once); you first
    #paintPeers(doc) {
        const me = this.#host.identity;
        const seen = new Map();
        for (const peer of doc.presence.peers()) if (!seen.has(peer.user.id)) seen.set(peer.user.id, peer.user);
        const chip = (user, self) => h('span', { class: `peer${self ? ' self' : ''}`, 'data-user': user.id, style: `background:${user.color ?? '#667'}`, title: self ? `${user.name} (você)` : user.name, 'aria-label': self ? `${user.name} (você)` : user.name },
            [...user.name.replace(/^Participante\s*/, '')][0]?.toUpperCase() ?? '?');
        const box = this.#$('#peers');
        const initial = chip(me, true);
        if (!this.#selfChip) {
            this.#selfChip = initial;
            if (this.#selfViews[0]) this.#selfChip.append(this.#selfViews[0].element);
        } else {
            this.#selfChip.firstChild.textContent = initial.textContent;
            for (const name of ['title', 'aria-label', 'style', 'data-user']) this.#selfChip.setAttribute(name, initial.getAttribute(name));
        }
        if (this.#selfChip.parentNode !== box) box.replaceChildren(this.#selfChip);
        for (const other of [...box.children]) if (other !== this.#selfChip) other.remove();
        for (const user of [...seen.values()].reverse()) this.#selfChip.before(chip(user, false));
    }

    //The circle of whoever is speaking in the call pulses with the voice
    #paintVoices(levels, mine) {
        for (const chip of this.#$('#peers').children) paintVoice(chip, levels.get(chip.dataset.user));
        for (const view of this.#selfViews) view.sound(mine);
    }

    #paintSelf() {
        for (const view of this.#selfViews) view.paint();
        this.#selfChip?.classList.toggle('on-camera', !!this.#selfViews[0]?.element.classList.contains('with-video'));
    }

    async #refreshList() {
        const select = this.#$('#workspaces');
        const list = await this.#host.list();
        select.replaceChildren(...list.map(w => h('option', { value: w.id, selected: w.id === this.#meta?.id }, w.title)));
    }
}

customElements.define('agora-shell', AgoraShell);
