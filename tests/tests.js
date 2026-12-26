import { createTile, paintTile } from '../vendor/ultima-componentes/video-tile/video-tile.js';
import { PrivateWindows } from '../ui/mine/private_windows.js';
import { spectrumBars } from '../vendor/ultima-componentes/spectrum-bars/spectrum.js';
import { createSelfView } from '../vendor/ultima-componentes/self-view/self-view.js';
import { AudioLevels, levelOf, paintVoice } from '../vendor/ultima-componentes/audio-level/audio-levels.js';
import { ReactiveComponent } from '../vendor/ultima/reactive_component.js';
import { mix } from '../core/components/mix.js';
import { AgoraComponent } from '../core/components/agora_component.js';
import { validateManifest, validateConfig } from '../core/registry/manifest.js';
import { ComponentRegistry } from '../core/registry/component_registry.js';
import { MemoryStateStore } from '../collaboration/document/memory_state_store.js';
import { flattenTree, Layout } from '../core/workspace/layout.js';
import { Workspace } from '../core/workspace/workspace.js';
import { applyTemplate } from '../core/workspace/templates.js';
import { WELCOME } from '../ui/welcome/welcome_template.js';
import { DevHost } from '../adapters/dev/dev_host.js';
import { Y, syncProtocol, awarenessProtocol, encoding, decoding } from '../vendor/yjs/yjs.js';
import { YjsWorkspaceDoc } from '../collaboration/document/yjs_state_store.js';
import { YjsStateStore } from '../collaboration/providers/yjs_store.js';
import { SyncProvider } from '../collaboration/providers/sync_provider.js';
import { YjsPresence } from '../collaboration/presence/presence.js';
import { IndexedDbBackend } from '../collaboration/providers/indexeddb_persistence.js';
import { ChatClient } from '../collaboration/providers/chat_client.js';
import { MeshProvider } from '../conference/mesh/mesh_provider.js';
import { ConferenceError } from '../conference/conference_provider.js';
import { Resampler, Segmenter, cleanTranscript } from '../transcription/whisper/speech.js';
import { WhisperProvider } from '../transcription/whisper/whisper_provider.js';
import { Transcriber } from '../transcription/transcriber.js';
import { createCommandRegistry } from '../core/commands/catalog.js';
import { resolveInstance, resolveType } from '../core/commands/resolve.js';
import { RulesInterpreter } from '../voice/interpreters/rules.js';
import { ModelInterpreter, NONE } from '../voice/interpreters/model/model_interpreter.js';
import { assertChoiceBackend } from '../voice/interpreters/model/choice_backend.js';
import { ByteLevelBpe } from '../voice/interpreters/model/laya/bpe_tokenizer.js';
import { buildChoiceInput, temperatureFor, softmax } from '../voice/interpreters/model/laya/laya_input.js';
import { LayaBackend } from '../voice/interpreters/model/laya/laya_backend.js';
import { RemoteChoiceBackend, RemoteModelError } from '../voice/interpreters/model/remote/remote_backend.js';
import { FallbackBackend } from '../voice/interpreters/model/fallback_backend.js';
import { ChainInterpreter } from '../voice/interpreters/chain.js';
import { createInterpreter } from '../voice/interpreters/select.js';
import { VoiceCommandService } from '../voice/service.js';
import { TranscriptClient } from '../collaboration/providers/transcript_client.js';
import { uuid } from '../core/ids.js';
import { createFloatFrame } from '../vendor/ultima-componentes/float-window/float-frame.js';
import { CallClient } from '../collaboration/providers/call_client.js';
import { RecordingApi, RecordingApiError } from '../collaboration/providers/recording_api.js';
import { Recorder, RecorderError, pickMime } from '../recording/recorder.js';
import { CallRecorder } from '../recording/call_recorder.js';
import { TypeRegistry, registerCoreTypes } from '../core/connections/types.js';
import { BusError } from '../core/connections/bus.js';
import { layoutGraph } from '../vendor/ultima-componentes/node-graph/layout.js';
import { parseCsv } from '../vendor/ultima-componentes/data-table/csv.js';
import { MemoryBackend } from '../collaboration/providers/indexeddb_persistence.js';
import { renderMarkdown } from '../vendor/ultima-componentes/markdown-view/markdown.js';
import { registerCoreComponents } from '../components/catalog.js';
import '../ui/workspace/agora-workspace.js';
import { boxSize } from '../core/components/box.js';
import '../ui/inspector/agora-inspector.js';
import '../ui/palette/agora-palette.js';
import '../ui/voice/agora-voice.js';
import '../ui/invite/agora-invite.js';
import { linkProblem } from '../ui/invite/agora-invite.js';
import '../ui/settings/agora-settings.js';
import '../ui/shell/agora-shell.js';
import { THEME_KEY } from '../ui/settings/agora-settings.js';

//Zero-dependency test runner (same shape as the UltimaJS one): each test throws (via assert) on failure.

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const assert = (condition, message = 'assertion failed') => { if (!condition) throw new Error(message); };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const settleOrTimeout = (promise, ms = 2000) => Promise.race([promise.then(() => true), wait(ms).then(() => false)]);
const throws = (fn, fragment) => {
    try { fn(); } catch (error) { assert(!fragment || error.message.includes(fragment), `wrong error: ${error.message}`); return; }
    throw new Error('expected an exception');
};

const baseManifest = (overrides = {}) => ({
    name: 'test-widget', tag: 'test-widget', title: 'Widget', version: '1.0.0', module: './widget.js', ...overrides,
});

// --- mix ---

test('mix applies mixins in order and keeps ReactiveComponent state working', async () => {
    const A = Base => class extends Base { a() { return 'a'; } };
    const B = Base => class extends Base { b() { return this.a() + 'b'; } };
    class Mixed extends mix(ReactiveComponent).with(A, B) {
        constructor() { super({ templateUrl: 'fixtures/basic.html', shadowDom: false }, import.meta.url); }
    }
    customElements.define('t-mixed', Mixed);
    const element = document.createElement('t-mixed');
    document.body.append(element);
    assert(await settleOrTimeout(element.whenLoaded()), 'never loaded');
    element.state = { x: 1 };
    assert(element.state.x === 1 && element.b() === 'ab');
});

test('mix rejects a mixin that is not a class factory', () => {
    throws(() => mix(HTMLElement).with(42), 'must be a function');
    throws(() => mix(HTMLElement).with(() => 1), 'must return a subclass');
});

// --- manifest ---

test('a minimal manifest is valid', () => {
    assert(validateManifest(baseManifest()).length === 0);
});

test('manifest errors name the offending field', () => {
    const errors = validateManifest(baseManifest({
        name: 'NoHyphen', version: '1',
        inputs: { entities: {} },
        actions: { go: { title: 'Go', effect: 'create' } },
        config: { mode: { type: 'enum' } },
        capabilities: ['teleport'],
    }));
    for (const field of ['name:', 'version:', 'inputs.entities:', 'actions.go.produces:', 'config.mode.values:', 'capabilities:']) {
        assert(errors.some(e => e.startsWith(field)), `no error for ${field}: ${errors.join(' | ')}`);
    }
});

test('config values are checked against the manifest schema', () => {
    const manifest = baseManifest({ config: { depth: { type: 'integer', min: 1, max: 5 }, layout: { type: 'enum', values: ['force', 'tree'] } } });
    assert(validateConfig(manifest, { depth: 2, layout: 'tree' }).length === 0);
    assert(validateConfig(manifest, { depth: 9 }).length === 1);
    assert(validateConfig(manifest, { depth: 1.5 }).length === 1);
    assert(validateConfig(manifest, { layout: 'radial' }).length === 1);
    assert(validateConfig(manifest, { unknown: 1 }).length === 1);
});

// --- registry ---

const loader = () => async () => ({ default: class extends AgoraComponent { constructor() { super({ templateUrl: 'fixtures/basic.html', shadowDom: false }, import.meta.url); } } });

test('registry rejects ports whose type is not registered', () => {
    const registry = new ComponentRegistry();
    throws(() => registry.register({ manifest: baseManifest({ inputs: { x: { type: 'Mystery' } } }), load: loader() }), 'unknown type "Mystery"');
});

test('registry rejects an invalid manifest with the field in the message', () => {
    const registry = new ComponentRegistry();
    throws(() => registry.register({ manifest: baseManifest({ version: 'x' }), load: loader() }), 'version');
});

test('registry refuses duplicates unless replaces names the current version', () => {
    const registry = new ComponentRegistry();
    registry.register({ manifest: baseManifest(), load: loader() });
    throws(() => registry.register({ manifest: baseManifest(), load: loader() }), 'already registered');
    registry.register({ manifest: baseManifest({ version: '1.1.0' }), load: loader(), replaces: '1.0.0' });
    assert(registry.getManifest('test-widget').version === '1.1.0');
});

test('registry lists by category and search without loading component code', () => {
    const registry = new ComponentRegistry();
    let loaded = 0;
    const counting = () => async () => { loaded++; return loader()(); };
    registry.register({ manifest: baseManifest({ name: 'test-graph', tag: 'test-graph', title: 'Grafo', category: 'viz', description: 'Network' }), load: counting() });
    registry.register({ manifest: baseManifest({ name: 'test-notes', tag: 'test-notes', title: 'Notas', category: 'text' }), load: counting() });
    assert(registry.list().length === 2 && registry.list({ category: 'viz' }).length === 1);
    assert(registry.list({ search: 'network' })[0].name === 'test-graph');
    assert(loaded === 0, 'listing must not load component code');
});

test('registry finds components by port type', () => {
    const registry = new ComponentRegistry();
    registry.types.register({ name: 'Entity', kind: 'object' });
    registry.types.register({ name: 'Person', extends: 'Entity' });
    registry.register({ manifest: baseManifest({ name: 'test-in', tag: 'test-in', inputs: { e: { type: 'Entity' } } }), load: loader() });
    registry.register({ manifest: baseManifest({ name: 'test-out', tag: 'test-out', outputs: { e: { type: 'Entity' } } }), load: loader() });
    assert(registry.typesAccepting('Entity')[0].name === 'test-in');
    assert(registry.typesAccepting('Person')[0].name === 'test-in', 'a subtype is accepted where its parent is');
    assert(registry.typesProducing('Entity')[0].name === 'test-out');
});

test('registry load() defines the custom element once', async () => {
    const registry = new ComponentRegistry();
    registry.register({ manifest: baseManifest({ name: 'test-lazy', tag: 'test-lazy' }), load: loader() });
    const first = await registry.load('test-lazy');
    assert(customElements.get('test-lazy') === first && (await registry.load('test-lazy')) === first);
});

// --- AgoraComponent ---

let counter = 0;
const create = async (manifestOverrides, { config, services, attach = true } = {}) => {
    const registry = new ComponentRegistry();
    registry.types.register({ name: 'Entity', kind: 'object' });
    const tag = `t-agora-${++counter}`;
    const manifest = baseManifest({ name: tag, tag, ...manifestOverrides });
    registry.register({ manifest, load: loader() });
    await registry.load(tag);
    const element = document.createElement(tag);
    if (attach) element.attach({ instanceId: `cmp-${counter}`, manifest, config, services });
    return { element, manifest };
};
const mountAndLoad = async element => {
    document.body.append(element);
    assert(await settleOrTimeout(element.whenLoaded()), 'never loaded');
};

test('attach applies manifest defaults and the config is read-only', async () => {
    const { element } = await create({ config: { depth: { type: 'integer', default: 2 } } }, { config: {} });
    assert(element.config.depth === 2 && element.instanceId.startsWith('cmp-'));
    throws(() => { 'use strict'; element.config.depth = 3; });
});

test('using a component before attach() fails clearly', async () => {
    const { element } = await create({}, { attach: false });
    throws(() => element.config, 'before attach()');
});

test('a capability that the manifest does not declare is refused with its name', async () => {
    const { element } = await create({ capabilities: ['connectable'] });
    throws(() => element.shared, '"shared-content"');
    throws(() => element.domain, '"domain-data"');
});

test('a declared capability exposes the injected service', async () => {
    const shared = { marker: true };
    const { element } = await create({ capabilities: ['shared-content'] }, { services: { shared } });
    assert(element.shared === shared);
});

test('emit only publishes ports declared as outputs', async () => {
    const sent = [];
    const { element } = await create({ capabilities: ['connectable'], outputs: { picked: { type: 'String' } } }, { services: { emit: (port, value) => sent.push([port, value]), ports: {} } });
    element.emit('picked', 'x');
    element.emit('undeclared', 'y');
    assert(sent.length === 1 && sent[0][0] === 'picked');
});

test('inputs that arrive before load are delivered after onLoad, last value per port', async () => {
    const { element } = await create({ capabilities: ['connectable'], inputs: { entity: { type: 'Entity' } } });
    const received = [];
    element.onInput = (port, value) => received.push([port, value]);
    element.deliverInput('entity', 1);
    element.deliverInput('entity', 2);
    assert(received.length === 0, 'delivered before load');
    await mountAndLoad(element);
    assert(received.length === 1 && received[0][1] === 2, JSON.stringify(received));
    element.deliverInput('entity', 3);
    assert(received.length === 2 && received[1][1] === 3);
});

test('an exception in onInput does not break delivery to the component', async () => {
    const { element } = await create({ capabilities: ['connectable'], inputs: { entity: { type: 'Entity' } } });
    await mountAndLoad(element);
    element.onInput = () => { throw new Error('boom'); };
    element.deliverInput('entity', 1);
    assert(element.isConnected);
});

test('invokeAction rejects actions missing from the manifest', async () => {
    const { element } = await create({ actions: { center: { title: 'Center', effect: 'self' } } });
    let called = null;
    element.onAction = (name, args) => { called = [name, args]; return 'ok'; };
    assert(element.invokeAction('center', 7) === 'ok' && called[1] === 7);
    throws(() => element.invokeAction('nope'), 'unknown action');
});

test('dispose() runs onDispose; moving the element in the DOM does not', async () => {
    const { element } = await create({});
    await mountAndLoad(element);
    let disposed = 0;
    element.onDispose = () => disposed++;
    const holder = document.createElement('div');
    document.body.append(holder);
    holder.append(element);
    assert(disposed === 0, 'a DOM move must not dispose');
    element.dispose();
    assert(disposed === 1);
});

// --- MemoryStateStore ---

const openDoc = async () => (await new MemoryStateStore().open('w1'));

test('doc get/set by path returns copies, not live references', async () => {
    const doc = await openDoc();
    doc.set('instances.a.config', { depth: 2 });
    const config = doc.get('instances.a.config');
    config.depth = 99;
    assert(doc.get('instances.a.config.depth') === 2 && doc.get('instances.zzz') === undefined);
});

test('onChange fires for changes at, under and above the watched path', async () => {
    const doc = await openDoc();
    const seen = [];
    doc.onChange('instances.a', path => seen.push(path));
    doc.set('instances.a.config.depth', 1);
    doc.set('instances.b.config.depth', 1);
    doc.set('instances', {});
    assert(seen.length === 2, JSON.stringify(seen));
});

test('transact groups changes into one undo/redo step', async () => {
    const doc = await openDoc();
    doc.transact('create', () => { doc.set('instances.a', { type: 'x' }); doc.set('connections.c1', { from: 'a' }); });
    doc.set('meta.title', 'T');
    assert(doc.undo() && doc.get('meta.title') === undefined && doc.get('instances.a'));
    assert(doc.undo() && doc.get('instances.a') === undefined && doc.get('connections.c1') === undefined);
    assert(!doc.undo() && doc.canRedo);
    doc.redo();
    assert(doc.get('instances.a').type === 'x' && doc.get('connections.c1').from === 'a');
});

test('onHistory fires when a transaction closes, not while it is open', async () => {
    const doc = await openDoc();
    const seen = [];
    doc.onHistory(() => seen.push(doc.canUndo));
    doc.transact('t', () => { doc.set('a', 1); doc.set('b', 2); assert(seen.length === 0, 'fired inside the transaction'); });
    doc.undo();
    assert(seen.join() === 'true,false', seen.join());
});

test('a new change after undo clears the redo stack', async () => {
    const doc = await openDoc();
    doc.transact('a', () => doc.set('x', 1));
    doc.undo();
    doc.transact('b', () => doc.set('x', 2));
    assert(!doc.canRedo && !doc.redo());
});

test('nested transact joins the outer operation', async () => {
    const doc = await openDoc();
    doc.transact('outer', () => { doc.set('a', 1); doc.transact('inner', () => doc.set('b', 2)); });
    doc.undo();
    assert(doc.get('a') === undefined && doc.get('b') === undefined && !doc.canUndo);
});

test('snapshot and restore round-trip the document', async () => {
    const doc = await openDoc();
    doc.set('meta.title', 'T');
    const snapshot = doc.snapshot();
    doc.set('meta.title', 'Other');
    doc.restore(snapshot);
    assert(doc.get('meta.title') === 'T' && !doc.canUndo);
});

// --- layout ---

const shape = (layout, id = layout.rootId) => {
    const panel = layout.panel(id);
    if (!panel) return null;
    return panel.kind === 'tabs' ? `[${panel.tabs.join(',')}]` : `${panel.dir === 'row' ? 'R' : 'C'}(${panel.children.map(c => shape(layout, c)).join(' ')})`;
};

test('layout: first instance creates the root tabs panel; center adds tabs', async () => {
    const layout = new Layout(await openDoc());
    layout.place('a'); layout.place('b');
    assert(shape(layout) === '[a,b]');
});

test('layout: edge placement splits the target panel on that side', async () => {
    const layout = new Layout(await openDoc());
    const first = layout.place('a');
    layout.place('b', { panelId: first, side: 'right' });
    layout.place('c', { panelId: first, side: 'top' });
    assert(shape(layout) === 'R(C([c] [a]) [b])', shape(layout));
});

test('layout: removing an instance collapses empty panels and splits', async () => {
    const layout = new Layout(await openDoc());
    const first = layout.place('a');
    layout.place('b', { panelId: first, side: 'right' });
    layout.place('c', { panelId: first, side: 'bottom' });
    layout.remove('c');
    assert(shape(layout) === 'R([a] [b])', shape(layout));
    layout.remove('b');
    assert(shape(layout) === '[a]');
    layout.remove('a');
    assert(layout.rootId === null && layout.panelIds().length === 0);
});

test('layout: move re-docks an instance and is one undo step', async () => {
    const doc = await openDoc();
    const layout = new Layout(doc);
    const first = layout.place('a');
    layout.place('b');
    layout.move('b', { panelId: first, side: 'right' });
    assert(shape(layout) === 'R([a] [b])', shape(layout));
    doc.undo();
    assert(shape(layout) === '[a,b]', shape(layout));
});

test('layout: moving the only tab of a panel onto its own edge changes nothing', async () => {
    const layout = new Layout(await openDoc());
    const first = layout.place('a');
    layout.move('a', { panelId: first, side: 'left' });
    assert(shape(layout) === '[a]');
});

test('layout: ratio is clamped, reorderTab moves a tab', async () => {
    const layout = new Layout(await openDoc());
    const first = layout.place('a');
    layout.place('b', { panelId: first, side: 'right' });
    layout.setRatio(layout.rootId, 5);
    assert(layout.panel(layout.rootId).ratio === 0.9);
    layout.place('c', { panelId: first }); layout.reorderTab(first, 'c', 0);
    assert(layout.panel(first).tabs.join() === 'c,a');
});

test('layout: a tab can be placed at a position, and dropped on its own panel at an index it is reordered', async () => {
    const layout = new Layout(await openDoc());
    const first = layout.place('a'); layout.place('b'); layout.place('c');
    layout.place('d', { panelId: first, index: 1 });
    assert(layout.panel(first).tabs.join() === 'a,d,b,c');
    layout.move('c', { panelId: first, side: 'center', index: 0 });
    assert(layout.panel(first).tabs.join() === 'c,a,d,b');
});

test('layout: dropping on the workspace edge wraps the whole tree, in one undo step', async () => {
    const doc = await openDoc();
    const layout = new Layout(doc);
    const first = layout.place('a');
    layout.place('b', { panelId: first, side: 'right' });
    layout.place('c', { root: true, side: 'bottom' });
    const root = layout.panel(layout.rootId);
    assert(root.kind === 'split' && root.dir === 'column', 'root is not a column split');
    assert(layout.tree().children[0].kind === 'split' && layout.tree().children[1].tabs.join() === 'c');
    layout.move('a', { root: true, side: 'left' });
    assert(layout.tree().children[0].tabs.join() === 'a' && layout.instanceIds().length === 3);
    doc.undo();
    assert(layout.findPanelOf('a') === first, 'undo did not restore the move');
});

test('layout: the only window of the workspace dropped on the workspace edge changes nothing', async () => {
    const layout = new Layout(await openDoc());
    layout.place('a');
    layout.move('a', { root: true, side: 'left' });
    assert(shape(layout) === '[a]');
});

test('bus: onDelivery tells who received a value, and stops when unsubscribed', async () => {
    const { bus, live } = await busWorkspace();
    const source = live('test-source'), sink = live('test-sink');
    bus.connect({ instance: source.id, port: 'text' }, { instance: sink.id, port: 'text' });
    const seen = [];
    const stop = bus.onDelivery((id, port) => seen.push(`${id === sink.id ? 'sink' : id}.${port}`));
    bus.publish(source.id, 'text', 'um');
    await flush();
    stop();
    bus.publish(source.id, 'text', 'dois');
    await flush();
    assert(seen.join() === 'sink.text', seen.join());
});

test('layout: flattenTree lists the instances in reading order, tabs in their order', async () => {
    const layout = new Layout(await openDoc());
    const first = layout.place('a'); layout.place('b');
    const right = layout.place('c', { panelId: first, side: 'right' });
    layout.place('d', { panelId: right, side: 'bottom' });
    assert(flattenTree(layout.tree()).join() === 'a,b,c,d', flattenTree(layout.tree()).join());
    assert(flattenTree(null).length === 0);
});

// --- workspace controller ---

const widgetManifest = { name: 'test-widget', tag: 'test-widget', title: 'Widget', version: '1.2.0', module: './w.js', config: { size: { type: 'integer', default: 1, min: 1, max: 3 } } };
const newWorkspace = async () => {
    const registry = new ComponentRegistry();
    registry.register({ manifest: widgetManifest, load: loader() });
    const doc = await openDoc();
    return new Workspace({ doc, registry, user: { id: 'urn:user:t' } });
};

test('workspace: addInstance records the instance and places it, as one undo step', async () => {
    const workspace = await newWorkspace();
    const id = workspace.addInstance('test-widget', { config: { size: 2 } });
    const record = workspace.instance(id);
    assert(record.type === 'test-widget' && record.typeVersion === '1.2.0' && record.config.size === 2 && record.createdBy === 'urn:user:t');
    assert(workspace.layout.instanceIds().join() === id);
    workspace.doc.undo();
    assert(workspace.instances().length === 0 && workspace.layout.rootId === null);
});

test('workspace: unknown type and invalid config are rejected before anything is written', async () => {
    const workspace = await newWorkspace();
    throws(() => workspace.addInstance('nope'), 'not registered');
    throws(() => workspace.addInstance('test-widget', { config: { size: 99 } }), 'out of range');
    assert(workspace.instances().length === 0 && !workspace.doc.canUndo === (workspace.doc.canUndo === false));
});

test('workspace: setConfig applies valid patches per field and returns errors for invalid ones', async () => {
    const workspace = await newWorkspace();
    const id = workspace.addInstance('test-widget');
    assert(workspace.setConfig(id, { size: 3 }).length === 0 && workspace.instance(id).config.size === 3);
    assert(workspace.setConfig(id, { size: 0 }).length === 1 && workspace.instance(id).config.size === 3);
});

test('workspace: removeInstance is undoable and keeps shared text for the undo', async () => {
    const workspace = await newWorkspace();
    const id = workspace.addInstance('test-widget');
    workspace.sharedText(id).setText('hello');
    workspace.removeInstance(id);
    assert(workspace.instance(id) === null && workspace.layout.rootId === null);
    workspace.doc.undo();
    assert(workspace.instance(id) && workspace.sharedText(id).getText() === 'hello');
});

test('workspace: sharedText notifies on change', async () => {
    const workspace = await newWorkspace();
    const id = workspace.addInstance('test-widget');
    const text = workspace.sharedText(id);
    const seen = [];
    text.onChange(value => seen.push(value));
    text.setText('a'); text.setText('ab');
    assert(seen.join() === 'a,ab');
});

test('workspace: a document from a newer schema is read-only', async () => {
    const doc = await openDoc();
    doc.set('meta.schemaVersion', 99);
    const registry = new ComponentRegistry();
    registry.register({ manifest: widgetManifest, load: loader() });
    const workspace = new Workspace({ doc, registry, user: { id: 'u' } });
    assert(workspace.readOnly);
    throws(() => workspace.addInstance('test-widget'), 'read-only');
});

// --- persistence (IndexedDB) ---

const newHost = () => new DevHost({ dbName: `agora-test-${crypto.randomUUID()}` });

test('dev host: a document survives closing and reopening the workspace', async () => {
    const host = newHost();
    const meta = await host.create('Persistente');
    const doc = await host.store.open(meta.id);
    const workspace = new Workspace({ doc, registry: Object.assign(new ComponentRegistry(), {}), user: host.identity });
    workspace.registry.register({ manifest: widgetManifest, load: loader() });
    const id = workspace.addInstance('test-widget', { config: { size: 2 } });
    workspace.sharedText(id).setText('nota');
    await doc.flush();
    assert(doc.status === 'synced', doc.status);

    host.store.forget(meta.id);                          //simulates a fresh page load
    const reopened = await host.store.open(meta.id);
    const again = new Workspace({ doc: reopened, registry: workspace.registry, user: host.identity });
    assert(again.instance(id).config.size === 2 && again.sharedText(id).getText() === 'nota' && again.layout.instanceIds().join() === id);
    await host.destroy();
});

test('indexeddb backend: the host-data cache stores, lists and deletes entries, and an old v1 database upgrades', async () => {
    const name = `agora-test-${uuid()}`;
    //a database created by the first version (no "cache" store)
    await new Promise((resolve, reject) => {
        const open = indexedDB.open(name, 1);
        open.onupgradeneeded = () => { open.result.createObjectStore('documents'); open.result.createObjectStore('workspaces', { keyPath: 'id' }); };
        open.onsuccess = () => { open.result.close(); resolve(); };
        open.onerror = () => reject(open.error);
    });
    for (const backend of [new IndexedDbBackend(name), new MemoryBackend()]) {
        await backend.putCache('k1', { value: { a: 1 }, level: 'interno' });
        await backend.putCache('k2', { value: [2], level: 'restrito' });
        assert((await backend.getCache('k1')).value.a === 1);
        assert((await backend.cacheEntries()).map(([key]) => key).sort().join() === 'k1,k2');
        await backend.deleteCache('k1');
        assert(await backend.getCache('k1') === undefined && (await backend.cacheEntries()).length === 1);
        await backend.close();
    }
});

test('dev host: catalog creates, renames, lists, archives and duplicates', async () => {
    const host = newHost();
    const a = await host.create('A');
    await host.rename(a.id, 'A2');
    assert((await host.list())[0].title === 'A2');
    const doc = await host.store.open(a.id);
    doc.set('meta.note', 'conteúdo');
    const copy = await host.duplicate(a.id);
    assert(copy.id !== a.id && copy.title === 'A2 (cópia)');
    host.store.forget(copy.id);
    const copied = await host.store.open(copy.id);
    assert(copied.get('meta.note') === 'conteúdo' && copied.get('meta.title') === 'A2 (cópia)', 'content is copied and the title is the copy\'s');
    await host.archive(a.id);
    assert((await host.list()).map(w => w.id).join() === copy.id);
    await host.destroy();
});

//fundamentos-de-arquitetura §3 / A13: the workspace must outlive the browser's storage and the server that served it
test('dev host: a workspace exported to a file opens in another profile as a new workspace, with its notes and layout', async () => {
    const { parseWorkspaceFile, WORKSPACE_FORMAT } = await import('../core/workspace/workspace_file.js');
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const mine = newHost(), other = newHost();
    const meta = await mine.create('Investigação');
    const doc = await mine.store.open(meta.id);
    const workspace = new Workspace({ doc, registry, user: { id: 'urn:user:t' } });
    const notes = workspace.addInstance('ultima-notes', { label: 'Minhas notas' });
    doc.text(['content', notes, 'text']).setText('olá, mundo');
    doc.set('meta.title', 'Investigação');

    const file = await mine.exportWorkspace(meta.id);
    const text = JSON.stringify(file);
    const plain = JSON.parse(text);                                       // readable as plain JSON, without the app
    assert(plain.format === WORKSPACE_FORMAT && plain.version === 1 && plain.workspace.title === 'Investigação', 'manifest');
    assert(plain.document.instances[notes].type === 'ultima-notes' && plain.document.content[notes].text === 'olá, mundo', 'the content itself, not a reference to the server');
    assert(plain.notIncluded.some(n => n.what === 'chat') && plain.notIncluded.some(n => /refer/.test(n.why)), 'says what is not in the file');

    const copy = await other.importWorkspace(text);                      // another profile: another IndexedDB
    assert(copy.id !== meta.id && copy.title === 'Investigação');
    const opened = await other.store.open(copy.id);
    assert(opened.get(['instances', notes, 'type']) === 'ultima-notes' && opened.text(['content', notes, 'text']).getText() === 'olá, mundo', 'notes come back');
    assert(JSON.stringify(opened.get('layout')) === JSON.stringify(doc.get('layout')), 'and the layout');
    const again = await other.importWorkspace(text);
    assert(again.id !== copy.id, 'importing twice makes two workspaces, never overwrites');

    for (const [bad, why] of [['não é json', /JSON/], ['{"format":"outro"}', /não é um workspace/], [JSON.stringify({ ...plain, version: 99 }), /versão 99.*Atualize/], [JSON.stringify({ ...plain, document: null }), /conteúdo/]]) {
        try { parseWorkspaceFile(bad); throw new Error('accepted'); } catch (error) { assert(why.test(error.message), error.message); }
    }
    //the smallest valid version-1 file, as written by hand from docs/formato-workspace.md
    const handmade = await other.importWorkspace(JSON.stringify({ format: WORKSPACE_FORMAT, version: 1, workspace: { title: 'À mão' }, document: { meta: { title: 'À mão' } } }));
    assert(handmade.title === 'À mão' && (await other.store.open(handmade.id)).get('meta.title') === 'À mão');
    await mine.destroy(); await other.destroy();
});

