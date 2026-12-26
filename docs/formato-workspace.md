# Formato do arquivo de workspace (`ultima-agora/workspace`, versão 1)

O botão **Exportar** grava o workspace aberto num arquivo `.agora.json`. O botão **Importar** abre um arquivo desses como um **novo** workspace (nunca sobrescreve um existente, mesmo com o mesmo id). O objetivo é o do guia de fundamentos (§3, ensaio A13): o trabalho sobrevive à limpeza do armazenamento do navegador e ao fim do servidor que o serviu.

O arquivo é **JSON puro**, legível sem o app: qualquer ferramenta que leia JSON encontra o layout, os componentes, a configuração de cada um e o texto das notas.

Implementação: `core/workspace/workspace_file.js` · teste: `tests/tests.js`, "a workspace exported to a file opens in another profile".

## Estrutura

```json
{
  "format": "ultima-agora/workspace",
  "version": 1,
  "exportedAt": "2026-12-19T12:00:00.000Z",
  "workspace": { "id": "…", "title": "Investigação", "createdAt": "…", "updatedAt": "…" },
  "notIncluded": [ { "what": "chat", "why": "fica no servidor de sincronização, fora do documento" } ],
  "document": {
    "meta":        { "title": "Investigação" },
    "instances":   { "<id>": { "type": "ultima-notes", "typeVersion": "1.0.0", "label": "Minhas notas", "config": {}, "createdBy": "urn:user:…" } },
    "layout":      { "root": "<painel>", "panels": { "<painel>": { "kind": "tabs", "tabs": ["<id>"] } } },
    "connections": { },
    "content":     { "<id>": { "text": "olá, mundo" } }
  }
}
```

| Campo | Obrigatório | Significado |
|---|---|---|
| `format` | sim | Sempre `ultima-agora/workspace`. Outro valor: o arquivo é recusado. |
| `version` | sim | Inteiro. Um app recusa versões **maiores** do que entende, com a mensagem "Atualize o app"; versões menores continuam aceitas. |
| `exportedAt` | não | Quando o arquivo foi gerado (ISO 8601). |
| `workspace.title` | não | Título do novo workspace ao importar (senão, `document.meta.title`, senão "Workspace importado"). |
| `workspace.id` | não | Id de origem, só para referência: a importação cria um id novo. |
| `notIncluded` | não | O que **não** está no arquivo, e por quê. Informativo: diz à pessoa o que ela não levou. |
| `document` | sim | Objeto com as raízes do documento colaborativo (`meta`, `instances`, `layout`, `connections`, `content`), como o `snapshot()` do `StateStore` as devolve. Raízes ausentes valem como vazias. Textos colaborativos aparecem como strings. |

O menor arquivo válido:

```json
{ "format": "ultima-agora/workspace", "version": 1, "document": { "meta": { "title": "À mão" } } }
```

## O que não vai no arquivo

O documento colaborativo guarda **referências, não cópias** de dados de domínio (R-DOC-3). Por isso o arquivo também não os tem, e diz isso em `notIncluded`:

- **chat**, **transcrição** e **gravações**: ficam no `agora-sync`, fora do documento;
- **janelas só minhas**: são do aparelho, não do workspace;
- **dados de domínio** (por exemplo, entidades do Inteligência Aberta): o componente guarda o id; abrir o conteúdo exige acesso à origem.

## Compatibilidade

- Mudança que só **acrescenta** campos opcionais mantém a versão.
- Mudança que muda o significado de um campo, ou torna um obrigatório, sobe `version`. O app novo continua lendo as versões anteriores; o antigo recusa a nova com uma mensagem clara.
