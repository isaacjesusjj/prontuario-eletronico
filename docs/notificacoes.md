# Notificações no celular: estudo para o Vinculum

Estudo de 29/11/2026. Ainda **não implementado**: o envio precisa de um servidor, e o protótipo roda só no navegador (o banco Supabase ainda não foi ligado). Este documento diz o que é possível, onde funciona, o que as regras do CFP e da LGPD exigem e o passo a passo para quando o banco for ligado.

## Resumo em quatro linhas

- **Problema:** lembrete de sessão e de prazo hoje depende de WhatsApp ou e-mail, fora do sistema e sem controle do que é escrito.
- **Valor:** a notificação do próprio aplicativo chega ao celular sem número de telefone, sem e-mail e sem passar por aplicativo de mensagens; o texto é controlado pelo sistema.
- **Evidência:** o padrão aberto *Web Push* funciona no Android, no iPhone e no iPad (iOS/iPadOS 16.4 ou mais novo, com o Vinculum instalado na Tela de Início) e no computador, sem loja de aplicativos. O Vinculum já tem o que é pré-requisito: manifesto, ícones, service worker e https.
- **Próximo passo:** quando o Supabase for ligado, criar a tabela de inscrições, a função que envia e o agendador (seção 6).

## 1. Como funciona (quatro peças)

```mermaid
sequenceDiagram
    participant P as Pessoa (celular)
    participant S as Vinculum (site + sw.js)
    participant B as Supabase (banco + Edge Function)
    participant SP as Serviço de push (Google, Apple, Mozilla)
    P->>S: toca em "Receber lembretes neste aparelho"
    S->>P: o sistema pergunta: permitir notificações?
    P->>S: permite
    S->>SP: pushManager.subscribe(chave pública VAPID)
    SP-->>S: endereço da inscrição + chaves
    S->>B: guarda a inscrição (ligada ao usuário)
    Note over B: todo dia, o agendador (pg_cron) chama a função de lembretes
    B->>SP: mensagem criptografada e assinada (VAPID)
    SP->>S: entrega ao sw.js (evento "push")
    S->>P: mostra a notificação (texto genérico)
    P->>S: toca na notificação: abre o Vinculum (login, se precisar)
```

1. **Permissão** (*Notifications API*): o navegador pergunta à pessoa se o Vinculum pode mostrar notificações. Só pode ser pedida **depois de um toque** num botão (no iPhone é obrigatório; nos outros, é a boa prática: ninguém leva um pedido de permissão ao abrir o site).
2. **Inscrição** (*Push API*): `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chavePublicaVapid })` devolve um endereço (no serviço de push do Google, da Apple ou da Mozilla) e duas chaves. Isso é guardado no banco, ligado à conta.
3. **Envio** (no servidor): a função assina o pedido com a chave privada VAPID (RFC 8292), criptografa a mensagem com as chaves da inscrição (RFC 8291) e entrega ao serviço de push (protocolo Web Push, RFC 8030). O serviço de push **não lê** o conteúdo, que vai criptografado; vê só quando e para qual aparelho.
4. **Recebimento**: o `sw.js` recebe o evento `push` e mostra a notificação (`showNotification`); ao tocar nela (`notificationclick`), o Vinculum abre na tela certa.

No Safari (iOS e iPadOS 18.4 e macOS 15.5 em diante) existe também o **Web Push declarativo**: a mensagem vem num formato JSON padrão (com a chave `"web_push": 8030`, título, texto e endereço para abrir) e o sistema mostra a notificação sozinho, mesmo sem o service worker. O mesmo formato continua funcionando nos navegadores que usam o service worker.

## 2. Onde funciona

| Aparelho | Funciona? | Condições |
|---|---|---|
| Android (Chrome, Edge, Samsung Internet, Firefox) | Sim | Permissão da pessoa. Funciona no site e no aplicativo instalado |
| iPhone e iPad (iOS/iPadOS 16.4 ou mais novo) | Sim, só instalado | O Vinculum precisa estar na Tela de Início (Compartilhar > Adicionar à Tela de Início; no iOS 26, "Abrir como app web" já vem ligado). Numa aba do Safari não existe notificação. Permissão só depois de um toque. **Toda mensagem precisa virar notificação visível**: se o aplicativo receber e não mostrar, o Safari tira a permissão |
| Computador (Chrome, Edge, Firefox; Safari no Mac) | Sim | Com o navegador aberto (ou o aplicativo instalado) |