test('dev host: works fully in memory when IndexedDB is unavailable', async () => {
    const host = new DevHost({ backend: new MemoryBackend() });
    assert(host.persistent === false);
    const meta = await host.create('Volátil');
    const doc = await host.store.open(meta.id);
    doc.set('meta.title', 'x');
    const copy = await host.duplicate(meta.id);
    assert((await host.list()).length === 2 && copy.title === 'Volátil (cópia)');
    await host.archive(meta.id);
    assert((await host.list()).length === 1);
});

test('dev host: create() falls back to memory when IndexedDB fails', async () => {
    const original = indexedDB.open;
    indexedDB.open = () => { throw new Error('blocked'); };
    try {
        const host = await DevHost.create({ dbName: 'agora-test-blocked' });
        assert(host.persistent === false && (await host.create('ok')).title === 'ok');
    } finally { indexedDB.open = original; }
});

test('uuid works without crypto.randomUUID (insecure contexts, e.g. a LAN IP over http)', () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
        const id = uuid();
        assert(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), id);
        assert(uuid() !== id);
    } finally { Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true }); }
});

// --- markdown ---

test('markdown renders the supported constructs', () => {
    const html = renderMarkdown('# Title\n\nSome **bold** and *italic* with `code`.\n\n- a\n- b\n\n1. one\n\n[site](https://example.com)');
    for (const fragment of ['<h1>Title</h1>', '<strong>bold</strong>', '<em>italic</em>', '<code>code</code>', '<ul>', '<li>b</li>', '<ol>', 'href="https://example.com"']) {
        assert(html.includes(fragment), `missing ${fragment} in ${html}`);
    }
});

test('markdown never lets input become markup', () => {
    const html = renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))\n\n[y](https://a.com/"onmouseover="alert(1))');
    assert(!html.includes('<script') && !html.includes('<img') && !html.includes('href="javascript'), html);
    const probe = document.createElement('div');
    probe.innerHTML = html;
    const handlers = [...probe.querySelectorAll('*')].flatMap(e => e.getAttributeNames().filter(n => n.startsWith('on')));
    assert(handlers.length === 0, `event handler attributes parsed: ${handlers}`);
    assert([...probe.querySelectorAll('a')].every(a => /^https?:/.test(a.getAttribute('href'))));
});

test('markdown code blocks keep their content literal', () => {
    const html = renderMarkdown('```\n**not bold** <b>\n```');
    assert(html.includes('<pre><code>**not bold** &lt;b&gt;</code></pre>'), html);
});

// --- shell parts: workspace view, inspector, palette ---

const mountView = async ({ width = 760 } = {}) => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const doc = await openDoc();
    const workspace = new Workspace({ doc, registry, user: { id: 'urn:user:t' } });
    const view = document.createElement('agora-workspace');
    view.style.cssText = `display:block;width:${width}px;height:300px`;
    document.body.append(view);
    assert(await settleOrTimeout(view.whenLoaded()), 'view never loaded');
    view.workspace = workspace;
    await wait(50);
    return { view, workspace, registry };
};
const tabLabels = view => [...view.rootNode.querySelectorAll('.tab button.label')].map(b => b.textContent);
const instanceElement = (view, id) => view.rootNode.querySelector(`[data-instance-id="${id}"]`);

test('view: shows the empty state, then one tab per added instance with a live component inside', async () => {
    const { view, workspace } = await mountView();
    assert(view.rootNode.querySelector('.empty'), 'no empty state');
    const text = workspace.addInstance('ultima-text', { config: { text: 'olá' } });
    workspace.addInstance('ultima-notes');
    await wait(300);
    assert(tabLabels(view).join() === 'Texto,Notas', tabLabels(view).join());
    const element = instanceElement(view, text);
    assert(element && await settleOrTimeout(element.whenLoaded()));
    assert(element.rootNode.querySelector('p').textContent === 'olá');
});

test('view: a config change reaches the live component without repainting the panels', async () => {
    const { view, workspace } = await mountView();
    const id = workspace.addInstance('ultima-text', { config: { text: 'um' } });
    await wait(300);
    const element = instanceElement(view, id);
    const panel = view.rootNode.querySelector('.panel');
    workspace.setConfig(id, { text: 'dois' });
    await wait(50);
    assert(element.rootNode.querySelector('p').textContent === 'dois');
    assert(view.rootNode.querySelector('.panel') === panel, 'panels were rebuilt');
});

test('view: removing an instance disposes its element; undo brings a fresh one back', async () => {
    const { view, workspace } = await mountView();
    const id = workspace.addInstance('ultima-text');
    await wait(300);
    const element = instanceElement(view, id);
    let disposed = 0;
    element.onDispose = () => disposed++;
    workspace.removeInstance(id);
    await wait(50);
    assert(disposed === 1 && !instanceElement(view, id) && view.rootNode.querySelector('.empty'));
    workspace.doc.undo();
    await wait(300);
    assert(instanceElement(view, id) && instanceElement(view, id) !== element);
});

test('view: a source on a background tab still feeds what is connected to it', async () => {
    const { view, workspace } = await mountView();
    const table = workspace.addInstance('ultima-table');
    await wait(300);
    const text = workspace.addInstance('ultima-text');                       //same panel: the table becomes a background tab
    await wait(400);
    assert(workspace.layout.findPanelOf(table) === workspace.layout.findPanelOf(text));
    workspace.bus.connect({ instance: table, port: 'selectedRow' }, { instance: text, port: 'text' });
    const background = view.rootNode.querySelector(`[data-instance-id="${table}"]`);
    assert(background && background.closest('.tabpanel').hasAttribute('hidden'), 'the table must be mounted although its tab is hidden');
    background.rootNode.querySelector('data-table').shadowRoot.querySelector('tbody tr').click();
    await wait(200);
    assert(view.rootNode.querySelector(`[data-instance-id="${text}"]`).rootNode.querySelector('p').textContent.includes('Empresa Alfa'));
});

test('view: moving an instance between panels keeps the same element and does not dispose it', async () => {
    const { view, workspace } = await mountView();
    const a = workspace.addInstance('ultima-text');
    await wait(300);
    const b = workspace.addInstance('ultima-notes');           //a new arrival becomes the active tab, so it is mounted
    await wait(300);
    const notes = instanceElement(view, b);
    notes.onDispose = () => { throw new Error('disposed on move'); };
    workspace.moveInstance(b, { panelId: workspace.layout.findPanelOf(b), side: 'right' });
    await wait(300);
    assert(view.rootNode.querySelectorAll('.panel').length === 2);
    assert(instanceElement(view, b) === notes && instanceElement(view, a));
});

test('view: dropping a palette item on a panel edge splits it; read-only workspaces refuse drops', async () => {
    const { view, workspace } = await mountView();
    workspace.addInstance('ultima-text');
    await wait(300);
    const panel = view.rootNode.querySelector('.panel');
    const rect = panel.getBoundingClientRect();
    const transfer = new DataTransfer();
    transfer.setData('application/x-agora-component', 'ultima-notes');
    for (const type of ['dragover', 'drop']) {
        panel.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: rect.right - 4, clientY: rect.top + rect.height / 2 }));
    }
    await wait(300);
    assert(view.rootNode.querySelectorAll('.panel').length === 2 && workspace.instances().length === 2);
});

// --- detached windows: floating and other browser windows ---

const addTwo = async (view, workspace) => {
    const a = workspace.addInstance('ultima-text');
    await wait(300);
    const b = workspace.addInstance('ultima-notes');
    await wait(300);
    return { a, b };
};
const press = (target, type, x, y, extra = {}) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0, clientX: x, clientY: y, ...extra }));

test('view: floating a window moves the SAME element to a floating frame; the tab says so; docking brings it back', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    const notes = instanceElement(view, b);
    notes.onDispose = () => { throw new Error('disposed while detaching'); };
    view.float(b);
    await wait(100);
    const frame = view.rootNode.querySelector('#floats .float');
    assert(frame && frame.contains(notes) && instanceElement(view, b) === notes, 'not in the floating frame');
    assert(view.rootNode.querySelector('.detached') && view.isDetached(b));
    assert(workspace.layout.findPanelOf(b), 'the shared layout must keep it in its panel');
    view.dock(b);
    await wait(100);
    assert(view.rootNode.querySelector('.tabpanel:not([hidden])').contains(instanceElement(view, b)) && !view.rootNode.querySelector('#floats .float') && !view.isDetached(b));
});

test('view: a window floated without a rect lies fully inside the workspace, so every edge can be grabbed', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    view.float(b);
    await wait(100);
    const layer = view.rootNode.querySelector('#floats').getBoundingClientRect(), f = view.rootNode.querySelector('#floats .float').getBoundingClientRect();
    assert(f.left >= layer.left - 1 && f.top >= layer.top - 1 && f.right <= layer.right + 1 && f.bottom <= layer.bottom + 1, `outside: ${[f.left, f.top, f.right, f.bottom]} vs ${[layer.left, layer.top, layer.right, layer.bottom]}`);
});

test('float frame: the resize strips have their size without any stylesheet (a stale cached CSS must not disable them)', () => {
    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px';       //no stylesheet for the frame at all
    document.body.append(layer);
    const frame = createFloatFrame({ layer, title: 't', rect: { x: 100, y: 100, w: 400, h: 300 }, onDock() {}, onPopout() {}, onRaise() {} });
    const size = side => { const r = frame.element.querySelector(`.float-handle.${side}`).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
    assert(size('n')[0] >= 360 && size('n')[1] === 12 && size('s')[1] === 12 && size('w')[0] === 12 && size('e')[0] === 12 && size('w')[1] >= 260 && size('nw')[0] === 22 && size('se')[1] === 22, `strips: ${['n', 's', 'w', 'e', 'nw', 'se'].map(size).join(' / ')}`);
    frame.destroy(); layer.remove();
});

test('float frame: with an old stylesheet that clips the frame (overflow hidden, rounded), a point 12px inside a corner still grabs the corner', () => {
    const old = document.createElement('style');
    old.textContent = '.float { position: absolute; overflow: hidden; border-radius: .5rem; border: 1px solid #ccc; box-sizing: border-box; }';
    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px';
    document.head.append(old); document.body.append(layer);
    const frame = createFloatFrame({ layer, title: 't', rect: { x: 100, y: 100, w: 400, h: 300 }, onDock() {}, onPopout() {}, onRaise() {} });
    const r = frame.element.getBoundingClientRect(), misses = [];
    for (const [name, x, y] of [['nw', r.left + 12, r.top + 12], ['ne', r.right - 12, r.top + 12], ['sw', r.left + 12, r.bottom - 12], ['se', r.right - 12, r.bottom - 12]]) {
        const hit = document.elementFromPoint(x, y);
        if (!hit?.classList.contains('float-handle') || hit.dataset.corner !== name) misses.push(`${name}:${hit?.className}`);
    }
    frame.destroy(); layer.remove(); old.remove();
    assert(!misses.length, `corners missed: ${misses.join(' ')}`);
});

test('view: no gap along the border of a floating window: every point within 12px of a corner, hugging the border, grabs a handle', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    view.float(b, { x: 150, y: 10, w: 400, h: 200 });
    await wait(100);
    const frame = view.rootNode.querySelector('#floats .float');
    frame.scrollIntoView();
    const r = frame.getBoundingClientRect(), root = frame.getRootNode();
    const misses = [];
    for (const [name, sx, sy, ox, oy] of [['nw', r.left, r.top, 1, 1], ['ne', r.right, r.top, -1, 1], ['sw', r.left, r.bottom, 1, -1], ['se', r.right, r.bottom, -1, -1]]) {
        for (let t = 1; t <= 12; t++) for (const [dx, dy] of [[t, 2], [2, t]]) {
            const hit = root.elementFromPoint(sx + ox * dx, sy + oy * dy);
            if (!hit?.classList.contains('float-handle')) misses.push(`${name}(${dx},${dy})`);
        }
    }
    assert(!misses.length, `gaps: ${misses.join(' ')}`);
});

test('view: a floating window resizes from all four corners and four edges, the opposite side staying put', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    view.float(b, { x: 150, y: 10, w: 400, h: 200 });
    await wait(100);
    const frame = view.rootNode.querySelector('#floats .float');
    frame.scrollIntoView();
    const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: x, clientY: y }));
    const cursors = { nw: 'nw-resize', se: 'se-resize', ne: 'ne-resize', sw: 'sw-resize', n: 'ns-resize', s: 'ns-resize', w: 'ew-resize', e: 'ew-resize' };
    for (const side of ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e']) {
        const before = frame.getBoundingClientRect();
        const west = side.includes('w'), east = side.includes('e'), north = side.includes('n'), south = side.includes('s');
        const horizontal = west || east, vertical = north || south;
        //the point to press: on the border, in the corner or the middle of the side
        const x0 = west ? before.left + 1 : east ? before.right - 1 : (before.left + before.right) / 2;
        const y0 = north ? before.top + 1 : south ? before.bottom - 1 : (before.top + before.bottom) / 2;
        const handle = frame.getRootNode().elementFromPoint(x0, y0);
        assert(handle?.classList.contains('float-handle'), `${side}: nothing to grab at the point (${handle?.className || handle?.tagName})`);
        assert(getComputedStyle(handle).cursor === cursors[side], `${side}: cursor is "${getComputedStyle(handle).cursor}", expected ${cursors[side]}`);
        fire(handle, 'pointerdown', x0, y0); fire(handle, 'pointermove', x0 + (west ? 20 : 30), y0 + (north ? 10 : 25)); fire(handle, 'pointerup', x0, y0);
        const after = frame.getBoundingClientRect();
        const dw = horizontal ? (west ? -20 : 30) : 0, dh = vertical ? (north ? -10 : 25) : 0;
        assert(Math.abs(after.width - (before.width + dw)) < 2 && Math.abs(after.height - (before.height + dh)) < 2, `${side}: size ${after.width}x${after.height}`);
        if (horizontal) assert(Math.abs((west ? after.right : after.left) - (west ? before.right : before.left)) < 2, `${side}: opposite side moved`);
        else assert(Math.abs(after.left - before.left) < 2, `${side}: x changed`);
        if (vertical) assert(Math.abs((north ? after.bottom : after.top) - (north ? before.bottom : before.top)) < 2, `${side}: opposite side moved`);
        else assert(Math.abs(after.top - before.top) < 2, `${side}: y changed`);
    }
});

test('view: closing an instance that is floating removes its frame', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    view.float(b);
    await wait(100);
    workspace.removeInstance(b);
    await wait(100);
    assert(!view.rootNode.querySelector('#floats .float'));
});

test('view: popping out moves the live element into the other window and docking brings it back; closing the window docks it', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    const frame = document.createElement('iframe');         //stands in for the browser window
    document.body.append(frame);
    view.openWindow = () => frame.contentWindow;
    const notes = instanceElement(view, b);
    assert(view.popout(b) === true);
    await wait(100);
    assert(notes.ownerDocument === frame.contentDocument && frame.contentDocument.title === 'Notas', `not moved: ${frame.contentDocument.title}`);
    assert(instanceElement(view, b) === null, 'still drawn in the main window');
    view.dock(b);
    await wait(100);
    assert(notes.ownerDocument === document && instanceElement(view, b) === notes);
    view.popout(b);
    await wait(100);
    frame.contentWindow.dispatchEvent(new Event('pagehide'));       //the person closes the window
    await wait(100);
    assert(!view.isDetached(b) && instanceElement(view, b) === notes && notes.ownerDocument === document);
    frame.remove();
});

test('view: Picture-in-Picture moves the live element in, docking brings it back, closing it docks; a refusal floats and tells the person', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    const frame = document.createElement('iframe');         //stands in for the PiP window
    document.body.append(frame);
    let asked = null;
    view.requestPip = async options => { asked = options; return frame.contentWindow; };
    assert(view.pipAvailable);
    const notes = instanceElement(view, b);
    assert(await view.pip(b) === true && asked.width > 0 && asked.height > 0);
    await wait(100);
    assert(notes.ownerDocument === frame.contentDocument && instanceElement(view, b) === null, 'not moved');
    view.dock(b);
    await wait(100);
    assert(notes.ownerDocument === document && instanceElement(view, b) === notes);
    await view.pip(b);
    await wait(100);
    frame.contentWindow.dispatchEvent(new Event('pagehide'));
    await wait(100);
    assert(!view.isDetached(b) && notes.ownerDocument === document, 'closing must dock');
    let notice = null;
    view.addEventListener('view-notice', event => { notice = event.detail.message; });
    view.requestPip = async () => { throw new Error('needs a gesture'); };
    assert(await view.pip(b) === false && notice && view.rootNode.querySelector('#floats .float'), 'a refusal must float and tell');
    frame.remove();
});

test('view: dragging a FLOATING window by its bar past the edge of the browser and letting go opens it in another browser window, where it was dropped', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    const frameWin = document.createElement('iframe');
    document.body.append(frameWin);
    let features = null;
    view.openWindow = (url, name, f) => { features = f; return frameWin.contentWindow; };
    view.float(b, { x: 100, y: 10, w: 400, h: 200 });
    await wait(100);
    view.scrollIntoView();
    const bar = view.rootNode.querySelector('#floats .float-bar');
    const fire = (type, x, y, extra = {}) => bar.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, button: 0, clientX: x, clientY: y, ...extra }));
    const r = bar.getBoundingClientRect();
    fire('pointerdown', r.left + 80, r.top + 8);
    fire('pointermove', r.left + 90, r.top + 8);
    fire('pointermove', innerWidth + 120, r.top + 8);
    assert(view.rootNode.querySelector('#floats .float.leaving') && bar.textContent.includes('Solte'), 'tells the person it will open elsewhere');
    fire('pointerup', innerWidth + 120, r.top + 8, { screenX: 2400, screenY: 300 });
    await wait(100);
    assert(features?.includes('left=') && !view.rootNode.querySelector('#floats .float') && instanceElement(view, b) === null, 'popped out');
    assert(Number(/left=(-?\d+)/.exec(features)[1]) > 1800, `opened over the drop point: ${features}`);
    view.dock(b);
    frameWin.remove();
});

test('view: letting go of a floating window inside the browser only moves it', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    let opened = false;
    view.openWindow = () => { opened = true; return null; };
    view.float(b, { x: 100, y: 10, w: 400, h: 200 });
    await wait(100);
    view.scrollIntoView();
    const bar = view.rootNode.querySelector('#floats .float-bar'), r = bar.getBoundingClientRect();
    const fire = (type, x, y) => bar.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, button: 0, clientX: x, clientY: y }));
    fire('pointerdown', r.left + 80, r.top + 8); fire('pointermove', r.left + 120, r.top + 20); fire('pointerup', r.left + 120, r.top + 20);
    await wait(50);
    assert(!opened && view.rootNode.querySelector('#floats .float'), 'still a floating window');
});

test('view: a blocked pop-up falls back to a floating window and tells the person', async () => {
    const { view, workspace } = await mountView();
    const { b } = await addTwo(view, workspace);
    let notice = null;
    view.addEventListener('view-notice', event => { notice = event.detail.message; });
    view.openWindow = () => null;
    assert(view.popout(b) === false);
    await wait(100);
    assert(notice?.includes('bloqueou') && view.rootNode.querySelector('#floats .float'));
});

test('view: dragging a tab by pointer onto another panel edge splits there; a click does not drag', async () => {
    const { view, workspace } = await mountView();
    const { a, b } = await addTwo(view, workspace);
    view.scrollIntoView();                                  //earlier tests leave views stacked below the window; "outside the window" is real here
    const tab = view.rootNode.querySelector(`.tab[data-id="${b}"]`);
    const t = tab.getBoundingClientRect();
    press(tab, 'pointerdown', t.left + 5, t.top + 5);
    press(tab, 'pointerup', t.left + 5, t.top + 5);
    assert(view.rootNode.querySelectorAll('.panel').length === 1, 'a click moved something');
    const area = view.rootNode.querySelector('#root').getBoundingClientRect();
    press(tab, 'pointerdown', t.left + 5, t.top + 5);
    press(tab, 'pointermove', t.left + 40, t.top + 40);
    press(tab, 'pointermove', area.left + area.width * 0.9, area.top + area.height * 0.5);
    const hint = view.rootNode.querySelector('#hint');
    assert(!hint.hidden && view.hasAttribute('dragging'), 'no drop highlight while dragging');
    press(tab, 'pointerup', area.left + area.width * 0.9, area.top + area.height * 0.5);
    await wait(300);
    assert(view.rootNode.querySelectorAll('.panel').length === 2 && !view.hasAttribute('dragging') && view.rootNode.querySelector('#hint').hidden);
    assert(workspace.layout.findPanelOf(a) !== workspace.layout.findPanelOf(b));
});

test('view: dragging a tab onto the tab bar of its own panel reorders; releasing outside the browser window pops it out', async () => {
    const { view, workspace } = await mountView();
    const { a, b } = await addTwo(view, workspace);
    view.scrollIntoView();
    const panelId = workspace.layout.findPanelOf(a);
    assert(workspace.layout.panel(panelId).tabs.join() === `${a},${b}`);
    const tab = view.rootNode.querySelector(`.tab[data-id="${b}"]`);
    const first = view.rootNode.querySelector(`.tab[data-id="${a}"]`).getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    press(tab, 'pointerdown', t.left + 5, t.top + 5);
    press(tab, 'pointermove', first.left + 2, first.top + 5);
    press(tab, 'pointerup', first.left + 2, first.top + 5);
    await wait(300);
    assert(workspace.layout.panel(panelId).tabs.join() === `${b},${a}`, workspace.layout.panel(panelId).tabs.join());

    const frame = document.createElement('iframe');
    document.body.append(frame);
    let features = null;
    view.openWindow = (url, name, f) => { features = f; return frame.contentWindow; };
    const moved = view.rootNode.querySelector(`.tab[data-id="${a}"]`);
    const m = moved.getBoundingClientRect();
    press(moved, 'pointerdown', m.left + 5, m.top + 5);
    press(moved, 'pointermove', -30, m.top + 5);
    assert(view.rootNode.querySelector('.ghost')?.textContent.includes('outra janela'));
    press(moved, 'pointerup', -30, m.top + 5, { screenX: 1500, screenY: 300 });
    await wait(200);
    assert(view.isDetached(a) && /left=1\d\d\d/.test(features ?? ''), `not popped out: ${features}`);
    frame.remove();
});

test('view: a personal window floats, goes to another window and hides without leaving the element behind; it is not an instance', async () => {
    const { view, workspace } = await mountView();
    const park = document.createElement('div');
    const element = document.createElement('div');
    element.textContent = 'chamada';
    park.append(element);
    const events = [];
    view.addEventListener('personal-change', event => events.push(event.detail.shown));
    view.showPersonal('shell:call', { title: 'Chamada', element, park });
    assert(view.isDetached('shell:call') && view.rootNode.querySelector('#floats .float .float-title').textContent === 'Chamada' && view.rootNode.querySelector('#floats').contains(element));
    assert(workspace.instances().length === 0 && view.selectedId === null, 'it is not part of the document');
    await wait(50);
    assert(view.rootNode.querySelector('#floats .float'), 'a repaint must not drop it');

    const frame = document.createElement('iframe');
    document.body.append(frame);
    view.openWindow = () => frame.contentWindow;
    assert(view.popout('shell:call') === true && element.ownerDocument === frame.contentDocument && !view.rootNode.querySelector('#floats .float'));
    frame.contentWindow.dispatchEvent(new Event('pagehide'));       //the person closes that window: the call is only hidden
    await wait(50);
    assert(!view.isDetached('shell:call') && park.contains(element) && element.ownerDocument === document, 'parked again');
    view.showPersonal('shell:call', { title: 'Chamada', element, park });
    view.hidePersonal('shell:call');
    assert(park.contains(element) && !view.isPersonalShown('shell:call') && !view.rootNode.querySelector('#floats .float'), 'hidden: parked, nothing left behind');
    frame.remove();
});

//Bug: with more tabs than fit, the last ones could not be reached (hidden scrollbar, the wheel did not scroll sideways,
//a repaint reset the strip to the start) — a newly docked call looked like it had no tab at all.
test('view: with more tabs than fit, "+N" counts the hidden ones, the newest tab is in view, the wheel scrolls and ⋯ lists them all', async () => {
    const { view, workspace } = await mountView({ width: 760 });
    const ids = [];
    for (let i = 0; i < 13; i++) ids.push(workspace.addInstance(i % 2 ? 'ultima-notes' : 'ultima-text'));
    await wait(400);
    ids.push(workspace.addInstance('ultima-text'));          //arrives later, like a docked call: it becomes the active tab
    await wait(300);
    const strip = view.rootNode.querySelector('.tabs');
    const more = view.rootNode.querySelector('.more-tabs');
    assert(strip.scrollWidth > strip.clientWidth, 'the test needs more tabs than fit');
    assert(!more.hidden && /^\+\d+$/.test(more.textContent) && Number(more.textContent.slice(1)) > 0, `"+N": ${more.hidden ? 'hidden' : more.textContent}`);
    const inView = id => { const s = strip.getBoundingClientRect(), t = strip.querySelector(`.tab[data-id="${id}"]`).getBoundingClientRect(); return t.left >= s.left - 1 && t.right <= s.right + 1; };
    const activeId = strip.querySelector('[aria-selected="true"]')?.closest('.tab')?.dataset.id;
    assert(inView(ids.at(-1)) && strip.classList.contains('more-left'), `the newest (active) tab is scrolled into view: active=${activeId === ids.at(-1) ? 'newest' : ids.indexOf(activeId)} scrollLeft=${strip.scrollLeft} sw=${strip.scrollWidth} cw=${strip.clientWidth} classes=${strip.className}`);

    //a repaint (any document change) keeps the strip where it was
    const left = strip.scrollLeft;
    workspace.addInstance('ultima-text', { target: { panelId: workspace.layout.findPanelOf(ids[0]), side: 'right' } });
    await wait(300);
    const again = view.rootNode.querySelector('.tabs');
    assert(Math.abs(again.scrollLeft - left) <= 1, `scroll reset by a repaint: ${again.scrollLeft} vs ${left}`);

    //the wheel scrolls sideways
    again.scrollLeft = 0;
    again.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
    assert(again.scrollLeft > 0, 'the wheel moved the strip');

    //⋯ lists every tab of the panel; choosing one shows it
    view.rootNode.querySelector('.panel-menu').click();
    const listed = [...view.rootNode.querySelectorAll('.menu .menu-tab')];
    assert(listed.length === 14 && listed.filter(b => b.getAttribute('aria-checked') === 'true').length === 1, `listed ${listed.length}`);
    listed[0].click();
    await wait(100);
    const strip2 = view.rootNode.querySelector('.tabs');
    assert(strip2.querySelector(`.tab[data-id="${ids[0]}"] [aria-selected="true"]`), 'the chosen tab is active');
    const s = strip2.getBoundingClientRect(), t = strip2.querySelector(`.tab[data-id="${ids[0]}"]`).getBoundingClientRect();
    assert(t.left >= s.left - 1 && t.right <= s.right + 1, 'and scrolled into view');
    view.remove();
});

test('view: "Reacoplar" on the floating call puts it in a tab, with or without panels in the workspace', async () => {
    for (const withPanels of [true, false]) {
        const { view, workspace } = await mountView();
        if (withPanels) await addTwo(view, workspace);
        const park = document.createElement('div');
        const element = document.createElement('div');
        element.textContent = 'chamada';
        park.append(element);
        view.showPersonal('shell:call', { title: 'Chamada', element, park });
        await wait(50);
        view.dock('shell:call');
        await wait(100);
        assert(tabLabels(view).includes('Chamada'), `${withPanels ? 'with' : 'without'} panels: tabs are ${JSON.stringify(tabLabels(view))}`);
        assert(view.rootNode.querySelector('.tabpanel:not([hidden])')?.contains(element), `${withPanels ? 'with' : 'without'} panels: the call is not shown`);
        view.hidePersonal('shell:call');
    }
});

test('view: a personal window docks beside a panel as a tab or a split, only for this person, and never touches the document', async () => {
    const { view, workspace } = await mountView();
    const { a, b } = await addTwo(view, workspace);
    const panelId = workspace.layout.findPanelOf(a);
    const before = JSON.stringify(workspace.doc.get('layout'));
    const park = document.createElement('div');
    const element = document.createElement('div');
    element.textContent = 'chamada';
    park.append(element);
    view.showPersonal('shell:call', { title: 'Chamada', element, park });
    view.dockPersonal('shell:call', { panelId, side: 'center' });
    await wait(100);
    assert(!view.rootNode.querySelector('#floats .float') && view.rootNode.querySelector('.tabpanel:not([hidden])').contains(element), 'a tab of that panel, active');
    assert(tabLabels(view).includes('Chamada') && view.isPersonalShown('shell:call') && !view.isDetached('shell:call'));

    view.dockPersonal('shell:call', { panelId, side: 'right' });
    await wait(100);
    assert(view.rootNode.querySelectorAll('.panel').length === 2, 'a split of its own');
    assert(JSON.stringify(workspace.doc.get('layout')) === before && !workspace.doc.get('instances.shell:call'), 'the shared document is untouched');

    //dragging an instance onto the personal panel lands in the real panel it hangs from
    const tab = view.rootNode.querySelector(`.tab[data-id="${a}"]`);
    view.scrollIntoView();
    const personalPanel = [...view.rootNode.querySelectorAll('.panel')].find(p => p.contains(element));
    const r = personalPanel.getBoundingClientRect(), t = tab.getBoundingClientRect();
    press(tab, 'pointerdown', t.left + 5, t.top + 5);
    press(tab, 'pointermove', r.left + r.width / 2, r.top + r.height * 0.6);
    press(tab, 'pointerup', r.left + r.width / 2, r.top + r.height * 0.6);
    await wait(200);
    assert(workspace.layout.panel(panelId) && workspace.layout.findPanelOf(a) === panelId, 'no document change aimed at a panel that only exists for me');

    //its panel goes away from under it: it floats instead of vanishing
    workspace.removeInstance(a); workspace.removeInstance(b);
    await wait(200);
    assert(view.isPersonalShown('shell:call') && (view.isDetached('shell:call') || view.rootNode.contains(element) || view.rootNode.querySelector('.panel')), 'still shown');

    view.hidePersonal('shell:call');
    await wait(50);
    assert(park.contains(element) && !view.rootNode.querySelector('.panel'), 'hidden again');
});

