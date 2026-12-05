# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

Ultima Agora is a collaborative, composable workspace environment built on UltimaJS: users compose
persistent workspaces out of components with typed ports, and work in them together. The full
specification (Portuguese) is in `docs/especificacao/` — read `00-indice.md` first. Requirement IDs
(`R-…`) and decisions (`D-…`, see `12-decisoes-em-aberto.md`) are cited in code comments and commits.

Like UltimaJS: vanilla JavaScript, native ES modules, **no build step, no npm dependencies**.

**Code, comments and identifiers are in English. Documentation (`docs/`) is in Portuguese.**

## Commands

- Serve the repo root with any static server (`python3 -m http.server`) and open `/tests/`. `docker compose up -d --build` runs app + `agora-sync` (see README); camera/microphone need `localhost` or HTTPS.
- Three suites: `tests/run.sh` (browser, headless Chrome; also runs the coupling check and the precache check), `tests/run_acceptance.sh` (several clients against the real sync server — the MVP acceptance criteria, mapped in `docs/aceite-mvp.md`) and `cd server/agora-sync && npm test` (server, including the chat).
- `tests/run.sh` runs the suite in headless Chrome and exits non-zero on failure (this is what CI runs).
- Add a test with every bug fix. User-visible changes go in `CHANGELOG.md`.

## Layout

- `vendor/ultima-componentes/` — traceable copy of `../ultima-componentes` (components that depend only on UltimaJS). **Do not edit here**: change the origin and run `tools/copiar_componentes.py` (`--check` runs in `tests/run.sh`). The Agora wraps them in `components/` adapters (manifest, ports, document config).
- `vendor/ultima/` — copy of the UltimaJS core. **Do not edit here**: change `../ultima` and re-copy (see `vendor/ultima/README.md`).
- `core/components/` — `mix.js` (re-export of UltimaJS `mix()`, D-02) and `agora_component.js`.
- `core/registry/` — manifest validation and `ComponentRegistry`.
- `collaboration/document/` — `MemoryStateStore` and `YjsWorkspaceDoc`: the same document API (R-STORE-*). Only `collaboration/` imports `vendor/yjs`.
- `collaboration/providers/` — IndexedDB, `SyncProvider`, `YjsStateStore`; `collaboration/presence/` — presence.
- `server/agora-sync/` — the realtime server (Node, its own `package.json`: the *browser app* stays npm-free). `npm test` there; see its README. `tools/vendor-yjs/` rebuilds `vendor/yjs`.
- `core/workspace/` — `layout.js` (docking tree in the document) and `workspace.js` (the only way to mutate the composition).
- `adapters/dev/` — `DevHost`, the development host (local, or synced with `?sync=`).
- `components/` — generic catalog (`ultima-text`, `ultima-notes`, markdown renderer). `ui/` — shell, palette, workspace view, inspector.
- Run the app: serve the root and open `/app.html` (hash route `#/workspace/<id>`); `/` is the landing page (`index.html`, `hospedar.html`, `comandos.html`, `site/` — static, GitHub Pages, D-38). Anything the browser imports must be published (`.github/workflows/pages.yml`) and in the offline precache (`tools/gerar_precache.py`): `tools/verificar_publicacao.py` (in `tests/run.sh`) fails otherwise.
- `ui/invite/` — the "Convidar" dialog (QR code + link); only it imports `vendor/qr` (uqr). `voice/` + `core/commands/` — voice/typed commands on the workspace (spec: `docs/spike-laya.md` for why rules, not a model).
- `tests/` — zero-dependency browser tests, same runner shape as UltimaJS.
- `conference/` — `ConferenceProvider`/`ConferenceRoom` contract and `mesh/` (`MeshProvider`: browser-native WebRTC in a full mesh, signalling relayed by `agora-sync`, D-36). Only providers touch `RTCPeerConnection`.
- `transcription/` — `Transcriber` (the person's switch) and `whisper/` (`WhisperProvider`, worker, audio worklet, `speech.js`): Whisper runs IN the browser (D-37); `vendor/whisper/` is the runtime, `models/` the weights (outside git: `tools/baixar_modelo_whisper.py`). Only `transcription/whisper/` imports `vendor/whisper`.
- `voice/interpreters/model/` — the decision model that picks the command, IN the browser: `ModelInterpreter` talks only to the `ChoiceBackend` contract (`choice_backend.js`), so the model is swappable; `laya/` is the first backend (worker + ONNX Runtime Web, own BPE tokenizer). Only `laya/` imports `vendor/ort` (enforced by `tools/verificar_acoplamento.py`); weights in `models/laya-en-int4/` (outside git: `tools/baixar_modelo_laya.py`). Measure with `tools/spike-laya/browser.sh`. The same contract has a SERVER backend (`remote/`, calls `agora-sync` `/decide`), `FallbackBackend` (server → browser), `ChainInterpreter` (rules first, the model only suggests) and `select.js` (`?model=off|remote|local|auto`, default `off`). `server/agora-model/` — the Python model service (Laya ONNX, CPU/GPU, or `openai_compat` → another place: inteligencia-aberta, vLLM, external API); the sentence is never stored or logged there nor in `agora-sync` (D-44).

Planned (see spec 55): `core/events`.

## Rules that matter

- **Domain stays out of the core**: no `Entity`, `Claim`, `Evidence`… outside the application's own pack.
- **Yjs, LiveKit, Django, PostgreSQL appear only behind adapters/providers.** Components never import them.
- **The workspace document holds references, not copies, of domain data** (R-DOC-3).
- Third-party libraries are copied into `vendor/` as prebuilt ESM with version and hash (D-06); the runtime stays build-free.
- Keep `component.html` / `component.js` / `component.css` separate, as in UltimaJS.
