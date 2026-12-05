# 12. Decisões

Decididas em 2026-10-04: **D-02, D-06, D-07, D-23**. Decididas em 2026-10-16: **D-36, D-37, D-38**. Decididas em 2026-10-17: **D-39, D-40, D-41, D-42**. Decidida em 2026-11-21: **D-44**. Em aberto: **D-43, D-45**.

Cada item traz **recomendação** da especificação. As marcadas com ★ bloqueiam M0/M1.

| # | Decisão | Opções | Recomendação |
|---|---|---|---|
| ★ **D-01** | Nome/escopo do repositório e do pacote | `ultima-agora` com `vendor/ultima`; ou monorepo com o UltimaJS | Repositório próprio, UltimaJS **vendorizado** (como o `espaco`) |
| ★ **D-02** ✅ | Como estender o UltimaJS | (a) Agora sozinho; (b) mixins no UltimaJS | **DECIDIDO (b):** o UltimaJS ganha um mecanismo genérico e retrocompatível de mixins; as mixins concretas ficam no Agora (ver 03.1) |
| **D-03** | Formato do manifesto | JSON; YAML; objeto JS | JSON em arquivo `.manifest.json` (sem build, lido sem executar código) |
| ★ **D-04** | Congelamento do contrato `AgoraComponent` | Congelar já; congelar após componentes reais | Contrato versionado, congelar ao fim do M2 |
| **D-05** | Onde roda o tempo real | Django Channels (ASGI) existente; serviço próprio `agora-sync` | Serviço próprio (escala e ciclo de vida distintos) |
| ★ **D-06** ✅ | Bibliotecas sem build (Yjs, LiveKit client, whiteboard) | Bundle ESM copiado para `vendor/`; usar bundler só para gerar o vendor | **DECIDIDO:** bundle ESM gerado uma vez e copiado para `vendor/` com versão+hash; runtime sem build |
| ★ **D-07** ✅ | Editor de notas | Editor mínimo próprio (`Y.Text` + contenteditable); biblioteca rica com bundle ESM | **DECIDIDO:** mínimo próprio sobre `Y.Text` no MVP; troca futura via `SharedText` |
| **D-08** | Modelo de layout do MVP | Grid; docking em árvore com abas | Docking em árvore com abas (ver D-23) |
| **D-09** | Migração de esquema do documento | `schemaVersion` + migrações no cliente; no servidor | Migração no servidor em versão MAJOR; clientes antigos entram em leitura |
| **D-10** | Limites do documento | tamanho total, por instância, nº de instâncias | Definir após o protótipo; começar com 5 MB total, 200 instâncias |
| **D-11** | Retenção do chat | Indefinida; configurável | Configurável por workspace; padrão indefinido |
| **D-12** | Importar do `espaco` | Importador; ignorar | Fase posterior, sob demanda |
| **D-13** | Componentes remotos/de terceiros | SRI+sandbox; fora de escopo | Fora do MVP e da F2 |
| **D-14** | Seleção compartilhada | Local; compartilhada; fixada | Local + presença como padrão; "fixada" por opção |
| **D-15** | Ciclos no grafo de conexões | Proibir; permitir com guarda | Proibir no MVP |
| **D-16** | Cache de dados classificados no cliente | Nunca; por política | Nunca para `restrito`+; por política abaixo disso |
| **D-17** | Cifra do documento local | Sem cifra; cifra com chave do usuário | Fora do MVP; decidir com os perfis de implantação isolados |
| **D-18** | Autoria confiável | Por conexão (servidor carimba); assinatura por operação | Por conexão no MVP. Assinatura por operação só se vier federação |
| **D-19** | Permissão por componente | Sub-documentos por instância sensível | Pós-MVP; a estrutura `content[instanceId]` já permite |
| **D-20** | Emissão de credenciais de conferência | Token do hospedeiro; do `agora-sync` | Hospedeiro, após verificar papel |
| **D-21** | `ultima-browser` | Iframe sandbox; fora | Fora do MVP; avaliar segurança antes |
| **D-22** | Quem pode adicionar componentes | Só `editor`+; também `participant` | Só `editor`+ (configurável depois) |
| **D-23** ✅ | Layout: grid × árvore | — | **DECIDIDO:** árvore de painéis + abas no MVP; grid para dashboard em F3 |
| **D-24** | Agente lê notas/chat? | Sempre; opt-in por instância | Opt-in por instância |
| **D-25** | Quem monta o contexto do agente | Cliente; servidor | Servidor (a partir de snapshot autenticado) |
| **D-26** | Onde executam as ferramentas do agente | Servidor; cliente do humano | Servidor via camada de operações; o cliente apenas apresenta |
| **D-27** | Modo de autonomia do agente | Proposta; automático | Proposta por padrão; automático opt-in por workspace |
| **D-28** | Agente com participantes de permissões distintas | Interseção; resposta por pessoa | Interseção por padrão; aprofundar no M4/F2 |
| **D-29** | Persistência do documento CRDT | Tabela Postgres de updates; arquivo/Garage | Postgres (updates + snapshots), reaproveita backup do IA |
| **D-30** | Chat para `viewer` | Leitura; escrita | Leitura |
| **D-31** | Links anônimos | Permitir; proibir | Proibir no MVP |
| **D-32** | Rebaixar classificação do workspace | Livre; exige confirmação e varredura | Exigir confirmação e auditar; só o dono |
| **D-33** | Federação de workspaces | Fora; usando eventos assinados (ADR 010) | Fora até haver caso de uso |
| **D-34** | Licença | MIT; Apache-2.0; igual ao UltimaJS | Alinhar à licença do UltimaJS (`LICENSE` do `ultima`) |
| **D-35** | Localização dos ADRs do Agora | Neste repositório; no IA | ADRs do Agora **aqui** (`docs/decisoes/`); ADRs de integração no IA |
| **D-36** ✅ | Provider de conferência inicial | LiveKit (SFU) já; WebRTC em malha (P2P) primeiro | **DECIDIDO:** `MeshProvider` com `RTCPeerConnection` nativo e sinalização pelo `agora-sync`, atrás do `ConferenceProvider`; LiveKit entra depois pelo mesmo contrato quando os grupos crescerem. Tela compartilhada: segunda etapa |
| **D-37** ✅ | Motor da transcrição da chamada | Web Speech API (nuvem do navegador); Whisper no navegador; STT no servidor (faster-whisper) | **DECIDIDO:** Whisper no navegador (transformers.js + ONNX Runtime Web, CPU/WASM), vendorizado em `vendor/whisper/`; pesos em `models/` servidos pela própria origem. Cada pessoa é transcrita no próprio dispositivo e só o texto vai ao workspace (6.2.1). STT no servidor fica como provider futuro, atrás do mesmo contrato |
| **D-38** ✅ | Site público do Ultima: Ágora Digital | Site separado (outro repositório/gerador); páginas estáticas no próprio repositório; o próprio app como site | **DECIDIDO:** páginas estáticas no próprio repositório, publicáveis no GitHub Pages, sem build: `index.html` (apresentação em atos, fundo de canvas guiado pela rolagem) e `hospedar.html` (guia para quem não programa). O app passa a `/app.html`. Fase seguinte: o site termina num workspace de boas-vindas montado com os componentes reais (o site usa o próprio framework), e as vistas flutuantes/multi-janela/multi-dispositivo entram como evolução da UI (07) |
| **D-39** ✅ | Janelas destacadas: como o binding sobrevive em outra janela do navegador | (a) a outra janela carrega o app e sincroniza pelo documento/BroadcastChannel; (b) o mesmo elemento vivo é movido para o DOM da outra janela | **DECIDIDO (b):** o componente roda no mesmo contexto JS e só é desenhado noutro documento, então portas, barramento e serviços continuam ligados sem protocolo. Limite: a janela principal precisa ficar aberta. **Picture-in-Picture** (Document PiP API, Chrome/Edge) é um terceiro destino do mesmo mecanismo: janela sempre por cima, uma por vez, aberta por clique ou, na chamada, pela ação `enterpictureinpicture` da Media Session ao sair da aba. Destacar é visão local (R-LAY-9). **Próximo passo (celular como controle):** não cabe em (b); exigirá um canal entre dispositivos do mesmo usuário (a especificar) |
| **D-40** ✅ | Quem grava a chamada e quando envia | (a) cada pessoa grava a própria trilha; (b) uma pessoa mistura e grava tudo; (c) o servidor grava (SFU). Envio: contínuo em pedaços × tudo no fim | **DECIDIDO:** (a), envio **contínuo** em pedaços de ~5 s com um buffer local curto. A chamada é P2P (o servidor não vê mídia), cada um grava só o que sai do próprio aparelho (consentimento natural), e há uma trilha por pessoa. Se a aba cair, quase tudo já está no servidor. (c) entra com o SFU (D-36), no mesmo registro (`source`) |
| **D-41** ✅ | Como um sistema hospedeiro (a IA) recebe os arquivos | (a) o host dá URL assinada e o navegador envia direto; (b) o `agora-sync` guarda e avisa o host; (c) os dois | **DECIDIDO:** contrato `FileStore` com implementação padrão em disco (b, hoje); (a) é o próximo passo, sem mudar os eventos. O documento só guarda `blob:<id>` (R-DOC-4) |
| **D-42** ✅ | Eventos de saída para o host | Webhook; fila (NATS/Redis); só log | **DECIDIDO:** `EventSink` com entrega at-least-once: outbox em arquivo, retry com espera crescente, webhook assinado com HMAC e `id` estável. Sem conteúdo no evento (R-AUD-1). Fila externa entra como outro sink, se a escala pedir |
| **D-44** ✅ | Onde roda o modelo de decisão de comandos, e o que vai ao servidor | (a) só no navegador; (b) servidor Python próprio; (c) gateway do cluster / API externa | **DECIDIDO:** o modelo é trocável atrás de um contrato (`ChoiceBackend`: pontuar opções para uma frase) e roda onde der: no navegador (`?model=local`, Laya em WASM: 2–3 s/frase, não roda em todo aparelho), no servidor (`?model=remote`: serviço `agora-model`, ~0,7 s em CPU, mais rápido com GPU) ou os dois em ordem (`auto`). O servidor repassa a pergunta a **qualquer serviço que fale o contrato `/choose`** (`AGORA_MODEL_URL`): o `agora-model` (Laya ONNX, ou `openai_compat` para o gateway do inteligencia-aberta, vLLM ou API externa). **Privacidade:** a frase (fala transcrita) só sai do navegador se a pessoa escolheu `?model=remote|auto`; o `agora-sync` valida o token, limita por pessoa e **repassa e esquece** (nunca grava nem registra o texto; só contagem e tempo). Apontar para um serviço externo é escolha explícita do operador. O modelo só **sugere**: as regras vão primeiro e abaixo de `minConfidence` a pessoa confirma (R-AG-3/4/8). Padrão continua `off` (só regras) |
| **D-45** | A segurança pós-quântica é obrigatória ou opcional? | Sempre obrigatória; desligada por padrão; ligada por padrão e obrigatória por escolha | **Recomendação:** `auto` por padrão (sem configurar) e `AGORA_PQC=required` para quem aceita recusar aparelhos antigos. Cobre o transporte pelo proxy, não a chamada WebRTC nem o certificado. Detalhes em [16](16-seguranca-pos-quantica.md) |
| **D-43** | Como o servidor escala além de um processo | Salas por hash de `workspaceId`; dono da sala por trava no Postgres; Yjs entre nós por pub/sub | Hoje: um processo e arquivos. **Recomendação:** sala fixa num nó por workspace, HTTP sem estado, Postgres (D-29) e object store S3-compatível como estado. Detalhes em 14.7. Decidir quando houver carga que justifique |