test('call window: one window per person while I am in the call, composed with the same docking as the rest', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const call = newCall();
    const ana = call.join('Ana'), bia = call.join('Bia');
    const element = document.createElement('agora-call');
    element.style.cssText = 'display:block;width:520px;height:420px';
    document.body.append(element);
    await element.init({ parent: { conference: ana.room, transcript: null, transcriber: null, user: ana.user, id: 'w-call' }, registry });
    const view = element.rootNode.querySelector('agora-workspace');
    const people = () => element.workspace.instances().filter(i => i.type === 'ultima-call-person');
    assert(view.hidden && people().length === 0, `out of the call: no windows (${view.hidden} ${people().length})`);

    await ana.room.join({}); await bia.room.join({});
    await wait(100);
    assert(!view.hidden && people().length === 2 && people().map(i => i.label).sort().join() === 'Ana,Bia', people().map(i => i.label).join());
    assert(view.rootNode.querySelectorAll('.panel').length === 2, `each person in a panel of their own (${view.rootNode.querySelectorAll('.panel').length})`);
    const bob = view.rootNode.querySelector(`[data-instance-id="${people().find(i => i.label === 'Bia').id}"]`);
    assert(bob && await untilTrue(() => bob.rootNode?.querySelector('.tile')), `the tile is drawn (${!!bob})`);

    view.float(people().find(i => i.label === 'Bia').id);
    await wait(100);
    assert(view.rootNode.querySelector('#floats .float')?.contains(bob), 'a person can float out of the call window too');

    await bia.room.leave();
    await wait(100);
    assert(people().length === 1 && !view.rootNode.querySelector('#floats .float'), `whoever leaves loses their window (${people().length} ${!!view.rootNode.querySelector('#floats .float')})`);
    element.dispose(); element.remove();
    ana.room.destroy(); bia.room.destroy();
});

test('compact: a narrow workspace shows ONE window at a time with a bar; the same elements, not recreated, come back when it widens', async () => {
    const { view, workspace } = await mountView({ width: 760 });
    const { a, b } = await addTwo(view, workspace);
    const text = instanceElement(view, a), notes = instanceElement(view, b);
    text.onDispose = notes.onDispose = () => { throw new Error('disposed by a change of presentation'); };
    assert(!view.compact && !view.rootNode.querySelector('.compact-bar'), 'wide: the docking presentation');

    view.style.width = '390px';
    assert(await untilTrue(() => view.compact && view.rootNode.querySelector('.compact-bar')), 'narrow: compact');
    await wait(100);
    const visible = () => [...view.rootNode.querySelectorAll('.compact-stage > .tabpanel')].filter(p => !p.hidden).map(p => p.dataset.id);
    assert(visible().join() === b, `the newest window is the one shown (${visible()})`);
    assert(instanceElement(view, a) === text && instanceElement(view, b) === notes, 'the live elements were moved, not recreated');
    assert(view.rootNode.querySelectorAll('.compact-tab').length === 2 && view.rootNode.querySelector('.compact-tab[aria-selected="true"]').dataset.id === b);

    notes.dataset.mark = 'kept';
    view.rootNode.querySelector(`.compact-tab[data-id="${a}"]`).click();
    assert(visible().join() === a && instanceElement(view, b) === notes && notes.dataset.mark === 'kept', 'switching only flips what is visible');
    assert(view.selectedId === a, 'and tells the inspector');

    view.style.width = '760px';
    assert(await untilTrue(() => !view.compact && view.rootNode.querySelector('.panel')), 'wide again');
    await wait(100);
    assert(instanceElement(view, a) === text && instanceElement(view, b) === notes && view.rootNode.querySelectorAll('.panel').length === 1);
    view.remove();
});

test('compact: a floating window is shown in the list while narrow and floats again when wide; the document is never touched', async () => {
    const { view, workspace } = await mountView({ width: 760 });
    const { b } = await addTwo(view, workspace);
    view.float(b);
    await wait(100);
    const before = JSON.stringify(workspace.doc.get('layout'));
    view.style.width = '390px';
    assert(await untilTrue(() => view.compact));
    await wait(100);
    const notes = instanceElement(view, b);
    assert(view.rootNode.querySelector('.compact-stage').contains(notes), 'in the list while narrow');
    view.style.width = '760px';
    assert(await untilTrue(() => !view.compact && view.rootNode.querySelector('#floats .float')?.contains(instanceElement(view, b))), 'floating again');
    assert(JSON.stringify(workspace.doc.get('layout')) === before);
    view.remove();
});

test('compact: the sheet lists every window and renames, closes and asks to add; a viewer cannot change anything', async () => {
    const { view, workspace } = await mountView({ width: 390 });
    const { a, b } = await addTwo(view, workspace);
    let addAsked = 0;
    view.addEventListener('compact-add', () => addAsked++);
    assert(await untilTrue(() => view.compact && view.rootNode.querySelector('.compact-more')));
    view.rootNode.querySelector('.compact-more').click();
    await wait(50);
    const sheet = () => view.rootNode.querySelector('.sheet');
    assert(sheet() && sheet().querySelectorAll('li').length === 2, 'the list of all windows');

    sheet().querySelector('button[aria-label^="Renomear"]').click();
    await wait(50);
    const input = sheet().querySelector('input.rename');
    input.value = 'Minha anotação';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await wait(100);
    assert(workspace.instances().some(i => i.label === 'Minha anotação'), 'renamed in the document');

    view.rootNode.querySelector('.compact-more').click();
    await wait(50);
    sheet().querySelector('.add').click();
    await wait(50);
    assert(addAsked === 1 && !sheet(), 'asks the shell for the palette and closes');

    view.rootNode.querySelector('.compact-more').click();
    await wait(50);
    sheet().querySelector('button[aria-label^="Fechar "]:not([aria-label="Fechar lista"])').click();
    await wait(100);
    assert(workspace.instances().length === 1);

    workspace.doc.role = 'viewer';
    view.rootNode.querySelector('.compact-more').click();
    await wait(100);
    assert(!sheet()?.querySelector('.add') && !sheet()?.querySelector('button[aria-label^="Renomear"]'), 'read-only: no rename, close or add');
    view.remove();
});

test('compact: a window that receives a value while hidden gets a dot, cleared when looked at; windows never seen get none', async () => {
    const { view, workspace } = await mountView({ width: 390 });
    const table = workspace.addInstance('ultima-table');
    await wait(300);
    const graph = workspace.addInstance('ultima-graph');
    await wait(300);
    assert(await untilTrue(() => view.compact && view.rootNode.querySelector('.compact-tab')));
    const dot = id => !!view.rootNode.querySelector(`.compact-tab[data-id="${id}"] .activity`);
    workspace.bus.connect({ instance: table, port: 'graph' }, { instance: graph, port: 'graph' });
    workspace.bus.publish(table, 'graph', { nodes: [{ id: 'a', label: 'A' }], edges: [] });
    await wait(150);
    assert(!dot(table) && !dot(graph), 'the graph is the one shown; the table was never looked at');
    view.showWindow(table);
    view.showWindow(graph);                                 //both seen; the graph is now shown
    view.showWindow(table);                                 //the graph is hidden
    workspace.bus.publish(table, 'graph', { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [] });
    await wait(150);
    assert(dot(graph), 'news in a hidden window');
    view.showWindow(graph);
    assert(!dot(graph), 'looking clears it');
    view.remove();
});

test('view: an unknown component type is kept as a notice and its config is preserved', async () => {
    const { view, workspace } = await mountView();
    workspace.doc.set('instances.cmp-x', { type: 'ghost-widget', typeVersion: '9.0.0', label: 'Fantasma', config: { keep: 1 }, createdBy: 'u', createdVia: 'palette' });
    workspace.layout.place('cmp-x');
    await wait(300);
    assert(view.rootNode.querySelector('.notice.error')?.textContent.includes('ghost-widget'));
    assert(workspace.instance('cmp-x').config.keep === 1);
});

test('inspector: builds fields from the manifest and rejects invalid values', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const workspace = new Workspace({ doc: await openDoc(), registry, user: { id: 'u' } });
    const id = workspace.addInstance('ultima-text', { config: { text: 'x' } });
    const inspector = document.createElement('agora-inspector');
    document.body.append(inspector);
    assert(await settleOrTimeout(inspector.whenLoaded()));
    inspector.workspace = workspace;
    inspector.selectedId = id;
    await wait(50);
    const root = inspector.rootNode;
    assert(root.querySelector('textarea') && root.querySelector('select'), 'fields not generated');
    const select = root.querySelector('select');
    select.value = 'large';
    select.dispatchEvent(new Event('change'));
    assert(workspace.instance(id).config.size === 'large');
    assert(workspace.setConfig(id, { size: 'huge' }).length === 1 && workspace.instance(id).config.size === 'large');
    inspector.selectedId = null;
    await wait(50);
    assert(root.querySelector('.empty'));
});

// --- the contract suite: every component of the catalog (acceptance criterion 19) ---

const servicesFor = (manifest, emitted) => {
    const capabilities = manifest.capabilities ?? [];
    const services = {};
    if (capabilities.includes('connectable')) { services.emit = (port, value) => emitted.push([port, value]); services.ports = { value: () => undefined }; }
    if (capabilities.includes('shared-content')) {
        let text = '';
        services.shared = { getText: () => text, setText: next => { text = next; }, onChange: () => () => {}, canEdit: true };
    }
    if (capabilities.includes('presence-aware')) services.presence = { setActivity: () => {} };
    if (capabilities.includes('domain-data')) services.domain = { get: async () => ({ results: [] }), forWorkspace() { return this; } };
    if (capabilities.includes('conference')) services.conference = new MeshProvider({ mediaDevices: null }).connect({ roomId: 'contract', me: { id: 'u', name: 'U' }, signaling: { clientId: 1, send: () => false, onSignal: () => () => {} }, presence: { local: {}, setLocal() {}, peers: () => [], onPeers: () => () => {} } });
    if (capabilities.includes('transcript')) {
        services.transcript = new TranscriptClient({ me: { id: 'u', name: 'U' } });
        services.transcriber = new Transcriber({ engine: { supported: true, load: async () => {}, start: () => ({ stop() {} }) }, client: services.transcript, storage: null,
            room: { on: () => () => {}, joined: false, localAudioTrack: null, setTranscribing() {} } });
    }
    if (capabilities.includes('chat')) services.chat = new ChatClient({ workspaceId: 'contract', me: { id: 'u', name: 'U' }, send: () => false });
    services.setConfig = () => [];
    return services;
};

test('contract: every component of the catalog honours the AgoraComponent contract', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const manifests = registry.list();
    for (const name of ['ultima-text', 'ultima-notes', 'ultima-table', 'ultima-graph', 'ultima-chat', 'ultima-conference', 'ultima-transcript', 'ultima-whisper', 'ultima-recordings']) assert(manifests.some(m => m.name === name), `the catalog lost ${name}`);

    for (const manifest of manifests) {
        const label = manifest.name;
        assert(validateManifest(manifest).length === 0, `${label}: manifest invalid`);
        assert(manifest.name === manifest.tag && /^\d+\.\d+\.\d+$/.test(manifest.version), `${label}: name/tag/version`);

        const Component = await registry.load(manifest.name);
        assert(customElements.get(manifest.tag) === Component, `${label}: custom element not defined by the registry`);

        const emitted = [];
        const element = document.createElement(manifest.tag);
        assert(element.attach && element.deliverInput && element.invokeAction && element.dispose, `${label}: is not an AgoraComponent`);
        element.attach({ instanceId: `contract-${label}`, manifest, config: {}, services: servicesFor(manifest, emitted) });
        element.style.cssText = 'display:block;width:400px;height:300px';
        document.body.append(element);
        assert(await settleOrTimeout(element.whenLoaded(), 3000), `${label}: never finished loading`);
        await wait(150);

        //Defaults come from the manifest, and nothing outside it
        const configKeys = Object.keys(element.config);
        assert(configKeys.every(key => key in (manifest.config ?? {})), `${label}: config has keys the manifest does not declare: ${configKeys}`);

        //It only emits what it declared, and what it emits is valid for the declared type
        for (const [port, value] of emitted) {
            assert(manifest.outputs?.[port], `${label}: emitted "${port}", which is not a declared output`);
            const problem = registry.types.validate(manifest.outputs[port].type, value);
            assert(!problem, `${label}.${port}: ${problem}`);
        }

        //Inputs tolerate "nothing" (a disconnected port) and every declared action exists
        for (const port of Object.keys(manifest.inputs ?? {})) { element.deliverInput(port, undefined); }
        for (const [name, spec] of Object.entries(manifest.actions ?? {})) {
            let result;
            try { result = await element.invokeAction(name); } catch (error) { assert(!(error instanceof TypeError), `${label}.${name}: ${error.message}`); continue; }
            if (spec.produces && result !== undefined) assert(!registry.types.validate(spec.produces, result), `${label}.${name}: result is not a ${spec.produces}`);
        }
        try { element.invokeAction('no-such-action'); throw new Error('accepted'); } catch (error) { assert(error.message.includes('unknown action'), `${label}: ${error.message}`); }

        //The agent context is small and plain JSON
        const context = element.describeContext();
        const json = JSON.stringify(context);
        assert(json !== undefined && json.length < 2000 && JSON.stringify(JSON.parse(json)) === json, `${label}: describeContext is not small, plain JSON`);

        //Capabilities it did not declare stay closed (R-CAP-1)
        for (const [service, capability] of [['shared', 'shared-content'], ['chat', 'chat'], ['conference', 'conference'], ['transcript', 'transcript'], ['transcriber', 'transcript'], ['domain', 'domain-data'], ['presence', 'presence-aware']]) {
            if (!(manifest.capabilities ?? []).includes(capability)) { try { void element[service]; throw new Error('open'); } catch (error) { assert(error.message.includes(capability), `${label}: "${service}" must need "${capability}"`); } }
        }

        element.dispose();
        element.remove();
    }
});

// --- chat ---

const msg = (seq, author, body, extra = {}) => ({ id: `m${seq}`, seq, clientId: `c${seq}`, author: { id: author, name: author }, body, mentions: [], createdAt: new Date(2026, 9, 5, 10, seq).toISOString(), ...extra });
const newChat = (over = {}) => {
    const sent = [];
    let connected = over.connected ?? true;
    const chat = new ChatClient({
        workspaceId: over.workspaceId ?? 'w1', me: { id: 'me', name: 'Maria Souza' }, storage: over.storage ?? null,
        send: request => { if (!connected) return false; sent.push(request); return true; }, canWrite: () => over.canWrite ?? true, available: () => over.available ?? true,
    });
    return { chat, sent, connect: value => { connected = value; } };
};

test('chat client: sending is optimistic, goes through an outbox, and the confirmation replaces the pending copy (no duplicate)', async () => {
    const { chat, sent, connect } = newChat({ connected: false });
    const clientId = chat.send('oi, tudo bem?');
    assert(chat.messages.length === 1 && chat.messages[0].pending === 'pending' && sent.length === 0, 'offline: pending, nothing sent');
    connect(true); chat.flush();
    assert(sent.length === 1 && sent[0].clientId === clientId && chat.messages[0].pending === 'sending');
    chat.receive({ type: 'message', message: msg(1, 'me', 'oi, tudo bem?', { clientId }) });
    assert(chat.messages.length === 1 && !chat.messages[0].pending && chat.messages[0].id === 'm1', 'confirmed, not duplicated');
    chat.receive({ type: 'message', message: msg(1, 'me', 'oi, tudo bem?', { clientId }) });
    assert(chat.messages.length === 1, 'a repeated delivery changes nothing');
});

test('chat client: refusals are shown on the message; rate limiting just waits; empty and read-only are refused up front', async () => {
    const { chat } = newChat();
    const id = chat.send('algo');
    chat.receive({ type: 'error', ref: id, code: 'forbidden', message: 'Seu papel só permite ler o chat.' });
    assert(chat.messages[0].pending === 'failed' && chat.messages[0].error.includes('só permite ler'));
    chat.retry(id);
    assert(chat.messages[0].pending === 'sending');
    chat.receive({ type: 'error', ref: id, code: 'rate', message: 'devagar' });
    assert(chat.messages[0].pending === 'pending' && !chat.messages[0].error, 'rate: kept, will go out later');
    chat.discard(id);
    assert(chat.messages.length === 0);
    try { chat.send('   '); throw new Error('accepted'); } catch (error) { assert(error.message.includes('vazia')); }
    const viewer = newChat({ canWrite: false }).chat;
    try { viewer.send('x'); throw new Error('accepted'); } catch (error) { assert(error.message.includes('só permite ler')); }
});

test('chat client: unread and mentions count what others wrote since you last read; your own never count', async () => {
    const { chat } = newChat();
    chat.receive({ type: 'history', messages: [msg(1, 'ana', 'bom dia'), msg(2, 'ana', 'veja', { mentions: ['maria'] }), msg(3, 'me', 'ok'), msg(4, 'bia', 'e @mariasouza?', { mentions: ['mariasouza'] }), msg(5, 'ana', 'para outra', { mentions: ['joao'] })], hasMore: true });
    assert(chat.unread === 4 && chat.unreadMentions === 2, `${chat.unread}/${chat.unreadMentions}`);
    assert(chat.mentionsMe({ mentions: ['mariasouza'] }) && chat.mentionsMe({ mentions: ['maria'] }) && !chat.mentionsMe({ mentions: ['mario'] }));
    chat.receive({ type: 'deleted', message: msg(5, 'ana', '', { deletedAt: 'x' }) });
    assert(chat.unread === 3, 'a deleted message is no longer unread');
    chat.markRead();
    assert(chat.unread === 0 && chat.lastRead === 5);
});

test('chat client: the history lives on this device (chat reads offline) together with the unsent messages and what was read', async () => {
    const backend = new MemoryBackend();
    const first = newChat({ storage: backend, connected: false });
    first.chat.receive({ type: 'history', messages: [msg(1, 'ana', 'guardada aqui')], hasMore: false });
    first.chat.markRead();
    first.chat.send('escrita no avião');
    await wait(50);
    const reopened = newChat({ storage: backend, connected: false });
    await reopened.chat.ready;
    assert(reopened.chat.messages.map(m => m.body).join('|') === 'guardada aqui|escrita no avião', reopened.chat.messages.map(m => m.body).join('|'));
    assert(reopened.chat.messages[1].pending === 'pending' && reopened.chat.lastRead === 1);
    reopened.connect(true); reopened.chat.onConnected();
    assert(reopened.sent.some(r => r.type === 'history') && reopened.sent.some(r => r.type === 'send' && r.body === 'escrita no avião'), 'on reconnect: ask for what was missed, send what waited');
    assert((await backend.cacheEntries()).length === 0, 'chat is not host data: the classification cache policy never touches it');
});

test('chat client: history from the server wins over what we had (edits and deletions made while away)', async () => {
    const { chat } = newChat();
    chat.receive({ type: 'history', messages: [msg(1, 'ana', 'versão antiga'), msg(2, 'ana', 'vai sumir')], hasMore: false });
    chat.receive({ type: 'history', messages: [msg(1, 'ana', 'versão nova', { editedAt: 'x' }), msg(2, 'ana', '', { deletedAt: 'y' }), msg(3, 'bia', 'chegou')], hasMore: false });
    assert(chat.messages.map(m => m.body).join('|') === 'versão nova||chegou' && chat.messages[1].deletedAt);
});

const mountChat = async (chat) => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-chat');
    const element = document.createElement('ultima-chat');
    element.style.cssText = 'display:block;width:320px;height:360px';
    element.attach({ instanceId: 'chat-test', manifest: registry.getManifest('ultima-chat'), config: {}, services: { chat } });
    document.body.append(element);
    assert(await settleOrTimeout(element.whenLoaded()));
    await element.view.whenReady();
    await chat.ready;
    await wait(40);
    return element;
};

test('chat component: renders safely (no input becomes markup), highlights mentions of you, and marks edited/removed', async () => {
    const { chat } = newChat();
    chat.receive({ type: 'history', messages: [
        msg(1, 'ana', '<img src=x onerror=alert(1)> **negrito** e [link](https://example.com) [x](javascript:alert(1))'),
        msg(2, 'bia', 'oi @maria e @mariasouza, não @mariana', { mentions: ['maria', 'mariasouza', 'mariana'] }),
        msg(3, 'ana', 'corrigida', { editedAt: 'x' }), msg(4, 'ana', '', { deletedAt: 'y' }),
    ], hasMore: false });
    const element = await mountChat(chat);
    const log = element.view.shadowRoot.querySelector('#log');
    assert(!log.querySelector('img') && !log.querySelector('script'), 'HTML typed by someone is text, not markup');
    assert(log.querySelector('strong')?.textContent === 'negrito' && log.querySelector('a[href="https://example.com"]'));
    assert(![...log.querySelectorAll('a')].some(a => a.getAttribute('href').startsWith('javascript')), 'only http(s) links');
    const marks = [...log.querySelectorAll('mark')].map(m => m.textContent);
    assert(marks.join() === '@maria,@mariasouza', `mentions of me highlighted, not @mariana: ${marks}`);
    assert(log.querySelector('.mentions-me') && log.textContent.includes('(editada)') && log.textContent.includes('Mensagem removida'));
    assert(log.querySelector('.divider')?.textContent === 'Novas mensagens', 'where the unread start');
    element.remove();
});

test('chat component: Enter sends, Shift+Enter does not; pending and failed messages offer their actions; own messages can be edited and removed', async () => {
    const { chat, sent } = newChat();
    const element = await mountChat(chat);
    const text = element.view.shadowRoot.querySelector('#text');
    text.value = 'primeira linha';
    text.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }));
    assert(sent.length === 0 && text.value === 'primeira linha', 'Shift+Enter is a new line, not a send');
    text.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    assert(sent.length === 1 && sent[0].body === 'primeira linha' && text.value === '', 'Enter sends and clears');
    await wait(30);
    assert(element.view.shadowRoot.querySelector('.state').textContent === 'Enviando…');

    chat.receive({ type: 'error', ref: sent[0].clientId, code: 'forbidden', message: 'Seu papel só permite ler o chat.' });
    await wait(30);
    const failed = element.view.shadowRoot.querySelector('.failed-actions');
    assert(failed && [...failed.querySelectorAll('button')].map(b => b.textContent).join() === 'Tentar de novo,Descartar');
    [...failed.querySelectorAll('button')].find(b => b.textContent === 'Descartar').click();
    await wait(30);
    assert(!element.view.shadowRoot.querySelector('.failed-actions'));

    chat.receive({ type: 'message', message: msg(7, 'me', 'minha mensagem') });
    chat.receive({ type: 'message', message: msg(8, 'ana', 'da Ana') });
    await wait(40);
    const own = element.view.shadowRoot.querySelector('[data-id="m7"]'), others = element.view.shadowRoot.querySelector('[data-id="m8"]');
    assert([...own.querySelectorAll('.actions button')].map(b => b.textContent).join() === 'Editar,Remover');
    assert(!others.querySelector('.actions button'), 'nobody else\'s message can be edited or removed from here');
    sent.length = 0;
    [...own.querySelectorAll('.actions button')].find(b => b.textContent === 'Editar').click();
    await wait(30);
    const editor = element.view.shadowRoot.querySelector('.edit textarea');
    editor.value = 'minha mensagem corrigida';
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    assert(sent[0].type === 'edit' && sent[0].id === 'm7' && sent[0].body === 'minha mensagem corrigida');
    await wait(30);
    [...element.view.shadowRoot.querySelector('[data-id="m7"]').querySelectorAll('.actions button')].find(b => b.textContent === 'Remover').click();
    assert(sent[1].type === 'delete' && sent[1].id === 'm7');
    element.remove();
});

test('chat component: a viewer reads without a composer; without a collaboration server it says so; with no chat service it degrades', async () => {
    const viewer = await mountChat(newChat({ canWrite: false }).chat);
    assert(viewer.view.shadowRoot.querySelector('#composer').hidden && viewer.view.shadowRoot.querySelector('#notice').textContent.includes('só permite ler'));
    viewer.remove();
    const offline = await mountChat(newChat({ available: false }).chat);
    assert(offline.view.shadowRoot.querySelector('#composer').hidden && offline.view.shadowRoot.querySelector('#notice').textContent.includes('servidor de colaboração'));
    offline.remove();

    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-chat');
    const bare = document.createElement('ultima-chat');
    bare.attach({ instanceId: 'x', manifest: registry.getManifest('ultima-chat'), config: {}, services: { chat: undefined } });
    document.body.append(bare);
    assert(await settleOrTimeout(bare.whenLoaded()));
    await bare.view.whenReady();
    assert(bare.view.shadowRoot.querySelector('#notice').textContent.includes('não está disponível'));
    bare.remove();
});

test('chat in the shell: the drawer button counts unread messages, colours mentions, and opening it marks everything read', async () => {
    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const shell = document.createElement('agora-shell');
    shell.style.cssText = 'display:block;width:900px;height:500px';
    const savedHash = location.hash;
    document.body.append(shell);
    assert(await settleOrTimeout(shell.whenLoaded()));
    await shell.init({ host, registry });
    await wait(300);
    const root = shell.shadowRoot;
    const toggle = root.querySelector('#chat-toggle'), badge = root.querySelector('#chat-badge');
    assert(!toggle.hidden, 'the host provides a chat, so the button exists');
    const chat = shell.workspace.chat;
    chat.receive({ type: 'history', messages: [msg(1, 'ana', 'oi'), msg(2, 'ana', 'veja', { mentions: [host.identity.name.toLowerCase().split(/\s+/)[0]] })], hasMore: false });
    await wait(40);
    assert(badge.textContent === '2' && !badge.hidden, `badge shows ${badge.textContent}`);
    assert(toggle.getAttribute('aria-label').includes('2 mensagem') && toggle.getAttribute('aria-label').includes('mencionando você'), toggle.getAttribute('aria-label'));
    assert(document.title.startsWith('(2)'));
    for (const pane of ['#chat-pane', '#call-pane']) assert(getComputedStyle(root.querySelector(pane)).display === 'none', `${pane} is really hidden until opened`);
    toggle.click();
    await wait(60);
    assert(!root.querySelector('#chat-pane').hasAttribute('hidden') && root.querySelector('#chat-pane ultima-chat'));
    assert(chat.unread === 0 && badge.hidden && !document.title.startsWith('('), 'opened: read, badge gone');
    shell.remove();
    history.replaceState(null, '', location.pathname + savedHash);
    await host.destroy();
});

test('shell on a desktop-width window: the palette and the inspector narrow the workspace below 720px, and it keeps tabs and drag (not one window at a time)', async () => {
    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const shell = document.createElement('agora-shell');
    shell.style.cssText = 'display:block;width:900px;height:600px';
    const savedHash = location.hash;
    document.body.append(shell);
    assert(await settleOrTimeout(shell.whenLoaded()));
    await shell.init({ host, registry });
    await wait(400);
    const view = shell.shadowRoot.querySelector('agora-workspace');
    assert(!shell.hasAttribute('compact') && view.clientWidth < 720, `setup: shell ${shell.clientWidth}px, workspace ${view.clientWidth}px`);
    assert(!view.compact && view.rootNode.querySelector('.tab'), 'a narrow workspace beside the side panels still shows tabs');
    shell.remove();
    history.replaceState(null, '', location.pathname + savedHash);
    await host.destroy();
});

test('shell on a small screen: panes are sheets one at a time with a scrim, the secondary buttons hide behind the menu, and it all comes back when wide', async () => {
    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const shell = document.createElement('agora-shell');
    shell.style.cssText = 'display:block;width:390px;height:600px';
    const savedHash = location.hash;
    document.body.append(shell);
    assert(await settleOrTimeout(shell.whenLoaded()));
    await shell.init({ host, registry });
    await wait(300);
    const root = shell.shadowRoot;
    const shown = selector => getComputedStyle(root.querySelector(selector)).display !== 'none';
    assert(await untilTrue(() => shell.hasAttribute('compact')), 'narrow: compact');
    assert(root.querySelector('agora-workspace').compact, 'and so is the workspace, by its own width');
    assert(root.querySelector('#palette-pane').hidden && root.querySelector('#inspector-pane').hidden && root.querySelector('#scrim').hidden, 'no pane covers the work');
    assert(!shown('#new') && shown('#menu') && shown('#title'), 'only the essentials, and the menu');

    root.querySelector('#menu').click();
    await wait(30);
    assert(shown('#new') && root.querySelector('#menu').getAttribute('aria-expanded') === 'true', 'the menu brings the rest');
    root.querySelector('#menu').click();

    root.querySelector('#toggle-palette').click();
    assert(!root.querySelector('#palette-pane').hidden && !root.querySelector('#scrim').hidden, 'a sheet and the scrim');
    root.querySelector('#toggle-inspector').click();
    assert(root.querySelector('#palette-pane').hidden && !root.querySelector('#inspector-pane').hidden, 'one sheet at a time');
    assert(root.querySelector('#toggle-palette').getAttribute('aria-pressed') === 'false');
    root.querySelector('#scrim').click();
    assert(root.querySelector('#inspector-pane').hidden && root.querySelector('#scrim').hidden, 'the scrim closes it');

    root.querySelector('agora-workspace').dispatchEvent(new CustomEvent('compact-add', { bubbles: true, composed: true }));
    assert(!root.querySelector('#palette-pane').hidden, '"add" in the window list opens the palette');
    const before = shell.workspace.instances().length;
    root.querySelector('agora-palette').dispatchEvent(new CustomEvent('palette-add', { bubbles: true, composed: true, detail: { type: 'ultima-text' } }));
    await wait(100);
    assert(shell.workspace.instances().length === before + 1 && root.querySelector('#palette-pane').hidden, 'adding closes the sheet: back to the work');

    shell.style.width = '1100px';
    assert(await untilTrue(() => !shell.hasAttribute('compact')), 'wide again');
    assert(!root.querySelector('#palette-pane').hidden && !root.querySelector('#inspector-pane').hidden && root.querySelector('#scrim').hidden && shown('#new'), 'the desktop layout is back');
    shell.remove();
    history.replaceState(null, '', location.pathname + savedHash);
    await host.destroy();
});

