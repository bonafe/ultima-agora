# 16. Segurança pós-quântica

**Status:** proposta (D-45), 2026-12-04. **A opção obrigatória não está implementada**; das regras, só a R-SEG-8.
O que já acontece hoje, por conta do nginx e dos navegadores, está em 16.3.

## 16.1 Em resumo

**É obrigatória? Não.** Recomendação: **ligada por padrão, obrigatória por escolha de quem hospeda.**

| Modo | O que faz | Configuração | Para quem |
|---|---|---|---|
| `auto` (padrão) | usa a troca de chaves pós-quântica quando o aparelho sabe; senão usa a convencional | nenhuma | quase todo mundo |
| `required` | recusa quem não sabe | `AGORA_PQC=required` | quem aceita deixar aparelhos antigos de fora |

```
docker compose up -d --build                      # auto
AGORA_PQC=required docker compose up -d --build   # obrigatório (proposto)
```

Não há modo "desligado": desligar não traz ganho conhecido.

O que protege: uma gravação do tráfego feita hoje não poder ser decifrada por um computador quântico no
futuro. **Não** protege contra aparelho invadido, senha vazada ou falha de permissão.

## 16.2 Princípios

- **R-SEG-1.** O Agora se protege sozinho. Não depende do Inteligência Aberta, de autoridade central nem
  de serviço externo.
- **R-SEG-2.** O modo padrão não exige configuração.
- **R-SEG-3.** A criptografia pós-quântica fica no transporte (proxy e navegador). O JavaScript da
  aplicação não implementa criptografia, e o app continua sem build e sem dependências.
- **R-SEG-4.** Só algoritmos padronizados (ML-KEM, FIPS 203; ML-DSA, FIPS 204) de bibliotecas consolidadas.
- **R-SEG-5.** Em `required` não há volta silenciosa ao modo convencional por nenhuma porta aberta à rede.
- **R-SEG-6.** A interface e a documentação dizem **o que** está protegido, camada por camada. Nunca
  "tudo é pós-quântico".
- **R-SEG-7.** Quem não consegue entrar por causa do modo `required` precisa ter como saber o motivo: o
  guia de hospedagem lista as versões mínimas. A aplicação não consegue explicar, pois a página nem abre.

- **R-SEG-8.** (**implementado**, 2026-12-05) O que sai da máquina é cifrado, também em desenvolvimento.
  No `docker compose`, HTTP só responde em `127.0.0.1` (porta 8080), a 8443 (HTTPS) é a única aberta para
  a rede e o `agora-sync` não publica porta. `localhost` segue em HTTP porque não sai do computador e o
  certificado autoassinado atrapalharia o uso local. Isto **não** dá autenticação: com `AGORA_DEV_AUTH=1`
  quem alcança a 8443 entra e escolhe o papel. `tools/verificar_portas.py` guarda a regra.

## 16.3 Situação medida

Medido em 2026-12-04 em máquina de desenvolvimento: Chrome 158.0.8127.88, Firefox 158.0.1,
`nginx:alpine` (nginx 1.31.7, OpenSSL 3.5.9) com a configuração de `docker/proxy/`.

| Verificação | Resultado |
|---|---|
| nginx atual com cliente que sabe ML-KEM | negocia `X25519MLKEM768`, AES-256-GCM |
| nginx atual com cliente só X25519 | aceita (é o modo `auto`) |
| nginx só TLS 1.3 e `ssl_ecdh_curve X25519MLKEM768` | cliente só X25519 é **recusado** |
| Chrome, oferta no TLS | `X25519MLKEM768`; assinaturas ML-DSA-44/65/87 |
| Firefox, oferta no TLS | `X25519MLKEM768`; **nenhuma** assinatura ML-DSA |
| WebRTC entre duas conexões na mesma página (Chrome e Firefox) | DTLS 1.3; o grupo de chaves **não é informado** |
| `node:24-alpine` | OpenSSL 3.5.9, gera chaves ML-DSA-65 |

Limites: o handshake de cada navegador foi observado contra um servidor de teste, não numa sessão do
app; nenhum celular, Safari ou Edge foi testado.

## 16.4 Proteção por camada

