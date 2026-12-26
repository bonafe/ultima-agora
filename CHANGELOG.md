# Changelog

Follows [Semantic Versioning](https://semver.org/). Below 1.0.0, minor versions may change behavior.

## Unreleased (servidor fora de alcance)

### Added
- **Exportar e Importar** workspace: o workspace vira um arquivo `.agora.json` (JSON legível, formato versionado em `docs/formato-workspace.md`) que fica com a pessoa e abre em outro navegador ou outra instalação como um novo workspace. O arquivo diz o que não inclui (chat, transcrição, gravações, dados de domínio).
- **A chamada continua se o servidor de sincronização cair**: quem já estava conectado diretamente segue na chamada (com o último estado conhecido de microfone e câmera) e só sai se a conexão direta também cair.
- **De volta à chamada depois de recarregar**: se a página recarregar durante uma chamada (ou o navegador do celular descartar a aba em segundo plano), o app volta sozinho para a chamada, com microfone e câmera como estavam, e avisa, com um botão para sair. Só na mesma aba e até 10 minutos depois; sair da chamada ou abrir outro workspace esquece.
- Com mais abas do que cabem no painel: um contador **+N** mostra quantas estão fora de vista, as bordas esmaecem do lado onde há mais, a **roda do mouse** rola a barra para o lado, e o menu **⋯** lista **todas as abas** do painel no topo.

### Fixed
- Uma aba nova no fim da barra (por exemplo, a chamada acoplada a um painel cheio) ficava fora de vista e parecia não existir; agora a barra rola até ela, e não volta ao começo a cada mudança no workspace.
- Quando o servidor não responde mas há rede (servidor fora do ar, ou certificado próprio que mudou), o app avisa que está mostrando a **cópia guardada** e oferece **"Abrir direto do servidor"**, onde o navegador mostra o próprio erro ou o aviso para aceitar o certificado. Antes a cópia guardada escondia esse aviso.
- A transcrição dizia que o modelo **"não está instalado"** quando, na verdade, não conseguia falar com o servidor; agora diz isso.

## Unreleased (site: honestidade e leitura)

### Added
- Na landing, uma **imagem do espaço de trabalho** (texto, tabela, grafo e chat com duas pessoas).

### Changed
- No celular, o cabeçalho passou a ter **todos os links** (antes só restava "Entrar na Ágora").
- As colunas do fundo ficaram mais baixas e o subtítulo ganhou sombra, para a abertura ficar legível.

### Fixed
- O passo "Convide" prometia vídeo, voz e chat para quem recebesse o link também no site publicado; agora diz que é preciso **hospedar a Ágora**.

## Unreleased (componentes compartilhados)

### Changed
- Tabela, grafo, Markdown e barras de frequência passaram para o repositório `ultima-componentes` (MIT); a Ágora usa uma cópia rastreável em `vendor/ultima-componentes/`.
- A tabela ordena pelo idioma da página.
- Também saíram: janela flutuante e separada, barra de janelas do celular, arrastar e soltar, chat, transcrição, vídeo de pessoa, volume de quem fala e a própria câmera.

## Unreleased (janelas só minhas e pessoa como componente)

### Added
- **Clique no vídeo de alguém** na chamada para abrir a pessoa em uma janela: vídeo maior (ou o avatar) e o que ela disse nesta chamada.
- **Janelas "só você vê"**: não entram no workspace compartilhado, são lembradas neste aparelho e podem virar compartilhadas ("Mostrar para todos"). Pessoa, Escuta e Transcrição podem também sair do compartilhado ("Deixar só para mim", no menu da aba).

## Unreleased (sua câmera e seu microfone, só para você)

### Added
- Em chamada, **só você** vê o que está enviando, bem pequeno: no desktop, a câmera dentro do seu círculo no topo, com barras que acompanham o microfone; no celular, na mini-barra da chamada. As barras vêm do analisador de espectro criado no projeto `musica`.

## Unreleased (quem está falando)

### Added
- Na chamada, o círculo de quem fala ganha um **anel que acompanha o volume**: no topo (desktop) e no avatar de quem está sem câmera. O volume é medido no seu aparelho (`conference/audio_levels.js`); nada a mais é enviado. Com "reduzir movimento", o anel só acende.

## Unreleased (chamada: áudio e texto juntos)

### Changed
- **Se as pessoas te ouvem e a transcrição está ligada, o texto vai junto.** Saíram as opções "Enviar à chamada" (Escuta) e "só comandos" (barra de voz). Comandos falados na chamada também entram na transcrição. Com o microfone da chamada desligado, ou fora dela, o texto continua só no aparelho.
- Na Escuta, cada trecho tem um cabeçalho colorido: laranja para o que foi enviado, cinza para o que ficou no aparelho.

## Unreleased (portas do docker compose)

### Changed
- **`docker compose`: nada sem criptografia fica aberto para a rede** (R-SEG-8). A porta 8080 (HTTP) responde só na própria máquina (`127.0.0.1`) e a 8787 (`agora-sync`) deixou de ser publicada. De outras máquinas, use `https://<endereço>:8443`; quem usava `http://<endereço>:8080` ou a 8787 precisa trocar. Aplica-se com `docker compose up -d`.

## Unreleased (segurança pós-quântica: proposta)

### Added
- **Capítulo 16 da especificação** (`16-seguranca-pos-quantica.md`) e decisão D-45 (em aberto): o que já é pós-quântico hoje, o que não é, e o modo obrigatório proposto. Só documentação.

## Unreleased (escuta ao vivo)

### Added
- **Componente `ultima-whisper` ("Escuta")**: mostra ao vivo o que o Whisper ouve do **seu** microfone (desligado, carregando, esperando o microfone, escutando, **ouvindo você falar**, transcrevendo) e cada trecho entendido com a **marca do destino**: "→ Enviado à chamada" ou "Só aqui (não enviado)". Tem o interruptor da transcrição e "Enviar à chamada" (desmarcado = só local). O que foi ouvido some ao desligar. O Whisper não faz *streaming*: o texto aparece quando a pessoa faz a pausa; enquanto fala, o componente mostra que está ouvindo.
- A escuta **não exige chamada**: fora dela o app abre o microfone e o texto fica só no aparelho; em chamada segue o microfone dela e o texto é enviado. Sair da chamada, trocar de workspace ou fechar a janela que a ligou desliga a escuta (R-TRANS-1 atualizado). A barra de comandos de voz também passa a funcionar fora de chamada.
- **Desligar o microfone da chamada não desliga a escuta**: ninguém ouve a pessoa, o Whisper continua com um microfone próprio e o texto fica só no aparelho, até ela religar o microfone da chamada.
- `Transcriber.entries` (últimos 50 trechos com `destinations`) e o estado `speaking`; o `Segmenter` avisa quando a voz começa e termina (`onSpeech`). Fase 2: marcar também o trecho que virou comando de voz (Laya) como mais um destino.

### Fixed
- O cabeçalho podia ficar parado em **"Conectando…"** com a conexão já feita: o shell lia o status, montava o chat, a chamada e a voz, e só então passava a escutar as mudanças (o mesmo valia para o título, o papel e quem está presente). Agora escuta antes de montar.

## Unreleased (documentação e site)

### Added
- **Guia de comandos** (`comandos.html`, no site): como ligar, o que dizer, a tabela de todos os comandos com exemplos, os cuidados embutidos (papel, confirmação, desfazer, freio), o que acontece com a voz e as opções `?model=`, com a ressalva honesta sobre o acerto. Tabelas acessíveis (legenda, cabeçalhos, região rolável com rótulo).
- **Capítulo 15 da especificação** (`15-comandos-por-voz.md`): da fala ao comando, governança, interpretadores, onde o modelo roda, privacidade (D-44) e os requisitos `R-CMD-1..8`; índice, glossário, roadmap e capítulo 6 apontam para ele. Novo **`docs/README.md`**, o mapa de toda a documentação por objetivo.
- Site: capítulo "A voz" na landing; painéis flutuantes, outra janela do navegador e celular passam a "já existe"; convite por QR code; guia de hospedagem com QR code, voz e o modelo de IA opcional (CPU, GPU, outro serviço).
- `tools/verificar_publicacao.py` (em `tests/run.sh`, com teste próprio): falha se o app importa uma pasta que não é publicada nem entra no cache offline, ou se o workflow do Pages deixa de copiar uma pasta ou página.

### Changed
- **README reescrito**: o que é, como experimentar em 30 segundos, o que já funciona (e o que ainda não), arquitetura em um desenho, mapa do repositório, testes e documentação. Substitui o diário de marcos (que continua no `CHANGELOG`).

### Fixed
- **O app publicado no GitHub Pages não carregava**: o workflow não copiava `voice/` nem `recording/`, que o app importa (`yjs_store.js` importa `recording/`), e o precache offline não listava `recording/`. Corrigidos, e a nova verificação impede a reincidência.

## Unreleased (modelo de decisão no servidor)

### Added
- **Modelo de decisão fora do navegador (D-44)**, para aparelhos onde o do navegador é lento ou não roda: serviço Python **`server/agora-model`** (Laya ONNX em CPU ou GPU, ~0,7 s/frase em CPU contra 2–3 s no navegador; imagem Docker, `docker compose --profile model`, `docker-compose.gpu.yml`) e a rota `POST /v1/workspaces/:id/decide` no `agora-sync`, que autentica pelo token, limita por pessoa (30/min) e repassa **sem guardar nem registrar o texto**.
- **Apontável para outro lugar**: `AGORA_MODEL_URL` aceita qualquer serviço que fale o contrato `POST /choose`; o `agora-model` tem o backend `openai_compat` (gateway do inteligencia-aberta, vLLM ou API externa; chave só no servidor).
- No app: `?model=off|remote|local|auto` (padrão `off`). `RemoteChoiceBackend`, `FallbackBackend` (servidor → navegador; um que falha é pulado por um tempo), `ChainInterpreter` (as regras vão primeiro; o modelo só recebe o que elas não entenderam e só **sugere**; modelo fora do ar = "não entendi", nada quebra).

## Unreleased (modelo de decisão no navegador)

### Added
- **Modelo de decisão de comandos rodando no navegador, trocável**: `ModelInterpreter` (`voice/interpreters/model/`) escolhe o comando falando só com o contrato `ChoiceBackend` (`load`/`choose`/`dispose`); o primeiro backend é o **Laya** (ModernBERT int4 em ONNX) num worker com onnxruntime-web (`vendor/ort`, `tools/vendor-ort`), tokenizador BPE próprio em JS (idêntico ao `tokenizers` em 57 casos) e pesos no Cache Storage (`tools/baixar_modelo_laya.py` → `models/laya-en-int4/`, fora do git). Os argumentos ("a tabela", "para a esquerda") continuam vindo das regras: `RulesInterpreter.extract(comando, frase)`.
- `tools/verificar_acoplamento.py`: só `voice/interpreters/model/laya/` pode importar o ONNX Runtime — trocar o modelo não toca no interpretador, no serviço de voz nem nos comandos.
- `tools/spike-laya/browser.sh` mede carga, latência e acerto no navegador (F0b em `docs/spike-laya.md`): ~2–3 s por frase com threads (COOP/COEP) e ~7 s sem; acerto 23 % zero-shot — **ainda não ligado ao app**, as regras seguem como interpretador.

## Unreleased (convidar por QR code)

### Added
- **Convidar** (botão 📲 no cabeçalho, só quando há servidor de sincronização): abre um diálogo com o **QR code** do link que entra no workspace (e na chamada dele) e o link em texto, com "Copiar link". O link leva o `?sync=` e o id do workspace, nunca um `?template=` de uso único. O campo do link é editável e o QR acompanha: se o app foi aberto como `localhost` o diálogo avisa que aquele endereço só funciona neste computador e pede o IP ou nome da rede. O gerador de QR é o [uqr](https://github.com/unjs/uqr) 0.1.3 (MIT) copiado em `vendor/qr/` (D-06); a leitura do QR gerado foi conferida com um decodificador independente (OpenCV).

## Unreleased (comandos de voz)

### Added
- **Comandos por voz, F1** (plano em `~/.claude/plans`): a fala da própria pessoa pode virar comando no workspace. `VoiceCommandService` (`voice/`) escuta `Transcriber.onUtterance`, exige a palavra de ativação ("Ágora, …"; comandos digitados não exigem), interpreta com `RulesInterpreter` (gramática pt-BR, sem modelo; o contrato `interpret(text, ctx)` aceita depois um modelo de decisão como Laya/JEV) e executa pelo `CommandRegistry` (`core/commands/`). Os comandos usam só a API do `Workspace`: respeitam o papel (um `viewer` é recusado), cada um é um passo de desfazer e as janelas criadas levam `createdVia: 'voice'`. Remover e desconectar perguntam antes e só executam com "sim". Limite de 20 comandos por minuto; frase de baixa confiança é perguntada de volta, não executada.
- Comandos: adicionar (com lado e "ao lado de"), remover, renomear, duplicar, mover, focar, conectar, desconectar, desfazer, refazer, executar ação de uma janela ("mostra como grafo"), anotar, escrever no chat, parar de transcrever, "o que tem na tela?" e "quais comandos?".
- `Workspace`: `describe()` (resumo pequeno, sem conteúdo), `duplicateInstance`, `undo/redo/canUndo/canRedo`, foco da pessoa (`setFocus`, estado de visão fora do documento).
- `Transcriber.onUtterance(fn)` e `setSendToLog(false)` ("só comandos": a frase é usada localmente e não vai para a transcrição da chamada).
- A gramática do `RulesInterpreter` entende interjeições ("ops, desfaz", "pode fechar"), sinônimos e formas livres ("quero ver como grafo", "me traz as notas", "liga a tabela ao grafo", "desfaz a conexão da busca"). Medido em 111 frases que ela não tinha visto: 93,7 % entendidas, 0 comandos trocados (`docs/spike-laya.md`). "Desconectar" agora vale nos dois sentidos e, sem o destino, desfaz todas as conexões da janela.
- **Barra de comandos no shell** (botão 🎙 no cabeçalho, `ui/voice/agora-voice`): interruptor "Ouvir meus comandos" (liga a transcrição só para comandos, sem enviar a fala à transcrição da chamada; desliga junto), linha de comando digitada (mesmo caminho da voz: funciona sem microfone e por teclado), o que foi ouvido e o resultado, **Desfazer** na própria mensagem, **Sim/Não** nos comandos destrutivos, lista "Comandos" e resposta em voz alta opcional. Sem chamada/transcrição (ou sem `?sync=`) só a linha digitada fica ativa e a barra diz isso.
- Falta (próximas fases): comandos de chamada (silenciar, câmera), as decisões D-43+ nos docs e testar a voz de ponta a ponta com microfone real.

## Unreleased (phone UX)

### Added
- **Gravação da chamada, por pessoa** (D-40, docs 14): "Gravar minha fala" grava só o seu áudio, depois de uma pergunta de consentimento, e todos veem 🔴 enquanto durar. O áudio sobe em pedaços de ~5 s durante a chamada (com buffer local; sem rede, sobe na volta; se a aba cair, o que já subiu está salvo e o resto sobe na próxima abertura). A gravação continua com silêncio onde você silenciou o microfone, para as trilhas não desalinharem. Novo componente **Gravações** (`ultima-recordings`) para ouvir, baixar e exportar a transcrição.
- **O servidor passa a conhecer a chamada**: sessões (`CallSession`) com início, fim e pessoas; a transcrição guarda o horário em que foi falada, a duração e o idioma (antes se perdiam) e a chamada a que pertence; exportação em `.txt`, `.vtt`, `.srt`, `.json`, `.jsonl` (`GET /v1/workspaces/:id/transcript`).
- **Integração com outros sistemas** (D-41, D-42): eventos de saída (`call.started/ended`, `recording.started/completed`, `transcript.finalized`) por webhook assinado com HMAC, entregues pelo menos uma vez (outbox em arquivo, reenvio, sem conteúdo no evento), e o contrato `FileStore` para o destino dos arquivos. `AGORA_WEBHOOK_URL` e `AGORA_WEBHOOK_SECRET`. Para o proxy aceitar as partes é preciso reconstruir a imagem (`docker compose up -d --build`).
- Arrastar uma janela **flutuante** pela barra de título para fora do navegador e soltar abre ela em outra janela do navegador, na tela onde foi solta (antes só a aba de uma janela acoplada fazia isso). O workspace só vira "uma janela por vez" quando o navegador inteiro está estreito (o shell decide), não mais porque a paleta e o inspetor estreitam a área.
- **Picture-in-Picture** (Chrome/Edge, Document PiP API): "Fixar por cima de tudo (PiP)" no menu da janela move o componente vivo para uma janelinha sempre por cima (uma por vez; precisa de clique). Durante uma chamada, sair da aba abre a chamada em PiP sozinha (Media Session `enterpictureinpicture`, como o Google Meet) e voltar à aba restaura. Navegadores sem a API não veem o item.
- Janelas flutuantes redimensionam pelos 4 cantos e pelas 4 laterais (antes só o canto inferior direito); o lado oposto fica parado. As alças ficam metade fora da borda (mais fácil de acertar) e uma janela flutuante nova nasce com no máximo 80% do workspace, inteira dentro dele (antes podia encostar na borda da tela, sem como pegar).
- **Components answer to the width of their own box** (R-ADAPT-1..3): the host of every `AgoraComponent` is a container (`container-type: inline-size`) and exposes `data-box` (`compact` < 420 px, `regular`, `wide` ≥ 720 px; `core/components/box.js`). Each catalog component has `@container` rules and `@media (pointer: coarse)` touch targets (44 px, 16 px inputs).
- **Compact presentation of the workspace** (R-LAY-13..15): below 720 px of its own width the workspace shows ONE window at a time (the layout flattened in reading order, `flattenTree`) with a bottom bar and a sheet listing every window (rename, close, add). The same live elements are moved, never recreated, and all stay mounted. A hidden window that receives a value from a connection gets a dot (`Bus.onDelivery`). The document is untouched.
- **Shell on a small box** (R-LAY-16): essentials in the header and the rest behind "⋯"; palette, inspector and chat as bottom sheets, one at a time, with a scrim; the call is full screen or a mini-bar above the window bar (mic, camera, leave), so the audio goes on while switching windows. `100dvh`, `viewport-fit=cover`, safe-area insets.
- `AgoraWorkspaceView.compactAt` (0 = never; the call's people-windows always show together), `compactAccessory`, `showWindow`.

## Unreleased (call window)

### Fixed
- With a real mouse the browser started its own text drag on a tab press, cancelling the window drag (`pointercancel`) and selecting text. Native `dragstart`/`selectstart` are now blocked while a tab is pressed. (The synthetic-event tests could not see it; checked by hand in Chrome.)

### Changed
- **The call is a window like the others** (R-CONF-2, R-LAY-12): drag its tab to dock it beside any panel (as a tab or a split of the whole workspace edge), float it, or show it in another browser window (multi-monitor); the 📹 button or "–" hides it without ending the call (it is parked, so audio goes on). It is your own view: nothing in the shared document, nobody else sees how you arranged it. Replaces the fixed tray.
- **Windows inside the call**: each person is a window (`ultima-call-person`) in a small workspace of its own, with the same docking, tabs, floating and pop-out. Whoever joins gets a window, whoever leaves loses it. "Abrir transcrição" opens the transcript as a window of the call.
- `ultima-conference` 1.1.0: `tiles` config (`false` = only the controls); the tile drawing moved to `components/conference/tile.js`.
- `AgoraWorkspaceView`: personal windows (`showPersonal` / `hidePersonal`), `release()`; drags inside a pop-out use that window's own size and `Esc`.

## Unreleased (windows: better docking, floating, other browser windows)

### Added
- **Dragging windows** is now by pointer: a ghost follows the pointer and one highlight shows exactly what the drop does — a tab at a position (drop on the tab bar, also reorders), split a panel, or split the **whole workspace** (outer edge). The empty part of a tab bar drags too. `Esc` cancels.
- **Floating windows** (R-LAY-8): double-click a tab, or `⋯` → "Destacar em janela flutuante". Move by the title bar (arrow keys too), resize by the edge, bring back with ⇲ / Enter.
- **Other browser windows** (R-LAY-8, D-39): `⋯` → "Destacar em outra janela do navegador", or drag a tab out of the browser window and drop it on the other monitor. The live component is moved into the new window (not reloaded), so its connections keep working. Pop-up blocked → falls back to floating and says so.
- `Layout.place/move` accept `index` (tab position) and `root` (split the whole tree). View state only: detaching changes nothing for collaborators.

### Changed
- The per-panel drop hints and the HTML5 tab drag were replaced by `ui/workspace/drop_targets.js` (shared by palette drops and window drags). The `⋯` menu is available to read-only users for the detach items.

## Unreleased (welcome workspace)

### Added
- **Welcome workspace** (D-38): the first visit opens a real, working composition that teaches by being used — a guide to read, a notebook to write in, a table ("who does what") and a graph connected to it, so editing the table redraws the graph. The **Boas-vindas** button brings a fresh one at any time; `?template=boas-vindas` does the same from a link.
- `core/workspace/templates.js`: a template is data applied through the `Workspace` controller, validated first (nothing half-applied), one undo step, synchronized like manual work. The content lives with the application (`ui/welcome/`), not in the core. `DevHost.create(title, { seed })` / `clearSeed`: the shell fills a seeded workspace once, before showing it.
- `ultima-notes` 1.2.0: `startInView` config (open for reading).

### Fixed
- The chat drawer and the call tray were always visible: their `display` rules (by id) beat `aside[hidden]`. Test: both are really hidden until opened.

## Unreleased (site — Ágora Digital)

### Added
- **Landing page** (`index.html`, `site/`): the story of the Ágora in six acts over a canvas background that is a function of the scroll (dusk square with columns → people meet → voices ripple → machines join as a graph → floating panels → dawn). The visitor's pointer is a person too. Honours `prefers-reduced-motion` (still picture, changes only with the scroll), works at phone width and offline.
- `hospedar.html`: hosting guide for people who will not program (Docker in plain words, sharing the link, the self-signed certificate, the Whisper model, cautions).
- Static only, so it can be published on GitHub Pages; tags "já existe" / "a caminho" keep the page from promising what is not built.

### Changed
- The workspace application moved from `/` to **`/app.html`** (relative module paths unchanged): links with `?sync=` now start with `app.html`. `/` is the landing page. The precache lists both pages and `site/`.
- Test: the links of both pages are served and the art draws at every point of the story.

## Unreleased (transcription — Whisper in the browser)

### Added
- **Automatic transcription of each person in the call** (D-37, spec 6.2.1): Whisper (transformers.js + ONNX Runtime Web, CPU/WASM) runs in a worker IN the browser, vendored in `vendor/whisper/` (`tools/vendor-whisper`), with the model served from our own origin (`models/`, outside git; `tools/baixar_modelo_whisper.py`). Each person is transcribed on their own device, the audio never leaves it, only the text goes to the workspace; no third parties, works offline.
- `transcription/`: `WhisperProvider` (worker, audio worklet, 16 kHz resampling, voice-activity cutting into utterances, discard of what Whisper invents on silence), `Transcriber` (the person's switch: never starts by itself, follows the microphone, ends when leaving the call). Everyone sees who is being transcribed (presence); live caption on the tile.
- `ultima-transcript` component (per-person list, search, copy, download `.txt`) and `ultima-conference` controls (switch, language: pt/en/es/auto, status, "Abrir transcrição").
- `agora-sync`: transcript log (message type 6) separate from the chat and outside the document: author from the token, idempotent by `clientId`, history for late joiners, rate limit, persistence, `TRANSCRIPT_RETENTION_DAYS`. `TranscriptClient` with an outbox for offline.
- Docker: cross-origin isolation headers (COOP/COEP) for multi-threaded Whisper (~2× faster). Precache now also lists `conference/` and `transcription/` (they were missing).
- Tests: audio logic (resampling, voice detection, filters), transcript client, switch, the conference component, Whisper end to end with a recorded voice (skipped when the model is not installed), 4 server tests and E25 in the acceptance suite.

## Unreleased (conference — camera and microphone)

### Added
- **Call with audio and video** (`ultima-conference`, capability `conference`; 📹 button and floating tray in the shell): `ConferenceProvider`/`ConferenceRoom` contract (`conference/`) and `MeshProvider` — browser-native WebRTC in a full mesh (D-36; spec 06 updated). Who is in the call and who is speaking come from presence (R-CONF-3); the media goes straight between browsers.
- Mic and camera never turn on by themselves: the person ticks them before joining; turning them off (or leaving) stops the capture so the device light goes out. A viewer can watch and listen but the interface does not offer publishing (the server cannot stop a P2P viewer: documented limit). A refused device does not keep the person out of the call; errors are explained in Portuguese. A peer that disappears from presence for a moment (server hiccup) keeps its connection for 5 s.
- `agora-sync`: signalling relay (message type 5) between two people of the SAME workspace, with the sender taken from the connection (cannot forge another client id), size and rate limits; `AGORA_ICE_SERVERS` (JSON) announces STUN/TURN to the clients. `SyncProvider.sendSignal` / `onSignal`.
- Tests: 6 mesh tests with real `RTCPeerConnection`s and synthetic media (no permission or hardware needed), 4 server tests, and E24 in the acceptance suite (real server, fake devices, video frames checked in both directions).

## Unreleased (docker)

### Added
- `docker-compose.yml`: app (nginx, 8080 and **HTTPS 8443** with a self-signed certificate covering `AGORA_HOSTS`, because camera and microphone need a secure context) + `agora-sync` (8787, volume `agora-data`), with the realtime server also reachable at `/sync/` on the same origin. Uses `AGORA_DEV_AUTH=1`: trusted networks only.

## Unreleased (M5 — chat and MVP acceptance)

### Added
- **Chat** (`ultima-chat`, capability `chat`): a per-workspace log on `agora-sync` OUTSIDE the document (author taken from the token, idempotent by `clientId`, roles — a viewer reads, 20 sends per 10 s, 4000 chars, optional retention `CHAT_RETENTION_DAYS`, deleting redacts the text from disk). `ChatClient` keeps the history and the unsent messages on the device (reads and queues offline), counts unread and mentions; the shell has a 💬 drawer with the same component, a count (a different colour for mentions) and the unread number in the tab title.
- `SyncProvider.sendChat` / `onChat` (message type 4); IndexedDB v3 with a `local` store for authored-here data (never touched by the data-cache policy).
- **Acceptance suite** (`tests/run_acceptance.sh`): several full clients against the real `agora-sync`; a contract test over every catalog component; `tools/verificar_acoplamento.py` with its own test; `docs/aceite-mvp.md` maps the 23 criteria.
- `DevHost({ identity })` for several people in one page.

### Fixed (found by the real-server runs)
- The `agora-sync` container could not write to `/data`: it now starts as root only to fix ownership, then drops to `node`.
- A storage failure in the chat closed the connection; it now answers the sender with a clear error and the message is not half-created.
- The service worker revalidates (`cache: 'no-cache'`), so an updated app is not masked by the browser's HTTP cache.

## Unreleased (settings)

### Added
- ⚙ **Configurações** in the shell (`ui/settings/agora-settings.js`), built from `host.settings`: account and **Sair** (with "also clear this device"), **Dados neste dispositivo** (cache level, summary, **Limpar este dispositivo** in two steps that names what is still unsent), and app settings (theme, network). Sections the host does not offer are not shown.
- `IndexedDbBackend.destroy()`, `YjsStateStore.closeAll()`, `DevHost.settings`.

## Unreleased (offline-first)

### Added
- `sw.js`: the app shell opens without a network (network first with a 4 s limit, cache as the reserve). The file list is `precache.json`, GENERATED by `tools/gerar_precache.py` (version = content hash; `--check` runs in `tests/run.sh`).
- `core/offline/register_sw.js`: registers the worker with the cache version in the URL (a new version is a new worker) and keeps the installed one when offline.
- IndexedDB v2: a `cache` store for host-side copies of data (`getCache/putCache/deleteCache/cacheEntries`); old databases upgrade.
- The sync provider reconnects as soon as the browser reports `online`.

### Found by trying it
- Reloading `/` offline found nothing: the page is requested as `/`, not `/index.html`. The list now includes the root.
- The worker never updated: browsers only update it when `sw.js` itself changes, not `precache.json`. Hence the versioned registration.

## Unreleased (M4 — integration with Inteligência Aberta)

### Added
- Capability `domain-data` is real: the host injects a client (`host.domain`, scoped with `forWorkspace(id)`) and the view hands it to components as `this.domain`; `Workspace` takes `domain` and `id`.
- `agora-sync`: `POST /admin/role` (Bearer admin token) so the host can change a role for open connections; absent without a token.
- The integration itself lives in the Inteligência Aberta repository (Django app `agora`, `DjangoHost`, `ia-*` pack): see its ADR 013/014.

### Changed
- **Every instance is mounted**, inactive tabs only hidden. Outputs are derived from the live component, so a source on a background tab never fed what was connected to it (found with a second user in the portal).

## Unreleased (M3 — collaboration)

### Added
- `vendor/yjs` (Yjs 13.6.27, y-protocols, lib0) as a prebuilt ESM bundle with recorded hash; `tools/vendor-yjs` regenerates it (the app itself stays build-free).
- `YjsWorkspaceDoc`: the document API on Yjs — nested maps merge field by field, shared text is a `Y.Text` edited by minimal diffs, undo is per user, roles are enforced locally the way the server enforces them. `MemoryWorkspaceDoc` gained the same `text()`.
- `SyncProvider` (Yjs sync + awareness over any transport; reconnect with backoff, offline edits merge) and `YjsStateStore` (IndexedDB, optional sync, imports M1/M2 data).
- Presence (`LocalPresence`, `YjsPresence`): participants in the toolbar, who is looking at which tab, "is editing" marker.
- Roles in `Workspace` (owner/editor/participant/viewer), live role changes, read-only UI; notes follow the role and keep the caret during remote edits.
- `server/agora-sync`: Node sync server with HS256 tokens, role enforcement, persistence, limits; 11 integration tests; Dockerfile; CI job.
- `DevHost` on top of the Yjs store with optional sync (`?sync=…&name=…&role=…`); opening a shared link adopts the workspace.
- Banner offering to discard local changes the server refused.

### Fixed
- A viewer was disconnected on connect: the server treated the empty handshake update as a write.
- Opening an empty (unsynced) workspace wrote `schemaVersion`/title and overwrote the real ones, or got viewers refused.
- `server.close()` hung when called twice or when the data directory had vanished.

## Unreleased (M2 — typed bus, connections, actions)

### Added
- `TypeRegistry` (subtypes, arrays, structural validation, converters) and core types `Table`, `Row`, `Graph`, `Node`, `Text`, `Ref`…; the registry refuses ports whose type is not registered.
- `Bus`: typed ports, connections in the document (cycles, incompatible types and double-fed inputs refused with a reason), retained values, conversion on the way, ordered `multiple` inputs, no repeated deliveries.
- Actions with effect `emit`/`create`: results are published, visualizations are suggested, and `createLinked` makes the component, places it beside the source and connects it in one undo step.
- Components `ultima-table` (CSV, sorting, row selection, "mostrar como grafo") and `ultima-graph` (deterministic layout, keyboard selectable); `ultima-text` gained a `text` input.
- Inspector sections for connections (compatible sources, noting conversions) and actions.
- `docs/contrato-agoracomponent.md`: the contract, frozen as version 1 (D-04).

### Fixed
- SVG `hidden` was set as a property, which SVG elements ignore; the graph was in the DOM but invisible.
- Output values were lost on reload when only an action had produced them; components now re-emit what they derive.

## Unreleased (M1 — local workspace)

### Added
- Docking layout (`core/workspace/layout.js`): binary tree of tab panels and splits, in the document; place/move/remove/reorder/resize, each one undo step.
- `Workspace` controller: add/remove/move/configure instances with manifest validation, per-field config, read-only for newer schemas, `sharedText()` (SharedText interface).
- IndexedDB persistence (`PersistentStateStore`, debounced) and `DevHost` (create, rename, duplicate, archive, list) — works with no server.
- Shell: `agora-shell`, `agora-palette`, `agora-workspace` (tabs, splits, drag and drop, keyboard alternatives), `agora-inspector` (generated from the manifest), light/dark theme via `--agora-*`.
- Components `ultima-text` and `ultima-notes` (Markdown, safe renderer), `registerFromUrl()` in the registry, `onHistory`/`onStatus` on documents.
- `index.html`: the running dev application.

### Changed
- `AgoraComponent.dispose()` replaces the `disconnectedCallback` hook: moving an element between panels is not a removal.
- `tests/run.sh` polls the page title instead of using `--virtual-time-budget` (virtual time does not wait for IndexedDB).

## Unreleased (M0 — foundation)

### Added
- `vendor/ultima`: UltimaJS core 0.3.0, which adds `mix(Base).with(...mixins)` (D-02).
- Manifest and config validation; `ComponentRegistry` (lazy loading, search, port-type lookup).
- `AgoraComponent`: instance contract (`attach`, `config`, capability-guarded services, `emit`, queued inputs, actions, `onDispose`).
- `MemoryStateStore`: path-addressed document with change listeners, undo/redo transactions, snapshot/restore.
- Browser test suite (`tests/`) and CI workflow.