// ---- welcome workspace (D-38) ----

test('templates: a template is applied through the controller, as ONE undo step, and a bad one changes nothing', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const doc = await openDoc();
    const workspace = new Workspace({ doc, registry, user: { id: 'u' } });
    const ids = applyTemplate(workspace, WELCOME);
    assert(workspace.title === WELCOME.title && workspace.instances().length === 4 && ids.size === 4);
    assert(workspace.layout.findPanelOf(ids.get('guia')) === workspace.layout.findPanelOf(ids.get('caderno')), 'the notebook is a tab beside the guide');
    assert(workspace.layout.findPanelOf(ids.get('guia')) !== workspace.layout.findPanelOf(ids.get('tabela')), 'the table has its own panel');
    const [link, ...rest] = workspace.bus.list();
    assert(!rest.length && link.from.instance === ids.get('tabela') && link.to.instance === ids.get('grafo') && link.to.port === 'graph');
    assert(workspace.sharedText(ids.get('guia')).getText().startsWith('# Bem-vindo'), 'the guide text is in the shared document');
    doc.undo();
    assert(workspace.instances().length === 0 && workspace.bus.list().length === 0, 'one undo removes the whole template');
    throws(() => applyTemplate(workspace, { title: 'Meio', instances: [{ key: 'x', type: 'nao-existe' }] }), 'not registered');
    assert(workspace.instances().length === 0 && workspace.title === '', 'nothing half-applied');
});

test('welcome in the shell: the first visit opens it ready (the table feeds the graph), the button brings a fresh one, a reload makes no extra', async () => {
    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const shell = document.createElement('agora-shell');
    shell.style.cssText = 'display:block;width:1100px;height:600px';
    const savedHash = location.hash;
    location.hash = '';
    document.body.append(shell);
    assert(await settleOrTimeout(shell.whenLoaded()));
    await shell.init({ host, registry });
    await wait(900);
    const workspace = shell.workspace;
    assert(workspace.title === WELCOME.title && workspace.instances().length === 4, 'first visit: the welcome workspace');
    const view = shell.shadowRoot.querySelector('agora-workspace');
    const graph = view.shadowRoot.querySelector('ultima-graph');
    assert(graph.rootNode.querySelector('node-graph').shadowRoot.querySelectorAll('circle').length >= 6, 'the graph shows what the table emits');
    const notes = [...view.shadowRoot.querySelectorAll('ultima-notes')].find(n => n.shared.getText().startsWith('# Bem-vindo'));
    assert(!notes.rootNode.querySelector('#preview').hidden, 'the guide opens for reading');
    assert((await host.list()).length === 1 && !(await host.get(workspace.id)).seed, 'seeded once');
    shell.shadowRoot.querySelector('#welcome').click();
    await wait(900);
    assert((await host.list()).length === 2 && shell.workspace.id !== workspace.id && shell.workspace.instances().length === 4, 'the button makes another');
    shell.remove();
    history.replaceState(null, '', location.pathname + savedHash);
    await host.destroy();
});

test('shell: a status that changes while the chat, call and voice are still mounting reaches the header ("Conectando…" does not stick)', async () => {
    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const shell = document.createElement('agora-shell');
    shell.style.cssText = 'display:block;width:1100px;height:600px';
    const savedHash = location.hash;
    location.hash = '';
    document.body.append(shell);
    assert(await settleOrTimeout(shell.whenLoaded()));
    let changed = false;
    host.decisionEndpoint = () => { shell.workspace.doc.status = 'offline'; changed = true; return null; };       // asked in the middle of the mounting
    try {
        await shell.init({ host, registry });
        assert(await untilTrue(() => changed), 'the status changed during the mounting');
        await wait(50);
        const text = shell.shadowRoot.querySelector('#status').textContent;
        assert(text === 'Offline (salvo aqui)', `header shows "${text}"`);
    } finally {
        shell.remove();
        history.replaceState(null, '', location.pathname + savedHash);
        await host.destroy();
    }
});

// ---- settings dialog ----

const fakeHost = (over = {}) => {
    const calls = { logout: [], level: [], clear: 0 };
    return { calls, settings: {
        account: { name: 'Maria', logout: async options => { calls.logout.push(options); if (over.logoutFails) throw new Error('Sem conexão: não é possível sair agora.'); } },
        device: {
            cacheLevels: ['nenhum', 'publico', 'interno', 'restrito'], cacheLevel: 'interno',
            setCacheLevel: async level => { calls.level.push(level); },
            describe: async () => ({ workspaces: 3, cacheEntries: 12, pending: over.pending ?? 0 }),
            clear: async () => { calls.clear++; },
        },
    } };
};
const openSettings = async host => {
    const settings = document.createElement('agora-settings');
    document.body.append(settings);
    assert(await settleOrTimeout(settings.whenLoaded()));
    await settings.open({ host });
    await wait(60);
    return settings;
};
const q = (settings, selector) => settings.rootNode.querySelector(selector);

test('settings: shows account, device data and app settings, from what the host offers', async () => {
    const settings = await openSettings(fakeHost());
    assert(settings.isOpen);
    const text = q(settings, '#content').textContent;
    for (const expected of ['Maria', 'Sair', 'Nível do cache offline', 'Limpar este dispositivo', 'Tema', 'Rede', '12', 'Cópias de dados consultados']) assert(text.includes(expected), `missing "${expected}"`);
    assert([...q(settings, '#cache-level').options].map(o => o.value).join() === 'nenhum,publico,interno,restrito', 'only the levels the host allows');
    assert(q(settings, '#cache-level').value === 'interno');
    settings.close();
});

test('settings: a host without cache levels or logout (the dev host) simply does not show them', async () => {
    const settings = await openSettings({ settings: { account: { name: 'Dev' }, device: { describe: async () => ({ workspaces: 1 }), clear: async () => {} } } });
    assert(!q(settings, '#cache-level') && !q(settings, '#logout'));
    assert(q(settings, '#clear') && q(settings, '#theme'), 'clearing the device and the theme are always there');
    settings.close();
    const bare = await openSettings({});
    assert(!q(bare, '#clear') && q(bare, '#theme'), 'with no host settings only the app settings remain');
    bare.close();
});

test('settings: changing the cache level asks the host, says what happened, and warns that restricted data is not encrypted', async () => {
    const host = fakeHost();
    const settings = await openSettings(host);
    assert(!settings.rootNode.textContent.includes('não é cifrado'), 'no warning at "interno"');
    const select = q(settings, '#cache-level');
    select.value = 'nenhum';
    select.dispatchEvent(new Event('change'));
    await wait(80);
    assert(host.calls.level.join() === 'nenhum' && q(settings, '#content').textContent.includes('Nada mais será guardado'));
    host.settings.device.cacheLevel = 'restrito';
    q(settings, '#cache-level').value = 'restrito';
    q(settings, '#cache-level').dispatchEvent(new Event('change'));
    await wait(80);
    assert(q(settings, '#content').textContent.includes('não é cifrado'), 'the warning appears from "restrito" up');
    settings.close();
});

test('settings: a failing level change is reported, not swallowed', async () => {
    const host = fakeHost();
    host.settings.device.setCacheLevel = async () => { throw new Error('Nível acima do permitido por esta instância.'); };
    const settings = await openSettings(host);
    q(settings, '#cache-level').value = 'restrito';
    q(settings, '#cache-level').dispatchEvent(new Event('change'));
    await wait(80);
    assert(q(settings, '[role=alert]').textContent.includes('acima do permitido'));
    settings.close();
});

test('settings: clearing the device is two steps, needs an explicit acknowledgement, and says what will be lost', async () => {
    const host = fakeHost({ pending: 2 });
    const settings = await openSettings(host);
    let cleared = false;
    settings.addEventListener('device-cleared', () => { cleared = true; });
    q(settings, '#clear').click();
    await wait(30);
    const confirm = q(settings, '#confirm-clear');
    assert(confirm && confirm.disabled, 'the destructive button starts disabled');
    assert(q(settings, '#content').textContent.includes('2 item(ns)') && q(settings, '#content').textContent.includes('perdidos'), 'it names what is still unsent');
    confirm.click();
    assert(host.calls.clear === 0, 'a disabled button does nothing');
    q(settings, '#understood').click();
    assert(!confirm.disabled);
    q(settings, '#cancel-clear').click();
    await wait(30);
    assert(q(settings, '#clear') && host.calls.clear === 0, 'cancelling goes back and clears nothing');
    q(settings, '#clear').click(); await wait(30);
    q(settings, '#understood').click();
    q(settings, '#confirm-clear').click();
    await wait(60);
    assert(host.calls.clear === 1 && cleared, 'cleared exactly once, and the shell is told');
    settings.close();
});

test('settings: logout passes the "also clear this device" choice; a failure is shown and the dialog stays', async () => {
    const host = fakeHost({ logoutFails: true });
    const settings = await openSettings(host);
    q(settings, '#logout').click();
    await wait(60);
    assert(host.calls.logout[0].clearDevice === false);
    assert(q(settings, '[role=alert]').textContent.includes('não é possível sair') && settings.isOpen);
    q(settings, '#logout-clear').click();
    q(settings, '#logout').click();
    await wait(60);
    assert(host.calls.logout[1].clearDevice === true);
    settings.close();
});

test('settings: the theme is remembered and announced to the shell', async () => {
    try { localStorage.removeItem(THEME_KEY); } catch { /* ignore */ }
    const settings = await openSettings(fakeHost());
    let heard = null;
    settings.addEventListener('theme-change', event => { heard = event.detail.theme; });
    q(settings, '#theme').value = 'dark';
    q(settings, '#theme').dispatchEvent(new Event('change'));
    assert(heard === 'dark' && localStorage.getItem(THEME_KEY) === 'dark');
    localStorage.removeItem(THEME_KEY);
    settings.close();
});

test('wiping: the IndexedDB backend and the dev host really delete the local data', async () => {
    const name = `agora-test-${uuid()}`;
    const backend = new IndexedDbBackend(name);
    await backend.putCache('k', { value: 1, level: 'publico' });
    await backend.putDocument('d', { meta: {} });
    await backend.destroy();
    const fresh = new IndexedDbBackend(name);
    assert(await fresh.getCache('k') === undefined && await fresh.getDocument('d') === undefined && (await fresh.listWorkspaces()).length === 0);
    await fresh.close();

    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    const meta = await host.create('A apagar');
    const doc = await host.openDocument(meta);
    doc.set('meta.title', 'x'); await doc.flush();
    localStorage.setItem('agora.algo', '1');
    await host.settings.device.clear();
    assert(localStorage.getItem('agora.algo') === null, 'agora.* local settings are gone');
    assert((await host.list()).length === 0, 'the catalog is empty after wiping');
});

test('palette: lists registered components, filters by search and announces additions', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const palette = document.createElement('agora-palette');
    document.body.append(palette);
    assert(await settleOrTimeout(palette.whenLoaded()));
    palette.registry = registry;
    await wait(50);
    const items = () => [...palette.rootNode.querySelectorAll('button.item')];
    assert(items().length === 9);
    const search = palette.rootNode.querySelector('#search');
    search.value = 'markdown'; search.dispatchEvent(new Event('input'));
    assert(items().length === 1 && items()[0].textContent.startsWith('Notas'));
    let added = null;
    palette.addEventListener('palette-add', event => { added = event.detail.type; });
    items()[0].click();
    assert(added === 'ultima-notes');
    palette.canAdd = false;
    assert(items().every(b => b.disabled));
});

const voiceBar = async ({ role, transcriber = null } = {}) => {
    const workspace = await voiceWorkspace({ role });
    if (transcriber) workspace.doc.transcriber = transcriber;
    const service = new VoiceCommandService({ workspace });
    const bar = document.createElement('agora-voice');
    document.body.append(bar);
    assert(await settleOrTimeout(bar.whenLoaded()));
    bar.bind({ workspace, service });
    const q = selector => bar.rootNode.querySelector(selector);
    const type = async text => { q('#text').value = text; q('#line').dispatchEvent(new Event('submit', { cancelable: true })); await wait(30); };
    return { workspace, service, bar, q, type };
};

test('voice bar: a typed command runs, shows what happened and offers to undo it', async () => {
    const { workspace, q, type, bar } = await voiceBar();
    assert(q('#feedback').hidden, 'nothing to show before the first command');
    await type('adiciona uma tabela');
    assert(workspace.instances().length === 1 && q('#message').textContent.startsWith('Adicionei') && q('#feedback').classList.contains('done'));
    const undo = [...q('#actions').querySelectorAll('button')].find(b => b.textContent === 'Desfazer');
    assert(undo, 'a command that changed the composition can be undone from the message');
    undo.click();
    assert(workspace.instances().length === 0 && q('#message').textContent === 'Desfeito.');
    await type('abracadabra');
    assert(q('#feedback').classList.contains('unknown') && /Não entendi/.test(q('#message').textContent) && q('#actions').children.length === 0);
    bar.remove();
});

test('voice bar: a destructive command asks, and Sim / Não answer it', async () => {
    const { workspace, q, type, bar } = await voiceBar();
    workspace.addInstance('ultima-notes');
    await type('remove as notas');
    const buttons = [...q('#actions').querySelectorAll('button')];
    assert(/Remover/.test(q('#message').textContent) && buttons.map(b => b.textContent).join() === 'Sim,Não' && workspace.instances().length === 1);
    buttons[1].click(); await wait(30);
    assert(workspace.instances().length === 1 && q('#message').textContent === 'Cancelado.');
    await type('remove as notas');
    [...q('#actions').querySelectorAll('button')][0].click(); await wait(30);
    assert(workspace.instances().length === 0, 'Sim runs it');
    bar.remove();
});

test('voice bar: "quais comandos" lists them, a viewer is refused, and the switch is off without a transcriber', async () => {
    const { q, type, bar } = await voiceBar({ role: 'viewer' });
    await type('adiciona uma tabela');
    assert(/não permite/.test(q('#message').textContent) && q('#feedback').classList.contains('failed'));
    await type('quais comandos?');
    assert(q('#commands').children.length > 8 && !q('#commands').hidden);
    assert(q('#listen').disabled && /digite/i.test(q('#state').textContent), 'no transcriber: the voice switch is off and says to type');
    bar.remove();
});

test('voice bar: the switch turns the transcription on (what the call hears is written down), and off again', async () => {
    const sent = [];
    let onSegment = null;
    const room = { on: () => () => {}, joined: true, localAudioTrack: {}, setTranscribing() {} };
    const transcriber = new Transcriber({ engine: { supported: true, load: async () => {}, start: (track, options) => { onSegment = options.onSegment; return { stop() {} }; } }, client: { canWrite: true, send: text => sent.push(text) }, room, storage: null });
    const { workspace, service, q, bar } = await voiceBar({ transcriber });
    assert(!q('#listen').disabled && q('#listen').getAttribute('aria-pressed') === 'false');
    q('#listen').click(); await wait(50);
    assert(service.enabled && transcriber.enabled && q('#listen').getAttribute('aria-pressed') === 'true');
    onSegment({ text: 'Ágora, adiciona uma tabela', startedAt: 1, durationMs: 800 }); await wait(40);
    assert(workspace.instances().length === 1 && sent.length === 1, 'heard in the call, so written down too');
    assert(/Adicionei/.test(q('#message').textContent));
    q('#listen').click(); await wait(20);
    assert(!service.enabled && !transcriber.enabled, 'off: the voice stops listening, and the transcription it started stops with it');
    bar.remove();
    transcriber.destroy();
});

// --- invite: QR code and link to join the workspace ---

test('invite: the dialog draws a QR code of the link, follows edits, and warns when the address only works on this computer', async () => {
    const invite = document.createElement('agora-invite');
    document.body.append(invite);
    assert(await settleOrTimeout(invite.whenLoaded()));
    const q = selector => invite.rootNode.querySelector(selector);
    invite.open({ link: 'http://localhost:8080/app.html?sync=http://localhost:8080/sync#/workspace/abc' });
    assert(invite.isOpen && q('#qr svg') && q('#link').value.endsWith('#/workspace/abc'));
    assert(!q('#warn').hidden && /só funciona neste computador/.test(q('#warn').textContent), 'a localhost link is flagged');
    const first = q('#qr').innerHTML;
    q('#link').value = 'https://192.168.2.155:8443/app.html?sync=https://192.168.2.155:8443/sync#/workspace/abc';
    q('#link').dispatchEvent(new Event('input'));
    assert(q('#warn').hidden && q('#qr').innerHTML !== first, 'a network address clears the warning and redraws the QR');
    q('#link').value = '';
    q('#link').dispatchEvent(new Event('input'));
    assert(!q('#warn').hidden && q('#qr').innerHTML === '', 'no link: no QR');
    invite.close();
    assert(!invite.isOpen);
    invite.remove();
});

test('invite: linkProblem accepts a network address and rejects localhost and nonsense', () => {
    assert(linkProblem('https://192.168.2.155:8443/app.html#/workspace/1') === null);
    assert(linkProblem('https://agora.exemplo.com/app.html#/workspace/1') === null);
    for (const bad of ['http://localhost:8080/', 'http://127.0.0.1/', 'http://[::1]:8080/', 'http://meu.localhost/', 'não é link', '']) assert(linkProblem(bad), `should flag "${bad}"`);
});

test('invite: the shell offers it only when there is a sync server to join, and the link carries the workspace but not a one-off template', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const savedUrl = location.href;
    const mount = async host => {
        const shell = document.createElement('agora-shell');
        shell.style.cssText = 'display:block;width:1000px;height:600px';
        document.body.append(shell);
        assert(await settleOrTimeout(shell.whenLoaded()));
        await shell.init({ host, registry });
        await wait(200);
        return shell;
    };
    const local = await mount(new DevHost({ dbName: `agora-test-${uuid()}` }));
    assert(local.shadowRoot.querySelector('#invite').hidden === true, 'a local-only host has nobody to invite');
    local.remove();

    const host = new DevHost({ dbName: `agora-test-${uuid()}` });
    Object.defineProperty(host, 'syncEnabled', { get: () => true });                       // the shell only asks whether there is a server
    history.replaceState(null, '', `${location.pathname}?sync=http://10.0.0.5:8080/sync&template=boas-vindas${location.hash}`);
    const shell = await mount(host);
    const button = shell.shadowRoot.querySelector('#invite');
    assert(!button.hidden, 'with a sync server the button is there');
    button.click();
    const invite = shell.shadowRoot.querySelector('agora-invite');
    assert(invite.isOpen && invite.link.includes('sync=http') && !invite.link.includes('template=') && /#\/workspace\/.+/.test(invite.link), invite.link);
    invite.close();
    shell.remove();
    history.replaceState(null, '', savedUrl);
});

// --- port types ---

const coreTypes = () => { const types = new TypeRegistry(); registerCoreTypes(types); return types; };

test('types: subtyping, arrays and Json', () => {
    const types = coreTypes();
    types.register({ name: 'Entity', kind: 'object' });
    types.register({ name: 'Person', extends: 'Entity' });
    assert(types.isSubtype('Person', 'Entity') && !types.isSubtype('Entity', 'Person'));
    assert(types.isSubtype('Person[]', 'Entity[]') && !types.isSubtype('Person', 'Entity[]'));
    assert(types.isSubtype('Table', 'Json') && types.isSubtype('Text', 'String'));
    assert(!types.isSubtype('Number', 'String'));
});

test('types: compatibility explains refusals and finds converters, also inside lists', () => {
    const types = coreTypes();
    assert(types.compatibility('Node', 'String').ok && types.compatibility('Node', 'String').via === 'rótulo do nó');
    assert(types.compatibility('Node', 'String').convert({ id: 'a', label: 'A' }) === 'A');
    const list = types.compatibility('Node[]', 'String[]');
    assert(list.ok && list.convert([{ id: 'a' }, { id: 'b', label: 'B' }]).join() === 'a,B');
    const no = types.compatibility('Graph', 'String');
    assert(!no.ok && no.reason.includes('Graph'));
    assert(types.compatibility('String', 'Text').ok === false, 'a supertype must not flow into a subtype');
});

test('types: validate checks kind, required fields and list elements', () => {
    const types = coreTypes();
    assert(types.validate('String', 'x') === null && types.validate('String', 3) !== null);
    assert(types.validate('Node', { id: 'a' }) === null);
    assert(types.validate('Node', { label: 'x' }).includes('id'));
    assert(types.validate('Node', { id: 5 }).includes('string'));
    assert(types.validate('Node[]', [{ id: 'a' }, { id: 'b' }]) === null && types.validate('Node[]', [{ id: 'a' }, {}]) !== null);
    assert(types.validate('Table', { columns: [], rows: [] }) === null && types.validate('Table', { columns: [] }) !== null);
    assert(types.validate('Mystery', 1).includes('desconhecido'));
});

test('types: registering a duplicate or an orphan subtype fails', () => {
    const types = coreTypes();
    throws(() => types.register({ name: 'String' }), 'already registered');
    throws(() => types.register({ name: 'Orphan', extends: 'Nope' }), 'unknown type');
    throws(() => types.register({ name: 'lowercase' }), 'PascalCase');
});

// --- bus ---

const busManifests = [
    { name: 'test-source', outputs: { text: { type: 'String' }, node: { type: 'Node' }, graph: { type: 'Graph' }, ping: { type: 'String', retained: false } } },
    { name: 'test-sink', inputs: { text: { type: 'String' }, many: { type: 'String', multiple: true }, graph: { type: 'Graph' } } },
    { name: 'test-middle', inputs: { in: { type: 'String' } }, outputs: { out: { type: 'String' } } },
].map(m => ({ ...m, tag: m.name, title: m.name, version: '1.0.0', module: './x.js' }));

const busWorkspace = async () => {
    const registry = new ComponentRegistry();
    busManifests.forEach(manifest => registry.register({ manifest, load: loader() }));
    const workspace = new Workspace({ doc: await openDoc(), registry, user: { id: 'u' } });
    const live = (type) => {
        const id = workspace.addInstance(type);
        const received = [];
        workspace.bus.attach(id, { deliverInput: (port, value) => received.push([port, value]) });
        return { id, received };
    };
    return { workspace, bus: workspace.bus, live };
};
const flush = () => wait(20);

test('bus: connects compatible ports and refuses incompatible ones with a reason', async () => {
    const { bus, live } = await busWorkspace();
    const a = live('test-source'), b = live('test-sink');
    assert(bus.connect({ instance: a.id, port: 'text' }, { instance: b.id, port: 'text' }));
    try { bus.connect({ instance: a.id, port: 'graph' }, { instance: b.id, port: 'text' }); throw new Error('accepted'); }
    catch (error) { assert(error instanceof BusError && error.message.includes('Graph') && error.message.includes('String'), error.message); }
    throws(() => bus.connect({ instance: a.id, port: 'nope' }, { instance: b.id, port: 'text' }), 'não tem a saída');
});

test('bus: self connections and cycles are refused', async () => {
    const { bus, live } = await busWorkspace();
    const a = live('test-middle'), b = live('test-middle');
    throws(() => bus.connect({ instance: a.id, port: 'out' }, { instance: a.id, port: 'in' }), 'ciclo');
    bus.connect({ instance: a.id, port: 'out' }, { instance: b.id, port: 'in' });
    throws(() => bus.connect({ instance: b.id, port: 'out' }, { instance: a.id, port: 'in' }), 'ciclo');
});

test('bus: a published value reaches the connected input; a late attach gets the retained value', async () => {
    const { workspace, bus, live } = await busWorkspace();
    const source = live('test-source');
    const sink = live('test-sink');
    bus.connect({ instance: source.id, port: 'text' }, { instance: sink.id, port: 'text' });
    bus.publish(source.id, 'text', 'olá');
    await flush();
    assert(JSON.stringify(sink.received) === '[["text","olá"]]', JSON.stringify(sink.received));

    const late = workspace.addInstance('test-sink');
    bus.connect({ instance: source.id, port: 'text' }, { instance: late, port: 'text' });
    const lateReceived = [];
    bus.attach(late, { deliverInput: (port, value) => lateReceived.push([port, value]) });
    await flush();
    assert(JSON.stringify(lateReceived) === '[["text","olá"]]', 'the retained value must reach a component mounted later');
});

test('bus: equal values are not delivered twice; a changed value is', async () => {
    const { bus, live } = await busWorkspace();
    const source = live('test-source'), sink = live('test-sink');
    bus.connect({ instance: source.id, port: 'text' }, { instance: sink.id, port: 'text' });
    bus.publish(source.id, 'text', 'a'); await flush();
    bus.publish(source.id, 'text', 'a'); await flush();
    bus.publish(source.id, 'text', 'b'); await flush();
    assert(sink.received.map(r => r[1]).join() === 'a,b', JSON.stringify(sink.received));
});

test('bus: disconnecting clears the input; conversion is applied on the way', async () => {
    const { bus, live } = await busWorkspace();
    const source = live('test-source'), sink = live('test-sink');
    const id = bus.connect({ instance: source.id, port: 'node' }, { instance: sink.id, port: 'text' });
    bus.publish(source.id, 'node', { id: 'n1', label: 'Pessoa A' }); await flush();
    assert(sink.received.at(-1)[1] === 'Pessoa A', 'Node should arrive as its label');
    bus.disconnect(id); await flush();
    assert(sink.received.at(-1)[1] === undefined && bus.inputValue(sink.id, 'text') === undefined);
});

test('bus: single inputs need replace for a second source, multiple inputs collect all', async () => {
    const { bus, live } = await busWorkspace();
    const a = live('test-source'), b = live('test-source'), sink = live('test-sink');
    bus.connect({ instance: a.id, port: 'text' }, { instance: sink.id, port: 'text' });
    throws(() => bus.connect({ instance: b.id, port: 'text' }, { instance: sink.id, port: 'text' }), 'já está conectada');
    bus.connect({ instance: b.id, port: 'text' }, { instance: sink.id, port: 'text' }, { replace: true });
    assert(bus.list().filter(c => c.to.port === 'text').length === 1);

    bus.connect({ instance: a.id, port: 'text' }, { instance: sink.id, port: 'many' });
    bus.connect({ instance: b.id, port: 'text' }, { instance: sink.id, port: 'many' });
    bus.publish(a.id, 'text', 'x'); bus.publish(b.id, 'text', 'y'); await flush();
    assert(JSON.stringify(sink.received.filter(r => r[0] === 'many').at(-1)[1]) === '["x","y"]', JSON.stringify(sink.received));
});

test('bus: invalid values and unknown ports are rejected at publish', async () => {
    const { bus, live } = await busWorkspace();
    const source = live('test-source');
    throws(() => bus.publish(source.id, 'text', 42), 'inválido');
    throws(() => bus.publish(source.id, 'node', { label: 'no id' }), 'id');
    throws(() => bus.publish(source.id, 'ghost', 1), 'não tem a saída');
});

test('bus: non-retained outputs are delivered once and not replayed to late listeners', async () => {
    const { workspace, bus, live } = await busWorkspace();
    const source = live('test-source');
    const first = workspace.addInstance('test-sink');
    const firstReceived = [];
    bus.attach(first, { deliverInput: (port, value) => firstReceived.push([port, value]) });
    bus.connect({ instance: source.id, port: 'ping' }, { instance: first, port: 'text' });
    bus.publish(source.id, 'ping', 'now'); await flush();
    assert(firstReceived.at(-1)[1] === 'now');
    const second = workspace.addInstance('test-sink');
    const secondReceived = [];
    bus.attach(second, { deliverInput: (port, value) => secondReceived.push([port, value]) });
    bus.connect({ instance: source.id, port: 'ping' }, { instance: second, port: 'text' }); await flush();
    assert(secondReceived.length === 0, JSON.stringify(secondReceived));
});

test('bus: removing an instance removes its connections, and undo brings both back', async () => {
    const { workspace, bus, live } = await busWorkspace();
    const a = live('test-source'), b = live('test-sink');
    bus.connect({ instance: a.id, port: 'text' }, { instance: b.id, port: 'text' });
    workspace.removeInstance(b.id);
    assert(bus.list().length === 0);
    workspace.doc.undo();
    assert(bus.list().length === 1 && workspace.instance(b.id));
});

test('bus: compatibleSources lists the outputs that fit, noting conversions', async () => {
    const { bus, live } = await busWorkspace();
    const source = live('test-source'), sink = live('test-sink');
    const options = bus.compatibleSources(sink.id, 'text').map(o => `${o.port}${o.via ? '*' : ''}`).sort().join();
    assert(options === 'node*,ping,text', options);
    assert(bus.compatibleSources(sink.id, 'graph').map(o => o.port).join() === 'graph');
});

// --- manifest rules for actions ---