**Sem servidor não dá para lembrar com o aplicativo fechado.** A notificação local agendada (*Notification Triggers*, `showTrigger`) foi testada só no Chrome e hoje depende de ligar uma opção experimental do navegador: não serve para uso real. Com o aplicativo aberto, dá para mostrar uma notificação na hora, mas aí ela não é lembrete.

**O selo no ícone** (o número de pendências, que o Vinculum já mostra desde 29/11) é parente das notificações: no iPhone e no iPad ele só aparece depois que a pessoa permite notificações; no Android, o próprio sistema mostra um ponto no ícone quando há notificação não lida.

## 3. Regras para o Vinculum (CFP e LGPD)

A tela de bloqueio do celular é pública: qualquer pessoa ao lado vê a notificação. Por isso:

| Regra | Como fica |
|---|---|
| **Nunca conteúdo clínico** (regra do projeto: "lembretes nunca têm conteúdo clínico") | Nem nome de paciente, nem do profissional, nem tipo de atendimento, nem a palavra "psicologia" ou "terapia". O detalhe fica dentro do aplicativo, depois do login |
| Texto genérico | Título "Vinculum"; texto "Você tem um lembrete. Abra o aplicativo para ver." Para a equipe pode dizer o tipo de pendência sem identificar ninguém: "Uma evolução espera a sua validação." |
| Consentimento por finalidade (LGPD, arts. 7º e 11; Código de Ética, art. 9º) | Opt-in: "notificação neste aparelho" entra como mais um canal em `_config.listas.canaisLembrete` (hoje: WhatsApp, e-mail, nenhum). Desligar fica em "Minha conta", com o mesmo peso de ligar |
| Princípio da necessidade (LGPD, art. 6º, III) | Guardar só a inscrição (endereço e chaves) e a conta a que pertence. Apagar quando a pessoa desliga, quando sai da conta neste aparelho e quando o serviço de push responder que a inscrição não vale mais (404 ou 410) |
| Aparelho compartilhado | A inscrição é do aparelho **e** da conta. Ao sair ("Sair"), o aplicativo cancela a inscrição (`unsubscribe`) e apaga no banco: a próxima pessoa que entrar não recebe os lembretes da anterior |
| Serviços de push são de empresas estrangeiras (Google, Apple, Mozilla) | O conteúdo vai criptografado de ponta a ponta (RFC 8291), mas os metadados (aparelho e horário) passam por elas: registrar no relatório de impacto (RIPD) e validar com o encarregado de dados |
| O sistema não é canal de crise | Notificação nunca responde a pedido de ajuda; o aviso de falta do paciente continua com motivo de lista fechada e com CVV 188 e SAMU 192 na tela |
| Menor de idade | O lembrete vai para quem tem a conta (o responsável, quando for o caso), com o mesmo texto genérico |

Lembretes que fazem sentido:

- **Paciente:** véspera da sessão ("Você tem um lembrete…"); link do prontuário pronto (o pedido de cópia).
- **Estagiário:** evolução devolvida pela supervisão; prazo de 48 h da evolução chegando ao fim.
- **Supervisor:** evolução esperando validação; avaliação de risco esperando ciência (sem dizer qual caso).
- **Técnica:** inscrição com sinal de urgência na fila (contato no mesmo dia).

## 4. Custos

- O Web Push em si é gratuito: os serviços de push do Google, da Apple e da Mozilla não cobram pela entrega.
- O envio roda numa Edge Function do Supabase, que tem cota mensal no plano gratuito (ver `docs/opcoes-gratuitas.md`); o volume de uma clínica-escola é pequeno (alguns lembretes por pessoa por semana).
- Não precisa de loja de aplicativos nem de conta de desenvolvedor.

## 5. Publicar nas lojas (Google Play e App Store)?

Não é necessário para ter notificações. Se o grupo quiser no futuro:

- **Google Play:** dá para empacotar o próprio site como aplicativo Android (*Trusted Web Activity*, com a ferramenta Bubblewrap). Exige conta de desenvolvedor do Google Play e o arquivo de verificação `/.well-known/assetlinks.json` **na raiz do domínio**. No GitHub Pages atual o site mora em `isaacjesusjj.github.io/prontuario-eletronico/`, e a raiz do domínio é outro repositório (`isaacjesusjj.github.io`): o arquivo teria de ir para lá, ou o site teria de ganhar um domínio próprio. Sem a verificação, o aplicativo abre com a barra do navegador.
- **App Store:** exige um aplicativo nativo de verdade (por exemplo, com Capacitor), conta paga de desenvolvedor da Apple e a revisão da Apple, que costuma recusar aplicativo que só mostra um site. Para o PIC, a instalação pela Tela de Início já resolve.

## 6. Passo a passo (quando o Supabase for ligado)

1. **Chaves VAPID** (uma vez): gerar o par de chaves. A pública vai em `js/config-banco.js`; a privada vira **segredo do Supabase** (nunca no repositório).
2. **Tabela `inscricoes_push`** em `banco/schema.sql`: `id`, `usuario_id`, `endpoint`, `p256dh`, `auth`, `criado_em`, `ultimo_envio`. RLS: cada pessoa insere e apaga só as próprias; ninguém lê as dos outros; só a função de envio (com a chave de serviço) lê todas. Atualizar junto `ferramentas/validar_json.py`, `banco/migrar_json.py` e os testes (regra do `CLAUDE.md`).
3. **"Minha conta"**: botão "Receber lembretes neste aparelho", que pede a permissão depois do toque, mostra o estado (ligado, desligado, bloqueado pelo navegador) e tem "Parar de receber". No iPhone fora da Tela de Início, explica como instalar em vez de pedir.
4. **`sw.js`**: eventos `push` (mostra a notificação; o texto vem pronto do servidor, sempre genérico) e `notificationclick` (abre ou foca o Vinculum; o endereço nunca leva dado de paciente).
5. **Edge Function `lembretes`**: lê quem precisa de lembrete (sessões de amanhã, evoluções perto do prazo, validações pendentes), monta o texto genérico e envia. Usar uma biblioteca de Web Push que rode no Deno com Web Crypto (por exemplo, `@negrel/webpush`); a biblioteca `web-push` do Node.js não roda no ambiente das Edge Functions. Resposta 404 ou 410 do serviço de push: apagar a inscrição.
6. **Agendador**: `pg_cron` no Supabase chamando a função uma vez por dia (por exemplo, às 18h, para os lembretes de véspera) e a cada hora (prazos de evolução).
7. **Testes**: RLS da tabela nova (ninguém lê a inscrição de outra pessoa); nenhum texto de notificação com nome ou termo clínico (o teste procura os nomes do JSON nos textos gerados); permissão negada; navegador sem suporte; "Sair" apaga a inscrição.
8. **Opcional**: mandar a mensagem no formato do Web Push declarativo, para o Safari mostrar mesmo sem o service worker.

## Fontes consultadas (29/11/2026)

- WebKit, *Meet Declarative Web Push*: https://webkit.org/blog/16535/meet-declarative-web-push/
- WebKit, *Badging for Home Screen Web Apps*: https://webkit.org/?p=14112
- MDN, *Display a badge on the app icon*: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Display_badge_on_app_icon
- Chrome for Developers, *Badging API*: https://developer.chrome.com/docs/capabilities/web-apis/badging-api
- Chrome for Developers, *Notification Triggers API*: https://developer.chrome.com/docs/web-platform/notification-triggers
- IETF, RFC 8030 (Web Push): https://rfc-editor.org/rfc/rfc8030.html · RFC 8291 (criptografia): https://datatracker.ietf.org/doc/html/rfc8291 · RFC 8292 (VAPID): https://datatracker.ietf.org/doc/html/rfc8292
- Supabase, *Sending Push Notifications*: https://supabase.com/docs/guides/functions/examples/push-notifications
- Google, *Adding your Progressive Web App to Google Play*: https://developers.google.com/codelabs/pwa-in-play
- Guias de terceiros sobre Web Push no iPhone em 2026 (usados só para confirmar o comportamento no iOS 26; conferir com a documentação da Apple antes de implementar): https://progressivewebapps.com/background/ios-web-push/ · https://relaybell.com/blog/ios-web-push-2026

Pontos que vieram só de guias de terceiros e precisam ser conferidos na documentação oficial antes de implementar: o comportamento do iOS 26 ("Abrir como app web" ligado por padrão) e a lista exata de versões do Safari no Mac.