| Camada | Hoje | Com a proposta |
|---|---|---|
| Página, documentos, chat, arquivos (HTTPS e WSS pelo proxy) | pós-quântica se o aparelho souber | igual em `auto`; garantida em `required` |
| Porta 8080 (HTTP) do compose | sem criptografia, só em `127.0.0.1` (R-SEG-8) | igual: não sai da máquina |
| Autenticação do servidor (certificado) | RSA-2048 autoassinado | continua convencional |
| Chamada de áudio e vídeo (WebRTC) | DTLS 1.3; pós-quântica **não confirmada** | não coberta |
| Proxy → `agora-sync` | HTTP na rede interna do Docker | igual |
| `agora-sync` → modelo, webhook | conforme a URL escolhida | `required` não cobre; avisar no guia |
| Tokens e links assinados (HMAC-SHA256) | algoritmo simétrico, não é o alvo do ataque quântico | igual |
| Dados no servidor e no IndexedDB | **sem cifra** | fora deste capítulo |
| Assinatura de conteúdo e autoria | não existe | fase posterior |

Sobre a chamada: fontes secundárias indicam que o ML-KEM no DTLS do Chrome ainda está atrás de um
parâmetro experimental. Até haver confirmação, a chamada **não** é anunciada como pós-quântica. A
sinalização passa pelo canal protegido acima.

Sobre o certificado autoassinado: clicar em "continuar" no aviso do navegador não autentica o servidor.
Serve para desenvolvimento e rede de confiança. Um certificado pós-quântico não resolve isso, e hoje
deixaria o Firefox de fora.

## 16.5 Aparelhos no modo obrigatório

| Cliente | Versão mínima | Origem |
|---|---|---|
| Chrome, Edge (desktop) | 131 | documentação |
| Firefox (desktop / Android) | 132 / 145 | documentação |
| Safari e apps no iOS, iPadOS e macOS | sistemas 26 | documentação |
| Chrome no Android | a confirmar | não verificado |

Fontes: [Apple](https://support.apple.com/en-us/122756),
[Cloudflare](https://developers.cloudflare.com/ssl/post-quantum-cryptography/pqc-support/index.md).
WebRTC: [mediasoup](https://github.com/versatica/mediasoup/issues/2092),
[werift](https://github.com/shinyoshiaki/werift-webrtc/issues/572).

## 16.6 Plano

| Etapa | Entrega | Pronto quando |
|---|---|---|
| 1 | `AGORA_PQC` no contêiner do proxy; valor desconhecido impede a subida; imagem do nginx com versão fixa | teste automático: aceita híbrido; em `required` recusa X25519; em `auto` aceita |
| 1 | Guia de hospedagem em linguagem simples, com 16.4 e 16.5 | publicado junto com a opção |
| 2 | Aviso na interface com o modo em uso e o que ele não cobre | não afirma proteção da chamada |
| 3 | Verificar o DTLS da chamada (captura de pacotes) e testar celulares | tabelas atualizadas |
| depois | Certificado ML-DSA, cifra dos dados em repouso, assinatura de conteúdo | decisões próprias |

Limitação da etapa 1: ela cobre o proxy deste repositório. Quem usa outro proxy, ou publica só os
arquivos estáticos (GitHub Pages), depende da configuração daquele servidor.

## 16.7 Para o Inteligência Aberta seguir

O que é reaproveitável, na ordem:

1. **Os mesmos nomes de modo** (`auto` e `required`) e o mesmo padrão sem configuração.
2. **Transporte no proxy.** No Caddy, `tls { curves x25519mlkem768 }` recusou cliente só X25519 em teste
   com Caddy 2.11.6.
3. **A tabela por camada** (16.4), para nunca anunciar mais do que há.
4. **O teste de recusa:** conectar com `openssl s_client -groups X25519` e exigir falha.
5. **Medir antes de afirmar**, com data e versões.

O que é só do Inteligência Aberta: identidade dos nós, federação, autoridade certificadora e assinatura
de informações. Há um diagnóstico lá (ADR 024, proposta, ainda sem commit em 2026-12-04).

## 16.8 Como repetir as medições

```
openssl s_client -connect SERVIDOR:8443 </dev/null | grep 'Negotiated TLS1.3 group'
openssl s_client -connect SERVIDOR:8443 -groups X25519 </dev/null    # deve falhar em required
openssl s_server -accept 8466 -cert c.pem -key k.pem -www -trace     # mostra o que o navegador oferece
```