test('manifest: create/emit actions must name an output port of the same type', () => {
    const base = { name: 'test-a', tag: 'test-a', title: 'A', version: '1.0.0', module: './a.js', outputs: { g: { type: 'Graph' } } };
    assert(validateManifest({ ...base, actions: { go: { title: 'Go', effect: 'create', produces: 'Graph', port: 'g' } } }).length === 0);
    assert(validateManifest({ ...base, actions: { go: { title: 'Go', effect: 'create', produces: 'Graph' } } }).some(e => e.startsWith('actions.go.port')));
    assert(validateManifest({ ...base, actions: { go: { title: 'Go', effect: 'create', produces: 'Graph', port: 'nope' } } }).some(e => e.includes('not an output port')));
    assert(validateManifest({ ...base, actions: { go: { title: 'Go', effect: 'create', produces: 'Table', port: 'g' } } }).some(e => e.includes('must equal')));
});

// --- generic components ---

test('csv: header, quotes and ragged rows', () => {
    const table = parseCsv('a,b\n"x, y",2\n3');
    assert(table.columns.map(c => c.key).join() === 'a,b' && table.rows[0].a === 'x, y' && table.rows[1].a === '3');
    assert(parseCsv('').rows.length === 0);
});

test('graph layout is deterministic and keeps nodes inside the canvas', () => {
    const graph = { nodes: ['a', 'b', 'c', 'd'].map(id => ({ id })), edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'd' }] };
    const one = layoutGraph(graph, 'force'), two = layoutGraph(graph, 'force');
    for (const [id, p] of one) {
        assert(p.x === two.get(id).x && p.y === two.get(id).y, 'not deterministic');
        assert(p.x >= 0 && p.x <= 800 && p.y >= 0 && p.y <= 520, `${id} outside`);
    }
});

// --- the M2 flow, end to end in the real components ---

const nodesOf = view => [...view.rootNode.querySelectorAll('ultima-graph')].flatMap(g => [...(g.rootNode.querySelector('node-graph')?.shadowRoot?.querySelectorAll('.node') ?? [])]);

test('domain-data: a component receives the host client, scoped to its workspace', async () => {
    const registry = new ComponentRegistry();
    const manifest = baseManifest({ name: 'test-domain', tag: 'test-domain', capabilities: ['domain-data'] });
    registry.register({ manifest, load: loader() });
    const domain = { forWorkspace: id => ({ scopedTo: id }) };
    const workspace = new Workspace({ doc: await openDoc(), registry, user: { id: 'u' }, domain, id: 'ws-9' });
    const view = document.createElement('agora-workspace');
    view.style.cssText = 'display:block;width:400px;height:200px';
    document.body.append(view);
    assert(await settleOrTimeout(view.whenLoaded()));
    view.workspace = workspace;
    const id = workspace.addInstance('test-domain');
    await wait(400);
    const element = view.rootNode.querySelector(`[data-instance-id="${id}"]`);
    assert(element.domain.scopedTo === 'ws-9', 'the instance must get the workspace-scoped client');
    const plain = await mountView();
    const other = plain.workspace.addInstance('ultima-text');
    await wait(300);
    throws(() => plain.view.rootNode.querySelector(`[data-instance-id="${other}"]`).domain, 'domain-data');
});

test('M2 flow: table → action "mostrar como grafo" → linked graph → node selection → text', async () => {
    const { view, workspace } = await mountView();
    const table = workspace.addInstance('ultima-table');
    await wait(400);

    const { suggestions, port, created } = await workspace.invokeAction(table, 'showGraph');
    assert(created === null && port === 'graph');
    assert(suggestions[0].component === 'ultima-graph' && suggestions[0].port === 'graph', 'the action names ultima-graph first');

    const graphId = workspace.createLinked(table, port, suggestions[0]);
    await wait(500);
    assert(workspace.bus.list().length === 1 && workspace.bus.list()[0].to.instance === graphId);
    assert(nodesOf(view).length === 4, `graph should show 4 nodes, shows ${nodesOf(view).length}`);
    const canvas = view.rootNode.querySelector('ultima-graph').rootNode.querySelector('node-graph').shadowRoot.querySelector('#svg');
    assert(canvas.getBoundingClientRect().width > 0 && !canvas.hasAttribute('hidden'), 'the graph must be visible, not only present in the DOM');

    const text = workspace.addInstance('ultima-text', { target: { panelId: workspace.layout.findPanelOf(graphId), side: 'bottom' } });
    await wait(300);
    workspace.bus.connect({ instance: graphId, port: 'selectedNode' }, { instance: text, port: 'text' });
    nodesOf(view)[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await wait(100);
    const shown = view.rootNode.querySelector(`[data-instance-id="${text}"]`).rootNode.querySelector('p').textContent;
    assert(shown === 'Pessoa A' || shown === 'Pessoa B' || shown === 'Empresa Alfa' || shown === 'Empresa Beta', `text shows "${shown}"`);
    assert(shown === workspace.bus.outputValue(graphId, 'selectedNode').label, 'the text must show the label of the selected node');
});

test('M2 flow: a reopened workspace has its connections AND their values again', async () => {
    const first = await mountView();
    const table = first.workspace.addInstance('ultima-table');
    await wait(400);
    const { suggestions, port } = await first.workspace.invokeAction(table, 'showGraph');
    first.workspace.createLinked(table, port, suggestions[0]);
    await wait(500);

    //Same document, brand-new view and bus: what a page reload amounts to
    const view = document.createElement('agora-workspace');
    view.style.cssText = 'display:block;width:600px;height:300px';
    document.body.append(view);
    assert(await settleOrTimeout(view.whenLoaded()));
    const reopened = new Workspace({ doc: first.workspace.doc, registry: first.registry, user: { id: 'u' } });
    view.workspace = reopened;
    await wait(700);
    assert(reopened.bus.list().length === 1);
    assert(nodesOf(view).length === 4, `after reopening the graph shows ${nodesOf(view).length} nodes`);
});

test('M2 flow: creating the linked component is one undo step', async () => {
    const { view, workspace } = await mountView();
    const table = workspace.addInstance('ultima-table');
    await wait(400);
    const { suggestions, port } = await workspace.invokeAction(table, 'showGraph');
    workspace.createLinked(table, port, suggestions[0]);
    assert(workspace.instances().length === 2 && workspace.bus.list().length === 1);
    workspace.doc.undo();
    await wait(100);
    assert(workspace.instances().length === 1 && workspace.bus.list().length === 0);
});

test('M2 flow: incompatible connections are refused in the real components', async () => {
    const { workspace } = await mountView();
    const table = workspace.addInstance('ultima-table');
    const text = workspace.addInstance('ultima-text');
    await wait(300);
    throws(() => workspace.bus.connect({ instance: table, port: 'graph' }, { instance: text, port: 'text' }), 'Graph');
    assert(workspace.bus.connect({ instance: table, port: 'selectedRow' }, { instance: text, port: 'text' }), 'Row → String is converted');
});

test('M2 flow: an action fails with a readable message when the table lacks the columns', async () => {
    const { workspace } = await mountView();
    const table = workspace.addInstance('ultima-table', { config: { data: 'x,y\n1,2' } });
    await wait(400);
    try { await workspace.invokeAction(table, 'showGraph'); throw new Error('accepted'); }
    catch (error) { assert(error.message.includes('coluna'), error.message); }
});

test('M2 flow: the inspector offers connections and actions, and connects through the selector', async () => {
    const { view, workspace } = await mountView();
    const source = workspace.addInstance('ultima-table');
    await wait(300);
    const text = workspace.addInstance('ultima-text');
    await wait(300);
    const inspector = document.createElement('agora-inspector');
    document.body.append(inspector);
    assert(await settleOrTimeout(inspector.whenLoaded()));
    inspector.workspace = workspace;
    inspector.selectedId = text;
    await wait(80);
    const select = inspector.rootNode.querySelector('select[aria-label="Receber em text"]');
    assert(select, 'no connection selector');
    const options = [...select.options].map(o => o.textContent);
    assert(options.some(o => o.includes('selectedRow') && o.includes('converte')), options.join(' | '));
    select.value = [...select.options].find(o => o.value.endsWith('|selectedRow')).value;
    select.dispatchEvent(new Event('change'));
    assert(workspace.bus.list().length === 1 && workspace.bus.list()[0].from.port === 'selectedRow');

    inspector.selectedId = source;
    await wait(80);
    assert([...inspector.rootNode.querySelectorAll('button.action')].some(b => b.textContent === 'Mostrar como grafo'));
});

// --- the document contract, for both implementations ---

const docKinds = [['memory', async () => openDoc()], ['yjs', async () => new YjsWorkspaceDoc()]];

for (const [kind, makeDoc] of docKinds) {
    test(`${kind} doc: get/set by path returns copies, and delete removes`, async () => {
        const doc = await makeDoc();
        doc.set('instances.a.config', { depth: 2, tags: ['x'] });
        const config = doc.get('instances.a.config');
        config.depth = 99; config.tags.push('y');
        assert(doc.get('instances.a.config.depth') === 2 && doc.get('instances.a.config.tags').length === 1);
        doc.delete('instances.a.config.depth');
        assert(doc.get('instances.a.config.depth') === undefined && doc.get('instances.zzz') === undefined);
    });

    test(`${kind} doc: onChange fires for changes at, under and above the watched path`, async () => {
        const doc = await makeDoc();
        const seen = [];
        doc.onChange('instances.a', path => seen.push(path));
        doc.set('instances.a.config.depth', 1);
        doc.set('instances.b.config.depth', 1);
        doc.set('instances', {});
        assert(seen.length === 2, JSON.stringify(seen));
    });

    test(`${kind} doc: a transaction is one undo step, redo replays it, a new change drops redo`, async () => {
        const doc = await makeDoc();
        doc.transact('create', () => { doc.set('instances.a', { type: 'x' }); doc.set('connections.c1', { from: 'a' }); });
        doc.set('meta.title', 'T');
        assert(doc.undo() && doc.get('meta.title') === undefined && doc.get('instances.a'));
        assert(doc.undo() && doc.get('instances.a') === undefined && doc.get('connections.c1') === undefined);
        assert(!doc.undo() && doc.canRedo);
        doc.redo();
        assert(doc.get('instances.a').type === 'x' && doc.get('connections.c1').from === 'a');
        doc.undo();
        doc.transact('other', () => doc.set('meta.title', 'U'));
        assert(!doc.canRedo);
    });

    test(`${kind} doc: nested transactions join the outer one; onHistory fires when a step closes`, async () => {
        const doc = await makeDoc();
        const seen = [];
        doc.onHistory(() => seen.push(doc.canUndo));
        doc.transact('outer', () => { doc.set('meta.a', 1); doc.transact('inner', () => doc.set('meta.b', 2)); assert(seen.length === 0, 'fired inside'); });
        await wait(0);
        doc.undo();
        await wait(0);                                          //the Yjs store coalesces history notifications
        assert(doc.get('meta.a') === undefined && doc.get('meta.b') === undefined && !doc.canUndo && seen.join() === 'true,false', seen.join());
    });

    test(`${kind} doc: snapshot and restore round-trip, and the text handle edits and notifies`, async () => {
        const doc = await makeDoc();
        doc.set('meta.title', 'T');
        doc.text('content.a.text').setText('hello');
        const snapshot = doc.snapshot();
        const other = await makeDoc();
        other.restore(snapshot);
        assert(other.get('meta.title') === 'T' && other.text('content.a.text').getText() === 'hello' && !other.canUndo);
        const seen = [];
        const text = doc.text('content.a.text');
        text.onChange(value => seen.push(value));
        text.setText('hello world');
        assert(text.getText() === 'hello world' && seen.at(-1) === 'hello world');
    });
}

test('yjs doc: roles are enforced locally the same way the server enforces them', () => {
    const doc = new YjsWorkspaceDoc();
    doc.set('instances.i1', { label: 'x' });
    doc.role = 'participant';
    doc.text('content.i1.text').setText('allowed');
    throws(() => doc.set('instances.i1.label', 'no'), 'may not change "instances"');
    doc.role = 'viewer';
    throws(() => doc.text('content.i1.text').setText('no'), 'may not change "content"');
    throws(() => doc.set('meta.title', 'no'), 'viewer');
    assert(doc.get('instances.i1.label') === 'x' && doc.text('content.i1.text').getText() === 'allowed', 'reading always works');
});

test('workspace: a viewer opening an empty document writes nothing (the bug that made the server drop viewers)', () => {
    const doc = new YjsWorkspaceDoc();
    doc.role = 'viewer';
    const registry = new ComponentRegistry();
    const workspace = new Workspace({ doc, registry, user: { id: 'v' } });
    assert(workspace.readOnly && !workspace.canEditContent && doc.get('meta.schemaVersion') === undefined);
    throws(() => workspace.setTitle('x'), 'cannot change the composition');
});

test('precache: every file in the list is served, and every component the registry can load is in it', async () => {
    const list = await (await fetch('../precache.json')).json();
    assert(list.version && list.files.length > 20);
    for (const required of ['./', 'index.html', 'core/components/agora_component.js', 'vendor/yjs/yjs.js', 'ui/shell/agora-shell.html', 'ui/shell/agora-shell.css', 'adapters/dev/dev_host.js']) {
        assert(list.files.includes(required), `missing ${required}`);
    }
    for (const file of list.files) assert((await fetch(`../${file}`, { method: 'HEAD' })).ok, `${file} is listed but not served`);
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    for (const manifest of registry.list()) {
        const folder = manifest.name === 'ultima-call-person' ? 'conference' : manifest.name.replace(/^ultima-/, '');      //lives with the call
        const module = new URL(manifest.module, new URL(`components/${folder}/x`, location.origin + '/')).pathname.slice(1);
        assert(list.files.includes(module), `${manifest.name}: ${module} is not precached`);
        assert(list.files.includes(module.replace(/\.js$/, '.html')) && list.files.includes(module.replace(/\.js$/, '.css')), `${manifest.name}: template/style not precached`);
    }
    assert(!list.files.some(f => f.startsWith('tests/') || f.startsWith('server/') || f.startsWith('docs/')), 'tests, server and docs do not belong in the app cache');
});

test('site: every local link of the landing, the hosting guide and the commands guide is served (and every #anchor exists); the art draws at any point of the story', async () => {
    const parse = async page => new DOMParser().parseFromString(await (await fetch(page)).text(), 'text/html');
    for (const page of ['../index.html', '../hospedar.html', '../comandos.html']) {
        const html = new DOMParser().parseFromString(await (await fetch(page)).text(), 'text/html');
        assert(html.title && html.querySelector('main') && html.querySelector('a[href="app.html"]'), `${page}: title, main and the way into the app`);
        for (const el of html.querySelectorAll('a[href], link[href], script[src]')) {
            const ref = el.getAttribute('href') ?? el.getAttribute('src');
            if (/^(https?:|mailto:)/.test(ref)) continue;
            const [file, fragment] = ref.split('#');
            if (file) assert((await fetch(`../${file}`, { method: 'HEAD' })).ok, `${page}: ${ref} is not served`);
            if (fragment) assert((await parse(file ? `../${file}` : page)).getElementById(fragment), `${page}: #${fragment} does not exist${file ? ` in ${file}` : ''}`);
        }
    }
    const { AgoraArt } = await import('../site/art.js');
    const canvas = document.createElement('canvas');
    const art = new AgoraArt(canvas, { still: true });
    const seen = new Set();
    for (const p of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1, 2, -1]) {                // out-of-range values are clamped, never throw
        art.setProgress(p);
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        seen.add(`${data[0]},${data[1]},${data[2]}`);
    }
    assert(art.progress === 0 && seen.size >= 5, 'the sky changes along the story');
});

test('offline shell: the cache version goes in the registration URL, and offline nothing is replaced', async () => {
    const registered = [];
    const fake = { register: async url => { registered.push(url); return { fake: true }; }, getRegistration: async () => ({ existing: true }) };
    const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', { value: fake, configurable: true });
    const realFetch = window.fetch;
    try {
        window.fetch = async () => new Response(JSON.stringify({ version: 'abc123', files: [] }));
        const { registerOfflineShell } = await import('../core/offline/register_sw.js');
        await registerOfflineShell({ shell: 'offline.html' });
        assert(registered[0] === 'sw.js?precache=precache.json&v=abc123&shell=offline.html', registered[0]);
        window.fetch = async () => { throw new TypeError('Failed to fetch'); };
        const kept = await registerOfflineShell();
        assert(registered.length === 1 && kept.existing, 'offline: keep the installed worker, register nothing');
    } finally {
        window.fetch = realFetch;
        if (original) Object.defineProperty(navigator, 'serviceWorker', original); else delete navigator.serviceWorker;
    }
});

//Bug: with the server out of reach (a self-signed certificate that changed), sw.js served the cached app and the browser's
//certificate page never showed; the transcription then said the model was "not installed".
test('offline shell: the app tells "no network" from "server out of reach", and ?direto=1 skips the cached copy', async () => {
    const { checkServer, directUrl } = await import('../core/offline/server_check.js');
    const ok = async () => new Response(null, { status: 404 });
    const fail = async () => { throw new TypeError('Failed to fetch'); };
    assert(await checkServer({ fetch: ok, online: () => true }) === 'ok', 'any HTTP answer means the server is there');
    assert(await checkServer({ fetch: fail, online: () => false }) === 'offline');
    assert(await checkServer({ fetch: fail, online: () => true }) === 'unreachable');
    const direct = new URL(directUrl('https://h:8443/app.html?sync=https://h:8443/sync#/workspace/w1'));
    assert(direct.searchParams.get('direto') === '1' && direct.searchParams.get('sync') === 'https://h:8443/sync' && direct.hash === '#/workspace/w1', direct.href);

    //sw.js itself, with a fake worker scope: a navigation with ?direto goes to the network untouched (no respondWith)
    const source = await (await fetch('../sw.js')).text();
    const handlers = {};
    const scope = { location: new URL('https://h:8443/sw.js'), addEventListener: (type, fn) => { handlers[type] = fn; } };
    new Function('self', 'caches', source)(scope, {});
    const answered = (href, mode) => {
        let responded = false;
        handlers.fetch({ request: { url: href, method: 'GET', mode }, respondWith: () => { responded = true; } });
        return responded;
    };
    assert(!answered('https://h:8443/app.html?direto=1', 'navigate'), '?direto=1: the browser handles the navigation');
    assert(answered('https://h:8443/app.html', 'navigate'), 'a plain navigation keeps the offline fallback');
    assert(answered('https://h:8443/ui/x.js?direto=1', 'cors'), 'only navigations skip it');
});

test('transcription: a server out of reach is not reported as a missing model', async () => {
    const outOfReach = new WhisperProvider({ fetch: async () => { throw new TypeError('Failed to fetch'); }, createWorker: () => { throw new Error('no worker expected'); } });
    const missing = new WhisperProvider({ fetch: async () => new Response(null, { status: 404 }), createWorker: () => { throw new Error('no worker expected'); } });
    if (!outOfReach.supported) return;
    const codeOf = provider => provider.load().then(() => 'loaded', error => error.code);
    assert(await codeOf(outOfReach) === 'unreachable');
    assert(await codeOf(missing) === 'no_model');
});

test('the sync provider reconnects as soon as the browser reports the network is back', async () => {
    const hub = new Hub(); hub.up = false;
    const a = client(hub, 'a');
    a.provider.disconnect(); a.provider.connect();
    await wait(50);
    assert(a.provider.status === 'offline');
    hub.restore();
    dispatchEvent(new Event('online'));
    await synced(a);
    assert(a.provider.status === 'synced');
});

// --- Yjs: merging, offline, presence ---

//A server stand-in speaking the same protocol as server/agora-sync, with a switch for the network
class Hub {
    doc = new Y.Doc();
    awareness = new awarenessProtocol.Awareness(this.doc);
    up = true;
    #connections = new Set();
    constructor() {
        this.doc.on('update', (update, origin) => this.#broadcast(0, e => syncProtocol.writeUpdate(e, update), origin));
        this.awareness.on('update', ({ added, updated, removed }, origin) => {
            if (origin?.clientIds) for (const id of [...added, ...updated]) origin.clientIds.add(id);
            const changed = [...added, ...updated, ...removed];
            this.#broadcast(1, e => encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed)), origin);
        });
    }
    #drop(connection) {
        this.#connections.delete(connection);
        awarenessProtocol.removeAwarenessStates(this.awareness, [...connection.clientIds], 'server');     //tell everyone else they left
    }
    #broadcast(type, write, except) {
        for (const c of this.#connections) {
            if (c === except) continue;
            const e = encoding.createEncoder(); encoding.writeVarUint(e, type); write(e);
            queueMicrotask(() => c.client.onmessage?.(encoding.toUint8Array(e)));
        }
    }
    openTransport() {
        return async () => {
            if (!this.up) throw new Error('network down');
            const connection = { client: null, clientIds: new Set() };
            const client = {
                onopen: null, onmessage: null, onclose: null,
                send: bytes => queueMicrotask(() => this.#serve(connection, bytes)),
                close: () => { this.#drop(connection); queueMicrotask(() => client.onclose?.({ code: 1000 })); },
            };
            connection.client = client;
            this.#connections.add(connection);
            setTimeout(() => client.onopen?.(), 0);
            return client;
        };
    }
    #serve(connection, bytes) {
        if (!this.#connections.has(connection)) return;
        const decoder = decoding.createDecoder(bytes);
        const type = decoding.readVarUint(decoder);
        if (type === 0) {
            const reply = encoding.createEncoder(); encoding.writeVarUint(reply, 0);
            const kind = syncProtocol.readSyncMessage(decoder, reply, this.doc, connection);
            if (encoding.length(reply) > 1) queueMicrotask(() => connection.client.onmessage?.(encoding.toUint8Array(reply)));
            if (kind === syncProtocol.messageYjsSyncStep1) {       //the server also asks for what the client has
                const ask = encoding.createEncoder(); encoding.writeVarUint(ask, 0); syncProtocol.writeSyncStep1(ask, this.doc);
                queueMicrotask(() => connection.client.onmessage?.(encoding.toUint8Array(ask)));
            }
        } else if (type === 1) {
            awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(decoder), connection);
        }
    }
    cut() { this.up = false; for (const c of [...this.#connections]) { this.#drop(c); c.client.onclose?.({ code: 1006 }); } }
    restore() { this.up = true; }
}

const client = (hub, user) => {
    const doc = new YjsWorkspaceDoc();
    const awareness = new awarenessProtocol.Awareness(doc.ydoc);
    doc.presence = new YjsPresence(awareness);
    doc.presence.setLocal({ user: { id: user, name: user } });
    const provider = new SyncProvider({ ydoc: doc.ydoc, awareness, openTransport: hub.openTransport(), minDelayMs: 20, maxDelayMs: 40 });
    provider.connect();
    return { doc, provider, awareness };
};
const synced = async (...clients) => { for (let i = 0; i < 100 && !clients.every(c => c.provider.status === 'synced'); i++) await wait(10); await wait(30); };

test('yjs sync: two clients converge through the server, including shared text', async () => {
    const hub = new Hub();
    const a = client(hub, 'a'), b = client(hub, 'b');
    await synced(a, b);
    a.doc.set('instances.i1', { type: 'ultima-text', label: 'Texto' });
    a.doc.text('content.i1.text').setText('hello');
    await wait(60);
    assert(b.doc.get('instances.i1').label === 'Texto' && b.doc.text('content.i1.text').getText() === 'hello');
});

test('yjs sync: edits to different fields of the same config merge (R-CONF-1)', async () => {
    const hub = new Hub();
    const a = client(hub, 'a'), b = client(hub, 'b');
    await synced(a, b);
    a.doc.set('instances.i1', { config: { size: 1, mode: 'x' } });
    await wait(60);
    hub.cut(); await wait(10);                                  //both edit while apart
    a.doc.set('instances.i1.config.size', 3);
    b.doc.set('instances.i1.config.mode', 'y');
    hub.restore(); await synced(a, b);
    for (const { doc } of [a, b]) assert(doc.get('instances.i1.config.size') === 3 && doc.get('instances.i1.config.mode') === 'y', JSON.stringify(doc.get('instances.i1')));
});

test('yjs sync: typing in different places of the same text merges instead of overwriting', async () => {
    const hub = new Hub();
    const a = client(hub, 'a'), b = client(hub, 'b');
    await synced(a, b);
    a.doc.text('content.n.text').setText('one two three');
    await wait(60);
    hub.cut(); await wait(10);
    a.doc.text('content.n.text').setText('ONE one two three');
    b.doc.text('content.n.text').setText('one two three FOUR');
    hub.restore(); await synced(a, b);
    assert(a.doc.text('content.n.text').getText() === 'ONE one two three FOUR' && b.doc.text('content.n.text').getText() === 'ONE one two three FOUR', a.doc.text('content.n.text').getText());
});

test('yjs sync: working offline from the start, then connecting, loses nothing', async () => {
    const hub = new Hub(); hub.up = false;
    const a = client(hub, 'a');
    a.doc.set('instances.i1', { label: 'feito offline' });
    await wait(60);
    assert(a.provider.status === 'offline');
    hub.restore();
    const b = client(hub, 'b');
    await synced(a, b);
    assert(b.doc.get('instances.i1.label') === 'feito offline');
});

test('yjs undo is per user: undoing mine leaves what the other person did', async () => {
    const hub = new Hub();
    const a = client(hub, 'a'), b = client(hub, 'b');
    await synced(a, b);
    a.doc.set('meta.fromA', 1); await wait(40);
    b.doc.set('meta.fromB', 2); await wait(40);
    a.doc.undo(); await wait(40);
    assert(b.doc.get('meta.fromA') === undefined && b.doc.get('meta.fromB') === 2 && a.doc.get('meta.fromB') === 2);
    assert(!a.doc.undo(), 'A has nothing else of their own to undo');
});

test('yjs presence: peers appear with their state, and vanish when they disconnect', async () => {
    const hub = new Hub();
    const a = client(hub, 'a'), b = client(hub, 'b');
    await synced(a, b);
    a.doc.presence.setLocal({ focus: 'cmp-1' });
    await wait(60);
    const seenByB = b.doc.presence.peers();
    assert(seenByB.length === 1 && seenByB[0].user.name === 'a' && seenByB[0].focus === 'cmp-1', JSON.stringify(seenByB));
    a.provider.disconnect();
    await wait(60);
    assert(b.doc.presence.peers().length === 0);
});

test('yjs store: opens from IndexedDB, imports old JSON snapshots and keeps the workspace working', async () => {
    const backend = new IndexedDbBackend(`agora-test-${uuid()}`);
    await backend.putDocument('legacy', { meta: { title: 'Antigo' }, instances: { i1: { type: 'ultima-text', label: 'T', config: {} } } });
    const store = new YjsStateStore({ backend });
    const doc = await store.open('legacy');
    assert(doc.get('meta.title') === 'Antigo' && doc.get('instances.i1.label') === 'T');

    doc.set('meta.title', 'Novo'); await doc.flush();
    store.forget('legacy');
    const again = await new YjsStateStore({ backend }).open('legacy');
    assert(again.get('meta.title') === 'Novo' && again.status === 'synced');
    await backend.close();
});

test('yjs store: discarding the local copy starts the next open from scratch, and control messages reach listeners', async () => {
    const backend = new IndexedDbBackend(`agora-test-${uuid()}`);
    const store = new YjsStateStore({ backend });
    const doc = await store.open('w');
    doc.set('meta.title', 'local only'); await doc.flush();
    const seen = [];
    doc.onControl(message => seen.push(message.type));
    doc._control({ type: 'closed', code: 4403 });
    assert(seen.join() === 'closed');
    await store.discard('w');
    assert((await store.open('w')).get('meta.title') === undefined, 'the discarded edit must be gone');
    await backend.close();
});

test('yjs doc runs the whole workspace: instances, bus connections, layout and undo', async () => {
    const registry = new ComponentRegistry();
    busManifests.forEach(manifest => registry.register({ manifest, load: loader() }));
    const workspace = new Workspace({ doc: new YjsWorkspaceDoc(), registry, user: { id: 'u' } });
    const a = workspace.addInstance('test-source'), b = workspace.addInstance('test-sink', { target: { panelId: workspace.layout.defaultPanel(), side: 'right' } });
    workspace.bus.connect({ instance: a, port: 'text' }, { instance: b, port: 'text' });
    assert(workspace.layout.instanceIds().length === 2 && workspace.bus.list().length === 1);
    workspace.removeInstance(b);
    assert(workspace.bus.list().length === 0);
    workspace.doc.undo();
    assert(workspace.bus.list().length === 1 && workspace.instance(b));
});

// --- conference (mesh): real RTCPeerConnections in this page, synthetic cameras and microphones ---

//A camera (canvas) and a microphone (oscillator) that need no permission and no hardware
const syntheticMedia = () => {
    const requests = [];
    const stops = [];
    return {
        requests,
        stops,
        async getUserMedia(constraints) {
            requests.push(Object.keys(constraints).join());
            if (constraints.video) {
                const canvas = Object.assign(document.createElement('canvas'), { width: 160, height: 90 });
                const context = canvas.getContext('2d');
                let n = 0;
                const timer = setInterval(() => { context.fillStyle = `hsl(${(n += 20) % 360} 80% 50%)`; context.fillRect(0, 0, 160, 90); }, 40);
                const stream = canvas.captureStream(25);
                stream.getVideoTracks()[0].addEventListener('ended', () => clearInterval(timer));
                const track = stream.getVideoTracks()[0];
                const stop = track.stop.bind(track);
                track.stop = () => { clearInterval(timer); stops.push('video'); stop(); };
                return stream;
            }
            const audioContext = new AudioContext();
            const oscillator = audioContext.createOscillator();
            const destination = audioContext.createMediaStreamDestination();
            oscillator.connect(destination);
            oscillator.start();
            const track = destination.stream.getAudioTracks()[0];
            const stop = track.stop.bind(track);
            track.stop = () => { stops.push('audio'); stop(); audioContext.close().catch(() => {}); };
            return destination.stream;
        },
    };
};

//A small "room": presence and signalling shared by the people in it, with no server
const newCall = () => {
    const states = new Map();                // clientId -> local presence state
    const people = new Map();                // clientId -> { notify, deliver }
    let nextId = 100;
    let syncUp = true;                       // false = the sync server is down: no presence, no signalling (direct media is not touched)
    const join = (name, { canPublish = true, media = syntheticMedia() } = {}) => {
        const clientId = nextId++;
        const user = { id: `u${clientId}`, name };
        const listeners = new Set();
        const presence = {
            get local() { return states.get(clientId) ?? {}; },
            setLocal(patch) { states.set(clientId, { ...(states.get(clientId) ?? {}), ...patch }); for (const other of people.values()) other.notify(); },
            peers: () => syncUp ? [...states].filter(([id]) => id !== clientId).map(([id, state]) => ({ clientId: id, ...state })) : [],
            onPeers: fn => { listeners.add(fn); return () => listeners.delete(fn); },
        };
        const signalListeners = new Set();
        const signaling = {
            clientId,
            send: (to, data) => { if (!syncUp) return false; queueMicrotask(() => people.get(to)?.deliver({ type: 'signal', from: clientId, user, data })); return people.has(to); },
            onSignal: fn => { signalListeners.add(fn); return () => signalListeners.delete(fn); },
        };
        people.set(clientId, { notify: () => listeners.forEach(fn => fn()), deliver: event => signalListeners.forEach(fn => fn(event)) });
        presence.setLocal({ user });
        const room = new MeshProvider({ mediaDevices: media }).connect({ roomId: 'call', signaling, presence, me: user, canPublish: () => canPublish });
        return { room, media, user, clientId, leaveNetwork: () => { states.delete(clientId); people.delete(clientId); for (const other of people.values()) other.notify(); } };
    };
    const setSync = up => { syncUp = up; for (const other of people.values()) other.notify(); };
    return { join, setSync };
};
const untilTrue = async (condition, ms = 8000) => { const end = performance.now() + ms; while (performance.now() < end) { if (await condition()) return true; await wait(40); } return false; };
const playing = stream => new Promise(resolve => {
    const video = Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true, srcObject: stream });
    const done = ok => { clearInterval(timer); clearTimeout(limit); const why = `w${video.videoWidth} t${video.currentTime} rs${video.readyState} paused${video.paused} tracks${stream.getTracks().map(t => t.kind + ':' + t.readyState + (t.muted ? ':muted' : '')).join()}`; video.srcObject = null; playing.last = why; resolve(ok); };
    video.play().catch(() => {});
    const timer = setInterval(() => { if (video.videoWidth > 0) done(true); }, 50);
    const limit = setTimeout(() => done(false), 8000);
});
const remote = (room, clientId) => room.participants.find(p => p.clientId === clientId);

test('conference: before anyone joins, nothing is captured and nothing is connected', async () => {
    const call = newCall();
    const ana = call.join('Ana');
    assert(!ana.room.joined && ana.room.participants.length === 0 && ana.media.requests.length === 0);
    await ana.room.join();                                   // joining alone and without media: no permission is asked
    assert(ana.room.joined && ana.media.requests.length === 0, 'mic/cam never turn on by themselves');
    assert(ana.room.participants.length === 1 && !ana.room.participants[0].mic && !ana.room.participants[0].cam);
    ana.room.destroy();
});

test('conference: two people join with mic and camera, real media flows both ways, and leaving stops the devices', async () => {
    const call = newCall();
    const ana = call.join('Ana'), bia = call.join('Bia');
    await ana.room.join({ mic: true, cam: true });
    await bia.room.join({ mic: true, cam: true });
    assert(await untilTrue(() => remote(ana.room, bia.clientId)?.stream?.getTracks().length === 2 && remote(bia.room, ana.clientId)?.stream?.getTracks().length === 2), 'both receive audio and video tracks');
    assert(await playing(remote(ana.room, bia.clientId).stream), `Ana sees Bia's video frames (${playing.last})`);
    assert(await playing(remote(bia.room, ana.clientId).stream), "Bia sees Ana's video frames");
    const seen = ana.room.participants;
    assert(seen[0].self && seen[0].mic && seen[0].cam && seen.length === 2, 'me first, with my own media state');
    assert(remote(ana.room, bia.clientId).mic && remote(ana.room, bia.clientId).cam, "Bia's state comes through presence");

    ana.room.leave();
    assert(ana.media.stops.includes('audio') && ana.media.stops.includes('video'), 'leaving stops the capture (the device light goes out)');
    assert(await untilTrue(() => !remote(bia.room, ana.clientId)), 'Bia no longer lists Ana');
    bia.room.destroy(); ana.room.destroy();
});

test('conference: turning the mic or camera off stops the capture and tells the others; turning it on again works without renegotiating', async () => {
    const call = newCall();
    const ana = call.join('Ana'), bia = call.join('Bia');
    await ana.room.join({ cam: true });
    await bia.room.join();                                   // a listener: sends nothing, receives
    assert(await untilTrue(() => remote(bia.room, ana.clientId)?.stream?.getVideoTracks().length === 1));
    assert(await playing(remote(bia.room, ana.clientId).stream), 'the listener sees the camera');
    assert(bia.media.requests.length === 0, 'the listener never asked for a device');

    await ana.room.setCam(false);
    assert(ana.media.stops.includes('video') && !ana.room.participants[0].cam);
    assert(await untilTrue(() => remote(bia.room, ana.clientId).cam === false), 'the others see the camera off');
    await ana.room.setMic(true);
    assert(await untilTrue(() => remote(bia.room, ana.clientId).mic === true));
    await ana.room.setCam(true);
    assert(await untilTrue(async () => remote(bia.room, ana.clientId).cam === true && await playing(remote(bia.room, ana.clientId).stream)), 'the camera comes back on the same connection');
    ana.room.destroy(); bia.room.destroy();
});

//Bug: the sync server going down emptied the presence, and 5 s later every direct connection was closed, although the
//media never went through the server (fundamentos-de-arquitetura, A06)
test('conference: the call goes on while the sync server is down, and a person whose connection drops meanwhile leaves', async () => {
    const call = newCall();
    const ana = call.join('Ana'), bia = call.join('Bia');
    const left = [];
    ana.room.on('participant-left', () => left.push('bia'));
    await ana.room.join({ mic: true, cam: true });
    await bia.room.join({ mic: true, cam: true });
    assert(await untilTrue(() => remote(ana.room, bia.clientId)?.stream?.getTracks().length === 2 && remote(bia.room, ana.clientId)?.stream?.getTracks().length === 2), 'connected');
    assert(await untilTrue(() => remote(ana.room, bia.clientId) && !remote(ana.room, bia.clientId).away), 'present');

    call.setSync(false);
    await wait(6000);                                        // longer than the grace period for someone missing from presence
    const seen = remote(ana.room, bia.clientId);
    assert(seen && seen.away && seen.cam && seen.mic, `Ana still has Bia, as last seen: ${JSON.stringify(seen && { away: seen.away, cam: seen.cam })}`);
    assert(remote(bia.room, ana.clientId)?.away, 'and Bia has Ana');
    assert(await playing(seen.stream), `the video still arrives (${playing.last})`);
    assert(!left.length, 'nobody was announced as gone');

    call.setSync(true);
    assert(await untilTrue(() => remote(ana.room, bia.clientId) && !remote(ana.room, bia.clientId).away), 'back in the presence: no longer away');

    call.setSync(false);
    await wait(200);
    bia.room.destroy();                                      // Bia closes the tab while there is no server to say so
    assert(await untilTrue(() => !remote(ana.room, bia.clientId), 30000), 'her connection is gone: Ana no longer lists her');
    assert(left.length === 1, `participant-left once: ${left.length}`);
    ana.room.destroy();
});

test('conference: three people connect in a full mesh', async () => {
    const call = newCall();
    const people = ['Ana', 'Bia', 'Caio'].map(name => call.join(name));
    for (const person of people) await person.room.join({ mic: true });
    assert(await untilTrue(() => people.every(a => people.filter(b => b !== a).every(b => remote(a.room, b.clientId)?.stream?.getAudioTracks().length === 1))), 'everyone hears everyone');
    people.forEach(person => person.room.destroy());
});

test('conference: a viewer listens but cannot publish; a refused device does not keep the person out of the call', async () => {
    const call = newCall();
    const viewer = call.join('Leitor', { canPublish: false });
    await viewer.room.join();
    for (const act of [() => viewer.room.setMic(true), () => viewer.room.setCam(true)]) {
        try { await act(); throw new Error('allowed'); } catch (error) { assert(error instanceof ConferenceError && error.code === 'forbidden', error.message); }
    }
    assert(viewer.media.requests.length === 0, 'the device was never even requested');

    const denied = call.join('Bloqueada', { media: { getUserMedia: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } } });
    const { errors } = await denied.room.join({ mic: true, cam: true });
    assert(denied.room.joined && errors.length === 2 && errors.every(e => e.code === 'denied' && /permiss/i.test(e.message)));
    assert(!denied.room.participants[0].mic && !denied.room.participants[0].cam);
    viewer.room.destroy(); denied.room.destroy();
});

test('conference: events say who joined, left and was heard; an unsupported context explains why', async () => {
    const call = newCall();
    const ana = call.join('Ana'), bia = call.join('Bia');
    const events = [];
    ana.room.on('participant-joined', e => events.push(`joined:${e.user.name}`));
    ana.room.on('participant-left', () => events.push('left'));
    ana.room.on('track-subscribed', e => events.push(`track:${e.kind}`));
    await ana.room.join({ mic: true });
    await bia.room.join({ mic: true });
    assert(await untilTrue(() => events.includes('track:audio')), 'no track event: ' + events.join());
    bia.room.leave();
    assert(await untilTrue(() => events.includes('left')), 'no left event: ' + events.join());
    assert(events.includes('joined:Bia'), events.join());
    ana.room.destroy(); bia.room.destroy();

    const none = new MeshProvider({ mediaDevices: null }).connect({
        roomId: 'x', me: { id: 'u', name: 'U' }, signaling: { clientId: 1, send: () => false, onSignal: () => () => {} },
        presence: { local: {}, setLocal() {}, peers: () => [], onPeers: () => () => {} },
    });
    assert(!none.supported && none.unsupportedReason.length > 10);
    try { await none.join({ mic: true }); throw new Error('joined'); } catch (error) { assert(error.code === 'unsupported'); }
});

// --- transcription: audio logic, the transcript client, the switch, and Whisper itself when the model is installed ---

const tone = (seconds, level = 0.2, rate = 16000, hz = 220) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => level * Math.sin(2 * Math.PI * hz * i / rate));
const hush = (seconds, level = 0.001, rate = 16000) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => level * Math.sin(i * 12.9898));
const cat = (...parts) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const segment = signal => { const found = []; const segmenter = new Segmenter({ onUtterance: u => found.push(u) }); for (let i = 0; i < signal.length; i += 1234) segmenter.feed(signal.subarray(i, i + 1234)); segmenter.flush(); return found; };

test('transcription: the resampler brings 48 kHz and 44.1 kHz to 16 kHz keeping the signal, block by block', () => {
    for (const rate of [48000, 44100, 16000]) {
        const input = tone(1, 0.5, rate, 300);
        const resampler = new Resampler(rate);
        const parts = [];
        for (let i = 0; i < input.length; i += 2048) parts.push(resampler.process(input.subarray(i, i + 2048)));      // as the audio thread delivers it
        const out = cat(...parts);
        assert(Math.abs(out.length - 16000) <= 2, `${rate}: ${out.length} samples`);
        const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        assert(peak > 0.4 && peak < 0.55, `${rate}: the amplitude survived (${peak.toFixed(3)})`);
    }
});

test('transcription: speech after silence becomes one utterance, with a little before and after; noise, clicks and silence become none', () => {
    const found = segment(cat(hush(1), tone(1.2), hush(1.5)));
    assert(found.length === 1, `${found.length} utterances`);
    assert(found[0].durationMs > 1200 && found[0].durationMs < 2200, `duration ${found[0].durationMs}`);
    assert(found[0].startedAt > 400 && found[0].startedAt < 900, `starts near 1 s minus the pre-roll (${found[0].startedAt})`);
    assert(segment(cat(hush(1), tone(0.05), hush(2))).length === 0, 'a click is not speech');
    assert(segment(cat(hush(1), tone(0.3), hush(2))).length === 0, 'under 400 ms is not speech');
    assert(segment(hush(5, 0.01)).length === 0, 'steady room noise is not speech');
    assert(segment(cat(hush(1), tone(0.8), hush(0.2), tone(0.8), hush(2))).length === 1, 'a short breath inside a sentence does not split it');
    assert(segment(cat(tone(0.8), hush(1.2), tone(0.8), hush(1.2))).length === 2, 'a real pause does');
});

test('transcription: the segmenter says when a voice starts and stops, even for a cough that never becomes an utterance', () => {
    const events = [];
    const run = signal => { const segmenter = new Segmenter({ onUtterance: () => {}, onSpeech: on => events.push(on) }); for (let i = 0; i < signal.length; i += 1234) segmenter.feed(signal.subarray(i, i + 1234)); segmenter.flush(); };
    run(cat(hush(1), tone(1.2), hush(1.5)));
    assert(events.join() === 'true,false', `speech: ${events}`);
    events.length = 0;
    run(cat(hush(1), tone(0.3), hush(2)));
    assert(events.join() === 'true,false', `a cough still lights the "speaking" indicator and then turns it off: ${events}`);
});

test('transcription: speech without a pause is cut at 25 s (Whisper takes 30 s at most) and the rest follows', () => {
    const found = segment(cat(hush(0.5), tone(40), hush(1.5)));
    assert(found.length === 2 && found.every(u => u.durationMs <= 25100), found.map(u => u.durationMs).join());
});

test('transcription: what Whisper invents on silence is discarded; real speech and loops are handled', () => {
    for (const phantom of ['', '  ', '...', '[Música]', '(aplausos)', '♪ música ♪', 'Obrigado por assistir!', 'Legendas pela comunidade Amara.org', 'Thanks for watching.', 'Inscreva-se no canal']) assert(cleanTranscript(phantom) === '', `kept: "${phantom}"`);
    assert(cleanTranscript('  Vamos   revisar a tabela. ') === 'Vamos revisar a tabela.');
    assert(cleanTranscript('Obrigado pela explicação, Ana.') === 'Obrigado pela explicação, Ana.', 'a real thanks stays');
    assert(cleanTranscript('e e e e e e e e e e e e') === 'e e e', 'a decoding loop is cut');
});

const segmentEvent = (seq, author, body, clientId = `c${seq}`) => ({ type: 'segment', segment: { id: `s${seq}`, seq, clientId, author: { id: author, name: author }, body, createdAt: new Date(2026, 9, 16, 14, seq).toISOString() } });
test('transcript client: sends once, confirmation replaces the pending copy, the outbox survives being offline, captions fade', () => {
    let connected = false;
    const sent = [];
    let now = 1000;
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: request => { if (!connected) return false; sent.push(request); return true; }, now: () => now, captionMs: 5000 });
    const clientId = client.send('primeira frase');
    assert(client.segments.length === 1 && client.segments[0].pending && sent.length === 0 && client.pending === 1, 'offline: pending, not sent');
    assert(client.captionOf('me') === 'primeira frase', 'my own caption shows at once');
    connected = true; client.onConnected();
    assert(sent.filter(r => r.type === 'send').length === 1 && sent.some(r => r.type === 'history'), 'on connect: resent and history requested');
    client.receive(segmentEvent(1, 'me', 'primeira frase', clientId));
    assert(client.segments.length === 1 && !client.segments[0].pending && client.pending === 0, 'confirmed, not duplicated');
    client.receive(segmentEvent(1, 'me', 'primeira frase', clientId));
    assert(client.segments.length === 1, 'a repeated delivery changes nothing');
    client.receive(segmentEvent(2, 'ana', 'resposta da Ana'));
    assert(client.captionOf('ana') === 'resposta da Ana');
    now += 6000;
    assert(client.captionOf('ana') === null && client.captionOf('me') === null, 'captions fade after a few seconds');
    assert(client.export().split('\n').length === 2 && client.export().includes('Ana: resposta') === false && client.export().includes('ana: resposta da Ana'), client.export());
});

test('transcript client: history merges in order; a refused segment is not retried forever, a rate limit is', () => {
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: () => false });
    client.receive(segmentEvent(3, 'a', 'três'));
    client.receive({ type: 'history', hasMore: true, messages: [segmentEvent(1, 'a', 'um').segment, segmentEvent(2, 'b', 'dois').segment, segmentEvent(3, 'a', 'três').segment] });
    assert(client.segments.map(s => s.body).join() === 'um,dois,três' && client.hasMore, 'ordered by seq, no duplicate');
    const refused = client.send('negado');
    client.receive({ type: 'error', ref: refused, code: 'forbidden', message: 'Seu papel não permite transcrever.' });
    assert(client.pending === 0 && client.lastError.includes('papel'), 'dropped');
    const limited = client.send('devagar');
    client.receive({ type: 'error', ref: limited, code: 'rate', message: 'muitos' });
    assert(client.pending === 1, 'a rate limit keeps it for later');
    const viewer = new TranscriptClient({ me: { id: 'v', name: 'V' }, canWrite: () => false });
    throws(() => viewer.send('oi'), 'papel');
});

//A room and an engine that are just enough for the switch
const fakeCall = () => {
    const listeners = new Set();
    const room = { joined: true, localAudioTrack: null, transcribing: false, on: (event, fn) => { listeners.add(fn); return () => listeners.delete(fn); }, setTranscribing(on) { this.transcribing = on; }, changed: () => listeners.forEach(fn => fn()) };
    const engine = { supported: true, loads: 0, sessions: [], async load(onProgress) { this.loads++; onProgress(0.5); await wait(10); onProgress(1); }, start(track, options) { const session = { track, options, stopped: false, stop() { this.stopped = true; } }; this.sessions.push(session); return session; } };
    return { room, engine };
};
const memoryStorage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('transcriber: never starts by itself; in a call it follows the call microphone; what is said goes to the transcript; leaving the call turns it off', async () => {
    const { room, engine } = fakeCall();
    const sent = [];
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: r => { sent.push(r); return true; } });
    const mic = fakeMic();
    const transcriber = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: mic.open });
    assert(transcriber.state === 'off' && engine.loads === 0 && !room.transcribing, 'nothing happens until the person asks');

    const pending = transcriber.enable();
    assert(transcriber.state === 'loading' && room.transcribing, 'the others are told right away');
    await pending;
    assert(await untilTrue(() => transcriber.state === 'listening') && engine.sessions[0].track === mic.opened[0], 'call microphone off: it listens with its own');
    engine.sessions[0].options.onSegment({ text: 'pensando alto', startedAt: 1 });
    assert(sent.length === 0 && !transcriber.callMicOn && transcriber.entries[0].destinations.length === 0, 'muted in the call: nothing is sent');

    room.localAudioTrack = { id: 'mic1' }; room.changed();
    assert(transcriber.state === 'listening' && engine.sessions.length === 2 && engine.sessions[1].track.id === 'mic1' && mic.opened[0].stopped, 'unmuted: the call microphone, and ours is closed');
    engine.sessions[0].options.onSegment({ text: 'fim do que eu disse mudo', startedAt: 2 });
    assert(sent.length === 0, 'the last words said while muted are never sent');
    engine.sessions[1].options.onSegment({ text: 'bom dia a todos', startedAt: 5 });
    assert(sent.some(r => r.type === 'send' && r.body === 'bom dia a todos'), 'the segment goes to the transcript');

    room.localAudioTrack = null; room.changed();
    assert(engine.sessions[1].stopped, 'mute: the session on the call microphone stops');
    assert(await untilTrue(() => engine.sessions.length === 3) && engine.sessions[2].track === mic.opened[1] && transcriber.state === 'listening', 'and it goes on, locally');
    room.localAudioTrack = { id: 'mic2' }; room.changed();
    assert(engine.sessions.length === 4 && engine.sessions[3].track.id === 'mic2' && mic.opened[1].stopped, 'mic on again');

    room.joined = false; room.changed();
    assert(transcriber.state === 'off' && !room.transcribing && engine.sessions[3].stopped, 'leaving the call turns it off for everyone to see');
    transcriber.destroy();
});

const fakeMic = () => { const mic = { opened: [], open: async () => { const track = { id: `own${mic.opened.length}`, stopped: false, stop() { this.stopped = true; } }; mic.opened.push(track); return track; } }; return mic; };

test('transcriber: outside a call it opens the microphone itself and nothing leaves the device; joining sends from the call microphone; leaving turns it off', async () => {
    const { room, engine } = fakeCall();
    room.joined = false;
    const sent = [], mic = fakeMic();
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: r => { sent.push(r); return true; } });
    const transcriber = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: mic.open });
    assert(mic.opened.length === 0, 'the microphone is not touched until the person asks');
    await transcriber.enable();
    assert(await untilTrue(() => transcriber.state === 'listening'), `listening without a call (${transcriber.state}: ${transcriber.error})`);
    assert(engine.sessions[0].track === mic.opened[0] && !room.transcribing);
    const local = engine.sessions[0].options;
    local.onSegment({ text: 'só aqui', startedAt: 1, durationMs: 500 });
    assert(sent.length === 0 && transcriber.entries[0].destinations.length === 0, 'outside a call nothing is sent');

    room.joined = true; room.changed();
    assert(!mic.opened[0].stopped && engine.sessions.length === 1 && room.transcribing && transcriber.state === 'listening', 'joined with the call microphone off: goes on locally');
    room.localAudioTrack = { id: 'call-mic' }; room.changed();
    assert(mic.opened[0].stopped && engine.sessions[0].stopped, 'call microphone on: ours is closed');
    local.onSegment({ text: 'dito antes de entrar', startedAt: 2, durationMs: 500 });
    assert(sent.length === 0, 'the last words said outside the call never go into it');
    engine.sessions[1].options.onSegment({ text: 'na chamada', startedAt: 3, durationMs: 500 });
    assert(sent.length === 1 && sent[0].body === 'na chamada' && transcriber.entries.at(-1).destinations.join() === 'call');

    room.joined = false; room.changed();
    assert(!transcriber.enabled && mic.opened.length === 1, 'leaving turns it off, and the microphone is not reopened');
    transcriber.destroy();
});

test('transcriber: turning it off closes its microphone, even one that opens late; a refused microphone is explained', async () => {
    const { room, engine } = fakeCall();
    room.joined = false;
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: () => true });
    let give;
    const transcriber = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: () => new Promise(resolve => { give = resolve; }) });
    await transcriber.enable();
    transcriber.disable();
    const late = { stopped: false, stop() { this.stopped = true; } };
    give(late);
    assert(await untilTrue(() => late.stopped) && engine.sessions.length === 0, 'nobody listens to it');
    transcriber.destroy();

    const refused = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: async () => { throw new Error('NotAllowedError'); } });
    await refused.enable();
    assert(await untilTrue(() => refused.state === 'error') && !refused.enabled && /microfone/.test(refused.error), refused.error);
    refused.destroy();

    room.joined = true;
    let asked = 0;
    const muted = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: async () => { asked++; throw new Error('NotAllowedError'); } });
    await muted.enable();
    await wait(20); room.changed(); room.changed(); await wait(20);
    assert(muted.enabled && muted.state === 'waiting' && /microfone/.test(muted.error) && asked === 1, `in a call it stays on for the call microphone, and does not keep asking (${asked})`);
    muted.destroy();
});

test('transcriber: it lists what it heard with where each text went, and forgets it when turned off', async () => {
    const { room, engine } = fakeCall();
    const sent = [];
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: r => { sent.push(r); return true; } });
    const transcriber = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: async () => ({ id: 'own', stop() {} }) });
    room.localAudioTrack = { id: 'mic' };
    await transcriber.enable();
    const options = engine.sessions[0].options;
    options.onState('speaking');
    assert(transcriber.state === 'speaking', 'a voice is being heard');
    options.onSegment({ text: 'primeira', startedAt: 1, durationMs: 500 });
    room.localAudioTrack = null; room.changed();                         // the call microphone goes off
    assert(await untilTrue(() => engine.sessions.length === 2), 'goes on with its own microphone');
    engine.sessions[1].options.onSegment({ text: 'segunda', startedAt: 2, durationMs: 500 });
    const [first, second] = transcriber.entries;
    assert(first.text === 'primeira' && first.destinations.join() === 'call', 'sent to the call');
    assert(second.text === 'segunda' && second.destinations.length === 0 && sent.length === 1, 'local only: marked as staying here, and really not sent');
    transcriber.disable();
    assert(transcriber.entries.length === 0, 'turned off: what was heard is forgotten');
    transcriber.destroy();
});

test('transcriber: errors are explained, the language is remembered, a viewer cannot transcribe', async () => {
    const { room, engine } = fakeCall();
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: () => true });
    const storage = memoryStorage();
    engine.load = async () => { throw Object.assign(new Error('O modelo de transcrição (whisper-base) não está instalado neste servidor.'), { code: 'no_model' }); };
    const transcriber = new Transcriber({ engine, client, room, storage });
    await transcriber.enable();
    assert(transcriber.state === 'error' && !transcriber.enabled && !room.transcribing && /não está instalado/.test(transcriber.error), 'a missing model is said plainly, and nobody is shown as being transcribed');

    assert(transcriber.language === 'pt');
    transcriber.setLanguage('en');
    assert(new Transcriber({ engine, client, room, storage }).language === 'en', 'remembered on this device');
    transcriber.setLanguage('klingon');
    assert(transcriber.language === 'en', 'unknown languages are ignored');

    const viewer = new Transcriber({ engine: fakeCall().engine, client: new TranscriptClient({ me: { id: 'v', name: 'V' }, canWrite: () => false }), room: fakeCall().room, storage: memoryStorage() });
    await viewer.enable();
    assert(viewer.state === 'off' && /papel/.test(viewer.error));
});

test('components are containers of their own contents: data-box follows the width of the box they are in', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-text');
    const holder = document.createElement('div');
    holder.style.cssText = 'width:300px;height:120px';
    document.body.append(holder);
    const element = document.createElement('ultima-text');
    element.attach({ instanceId: 'box', manifest: registry.getManifest('ultima-text'), config: { text: 'oi' }, services: {} });
    holder.append(element);
    await element.whenLoaded();
    assert(getComputedStyle(element).containerType === 'inline-size', `the host is the container (${getComputedStyle(element).containerType})`);
    assert(await untilTrue(() => element.dataset.box === 'compact'), `300px: ${element.dataset.box}`);
    holder.style.width = '500px';
    assert(await untilTrue(() => element.dataset.box === 'regular'), `500px: ${element.dataset.box}`);
    holder.style.width = '900px';
    assert(await untilTrue(() => element.dataset.box === 'wide'), `900px: ${element.dataset.box}`);
    assert(boxSize(419) === 'compact' && boxSize(420) === 'regular' && boxSize(719) === 'regular' && boxSize(720) === 'wide');
    element.dispose(); holder.remove();
});

test('conference component: the transcription switch drives the transcriber; captions, the "being transcribed" mark and the transcript list follow', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-conference');
    await registry.load('ultima-transcript');
    const call = newCall();
    const ana = call.join('Ana'), bia = call.join('Bia');
    const client = new TranscriptClient({ me: ana.user, send: request => { if (request.type === 'send') client.receive({ type: 'segment', segment: { id: `s-${request.clientId}`, seq: client.segments.length + 1, clientId: request.clientId, author: ana.user, body: request.body, createdAt: new Date().toISOString() } }); return true; } });
    const { engine } = fakeCall();
    const transcriber = new Transcriber({ engine, client, room: ana.room, storage: memoryStorage() });

    const mount = async (tag, services) => {
        const element = document.createElement(tag);
        element.attach({ instanceId: tag, manifest: registry.getManifest(tag), config: {}, services });
        element.style.cssText = 'display:block;width:380px;height:420px';
        document.body.append(element);
        await element.whenLoaded();
        return element;
    };
    const conference = await mount('ultima-conference', { conference: ana.room, transcript: client, transcriber });
    const list = await mount('ultima-transcript', { transcript: client });
    await list.view.whenReady();
    const $ = selector => conference.rootNode.querySelector(selector);

    await ana.room.join({ mic: true });
    await bia.room.join({ cam: true });
    assert($('#transcription').hidden === false && $('#transcribe').getAttribute('aria-pressed') === 'false' && !transcriber.enabled, 'the switch is there, off: joining the call does not start it');
    $('#transcribe').click();
    assert(await untilTrue(() => transcriber.state === 'listening'), `the click turned the transcriber on (${transcriber.state})`);
    assert($('#transcribe').getAttribute('aria-pressed') === 'true' && $('#t-status').textContent.includes('Transcrevendo'), 'and the panel says so');
    assert(ana.room.participants[0].transcribing, 'and everyone is told');

    engine.sessions[0].options.onSegment({ text: 'a receita caiu no segundo trimestre', startedAt: Date.now() });
    await wait(50);
    const tile = [...conference.rootNode.querySelectorAll('.tile')].find(t => t.classList.contains('self'));
    assert(tile.querySelector('.caption').textContent === 'a receita caiu no segundo trimestre', 'the live caption shows on my tile');
    assert(tile.querySelector('.label').textContent.includes('📝'), 'with the mark');
    assert(list.view.shadowRoot.querySelector('.segment p').textContent === 'a receita caiu no segundo trimestre', 'and the transcript component lists it');
    list.view.shadowRoot.querySelector('#search').value = 'receita'; list.view.shadowRoot.querySelector('#search').dispatchEvent(new Event('input'));
    assert(list.view.shadowRoot.querySelector('mark')?.textContent === 'receita', 'search highlights the hit, as text (never markup)');

    $('#language').value = 'en'; $('#language').dispatchEvent(new Event('change'));
    assert(transcriber.language === 'en');
    $('#transcribe').click();
    assert(!transcriber.enabled && !ana.room.participants[0].transcribing && $('#transcribe').getAttribute('aria-pressed') === 'false', 'off again, for everyone');

    conference.dispose(); list.dispose(); conference.remove(); list.remove();
    ana.room.destroy(); bia.room.destroy();
});

test('whisper component: shows the state live, each heard text with its destination, and the switch is the person\'s', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-whisper');
    const { room, engine } = fakeCall();
    room.localAudioTrack = { id: 'mic' };
    const client = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, send: () => true });
    const transcriber = new Transcriber({ engine, client, room, storage: memoryStorage(), openMicrophone: async () => ({ id: 'own', stop() {} }) });
    const errors = [], consoleError = console.error;
    console.error = (...args) => { errors.push(args.join(' ')); consoleError(...args); };
    const element = document.createElement('ultima-whisper');
    element.attach({ instanceId: 'w', manifest: registry.getManifest('ultima-whisper'), config: {}, services: { transcript: client, transcriber } });
    document.body.append(element);
    await element.whenLoaded();
    const $ = selector => element.rootNode.querySelector(selector);
    assert(element.getAttribute('data-listening') === 'off' && $('#toggle').textContent === 'Ligar escuta' && !transcriber.enabled, 'off until the person asks');

    $('#toggle').click();
    assert(await untilTrue(() => transcriber.state === 'listening'), 'the button turns the transcriber on');
    assert(element.getAttribute('data-listening') === 'listening' && /Escutando/.test($('#state').textContent));
    engine.sessions[0].options.onState('speaking');
    assert(/falar/.test($('#state').textContent), 'live: a voice is being heard');

    engine.sessions[0].options.onSegment({ text: 'vamos ver a <b>tabela</b>', startedAt: Date.now(), durationMs: 900 });
    let entry = $('.entry');
    assert(entry.classList.contains('out') && /chamada/.test(entry.querySelector('.tag').textContent), 'marked as sent to the call');
    assert(entry.querySelector('p').textContent === 'vamos ver a <b>tabela</b>' && !entry.querySelector('b'), 'shown as text, never markup');

    assert(!$('#send'), 'there is no way to be heard and leave the text out');
    room.localAudioTrack = null; room.changed();
    assert(await untilTrue(() => engine.sessions.length === 2), 'goes on with its own microphone');
    engine.sessions[1].options.onSegment({ text: 'só para mim', startedAt: Date.now(), durationMs: 500 });
    entry = element.rootNode.querySelectorAll('.entry')[1];
    assert(!entry.classList.contains('out') && /Só aqui/.test(entry.querySelector('.tag').textContent), 'marked as staying on this device');

    $('#toggle').click();
    assert(!transcriber.enabled && !$('.entry') && element.getAttribute('data-listening') === 'off', 'off: the list is cleared');
    element.dispose(); element.remove(); transcriber.destroy();
    console.error = consoleError;
    assert(!errors.length, `the component logged errors (data-state is reserved by ReactiveComponent): ${errors[0]}`);
});

//The real thing, end to end: a recorded voice goes through the microphone path (audio worklet, resampling, voice detection),
//the worker and Whisper. Needs the model (tools/baixar_modelo_whisper.py): without it this test has nothing to run.
test('transcription: Whisper in the browser transcribes real speech end to end (skipped when models/whisper-base is not installed)', async () => {
    const installed = await fetch('../models/whisper-base/config.json', { method: 'HEAD' }).then(r => r.ok).catch(() => false);
    if (!installed) return;
    const provider = new WhisperProvider({ size: 'base', modelBase: new URL('../models/', location.href).pathname });
    if (!provider.supported) return;
    await provider.load();
    const wav = new Uint8Array(await (await fetch('./fixtures/jfk-16k.wav')).arrayBuffer());
    const pcm = new Int16Array(wav.buffer.slice(44));
    const context = new AudioContext({ sampleRate: 16000 });
    const buffer = context.createBuffer(1, pcm.length, 16000);
    buffer.copyToChannel(Float32Array.from(pcm, v => v / 32768), 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const destination = context.createMediaStreamDestination();
    source.connect(destination);
    const heard = [];
    const states = [];
    const session = provider.start(destination.stream.getAudioTracks()[0], { language: 'en', onSegment: s => heard.push(s.text), onState: state => states.push(state) });
    await wait(300);
    await context.resume();
    source.start();
    const ok = await (async () => { const end = performance.now() + 40000; while (performance.now() < end) { if (heard.join(' ').toLowerCase().includes('country')) return true; await wait(200); } return false; })();
    session.stop();
    provider.destroy();
    context.close();
    assert(ok, `Whisper heard: "${heard.join(' | ')}" (states ${states.join()})`);
});

// --- call sessions and recordings (docs 06, 09) ---

//Bug: a reload (or the phone's browser dropping the tab in the background) left the person out of the call
test('call memory: after a reload this tab goes back to the call it was in, mic and camera as they were; leaving or time forgets it', async () => {
    const { CallMemory } = await import('../ui/call/call_memory.js');
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
    let now = 1000;
    const fakeRoom = () => {
        const listeners = new Set();
        const room = { joined: false, mic: false, cam: false,
            get participants() { return room.joined ? [{ self: true, mic: room.mic, cam: room.cam }] : []; },
            on: (type, fn) => { listeners.add(fn); return () => listeners.delete(fn); },
            change() { listeners.forEach(fn => fn()); } };
        return room;
    };
    const memory = () => new CallMemory({ storage, now: () => now, maxAgeMs: 60000 });

    const before = fakeRoom();
    const stop = memory().watch(before, 'w1');
    before.joined = true; before.mic = true; before.change();
    stop();                                                              // the page goes away while in the call

    now += 30000;
    assert(JSON.stringify(memory().pending('w1')) === JSON.stringify({ mic: true, cam: false }), 'back in, microphone on');
    const after = fakeRoom();
    const reloaded = memory();
    reloaded.watch(after, 'w1');
    after.change();                                                      // not joined yet: a change must not matter before pending() was read...
    assert(memory().pending('w1') === null, '...which is why pending() is read first: watching forgets a call the room is not in');

    after.joined = true; after.change();
    after.joined = false; after.change();                                // "Sair"
    assert(memory().pending('w1') === null, 'left: forgotten');

    after.joined = true; after.change();
    now += 61000;
    assert(memory().pending('w1') === null, 'too long ago: not by itself');

    now += 1; after.change();
    assert(memory().pending('w2') === null && memory().pending('w1') === null, 'another workspace opened: the call of the first is forgotten');
});

test('call client: tells the server when I join and leave, remembers the call it put me in, and says it again after a reconnect', () => {
    const sent = [];
    const call = new CallClient({ send: request => { sent.push(request.type); return true; } });
    call.receive({ type: 'call', sessionId: 'early', startedAt: 'x' });
    assert(call.sessionId === null, 'not in the call: an answer for an old join means nothing');
    call.join(); call.join();
    assert(sent.join() === 'join' && call.inCall, 'joining twice says it once');
    call.receive({ type: 'call', sessionId: 's1', startedAt: '2026-10-17T10:00:00Z' });
    assert(call.sessionId === 's1' && call.startedAt === '2026-10-17T10:00:00Z');
    call.onConnected();
    assert(sent.join() === 'join,join', 'a new connection is a new person to the server');
    call.leave();
    assert(sent.at(-1) === 'leave' && !call.inCall && call.sessionId === null);
    call.onConnected();
    assert(sent.length === 3, 'not in the call: nothing to announce');
});

test('recordings api: asks for a token once and refreshes it before it expires, sends the consent, and tells apart what is worth retrying', async () => {
    let tokens = 0, clock = 1_000_000;
    const jwt = exp => `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, '')}.s`;
    const calls = [];
    let answer = () => ({ ok: true, status: 200, json: async () => ({ id: 'r1' }) });
    const api = new RecordingApi({
        baseUrl: 'https://host/sync/', workspaceId: 'ws 1', now: () => clock,
        session: async () => ({ token: jwt(Math.floor(clock / 1000) + 300 + tokens++) }),
        fetchImpl: async (url, init) => { calls.push({ url, init }); return answer(); },
    });
    const record = await api.start({ kind: 'audio', mime: 'audio/webm' });
    assert(record.id === 'r1' && calls[0].url === 'https://host/sync/v1/workspaces/ws%201/recordings');
    assert(JSON.parse(calls[0].init.body).consent === true && calls[0].init.headers.authorization.startsWith('Bearer h.'), 'consent and a bearer token');
    await api.putPart('r1', 0, new Blob(['x']));
    assert(tokens === 1 && calls[1].url.endsWith('/recordings/r1/parts/0') && calls[1].init.method === 'PUT', 'the token is reused');
    clock += 280_000;
    await api.putPart('r1', 1, new Blob(['y']));
    assert(tokens === 2, 'refreshed when it was about to expire');
    answer = () => ({ ok: false, status: 403, json: async () => ({ error: { code: 'forbidden', message: 'não é sua' } }) });
    const refused = await api.putPart('r1', 2, new Blob(['z'])).catch(e => e);
    assert(refused instanceof RecordingApiError && refused.status === 403 && refused.retryable === false && refused.message === 'não é sua', 'a refusal will not change by waiting');
    answer = () => ({ ok: false, status: 503, json: async () => { throw new Error('html'); } });
    assert((await api.putPart('r1', 2, new Blob(['z'])).catch(e => e)).retryable === true, 'a busy server is worth another try');
    const offline = new RecordingApi({ baseUrl: 'https://host', workspaceId: 'w', session: async () => ({ token: jwt(9e9) }), fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
    const down = await offline.putPart('r', 0, new Blob(['x'])).catch(e => e);
    assert(down.status === 0 && down.retryable && down.code === 'network');
    assert(api.mediaUrl({ mediaUrl: '/v1/x?sig=1' }) === 'https://host/sync/v1/x?sig=1' && api.mediaUrl({}) === null);
});

class FakeMediaRecorder {
    constructor(stream, options) { this.stream = stream; this.options = options; this.state = 'inactive'; this.tail = null; }
    start(timeslice) { this.state = 'recording'; this.timeslice = timeslice; }
    stop() { if (this.state === 'inactive') return; this.state = 'inactive'; if (this.tail) this.ondataavailable?.({ data: new Blob([this.tail]) }); this.onstop?.(); }
    cut(text) { this.ondataavailable?.({ data: new Blob([text]) }); }
}
const fakeRecordingApi = () => {
    const api = {
        started: [], parts: new Map(), completed: [], fail: null,
        async start(options) { api.started.push(options); return { id: 'rec1', ...options }; },
        async putPart(id, n, blob) { if (api.fail) throw api.fail; api.parts.set(n, await blob.text()); },
        async complete(id, info) { if (api.fail) throw api.fail; api.completed.push({ id, ...info }); },
    };
    return api;
};
const newRecorder = (api, storage = new MemoryBackend(), extra = {}) => {
    const made = [];
    const recorder = new Recorder({ api, storage, partMs: 100, retryMs: [10, 10, 10], isTypeSupported: () => true, createMediaRecorder: (stream, options) => { const r = new FakeMediaRecorder(stream, options); made.push(r); return r; }, ...extra });
    return { recorder, made, storage };
};

test('recorder: never starts without consent; pieces go up in order while recording; stopping joins them; the buffer ends empty', async () => {
    const api = fakeRecordingApi();
    const { recorder, made, storage } = newRecorder(api);
    await recorder.start({ stream: {}, consented: false }).then(() => assert(false, 'recorded without consent'), e => assert(e instanceof RecorderError && e.code === 'consent_required'));
    assert(api.started.length === 0, 'the server was not even asked');
    const record = await recorder.start({ stream: {}, consented: true });
    assert(record.id === 'rec1' && recorder.recording && made[0].timeslice === 100 && api.started[0].kind === 'audio' && api.started[0].mime === 'audio/webm;codecs=opus');
    await recorder.start({ stream: {}, consented: true }).then(() => assert(false, 'two at once'), e => assert(e.code === 'busy'));
    made[0].cut('um-'); made[0].cut('dois-');
    assert(await untilTrue(() => api.parts.size === 2), 'sent while still recording');
    made[0].tail = 'tres';
    await recorder.stop();
    assert(await untilTrue(() => api.completed.length === 1), 'completed');
    assert([...api.parts.entries()].map(([n, text]) => `${n}:${text}`).join() === '0:um-,1:dois-,2:tres', 'in order');
    assert(api.completed[0].parts === 3 && api.completed[0].durationMs >= 0, 'with how many pieces to join');
    assert(!recorder.recording && recorder.pending === 0 && !recorder.busy, 'nothing left');
    assert(await storage.getLocal('recording:rec1:0') === undefined && await storage.getLocal('recordings:index') .then(i => !i?.length), 'the local buffer is empty again');
});

test('recorder: with no network the buffer fills and empties in order when it is back; a refusal frees the buffer instead of waiting forever', async () => {
    const api = fakeRecordingApi();
    const { recorder, made } = newRecorder(api);
    await recorder.start({ stream: {}, consented: true });
    api.fail = new RecordingApiError(0, 'network', 'sem rede');
    made[0].cut('a'); made[0].cut('b'); made[0].cut('c');
    assert(await untilTrue(() => recorder.lastError && recorder.pending === 3), 'three pieces waiting, and it says why');
    assert(api.parts.size === 0);
    api.fail = null;
    assert(await untilTrue(() => api.parts.size === 3 && recorder.pending === 0), 'back online: everything went up');
    assert([...api.parts.values()].join('') === 'abc', 'in order');
    await recorder.stop();
    assert(await untilTrue(() => api.completed.length === 1));

    const refusing = fakeRecordingApi();
    const second = newRecorder(refusing);
    await second.recorder.start({ stream: {}, consented: true });
    refusing.fail = new RecordingApiError(409, 'closed', 'encerrada');
    second.made[0].cut('x');
    assert(await untilTrue(() => !second.recorder.recording && !second.recorder.busy), 'it gave up: the server will not take it');
    assert(second.made[0].state === 'inactive', 'and stopped recording');
    assert(await second.storage.getLocal('recording:rec1:0') === undefined, 'the buffer was freed');
});

test('recorder: after a reload, what an earlier page left unsent goes up and the recording is closed with it', async () => {
    const storage = new MemoryBackend();
    const down = fakeRecordingApi();
    down.fail = new RecordingApiError(0, 'network', 'sem rede');
    const first = newRecorder(down, storage);
    await first.recorder.start({ stream: {}, consented: true });
    first.made[0].cut('antes-'); first.made[0].cut('da queda');
    assert(await untilTrue(() => first.recorder.pending === 2));                  //the tab dies here: nothing was sent, two pieces are in the buffer
    const up = fakeRecordingApi();
    const second = newRecorder(up, storage);
    assert(await second.recorder.resume() === 1, 'one recording found in the buffer');
    assert(await untilTrue(() => up.completed.length === 1), 'closed');
    assert([...up.parts.values()].join('') === 'antes-da queda' && up.completed[0].parts === 2);
    assert(await second.recorder.resume() === 0, 'and nothing is left to resume');
});

test('recorder: picks the best container the browser can record', () => {
    assert(pickMime('audio', t => t === 'audio/webm;codecs=opus') === 'audio/webm;codecs=opus');
    assert(pickMime('audio', t => t === 'audio/mp4') === 'audio/mp4', 'Safari');
    assert(pickMime('audio', () => false) === null && pickMime('nope', () => true) === null);
});

test('call recorder: only inside the call, only with consent; everyone is told while it goes on; leaving the call stops it; a failed start leaves no badge', async () => {
    const call = newCall();
    const ana = call.join('Ana');
    const api = fakeRecordingApi();
    const { recorder, made } = newRecorder(api);
    let sources = 0, disposed = 0;
    const callRecorder = new CallRecorder({ recorder, room: ana.room, call: new CallClient(), createSource: () => { sources++; return { stream: { fake: true }, dispose: () => { disposed++; } }; } });
    await callRecorder.start({ consented: true }).then(() => assert(false, 'recorded outside the call'), e => assert(e.code === 'not_in_call', `outside the call: ${e.code} ${e.message}`));
    await ana.room.join({ mic: true });
    await callRecorder.start({}).then(() => assert(false, 'recorded without consent'), e => assert(e.code === 'consent_required', `no consent: ${e.code} ${e.message}`));
    assert(sources === 0, 'no microphone stream was even built');
    await callRecorder.start({ consented: true });
    assert(callRecorder.recording && ana.room.participants[0].recording === true, `the badge is up, for everyone (${callRecorder.recording} ${JSON.stringify(ana.room.participants.map(p => p.recording))})`);
    made[0].cut('x');
    ana.room.leave();
    assert(await untilTrue(() => !callRecorder.recording), `leaving the call stops the recording (${callRecorder.recording})`);
    assert(await untilTrue(() => disposed === 1), `and frees the microphone stream (${disposed})`);
    assert(await untilTrue(() => !recorder.busy, 2000), `and the recorder is idle (busy ${recorder.busy}, pending ${recorder.pending}, current ${JSON.stringify(recorder.current)}, recording ${recorder.recording}, mr ${made[0].state}, error ${recorder.lastError?.message})`);

    await ana.room.join({ mic: true });
    api.start = async () => { throw new RecordingApiError(403, 'forbidden', 'Seu papel não permite gravar.'); };
    await callRecorder.start({ consented: true }).then(() => assert(false, 'should have failed'), e => assert(e.message.includes('papel'), `refused start: ${e.code} ${e.message}`));
    assert(ana.room.participants[0].recording === false && disposed === 2, `no badge for a recording that never started, and nothing left open (${ana.room.participants[0]?.recording} ${disposed})`);
    ana.room.destroy();
});

test('conference component: recording asks for consent first, shows the state and the badge; the recordings list shows what the server has', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-conference');
    await registry.load('ultima-recordings');
    const call = newCall();
    const ana = call.join('Ana');
    const api = fakeRecordingApi();
    const { recorder, made } = newRecorder(api);
    const callRecorder = new CallRecorder({ recorder, room: ana.room, call: new CallClient(), createSource: () => ({ stream: {}, dispose() {} }) });
    const mount = async (tag, services) => {
        const element = document.createElement(tag);
        element.attach({ instanceId: tag, manifest: registry.getManifest(tag), config: {}, services });
        element.style.cssText = 'display:block;width:380px;height:420px';
        document.body.append(element);
        await element.whenLoaded();
        return element;
    };
    const conference = await mount('ultima-conference', { conference: ana.room, recorder: callRecorder });
    await ana.room.join({ mic: true });
    const $ = selector => conference.rootNode.querySelector(selector);
    assert($('#recording').hidden === false && $('#record-consent').hidden === true && !callRecorder.recording, 'there, and nothing is recorded by joining');
    $('#record').click();
    assert($('#record-consent').hidden === false && api.started.length === 0, 'the question first, with what it means');
    assert($('#record-consent-text').textContent.includes('só o seu áudio') && $('#record-consent-text').textContent.includes('vão ver'), 'it says whose audio and who will know');
    $('#record-no').click();
    assert($('#record-consent').hidden === true && api.started.length === 0, 'no means no');
    $('#record').click(); $('#record-yes').click();
    assert(await untilTrue(() => callRecorder.recording), 'yes starts it');
    assert($('#record').getAttribute('aria-pressed') === 'true' && $('#r-status').textContent.includes('Gravando'), 'the panel says so');
    assert([...conference.rootNode.querySelectorAll('.tile')].find(t => t.classList.contains('self')).querySelector('.label').textContent.includes('🔴'), 'my tile carries the badge');
    $('#record').click();
    assert(await untilTrue(() => !callRecorder.recording), 'stops');
    assert(made[0].state === 'inactive');

    const listing = [
        { id: 'a1', userName: 'Ana', kind: 'audio', status: 'complete', createdAt: '2026-10-17T10:00:00Z', durationMs: 65000, sizeBytes: 2048, mediaUrl: '/v1/m/a1?sig=1' },
        { id: 'b2', userName: 'Bia', kind: 'audio', status: 'complete', truncated: true, createdAt: '2026-10-17T10:05:00Z', sizeBytes: 100, mediaUrl: '/v1/m/b2?sig=2' },
        { id: 'c3', userName: 'Caio', kind: 'audio', status: 'recording', createdAt: '2026-10-17T10:06:00Z' },
    ];
    const recordings = { list: async () => listing, mediaUrl: r => r.mediaUrl ? `https://host${r.mediaUrl}` : null, transcript: async format => `TRANSCRIPT ${format}` };
    const list = await mount('ultima-recordings', { recorder: callRecorder, recordings });
    assert(await untilTrue(() => list.rootNode.querySelectorAll('.item').length === 3), 'three items');
    const items = [...list.rootNode.querySelectorAll('.item')];
    assert(items[0].querySelector('.who').textContent === 'Caio' && items[0].querySelector('audio') === null && items[0].textContent.includes('Gravando agora'), 'newest first; one still recording has no player');
    const bia = items[1];
    assert(bia.querySelector('audio').getAttribute('src') === 'https://host/v1/m/b2?sig=2' && bia.querySelector('.warn').textContent.includes('Incompleta'), 'a cut-short one says so');
    assert(items[2].textContent.includes('1:05') && items[2].textContent.includes('2 KB') && items[2].querySelector('a.download'), 'length, size and a download link');
    conference.dispose(); list.dispose(); conference.remove(); list.remove();
    ana.room.destroy();
});

test('recordings component says so when the workspace has no server', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-recordings');
    const element = document.createElement('ultima-recordings');
    element.attach({ instanceId: 'r', manifest: registry.getManifest('ultima-recordings'), config: {}, services: {} });
    document.body.append(element);
    await element.whenLoaded();
    assert(element.rootNode.querySelector('#notice').hidden === false && element.rootNode.querySelector('#bar').hidden === true);
    element.dispose(); element.remove();
});

// --- voice commands (docs 06, 08; R-VOICE-*) ---

const voiceWorkspace = async ({ role = 'owner' } = {}) => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const doc = await openDoc();
    doc.role = role;
    return new Workspace({ doc, registry, user: { id: 'urn:user:voice' } });
};

//--- decision model (voice/interpreters/model): the model is swappable behind ChoiceBackend --------------------------------------

//A backend that never loads anything: scores whatever `pick(sentence, options)` says, so the interpreter is tested without a model
const fakeBackend = pick => ({
    id: 'fake', state: 'ready', calls: [],
    async load() { return { loadMs: 0, source: 'cache' }; },
    async choose({ options, state }) {
        this.calls.push({ options, state });
        const [winner, p] = pick(state, options);
        return { scores: options.map(option => ({ id: option.id, p: option.id === winner ? p : (1 - p) / (options.length - 1) })), ms: 1 };
    },
    dispose() {},
});

test('voice model: ModelInterpreter offers every catalog command to ANY backend, and cuts the phrases out with the rules', async () => {
    const backend = fakeBackend(sentence => [/tabela/.test(sentence) ? 'add' : 'undo', 0.9]);
    const model = new ModelInterpreter({ backend, commands: createCommandRegistry(), extractor: new RulesInterpreter() });
    const call = await model.interpret('adiciona notas à direita da tabela');
    assert(call.command === 'add' && call.confidence === 0.9, JSON.stringify(call));
    assert(call.args.what === 'notas' && call.args.side === 'right' && call.args.near === 'tabela', `args: ${JSON.stringify(call.args)}`);
    const { options } = backend.calls[0];
    const named = createCommandRegistry().list().filter(spec => spec.phrases.length).map(spec => spec.name);
    assert(named.every(name => options.some(option => option.id === name)), 'every command with examples is an option');
    assert(options.at(-1).id === NONE, '"conversation" is always the last option');
    assert(model.lastRun.backend === 'fake' && model.lastRun.winner === 'add', JSON.stringify(model.lastRun));
    assert((await model.interpret('desfaz')).command === 'undo');
});

test('voice model: "conversation" and low confidence are "não entendi", and the backend contract is checked', async () => {
    const commands = createCommandRegistry();
    assert(await new ModelInterpreter({ backend: fakeBackend(() => [NONE, 0.95]), commands }).interpret('bom dia pessoal') === null, 'conversation is not a command');
    assert(await new ModelInterpreter({ backend: fakeBackend(() => ['add', 0.1]), commands, floor: 0.2 }).interpret('hmm') === null, 'below the floor');
    assert(await new ModelInterpreter({ backend: fakeBackend(() => ['add', 0.9]), commands }).interpret('   ') === null, 'empty sentence');
    let threw = false;
    try { new ModelInterpreter({ backend: { choose() {} }, commands }); } catch { threw = true; }
    assert(threw, 'something that is not a ChoiceBackend is refused up front');
    assert(assertChoiceBackend(new LayaBackend()).id === 'laya-en-int4', 'LayaBackend honours the contract');
});

test('voice model: a model-chosen command runs through the voice service, and a unsure one is ASKED, never run', async () => {
    const make = async (backend) => {
        const workspace = await voiceWorkspace();
        const service = new VoiceCommandService({ workspace, interpreter: new ModelInterpreter({ backend, commands: createCommandRegistry(), extractor: new RulesInterpreter() }) });
        return { workspace, service };
    };
    const sure = await make(fakeBackend(() => ['add', 0.95]));
    const done = await sure.service.handle('adiciona uma tabela', { source: 'typed' });
    assert(done.type === 'done' && sure.workspace.describe().instances.some(item => item.type === 'ultima-table'), `${done.type}: ${done.message}`);
    const unsure = await make(fakeBackend(() => ['add', 0.4]));
    const asked = await unsure.service.handle('adiciona uma tabela', { source: 'typed' });
    assert(asked.type === 'confirm' && unsure.workspace.describe().instances.length === 0, 'asked, nothing was added');
});

test('voice rules: extract() takes the arguments of a command somebody else chose, with the same patterns', () => {
    const rules = new RulesInterpreter();
    assert(JSON.stringify(rules.extract('move', 'põe as notas embaixo')) === JSON.stringify({ what: 'as notas', side: 'bottom' }), JSON.stringify(rules.extract('move', 'põe as notas embaixo')));
    assert(rules.extract('rename', 'renomeia a tabela para Clientes').name === 'Clientes');
    assert(JSON.stringify(rules.extract('undo', 'desfaz')) === '{}', 'a command with no arguments');
    assert(JSON.stringify(rules.extract('remove', 'bom dia')) === '{}', 'a sentence that does not fit that command yields nothing, never another command\'s arguments');
});

//--- the model on the SERVER (agora-sync /decide), the fallback between backends, and the rules-first chain -------------------------------

//A fake agora-sync: `routes` answers { status, body } for GET/POST /decide; records every request
const fakeDecide = (handler) => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        const call = { url, method: init.method, auth: init.headers.authorization, body: init.body ? JSON.parse(init.body) : null };
        calls.push(call);
        const { status = 200, body = {} } = await handler(call, calls.length);
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    };
    return { fetchImpl, calls };
};
const remoteWith = (fake, extra = {}) => {
    let issued = 0;
    const backend = new RemoteChoiceBackend({ baseUrl: 'http://sync.test/', workspaceId: 'ws 1', session: async () => ({ token: `tok${++issued}` }), fetchImpl: fake.fetchImpl, ...extra });
    return { backend, issued: () => issued };
};
const SCORED = body => ({ scores: body.options.map((o, i) => ({ id: o.id, p: i === 0 ? 0.9 : 0.1 / (body.options.length - 1) })), ms: 7, model: 'srv-1' });

test('voice model: the remote backend asks agora-sync with the session token, reuses it, and renews it once when it expired', async () => {
    const fake = fakeDecide(({ method, auth, body }) => (method === 'GET' ? { body: { available: true, model: 'srv-1' } } : auth === 'Bearer tok1' && fake.calls.length > 2 ? { status: 401 } : { body: SCORED(body) }));
    const { backend, issued } = remoteWith(fake);
    assertChoiceBackend(backend);
    const info = await backend.load();
    assert(info.source === 'server' && backend.state === 'ready' && backend.id === 'remote:srv-1', JSON.stringify(info));
    assert(fake.calls[0].url === 'http://sync.test/v1/workspaces/ws%201/decide', fake.calls[0].url);
    const options = [{ id: 'add', text: 'a' }, { id: 'undo', text: 'b' }];
    const first = await backend.choose({ options, state: 'põe uma tabela' });
    assert(first.scores[0].id === 'add' && first.ms === 7 && fake.calls[1].body.state === 'põe uma tabela', JSON.stringify(first));
    assert(issued() === 1, 'one token for several calls');
    await backend.choose({ options, state: 'outra' });                           // the 401 branch: asks for a fresh token and retries
    assert(issued() === 2 && fake.calls.at(-1).auth === 'Bearer tok2', `renewed: ${issued()} ${fake.calls.at(-1).auth}`);
});

test('voice model: the remote backend tells "no model here" (not retryable) from "the server is down" (retryable)', async () => {
    const none = remoteWith(fakeDecide(() => ({ body: { available: false } }))).backend;
    const error = await none.load().then(() => null, e => e);
    assert(error instanceof RemoteModelError && error.retryable === false && none.state === 'failed', String(error));
    const down = remoteWith({ fetchImpl: async () => { throw new TypeError('network'); }, calls: [] }).backend;
    const offline = await down.load().then(() => null, e => e);
    assert(offline.retryable === true && /servidor/.test(offline.message), String(offline));
    const limited = remoteWith(fakeDecide(({ method }) => (method === 'GET' ? { body: { available: true } } : { status: 429, body: { error: { code: 'rate_limited', message: 'Muitos pedidos' } } }))).backend;
    await limited.load();
    const slow = await limited.choose({ options: [{ id: 'a', text: 'a' }, { id: 'b', text: 'b' }], state: 'x' }).then(() => null, e => e);
    assert(slow.status === 429 && slow.message === 'Muitos pedidos', String(slow));
});

test('voice model: FallbackBackend answers with the next backend when one fails, skips it for a while, and never retries "no model"', async () => {
    let clock = 0;
    const flaky = { id: 'server', state: 'ready', calls: 0, fail: new RemoteModelError('down', { retryable: true }), async load() {}, async choose() { this.calls++; if (this.fail) throw this.fail; return { scores: [{ id: 'a', p: 1 }], ms: 1 }; }, dispose() {} };
    const local = fakeBackend(() => ['a', 0.7]);
    local.id = 'local';
    const both = new FallbackBackend([flaky, local], { coolOffMs: 1000, now: () => clock });
    const question = { options: [{ id: 'a', text: 'a' }, { id: 'b', text: 'b' }], state: 'x' };
    assert((await both.choose(question)).backend === 'local' && both.id === 'local', 'the server failed: the browser answered the same question');
    assert((await both.choose(question)).backend === 'local' && flaky.calls === 1, 'skipped while cooling off');
    clock = 2000; flaky.fail = null;
    assert((await both.choose(question)).backend === 'server', 'tried again after the cool-off');
    const gone = { ...flaky, id: 'gone', fail: new RemoteModelError('no model', { retryable: false }), calls: 0 };
    const once = new FallbackBackend([gone, local], { coolOffMs: 1, now: () => clock });
    await once.choose(question); clock += 10_000; await once.choose(question);
    assert(gone.calls === 1, 'a backend that says it has no model is not asked again');
    const dead = new FallbackBackend([{ ...flaky, fail: new Error('x') }], { now: () => clock });
    assert(await dead.choose(question).then(() => false, e => /Nenhum modelo/.test(e.message)), 'all failed: an error, for the chain to handle');
    assert((await both.load()).backend === 'server', 'load() reports which backend it settled on');
});

test('voice model: the chain asks the rules first, the model only what they did not understand, and a failing model is just "não entendi"', async () => {
    const backend = fakeBackend(() => ['undo', 0.9]);
    const commands = createCommandRegistry();
    const rules = new RulesInterpreter();
    const chain = new ChainInterpreter([rules, new ModelInterpreter({ backend, commands, extractor: rules })]);
    assert((await chain.interpret('adiciona uma tabela')).command === 'add' && backend.calls.length === 0, 'the rules understood: the model is not even asked');
    const guessed = await chain.interpret('hmm, volta um passo no que eu fiz');
    assert(guessed.command === 'undo' && guessed.confidence === 0.9 && backend.calls.length === 1, JSON.stringify(guessed));
    const errors = [];
    const broken = new ChainInterpreter([rules, new ModelInterpreter({ backend: { id: 'x', async load() {}, async choose() { throw new Error('server down'); }, dispose() {} }, commands })], { onError: e => errors.push(e.message) });
    assert(await broken.interpret('hmm, volta um passo no que eu fiz') === null && errors[0] === 'server down', 'the model failed: nothing broke');
    assert((await broken.interpret('desfaz')).command === 'undo', 'and the rules still work');
});

test('voice model: ?model= picks the interpreter (rules by default; a model only on request; the browser model is imported lazily)', async () => {
    const commands = createCommandRegistry();
    const endpoint = { baseUrl: 'http://sync.test', session: async () => ({ token: 't' }) };
    assert(await createInterpreter({ commands }) instanceof RulesInterpreter, 'default: rules only');
    assert(await createInterpreter({ mode: 'off', commands, endpoint }) instanceof RulesInterpreter);
    const errors = [];
    assert(await createInterpreter({ mode: 'bogus', commands, onError: e => errors.push(e.message) }) instanceof RulesInterpreter && /bogus/.test(errors[0]), 'an unknown mode falls back to rules, loudly');
    assert(await createInterpreter({ mode: 'remote', commands, endpoint: null, onError: e => errors.push(e.message) }) instanceof RulesInterpreter && errors.length === 2, 'remote without a sync server: rules + a warning');
    assert(await createInterpreter({ mode: 'remote', commands, endpoint, workspaceId: 'w' }) instanceof ChainInterpreter, 'remote: rules then the server');
    let made = 0;
    const auto = await createInterpreter({ mode: 'auto', commands, endpoint, workspaceId: 'w', createLocal: async () => { made++; return fakeBackend(() => ['add', 0.9]); } });
    assert(auto instanceof ChainInterpreter && made === 1, 'auto: server first, then the browser one');
});

test('voice model: Laya input is built as the model card says, within its token budgets', () => {
    const encode = text => [...text].map(ch => ch.charCodeAt(0) % 90);
    const special = { cls: 100, sep: 101, mask: 102 };
    const config = { max_len: 60, head_max_len: 40 };
    const { inputIds, markerPos } = buildChoiceInput({ encode, special, config, question: 'q', options: ['aa', 'bb', 'cc'], state: 'hello' });
    assert(inputIds[0] === 100 && inputIds.at(-1) === 101, 'starts with [CLS], ends with [SEP]');
    assert(markerPos.length === 3 && markerPos.every(at => inputIds[at] === 102), 'one [MASK] marker per option');
    const crowded = buildChoiceInput({ encode, special, config: { max_len: 60, head_max_len: 40 }, question: 'q'.repeat(50), options: Array(10).fill('x'.repeat(30)), state: 's'.repeat(100) });
    assert(crowded.inputIds.length <= 60 && crowded.markerPos.length === 10, `budgets hold: ${crowded.inputIds.length}`);
    assert(temperatureFor({ temperature_by_options: { 'choice:11+': 0.1, 'choice:6-10': 1.2 } }, 17) === 0.5, 'clamped to [0.5, 5]');
    assert(temperatureFor({ temperature_by_options: { 'choice:6-10': 1.2 } }, 8) === 1.2);
    const p = softmax([2, 1, 0], 1);
    assert(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9 && p[0] > p[1] && p[1] > p[2], 'softmax');
});

//Needs the tokenizer file (tools/baixar_modelo_laya.py): the expected ids come from the Python `tokenizers` library
test('voice model: the JS byte-level BPE gives the same ids as the reference tokenizer (skipped when models/laya-en-int4 is not installed)', async () => {
    const response = await fetch('../models/laya-en-int4/tokenizer.json').catch(() => null);
    if (!response?.ok) return;
    const tokenizer = new ByteLevelBpe(await response.json());
    const cases = await (await fetch('fixtures/laya_tokenizer_cases.json')).json();
    const wrong = cases.filter(({ text, ids }) => JSON.stringify(tokenizer.encode(text)) !== JSON.stringify(ids)).map(c => JSON.stringify(c.text));
    assert(!wrong.length, `${wrong.length}/${cases.length} differ: ${wrong.slice(0, 3).join(' ; ')}`);
    assert(tokenizer.encode('[MASK]').length > 1 && !tokenizer.encode('[MASK]').includes(tokenizer.tokenId('[MASK]')), 'speaking "[MASK]" must not inject a control token');
});

//The real model, in a worker, in the browser: loads 262 MB (cached afterwards) and takes seconds on a CPU. Skipped without the weights.
test('voice model: Laya runs in the browser and picks a sensible option (skipped when models/laya-en-int4 is not installed)', async () => {
    const installed = await fetch('../models/laya-en-int4/model_int4.onnx', { method: 'HEAD' }).then(r => r.ok).catch(() => false);
    if (!installed) return;
    const backend = new LayaBackend({ modelBase: new URL('../models/laya-en-int4/', location.href).pathname });
    try {
        await backend.load();
        const { scores, ms } = await backend.choose({ question: 'Which of these is a fruit?', options: [{ id: 'car', text: 'a car' }, { id: 'apple', text: 'an apple' }, { id: 'house', text: 'a house' }], state: 'I am hungry and want to eat something sweet' });
        assert(Math.abs(scores.reduce((sum, score) => sum + score.p, 0) - 1) < 1e-6 && ms > 0, JSON.stringify(scores));
        assert(scores.length === 3 && scores.every(score => Number.isFinite(score.p)), JSON.stringify(scores));
    } finally { backend.dispose(); }
});

test('voice: the rules interpreter picks the command and cuts the phrases out of the sentence', () => {
    const rules = new RulesInterpreter();
    const table = [
        ['adiciona uma tabela', 'add', { what: 'uma tabela' }],
        ['Adiciona notas à direita da tabela', 'add', { what: 'notas', side: 'right', near: 'tabela' }],
        ['abre um grafo ao lado das notas', 'add', { what: 'um grafo', side: 'right', near: 'notas' }],
        ['cria uma tabela embaixo das notas', 'add', { what: 'uma tabela', side: 'bottom', near: 'notas' }],
        ['adiciona o chat à esquerda', 'add', { what: 'o chat', side: 'left' }],
        ['remove as notas', 'remove', { what: 'as notas' }],
        ['Renomeia a tabela para Clientes Ativos.', 'rename', { what: 'a tabela', name: 'Clientes Ativos' }],
        ['duplica esta janela', 'duplicate', { what: 'esta janela' }],
        ['conecta a busca na tabela', 'connect', { from: 'a busca', to: 'tabela' }],
        ['desconecta a busca da tabela', 'disconnect', { from: 'a busca', to: 'tabela' }],
        ['move a tabela para a esquerda', 'move', { what: 'a tabela', side: 'left' }],
        ['põe as notas embaixo', 'move', { what: 'as notas', side: 'bottom' }],
        ['foca nas notas', 'focus', { what: 'notas' }],
        ['vai para a tabela', 'focus', { what: 'a tabela' }],
        ['anota: comprar passagens', 'note', { text: 'comprar passagens' }],
        ['Escreve no chat: já volto!', 'chat', { text: 'já volto' }],
        ['desfaz', 'undo', {}], ['refaz', 'redo', {}], ['quais comandos?', 'help', {}],
        ['o que tem na tela?', 'describe', {}], ['para de transcrever', 'stop-transcribing', {}],
        ['mostra como grafo', 'run-action', { action: 'mostrar como grafo' }],
    ];
    for (const [sentence, command, args] of table) {
        const call = rules.interpret(sentence);
        assert(call?.command === command, `"${sentence}" -> ${call?.command}, expected ${command}`);
        for (const [key, value] of Object.entries(args)) assert(call.args[key] === value, `"${sentence}": ${key} = "${call.args[key]}", expected "${value}"`);
    }
    assert(rules.interpret('o relatório ficou muito bom') === null && rules.interpret('') === null, 'conversation is not a command');
    assert(rules.interpret('mostrar como grafo', { actionTitles: ['Mostrar como grafo'] }).command === 'run-action', 'an action title on screen is a command');
});

const sweepRules = async file => {
    const data = await (await fetch(`fixtures/${file}`)).json();
    const rules = new RulesInterpreter();
    const result = { total: 0, understood: 0, swaps: [], conversation: [] };
    for (const [command, sentences] of Object.entries(data)) for (const sentence of sentences) {
        result.total++;
        const got = rules.interpret(sentence)?.command ?? 'none';
        if (got === command) result.understood++;
        else if (command === 'none') result.conversation.push(sentence);
        else if (got !== 'none') result.swaps.push(`${sentence} -> ${got}`);
    }
    return result;
};

test('voice: the grammar understands the development paraphrases and never swaps one command for another', async () => {
    const result = await sweepRules('voice_commands_pt.json');
    assert(result.swaps.length === 0, result.swaps.join('; '));
    assert(result.conversation.length === 0, `conversation taken as commands: ${result.conversation.join('; ')}`);
    assert(result.understood / result.total >= 0.95, `understood ${result.understood}/${result.total}`);
});

//Sentences the grammar was NOT written against: the honest measure (docs/spike-laya.md). The floor is not the goal, raise it as it grows.
test('voice: the grammar generalizes to held-out paraphrases; chatter that looks like a command is harmless after the wake word', async () => {
    const result = await sweepRules('voice_commands_pt_heldout.json');
    assert(result.swaps.length === 0, result.swaps.join('; '));
    assert(result.understood / result.total >= 0.9, `understood ${result.understood}/${result.total}`);

    //The grammar does take some chatter for a command ("põe a mesa", "fecha a porta"); what protects the workspace is that the command
    //then finds nothing it knows how to act on, so it changes nothing (and a destructive one has nothing to ask about)
    const workspace = await voiceWorkspace();
    workspace.addInstance('ultima-table'); workspace.addInstance('ultima-notes');
    const before = JSON.stringify(workspace.doc.get(''));
    const service = new VoiceCommandService({ workspace, maxPerMinute: 1000 });
    const chatter = (await (await fetch('fixtures/voice_commands_pt_heldout.json')).json()).none;
    for (const sentence of chatter) {
        const event = await service.handle(`Ágora, ${sentence}`);
        assert(event.type !== 'confirm', `"${sentence}" asked to confirm: ${event.message}`);
    }
    assert(JSON.stringify(workspace.doc.get('')) === before, 'chatter after the wake word changed the workspace');
});

test('voice: names of components and windows resolve without accents or articles, and ambiguity is reported', async () => {
    const workspace = await voiceWorkspace();
    assert(resolveType(workspace.registry, 'uma tabela')[0].name === 'ultima-table');
    assert(resolveType(workspace.registry, 'as notas')[0].name === 'ultima-notes');
    assert(resolveType(workspace.registry, 'transcrição')[0].name === 'ultima-transcript');
    assert(resolveType(workspace.registry, 'banana').length === 0);
    const notes = workspace.addInstance('ultima-notes'), table = workspace.addInstance('ultima-table', { label: 'Notícias' }), other = workspace.addInstance('ultima-notes', { label: 'Ata' });
    const description = workspace.describe();
    assert(resolveInstance(description, workspace.registry, 'a tabela de noticias').id === table);
    assert(resolveInstance(description, workspace.registry, 'ata').id === other);
    assert(resolveInstance(description, workspace.registry, 'as notas').ambiguous?.length === 2, 'two notes windows: ask which');
    assert(resolveInstance(description, workspace.registry, 'a primeira janela').id === notes);
    assert(resolveInstance(description, workspace.registry, 'a última janela').id === other);
    assert(resolveInstance(description, workspace.registry, 'o grafo').missing === true);
    workspace.setFocus(table);
    assert(resolveInstance(workspace.describe(), workspace.registry, 'esta janela').id === table, '"esta" means the focused window');
});

test('voice: workspace.describe is small, holds no content, and focus is view state outside the document', async () => {
    const workspace = await voiceWorkspace();
    const id = workspace.addInstance('ultima-notes');
    workspace.sharedText(id).setText('segredo '.repeat(500));
    workspace.setFocus(id);
    const description = workspace.describe();
    assert(description.focus === id && description.instances[0].type === 'ultima-notes');
    assert(JSON.stringify(description).length < 2000 && !JSON.stringify(description).includes('segredo'), 'describe carries ids and labels, never content');
    assert(workspace.doc.get('focus') === undefined && !JSON.stringify(workspace.doc.get('')).includes('"focus"'), 'focus is not in the shared document');
    workspace.removeInstance(id);
    assert(workspace.focusedId === null, 'a removed window is no longer focused');
});

test('voice: duplicateInstance copies config, label and notes next to the original, as one undo step', async () => {
    const workspace = await voiceWorkspace();
    const id = workspace.addInstance('ultima-notes', { label: 'Ata' });
    workspace.sharedText(id).setText('pauta');
    const steps = workspace.layout.panelIds().length;
    const copy = workspace.duplicateInstance(id, { createdVia: 'voice' });
    assert(workspace.instance(copy).label === 'Ata (cópia)' && workspace.instance(copy).createdVia === 'voice');
    assert(workspace.sharedText(copy).getText() === 'pauta' && workspace.layout.findPanelOf(copy) === workspace.layout.findPanelOf(id));
    workspace.undo();
    assert(workspace.instance(copy) === null && workspace.instance(id), 'one undo removes only the copy');
    assert(workspace.layout.panelIds().length === steps);
});

test('voice: commands go through the Workspace: one undo step each, createdVia voice, roles respected', async () => {
    const workspace = await voiceWorkspace();
    const commands = createCommandRegistry();
    const added = await commands.execute(workspace, { command: 'add', args: { what: 'uma tabela' } });
    assert(added.ok && workspace.instance(added.id).createdVia === 'voice' && workspace.focusedId === added.id, added.message);
    const beside = await commands.execute(workspace, { command: 'add', args: { what: 'notas', near: 'a tabela', side: 'right' } });
    assert(beside.ok && workspace.layout.tree().kind === 'split', 'next to the table: a split');
    assert((await commands.execute(workspace, { command: 'rename', args: { what: 'a tabela', name: 'Clientes' } })).ok && workspace.instance(added.id).label === 'Clientes');
    assert((await commands.execute(workspace, { command: 'undo', args: {} })).ok && workspace.instance(added.id).label === 'Tabela', 'undo reverts the rename only');
    assert((await commands.execute(workspace, { command: 'note', args: { text: 'comprar passagens' } })).ok && workspace.sharedText(beside.id).getText() === 'comprar passagens\n');

    const missing = await commands.execute(workspace, { command: 'remove', args: { what: 'o grafo' } });
    assert(!missing.ok && missing.reason === 'failed' && /Não achei/.test(missing.message), 'a window that is not there is said, not thrown');
    assert((await commands.execute(workspace, { command: 'nope', args: {} })).reason === 'unknown');
    assert((await commands.execute(workspace, { command: 'add', args: {} })).reason === 'missing');

    const viewer = await voiceWorkspace({ role: 'viewer' });
    const refused = await commands.execute(viewer, { command: 'add', args: { what: 'tabela' } });
    assert(!refused.ok && refused.reason === 'forbidden' && viewer.instances().length === 0, 'a viewer cannot compose by voice either');
    assert((await commands.execute(viewer, { command: 'describe', args: {} })).ok, 'but may ask what is on screen');
});

test('voice: remove and disconnect ask first and run only when confirmed', async () => {
    const workspace = await voiceWorkspace();
    const commands = createCommandRegistry();
    workspace.addInstance('ultima-notes');
    const asked = await commands.execute(workspace, { command: 'remove', args: { what: 'as notas' } });
    assert(asked.needsConfirmation && /Remover/.test(asked.question) && workspace.instances().length === 1, 'nothing is removed before the yes');
    const done = await commands.execute(workspace, { command: 'remove', args: { what: 'as notas' } }, { confirmed: true });
    assert(done.ok && workspace.instances().length === 0);
});

test('voice: the service ignores conversation, needs the wake word, and confirms destructive commands with "sim"', async () => {
    const workspace = await voiceWorkspace();
    const service = new VoiceCommandService({ workspace });
    const events = [];
    service.onEvent(event => events.push(event));
    assert((await service.handle('agora eu vou falar do relatório')).type === 'unknown', 'a sentence that starts with "agora" is only tried, and says it did not understand');
    assert((await service.handle('vamos adicionar uma tabela')).type === 'ignored' && workspace.instances().length === 0, 'no wake word: not for us');
    assert((await service.handle('Ágora, adiciona uma tabela.')).type === 'done' && workspace.instances().length === 1);
    assert((await service.handle('agora remove a tabela')).type === 'confirm' && service.pending && workspace.instances().length === 1);
    assert((await service.handle('talvez mais tarde')).type === 'ignored' && service.pending, 'chatter does not answer the question');
    assert((await service.handle('sim')).type === 'done' && workspace.instances().length === 0);
    await service.handle('agora adiciona notas');
    await service.handle('agora remove as notas');
    assert((await service.handle('não')).message === 'Cancelado.' && workspace.instances().length === 1 && !service.pending);
    assert((await service.handle('adiciona uma tabela', { source: 'typed' })).type === 'done', 'typed commands need no wake word');
    assert((await service.handle('Ágora, o que tem na tela?', { source: 'typed' })).type === 'done', 'but a typed one may start with it');
    assert(events.some(event => event.type === 'heard'), 'the person sees what was heard');
});

test('voice: a pending question expires, a low-confidence call is asked back, and a burst of commands is rate limited', async () => {
    const workspace = await voiceWorkspace();
    let clock = 1000;
    const guess = { interpret: () => ({ command: 'add', args: { what: 'tabela' }, confidence: 0.3 }) };
    const service = new VoiceCommandService({ workspace, interpreter: guess, now: () => clock, pendingMs: 5000, maxPerMinute: 3 });
    assert((await service.handle('agora qualquer coisa')).type === 'confirm' && workspace.instances().length === 0, 'unsure: asks, does not act');
    clock += 6000;
    assert((await service.handle('sim')).type === 'ignored' && workspace.instances().length === 0, 'an old question is forgotten');
    await service.handle('agora qualquer coisa');
    assert((await service.handle('sim')).type === 'done' && workspace.instances().length === 1);

    const fast = new VoiceCommandService({ workspace, now: () => clock, maxPerMinute: 3 });
    const types = [];
    for (let i = 0; i < 5; i++) types.push((await fast.handle('agora quais comandos')).type);
    assert(types.filter(type => type === 'done').length === 3 && types.includes('limited'), types.join());
    clock += 61000;
    assert((await fast.handle('agora quais comandos')).type === 'done', 'the limit is per minute');
});

test('voice: enable() listens only to the person\'s own speech and disable() stops; what the call hears is transcribed', async () => {
    const workspace = await voiceWorkspace();
    const sent = [];
    const client = { canWrite: true, send: (text) => sent.push(text) };
    let onSegment = null;
    const room = { on: () => () => {}, joined: true, localAudioTrack: {}, setTranscribing() {} };
    const transcriber = new Transcriber({ engine: { supported: true, load: async () => {}, start: (track, options) => { onSegment = options.onSegment; return { stop() {} }; } }, client, room, storage: null });
    workspace.doc.transcriber = transcriber;
    const service = new VoiceCommandService({ workspace });
    await transcriber.enable();
    service.enable();
    onSegment({ text: 'Ágora, adiciona uma tabela', startedAt: 1, durationMs: 1000 });
    await wait(20);
    assert(workspace.instances().length === 1 && sent.length === 1, 'by default the sentence is also transcribed');
    onSegment({ text: 'Ágora, adiciona notas', startedAt: 2, durationMs: 1000 });
    await wait(20);
    assert(workspace.instances().length === 2 && sent.length === 2, 'a command said aloud in the call is transcribed like anything else');
    service.disable();
    onSegment({ text: 'Ágora, adiciona um grafo', startedAt: 3, durationMs: 1000 });
    await wait(20);
    assert(workspace.instances().length === 2, 'off means off');
    transcriber.destroy();
});

test('audio levels: each person gets a level from the audio on this device, muted people get none, and it ends with the call', async () => {
    assert(levelOf(new Float32Array(64)) === 0 && levelOf(new Float32Array(64).fill(0.5)) === 1 && levelOf(new Float32Array(64).fill(0.08)) > 0.4);
    const loud = new AudioContext(), track = loud.createMediaStreamDestination().stream.getAudioTracks()[0];
    let closed = false;
    class FakeContext {
        createAnalyser() { return { getFloatTimeDomainData: samples => samples.fill(0.1) }; }
        createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
        async close() { closed = true; }
    }
    const room = { joined: true, localAudioTrack: track, participants: [{ self: true, mic: true, user: { id: 'me' } }, { self: false, mic: false, user: { id: 'bia' } }] };
    const levels = new AudioLevels(room, FakeContext);
    const seen = [];
    const stop = levels.watch(map => seen.push(map));
    levels.tick();
    assert(seen.at(-1).get('me') > 0 && seen.at(-1).get('bia') === 0, 'heard and muted');
    const circle = document.createElement('span');
    paintVoice(circle, seen.at(-1).get('me'));
    assert(circle.classList.contains('voiced') && Number(circle.style.getPropertyValue('--voice')) > 0);
    room.joined = false;
    levels.tick();
    assert(seen.at(-1).size === 0 && closed, 'out of the call: circles are cleared and the audio context closed');
    stop();
    await loud.close();
});

test('self view: my camera and my bars show only what is on, and the bars follow the frequency', () => {
    const tone = hz => Float32Array.from({ length: 512 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / 48000));
    const loudest = bars => bars.indexOf(Math.max(...bars));
    assert(loudest(spectrumBars(tone(200), 48000)) < loudest(spectrumBars(tone(3000), 48000)));
    assert(spectrumBars(new Float32Array(512), 48000).every(v => v === 0));

    const stream = new MediaStream();
    const me = { self: true, mic: false, cam: false, stream: null };
    const view = createSelfView({ joined: true, participants: [me] });
    view.paint();
    assert(view.element.hidden, 'nothing on, nothing shown');
    Object.assign(me, { mic: true, cam: true, stream });
    view.paint();
    const video = view.element.querySelector('video');
    assert(!view.element.hidden && !video.hidden && video.muted && video.srcObject === stream, 'my camera, never my sound back');
    view.sound([1, 0, 0, 0, 0]);
    assert(view.element.querySelector('i').style.getPropertyValue('--level') === '1.00');
    view.dispose();
    assert(video.srcObject === null);
});

test('only mine: a person opens as a private window with what they said in this call, can be shared, and is remembered', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    const doc = await new MemoryStateStore().open(`mine-${crypto.randomUUID()}`);
    const people = [{ clientId: 7, self: false, mic: false, cam: false, user: { id: 'bia', name: 'Bia' }, stream: null }];
    doc.conference = { joined: false, participants: people, on: () => () => {} };
    doc.transcript = new TranscriptClient({ me: { id: 'me', name: 'Eu' }, session: () => 'now' });
    const said = (id, author, body, sessionId) => doc.transcript.receive({ type: 'segment', segment: { id, seq: Number(id), author: { id: author, name: author }, body, sessionId, createdAt: new Date().toISOString() } });
    said('1', 'bia', 'numa chamada antiga', 'before'); said('2', 'bia', 'bom dia', 'now'); said('3', 'caio', 'outra pessoa', 'now');
    const workspace = new Workspace({ doc, registry, user: { id: 'me', name: 'Eu' }, id: 'w1' });
    const view = document.createElement('agora-workspace');
    view.style.cssText = 'display:block;width:800px;height:500px;position:relative';
    const park = document.createElement('div');
    document.body.append(view, park);
    await view.whenLoaded();
    view.workspace = workspace;
    const storage = memoryStorage();
    const make = () => new PrivateWindows({ view, park, workspace, registry, storage });
    let mine = make();
    const id = await mine.open('ultima-call-person', { userId: 'bia', name: 'Bia', history: true }, 'Bia');
    await mine.open('ultima-call-person', { userId: 'bia', name: 'Bia', history: true }, 'Bia');
    assert(mine.ids.length === 1 && view.isPersonalShown(id) && workspace.instances().length === 0, 'one window, not in the shared document');
    const box = () => view.rootNode.querySelector(`[data-private="${id}"]`);
    const component = () => box().querySelector('ultima-call-person');
    await component().whenLoaded();
    assert(/Só você vê/.test(box().textContent));
    const text = () => component().rootNode.querySelector('#said').textContent;
    assert(text().includes('bom dia') && !text().includes('antiga') && !text().includes('outra pessoa'), `only this person, only this call: ${text()}`);

    mine.destroy();                                                      // leaving the workspace
    assert(!view.isPersonalShown(id));
    mine = make();
    await mine.restore();
    assert(view.isPersonalShown(id), 'back on the next visit');

    const instance = mine.share(id);
    assert(workspace.instance(instance)?.config.userId === 'bia' && !view.isPersonalShown(id) && mine.ids.length === 0, 'now everybody sees it');
    await mine.privatize(instance);
    assert(workspace.instances().length === 0 && view.isPersonalShown(id), 'and back to only mine');
    mine.close(id);
    assert(JSON.parse(storage.getItem('agora.mine.w1.me')).length === 0, 'closed by the person: forgotten');
    mine.destroy(); view.release(); view.remove(); park.remove();
});

test('call tiles: clicking someone\'s picture asks for that person', () => {
    const person = { self: false, mic: true, cam: false, user: { id: 'bia', name: 'Bia' }, stream: null };
    const tile = createTile(person);
    paintTile(tile, person);
    const box = document.createElement('div');
    box.append(tile.element);
    let asked = null;
    box.addEventListener('open-person', event => { asked = event.detail; });
    assert(tile.open.getAttribute('aria-label') === 'Abrir Bia em uma janela');
    tile.open.click();
    assert(asked.userId === 'bia' && asked.name === 'Bia');
});

test('person window: the connection clicked wins, and after a reconnection the person is found again, not myself', async () => {
    const registry = new ComponentRegistry();
    await registerCoreComponents(registry);
    await registry.load('ultima-call-person');
    const me = { clientId: 1, self: true, mic: false, cam: false, user: { id: 'u', name: 'Eu' }, stream: null };
    const other = { clientId: 2, self: false, mic: false, cam: false, user: { id: 'u', name: 'Meu celular' }, stream: null };
    const room = { joined: false, participants: [me, other], on: () => () => {} };
    for (const clientId of ['2', '99']) {
        const element = document.createElement('ultima-call-person');
        element.attach({ instanceId: 'p', manifest: registry.getManifest('ultima-call-person'), config: { userId: 'u', clientId }, services: { conference: room } });
        document.body.append(element);
        await element.whenLoaded();
        assert(element.rootNode.querySelector('.name').textContent === 'Meu celular', `client ${clientId}`);
        element.dispose(); element.remove();
    }
});

// --- runner ---

const originalConsoleLog = console.log;
console.log = () => {};
const originalConsoleError = console.error;
console.error = () => {};                                //failure paths log on purpose

const lines = [];
let failed = 0;
for (const { name, fn } of tests) {
    try {
        await fn();
        lines.push(`PASS ${name}`);
    } catch (error) {
        failed++;
        lines.push(`FAIL ${name}\n     ${error.message}`);
    }
}
console.log = originalConsoleLog;
console.error = originalConsoleError;

const summary = `${tests.length - failed}/${tests.length} passed`;
document.getElementById('results').textContent = lines.join('\n');
document.getElementById('summary').textContent = summary;
const failures = lines.filter(l => l.startsWith('FAIL ')).map(l => l.slice(5).replace(/\n\s+/, ' — '));
document.title = (failed ? 'FAIL ' : 'PASS ') + summary + (failed ? ` | ${failures.join(' || ')}` : '');
