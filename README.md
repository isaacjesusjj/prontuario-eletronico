# Vinculum — Prontuário Eletrônico da Clínica-Escola de Psicologia

Protótipo funcional do **Projeto Integrador de Curso (PIC)** — Análise e Desenvolvimento de Sistemas, Faculdade de Ciências Médicas da Santa Casa de São Paulo, 2º semestre de 2026.

**Site:** https://isaacjesusjj.github.io/prontuario-eletronico/ (sistema da clínica)
**Demonstração:** https://isaacjesusjj.github.io/prontuario-eletronico/demo/ (dados fictícios e contas de demonstração; é o endereço do QR Code da apresentação)

**Grupo:** Daniel Dantas, Dilson Rodrigues e Isaac de Jesus Lima.

> ⚠️ **Protótipo acadêmico, pronto para ligar o banco.** Todos os dados são fictícios. Hoje os dados ficam no navegador; o banco (PostgreSQL no Supabase) já tem schema, migração e testes prontos em [`banco/`](banco/README.md). A troca é uma linha em `js/config-banco.js`.

---

## O problema

Na clínica-escola, os registros são feitos em papel, e muitos pacientes vêm à primeira sessão e não voltam. Não existe hoje um jeito de saber **por que** eles abandonam o tratamento.

## A solução

O Vinculum acompanha o paciente da fila de espera até o encerramento, com a supervisão presente em cada registro:

- **Fila de espera online** com aviso de urgência (SAMU 192, CVV 188), validação de CPF, telefone e data de nascimento, e regra para menores (responsável legal autoriza).
- **CPF já cadastrado:** o formulário público não revela (mesma mensagem para todos); a equipe vê a duplicidade na fila e, na triagem, o novo caso é ligado ao cadastro existente.
- **Triagem e cadastro** com consentimentos separados por finalidade, cada um com data, responsável e versão do termo; revogar vira novo registro.
- **Alocação:** a direção monta os grupos e encerra os vínculos no fim do semestre; o supervisor forma duplas ou trios; o técnico aloca os pacientes (só com contrato terapêutico registrado).
- **Prontuário do caso:** anamnese, demanda e objetivos com versões, evoluções (com modelo de sessão e de acolhimento), anexos com upload real e cópia em PDF.
- **Documentos psicológicos (Res. CFP 06/2019):** declaração, atestado, relatório, laudo e parecer, cada um com as suas seções; prazo de validade; declaração sem termo clínico; laudo só com avaliação psicológica; impressão com páginas numeradas e protocolo de entrega; registro da entrega e da devolutiva; anulação com motivo.
- **Comunicações e compartilhamentos:** tudo o que é passado a terceiros fica registrado com data, destinatário, finalidade e fundamento; quebra de sigilo só pela supervisão ou pela técnica; o paciente vê com quem os dados dele foram compartilhados (LGPD, art. 18, VII).
- **Busca de paciente** no item "Buscar" (só entre os casos que a pessoa pode ver, sem o nome no endereço da página) e **contato de emergência** no cadastro.
- **Evolução com validação:** rascunho → enviada → validada (assinatura do estagiário e do supervisor, com hash do texto) → bloqueada. Correção só por adendo.
- **Fluxo de abandono:** duas faltas seguidas sem justificativa abrem o registro de contato e motivo antes de liberar a vaga.
- **Agenda com sala**: cada sessão tem sala, e a mesma sala não recebe duas sessões que se sobrepõem; filtro por sala para ver a ocupação.
- **Gráfico de atendimentos por mês** no painel e nos indicadores (presença, falta justificada e falta sem justificativa), feito sem biblioteca de terceiros, com legenda, detalhe pelo teclado e tabela com os números; cores conferidas para daltonismo, também no alto contraste.
- **Agenda em calendário** (dia, semana, mês e lista) e **lembretes** por WhatsApp ou e-mail, sem conteúdo clínico e só com autorização.
- **Acesso do paciente:** pedido de cópia, conferência de identidade e **link de leitura temporário** (72 h, confirma a data de nascimento, o sistema guarda só o hash).
- **LGPD:** aviso de privacidade, termos de uso, termo de sigilo no primeiro acesso, "Meus dados" do paciente (direitos do art. 18) e fila de pedidos com prazo.
- **Risco e segurança:** avaliação de risco no caso (tipo, nível e condutas), com ciência da supervisão; notificação compulsória registrada pelo supervisor, com órgão, lei e prazo à vista; plano de segurança feito com o paciente, que ele lê no portal. Na cópia ao responsável de criança ou adolescente, o relato de violência fica de fora.
- **Revisor de escrita clínica** (sem inteligência artificial; o texto não sai do navegador): aponta juízo de valor, linguagem estigmatizante, dado que identifica alguém e falta de plano. "Ver como o paciente lê" mostra o registro como sai na cópia.
- **Privacidade:** a técnica registra o motivo antes de abrir o conteúdo clínico de caso que não é da equipe dela; o paciente vê "quem acessou o seu prontuário"; modo discreto (iniciais no lugar de nomes) e "Cobrir tela".
- **Faltas avisadas pelo paciente** pelo portal, com motivo de lista fechada, que viram indicador. Relato urgente no formulário público mostra os contatos de crise e sobe na fila. Evolução atrasada (mais de 48 h) aparece no painel.
- **Transição de semestre:** no fim do estágio, o estagiário escreve o **resumo de transferência** (o rascunho já vem com período, sessões, demanda e objetivos tirados do prontuário) e a supervisão valida. A **passagem do caso** para a nova dupla tem lista de conferência, exige o paciente avisado e o resumo validado (ou uma justificativa) e fica registrada; a dupla anterior perde o acesso e o prontuário continua inteiro. Os casos sem dupla ativa aparecem no painel.
- **Contas:** a direção gera senha provisória e desativa ou reativa contas da equipe; a técnica cria e cuida do acesso do paciente ao portal.
- **Segurança:** senhas só como hash (PBKDF2, 600 mil iterações), política de senha do NIST (15 caracteres, sem regra de símbolo), senha provisória com troca obrigatória, bloqueio progressivo por tentativas (30 s até 15 min), **verificação em duas etapas** (código do aplicativo autenticador e códigos de recuperação), sessão que encerra por inatividade com aviso (o texto em edição vira rascunho), auditoria com cadeia de hash verificável, filtros e exportação em planilha, aviso de último acesso e tentativas sem sucesso depois do login. No banco, as mesmas regras valem para quem chamar a API direto.
- **Feito para celular e tablet:** barra de navegação embaixo (até 5 itens; o resto fica em "Mais"), topo curto com o menu da conta, campos e botões com área de toque grande, abas do prontuário que rolam para o lado. No computador, a navegação vira uma coluna à esquerda.
- **Acessibilidade** (ABNT NBR 17225 / WCAG 2.2 AA): pular para o conteúdo, A−/A+, alto contraste, VLibras (no menu da conta), erros ligados aos campos, títulos por tela. Telas conferidas com axe-core, também no celular, sem violações.
- **Indicadores agregados:** pacientes atendidos, taxa de retorno, média de sessões, motivos de abandono e de falta avisada, casos ativos e espera na fila.

As regras e as normas de onde elas vêm estão no próprio site, em **Regras e leis** (`#/regras`).

## Como usar

- **Online:** para conhecer, abra a **demonstração** (`/demo/`): dados fictícios, só no navegador, com as contas de demonstração já abertas na entrada. O endereço principal é o sistema da clínica: com o banco ligado, só entra quem tem conta.
- **No computador:** abra a pasta no VS Code com a extensão **Live Server** (ou rode `python -m http.server` e acesse `http://localhost:8000`). Com dois cliques no `index.html` o navegador bloqueia a leitura do JSON e a criptografia.
- Antes de apresentar, use **"Restaurar dados de demonstração"** na tela de entrada.

### Contas de demonstração

Senha de todas: **`demonstracao2026`** (no JSON só existe o hash). Na tela de login, clicar numa conta preenche o usuário e a senha.

| Perfil | Quem | Usuário | O que mostrar |
|---|---|---|---|
| Estágio | Bia · Duda · Enzo | `bia.estagiaria` · `duda.estagiaria` · `enzo.estagiario` | Bia ainda não aceitou o termo de sigilo: mostra o primeiro acesso |
| Supervisão | Helena (Grupo A) · Rafael (Grupo B) | `helena.supervisora` · `rafael.supervisor` | Valida ou devolve evoluções; orientações fora do prontuário; risco e notificação (casos c03 e c04) |
| Psicologia técnica | Ana Lúcia | `ana.tecnica` | Fila (inscrição i05 com CPF já cadastrado), triagem, acesso do paciente, pedidos LGPD, auditoria |
| Paciente | Paciente Exemplo 01 | `paciente01` | Confirma sessão, pede cópia, "Meus dados" |
| Direção do curso | Marta | `marta.direcao` | Indicadores, grupos, importar estudantes, encerrar vínculo |

Também existem `caio.estagiario`, `lia.estagiaria`, `fabio.estagiario`, `gabi.estagiaria`, `hugo.estagiario` (sem grupo) e `iara.estagiaria` (vínculo do semestre passado, encerrado: entra, mas não vê casos).

**Datas da demonstração:** os dados foram escritos como se hoje fosse 06/11/2026 (`_meta.dataBase`). O site desloca todas as datas para que esse dia vire o dia de hoje; assim, no dia da apresentação, a sessão "de hoje" e as próximas sessões continuam corretas. A migração para o banco (`banco/migrar_json.py`) desloca do mesmo jeito.

O roteiro da apresentação está em [`docs/roteiro-apresentacao.md`](docs/roteiro-apresentacao.md). O resumo das melhorias de novembro, com o que validar e com quem, está em [`docs/relatorio-final.md`](docs/relatorio-final.md).

## Estrutura

```
index.html                  página única; carrega os scripts na ordem
manifest.webmanifest        nome, cores e ícones do Vinculum instalado como aplicativo
sw.js                       abre o site sem internet (cópia só dos arquivos do próprio site)
css/estilo.css              identidade visual (verde da FCMSCSP), celular primeiro, alto contraste
fontes/                     fonte Public Sans servida pelo próprio site (licença SIL OFL)
img/                        logotipo da Faculdade (uso autorizado para o projeto) e ícones do aplicativo (icone-*.png)
dados/dados-iniciais.json   dados fictícios: uma coleção por tabela do banco, + _config (listas e regras)
js/config-banco.js          ÚNICO lugar para trocar o JSON pelo banco
js/repositorio.js           camada de dados: toda gravação passa por aqui
js/adaptador-supabase.js    adaptador do PostgreSQL/Supabase (desligado até a migração)
js/dados.js                 lê o JSON, configuração e datas relativas
js/seguranca.js             SHA-256, hash de senha (PBKDF2), política de senha, tokens, código da verificação em duas etapas, proteção contra moldura
js/cofre.js                 criptografia do que fica no navegador (AES-GCM 256, chave não exportável)
js/estado.js                sessão, login (com duas etapas), bloqueio progressivo e auditoria encadeada
js/validadores.js           CPF, telefone, e-mail, datas, arquivos, máscaras e erros acessíveis
js/arquivos.js              upload real (IndexedDB cifrado hoje; Supabase Storage com o banco)
js/permissoes.js            regras de acesso e de negócio (iguais às políticas RLS do banco)
js/ui.js, acessibilidade.js topo (relógio, sino de avisos e menu da conta), navegação (barra embaixo ou coluna), A−/A+, contraste, VLibras
js/privacidade.js           modo discreto e "Cobrir tela"
js/aplicativo.js            instalar na tela inicial, abrir sem internet, aviso de conexão, caixas de texto que crescem
js/movimento.js             animações curtas na troca de tela, no menu da conta, no "Ver mais" e no gráfico
js/revisor.js               revisor de escrita clínica (regras em _config.revisorEscrita)
js/telas-*.js               telas (entrada, painéis, prontuário, risco e segurança, gestão, agenda, conta, LGPD)
js/acoes.js                 o que cada botão e formulário faz
js/inicio.js                rotas (#/rota), primeiro acesso, inatividade e inicialização
banco/                      schema PostgreSQL, migração JSON → banco, testes e projeção
testes/                     testes automáticos do site (Playwright + axe-core)
ferramentas/validar_json.py confere o JSON antes de migrar
ferramentas/gerar_icones.py gera os ícones do aplicativo a partir do ícone da aba
ferramentas/gerar_capturas.py gera as capturas da janela de instalação (contas de demonstração, modo discreto)
apresentacao/               apresentação final da banca (slides, vídeos e notas do orador), aberta em /apresentacao/
docs/                       banco de dados e projeções, roteiro, diagramas (DER, navegação, casos de uso), LGPD, baixa fidelidade, notificações no celular
```

Decisões técnicas: HTML, CSS e JavaScript puros, sem frameworks nem build; scripts clássicos; caminhos relativos; layout responsivo; sem chamadas a servidores de terceiros; política de segurança de conteúdo (CSP) no `index.html`.

## Banco de dados

PostgreSQL no Supabase (região São Paulo). Projeção (conta em `banco/projecao.py`, com as 32 tabelas): ~109 MB por ano no cenário atual (800 estudantes, 400 pacientes por semestre) e ~2,1 GB em 20 anos de guarda, mais ~2,9 GB de anexos; cabe no plano Pro (8 GB de banco). **Tudo organizado em [`docs/banco-de-dados.md`](docs/banco-de-dados.md)**: como o JSON vira o banco, as tabelas por assunto, o que o banco garante, quem vê o quê, projeções por cenário, planos e custos, guarda dos dados e próximo passo. O passo a passo para ligar está em [`banco/README.md`](banco/README.md). Opções **gratuitas** (e se o próprio JSON aguentaria) em [`docs/opcoes-gratuitas.md`](docs/opcoes-gratuitas.md).

## Testes

| O quê | Como rodar | Resultado |
|---|---|---|
| Site: regras, validadores, segurança, LGPD, acessibilidade | `python testes/testar_site.py` | [`testes/resultado-testes.md`](testes/resultado-testes.md) — 601 de 601 |
| Banco: schema, migração, imutabilidade, RLS por perfil, regras contra o uso direto da API, MFA, auditoria | `cd banco && python3 migrar_json.py && node testar_banco.mjs` | [`banco/resultado-teste.md`](banco/resultado-teste.md) — 224 de 224 |
| JSON antes de migrar | `python ferramentas/validar_json.py` | 0 problemas |

Preparação: `pip install playwright`, `cd testes && npm install` e `cd banco && npm install`. No GitHub, os três testes rodam sozinhos a cada envio (aba **Actions**, arquivo `.github/workflows/testes.yml`).

## Registro de correções em relação à Etapa 1

Mudanças feitas pelo grupo ao validar os requisitos da Etapa 1. **Devem ser confirmadas com o cliente.**

| O que estava | O que ficou | Por quê |
|---|---|---|
| Direção do curso via todos os prontuários, documentos e dados de pacientes | Direção vê só indicadores agregados e grupos de estágio | Sigilo (Código de Ética) e princípio da necessidade (LGPD) |
| Tabela permitia ao Psicólogo Técnico editar/remover evolução | Ninguém edita ou apaga evolução validada; correção só por adendo | Coerência com o próprio requisito de imutabilidade da Etapa 1 |
| Evolução salva pelo estudante, sem revisão | Ciclo com validação e assinatura do supervisor | Res. CFP 01/2009, art. 3º, e Res. CFP 05/2025, art. 19 |
| Técnico "autorizava" o acesso do paciente | O sistema registra o pedido, confere a identidade e entrega | O prontuário é de acesso irrestrito ao paciente (Res. CFP 05/2025, art. 13) |
| Testes psicológicos anexados ao prontuário e incluídos no PDF | Testes numa área restrita, fora do prontuário e do PDF | Res. CFP 05/2025, art. 14, e Res. CFP 01/2009 |
| Local das orientações de supervisão não definido | Registro de supervisão separado, fora do prontuário e do PDF | Res. CFP 05/2025, art. 17 |
| Duas faltas → realocar outro paciente | Duas faltas sem justificativa abrem o fluxo de contato e motivo; só então a vaga é liberada | Ataca a dor principal do cliente: saber por que o paciente não volta |
| Supervisor acessava "todos os casos" | Supervisor acessa os casos dos seus grupos | Princípio da necessidade; a técnica responsável continua vendo todos, com auditoria |
| Alocação com três responsáveis diferentes | Direção monta grupos; supervisor forma duplas/trios; técnico aloca pacientes | Inconsistência entre requisitos, casos de uso e funcionalidades |
| Escalabilidade: "800 usuários simultâneos" × "800 estudantes" | Tratado como 800 estudantes cadastrados no total | Os dois números da Etapa 1 se contradiziam (validar com o cliente) |
| Chat paciente–psicólogo e notificações (no protótipo v1) | Sem chat; lembretes sem conteúdo clínico | Mensagens de crise poderiam ficar sem ninguém olhando |
| Fila de espera sem orientação de urgência | Aviso de urgência e de privacidade no formulário público | Quem está em risco não pode esperar a fila |

**Sugestão para validar com o cliente:** perda de vaga também com 3 faltas intercaladas sem justificativa (regra comum em clínicas-escola).

## Registro de correções do protótipo (novembro de 2026)

Falhas encontradas na revisão do protótipo e corrigidas. Os commits do branch `andamento-06-11` detalham as nove primeiras; a última (datas na migração do banco) é de 29/11/2026.

| O que estava | O que ficou | Por quê |
|---|---|---|
| Pela API, sem passar pelas telas, dava para mudar o próprio perfil para técnico, gravar evolução já "validada", pedir a cópia de outro paciente e retroagir datas | O banco recusa: triggers com as regras de transição, só a coluna `senha_provisoria` muda na própria conta, hora carimbada pelo servidor, hash da assinatura conferido | A regra precisa valer no banco, não só na tela (o site pode ser contornado) |
| Encerramento manual deixava encerrar por abandono sem a tentativa de contato | Abandono só pelo fluxo de faltas; encaminhamento exige o serviço de destino; evolução pendente impede encerrar | O motivo do abandono é o dado que o cliente mais quer |
| Conflito de agenda só com a mesma hora exata | Conflito pela duração da sessão (50 min) | Duas sessões às 14h e 14h30 se sobrepunham |
| Bloqueio de login sempre de 30 s | Bloqueio progressivo (30 s, 60 s, 2 min... até 15 min) | Dificulta adivinhar senha sem atrapalhar quem só errou uma vez |
| Adaptador do Supabase com 8 falhas que só apareceriam com o banco ligado (inclusão sempre falhava, hora sem fuso, token sem renovação, erro com dados no console...) | Corrigido e testado contra um servidor simulado | O banco precisa funcionar na primeira vez que for ligado |
| Risco identificado na triagem virava só um texto na auditoria | Avaliação de risco no caso, com ciência da supervisão, notificação e plano de segurança | Ninguém era avisado nem acompanhava o risco |
| A tela de login prometia senha provisória, mas não havia como gerar | Direção e técnica geram senha provisória e cuidam das contas | Promessa da tela sem função por trás |
| No alto contraste, o aviso flutuante ("toast") ficava com letra branca em fundo branco | Fundo preto, letra branca e borda amarela | Justamente quem precisa do contraste não lia as confirmações |
| Campos escondidos que apareciam (29/11, Bloco 5): o "Serviço para onde a pessoa foi encaminhada" da triagem e o "Sou responsável legal e autorizo" da inscrição apareciam sempre, porque o estilo do campo (`display: flex`) vencia o atributo `hidden` | Regra `[hidden] { display: none !important; }` no `css/estilo.css`: o que está escondido fica escondido | Adulto via a autorização de responsável e a técnica via um campo obrigatório que não se aplicava |
| Técnica abria qualquer prontuário sem registro do porquê | Motivo registrado antes de abrir o conteúdo clínico de caso que não é dela | Princípio da necessidade (LGPD, art. 6º, III) e prestação de contas ao paciente |
| O teste do banco falhava desde 18/11/2026 sem ninguém mexer no banco: a migração copiava as datas do JSON sem deslocar, e a sessão `s32` ("futura", de 18/11) virou passado, então o paciente já não podia avisar a falta. No GitHub, o Actions ficou vermelho e o teste do site nem rodava | O `migrar_json.py` anda as datas pela mesma regra do site (`js/dados.js`): a diferença entre hoje (fuso de São Paulo) e `_meta.dataBase`, menos a data de nascimento. Resultado conferido igual ao do site; o teste passa também simulando outras datas (virada do ano às 22h30, 29/02/2028) | A demonstração do banco não pode "envelhecer": site e banco mostram o mesmo dia |

## Redesenho Vinculum (novembro de 2026)

Pedido do grupo: visual mais limpo, identidade da Faculdade Santa Casa, foco em celular e tablet e menos redundância. Os testes do site ganharam a etapa "navegação e identidade".

| O que estava | O que ficou | Por quê |
|---|---|---|
| Nome Vínculo | **Vinculum** ("laço", em latim), no site e em todos os documentos; o endereço do site continua o mesmo | Decisão do grupo |
| Lilás e dourado, duas fontes (serifa nos títulos) | Verde da FCMSCSP (`#007931`), uma fonte só (Public Sans), fundo claro, logotipo da Faculdade na entrada, no "Sobre" e nos documentos impressos | Identidade da instituição; menos peso visual e menos arquivos para baixar |
| No celular, topo com 9 botões ocupava um terço da tela | Topo de 56 px: marca e um botão da conta, que abre modo discreto, cobrir a tela, tamanho do texto, contraste, Libras, Minha conta e Sair | O conteúdo aparece logo na primeira tela |
| Menu em faixa que rolava para o lado, no alto | Barra fixa embaixo, ao alcance do polegar (até 5 itens; o resto em "Mais"); no computador, coluna à esquerda | Padrão de aplicativo de celular; o técnico tinha 10 itens numa faixa |
| Painel com até 5 avisos coloridos empilhados, 3 a 4 cartões de número e cartões que repetiam o menu | Uma linha de números, uma lista única de "Pendências" (cada item diz o que fazer) e as próximas sessões | Menos coisa para ler; nada importante fica escondido |
| Prontuário com 8 abas em 4 linhas no celular | 6 abas que rolam para o lado: Resumo, Evoluções, Risco, Sessões, Documentos e Área restrita (supervisão + avaliação psicológica, que ficam fora do prontuário); encerramento por um botão no fim do Resumo | O encerramento é usado uma vez por caso; supervisão e avaliação têm a mesma regra (fora da cópia do paciente) |
| Técnica com "Acesso do paciente" e "Pedidos LGPD" em itens separados | Um item, "Pedidos", com as duas partes lado a lado | São os dois tipos de pedido do paciente |
| Campo de busca no menu, em toda tela | Página "Buscar" | Um lugar só; no celular não cabia no menu |
| Entrada com 2.900 px de altura no celular | Entrada curta: login, contas de demonstração em grade de duas colunas e a fila de espera | O que importa aparece sem rolar |
| Rótulos e cabeçalhos de tabela em caixa alta | Texto normal, selos arredondados | Caixa alta é mais difícil de ler |
| Campos com letra de 15,5 px | Campos com 16 px e 44 px de altura | Abaixo de 16 px o iPhone dá zoom ao tocar no campo; 44 px é o alvo de toque recomendado |

**Segunda rodada (pedido do grupo, 09/11):**

| O que estava | O que ficou | Por quê |
|---|---|---|
| Muito branco: topo, cartões e fundo quase todos brancos | Topo verde, fundo esverdeado, rodapé verde-escuro; os cartões brancos se destacam do fundo | Identidade mais presente e telas menos "lavadas" |
| Logotipo da Faculdade acima do Vinculum, do mesmo tamanho | Vinculum em destaque numa faixa verde e o logotipo da Faculdade menor, embaixo, na versão branca oficial da Faculdade | O sistema é o produto; a Faculdade assina embaixo. O arquivo do logotipo tem 303 × 85 px: em até 32 px de altura ele fica nítido também em celular de tela densa |
| **Libras não funcionava** | VLibras 7 carregando e o avatar sinalizando (testado de verdade no navegador) | O VLibras mudou na versão 7: o endereço do gov.br agora redireciona para o jsDelivr, que a política de segurança do site bloqueava. A política libera agora o gov.br e só o caminho do VLibras no jsDelivr; o estatístico de uso que vem com o VLibras (PostHog, nos EUA) continua bloqueado |
| "Esqueceu a senha?" era um parágrafo longo dentro do login | Link "Esqueci minha senha" logo abaixo da senha, que abre uma tela curta: quem gera a senha provisória (equipe: coordenação; paciente: psicóloga técnica). Com o banco ligado, a mesma tela manda o link por e-mail, com a mesma resposta exista ou não a conta | Login mais curto e instrução mais clara |
| Nomes do grupo só numa linha pequena no fim da entrada | Quadro "Quem fez o Vinculum" na entrada e os nomes no rodapé de todas as telas | Crédito à vista |
| Abas e itens sem explicação | Uma frase sob as abas do prontuário dizendo o que há em cada uma; explicação curta em cada item do "Mais"; frase sob o título das telas principais | Quem chega agora entende cada parte sem perguntar |

O VLibras envia ao serviço do Governo Federal o texto que a pessoa toca para traduzir. O site avisa isso na hora e na declaração de acessibilidade, e recomenda não traduzir texto do prontuário (registrado também em `docs/lgpd.md`).

Os 5 pedidos de confirmação continuam: restaurar dados, falta sem justificativa, encerrar estágio, desativar conta e desligar a verificação em duas etapas. Todos protegem ações difíceis de desfazer. Desde 14/11 aparecem num diálogo do próprio Vinculum (`PEP.ui.confirmar`, em `js/ui.js`), não mais na janela do navegador: segue o visual e o alto contraste, o foco começa em "Cancelar" e Esc cancela.

## Revisão técnica independente (novembro de 2026)

Revisão de todo o projeto, com autonomia para corrigir. Relatório completo, com a tabela de achados, em [`docs/revisao-tecnica.md`](docs/revisao-tecnica.md).

| O que estava | O que ficou | Por quê |
|---|---|---|
| Várias ações conferiam só "quem é", não "em que estado está": pelo console dava para encerrar por abandono sem faltas, trocar a dupla sem a passagem, reabrir caso encerrado, triar a mesma inscrição duas vezes | Cada ação repete as condições que a tela usa para mostrar o botão (estado do caso, listas do `_config`, permissão); o banco ganhou os gatilhos equivalentes | Regra que mora só na tela não é regra |
| A direção lia nomes de pacientes ao encerrar um estágio | O aviso diz só quantos casos ficam sem dupla | A direção vê só números, nunca prontuário |
| O paciente "avisava" falta depois do horário da sessão | Aviso só antes da data **e** da hora | A falta virava justificada e saía do fluxo de abandono |
| O termo buscado ficava para a próxima pessoa na mesma aba | Memória das telas zerada na troca de usuário | Computador compartilhado na clínica |
| Ações funcionavam antes de aceitar o termo de sigilo | Antes do termo (e da troca da senha provisória), só as ações do primeiro acesso | Res. CFP 05/2025, art. 10, III |
| Qualquer um gravava "Gerou cópia" na auditoria de caso alheio, e o paciente via em "Quem acessou" | Evento só sobre caso que a pessoa vê (site e banco) | A trilha é prova; evento falso a polui |
| "Pular para o conteúdo" levava a "Página não encontrada" | Leva o foco ao conteúdo sem mudar o endereço | Quem usa teclado perdia a tela |
| Texto em 150% no celular empurrava a tela para o lado | Sem rolagem lateral em nenhuma tela (320 e 390 px) | WCAG 1.4.4 e 1.4.10 |
| Três regras centrais sem teste que as protegesse (achado por teste de mutação) | Testes novos; site 389 → 417, banco 174 → 201 | Teste que não falha quando a regra quebra não prova nada |

## Visual sem "cara de IA" (novembro de 2026, branch `visual-sem-cara-de-ia`)

Auditoria com o método da skill "tirar cara de IA". A base já estava boa: cores em variáveis, uma fonte própria, alvos de 44 px e rótulos ligados aos campos. O grupo votou item a item e trocou 6 dos 7 pontos; a saudação "Olá, Bia" ficou.

| O que estava | O que ficou | Por quê |
|---|---|---|
| ✓ ✗ ! como marca na lista da passagem do caso | Ícones desenhados, do mesmo conjunto do menu | O símbolo de texto muda de aparelho para aparelho |
| Travessão (—) no meio de ~30 frases | Ponto, dois-pontos, vírgula ou "·" | É o sinal de texto mais típico de conteúdo gerado por máquina |
| "—" sozinho em campo vazio | "não informado", "sem sala", "ainda sem dupla", "Não se aplica"... | O leitor de tela lê "travessão"; a palavra diz o que falta |
| Confirmação na janela cinza do navegador | Diálogo do próprio Vinculum (`PEP.ui.confirmar`) | Segue o visual e o alto contraste; foco em "Cancelar"; Esc cancela |
| "Quer ser atendido(a)?", "Supervisor(a)", "Psicólogo(a) técnico(a)" | "Quer atendimento?", "Supervisão", "Psicologia técnica"; o cargo da pessoa no menu da conta | Mais natural de ler |
| Ficha de identificação em parágrafos, com linha em branco no meio | Rótulo e valor, em duas colunas no computador | Leitura rápida, sem buraco |

## Aplicativo e animações (novembro de 2026, branch `app-e-movimento`)

Ferramentas reaproveitadas de outro projeto do Isaac (um app de equipe para loja), adaptadas às regras do Vinculum (prontuário, LGPD e acessibilidade). O visual continua o mesmo: verde da FCMSCSP, Public Sans e o mesmo desenho dos anéis.

| O que estava | O que ficou | Por quê |
|---|---|---|
| Só um site: no celular, abre sempre pelo navegador | Instala na tela inicial como aplicativo (`manifest.webmanifest`, ícones em `img/`); no Chrome, no Edge e no Android aparece "Instalar o Vinculum" no menu da conta | Estagiário e supervisor usam mais o celular: o ícone abre direto, sem a barra do navegador |
| Sem internet, o site não abre | O `sw.js` guarda uma cópia dos arquivos do próprio site e abre por ela quando a internet cai; com internet, tudo vem sempre da rede (a versão mais nova) | Sinal ruim dentro da clínica. A cópia **nunca** tem dado de outro endereço: com o banco ligado, os dados dos pacientes não ficam guardados nela |
| Sem aviso quando a internet cai | Faixa "Sem internet" logo abaixo do topo; quando volta, aviso "Conexão de volta" | A pessoa sabe se o que fizer vai ser salvo (com o banco, só com conexão) |
| Telas trocam de uma vez | Troca de tela com os blocos subindo em sequência; menu da conta desce do botão; "Ver mais" desliza; colunas do gráfico crescem; diálogo e avisos sobem; o botão afunda ao toque; o alto contraste muda as cores suave | Mostra o que mudou e de onde veio. Só anima depois de uma ação da pessoa: depois de salvar, nada se mexe (a pessoa não perde o lugar). A "Cortina" nunca anima: precisa esconder na hora |
| Sem opção de desligar animação dentro do site | "Reduzir movimento" no menu da conta, junto do contraste e do tamanho do texto; com a opção do aparelho ligada, nada anima | WCAG 2.3.3 e quem tem labirintite ou enxaqueca. A escolha fica guardada no navegador |
| Caixa de texto do tamanho fixo, com rolagem dentro | A caixa cresce com o texto e nunca fica menor do que foi desenhada | Evolução e anamnese longas ficam inteiras na tela para revisar |
| Barra do celular sempre verde | Fica preta no alto contraste | Acompanha o tema |
| Botão da conta clareava ao passar o mouse e com o menu aberto: nome em branco com contraste 4,4:1 e 3,8:1 | Escurece o verde: passa de 7:1 | Correção de acessibilidade (WCAG 1.4.3, mínimo 4,5:1), achada pelo teste novo |

Ficaram de fora, de propósito, ferramentas do outro app que não combinam com prontuário: **desfazer** (no prontuário nada é apagado; correção é por adendo), **registro de erros dos aparelhos** (precisaria de tabela nova no banco: fica como próximo passo), **foto nas tarefas, relatório de uso, aniversários e resumo da semana** (são da rotina de loja), **abertura animada com a marca** (atrasaria a entrada) e **bloquear o zoom no aplicativo instalado** (impediria ampliar o texto, WCAG 1.4.4).

Testes novos (etapa `aplicativo_e_movimento`, 28 verificações): manifesto e ícones, abrir sem internet pela cópia guardada (e só com arquivos do próprio site), aviso de conexão, botão de instalar, animação só depois de ação da pessoa, "Reduzir movimento" (no menu e no aparelho), caixa de texto que cresce e cor da barra. O axe-core passou a conferir a tela depois que as animações terminam, como a pessoa lê.

## Melhorias da auditoria (a partir de 29/11/2026, em blocos)

A auditoria de 29/11 deu 79/100 e separou as melhorias em 11 blocos pequenos, cada um com commit, testes e publicação próprios. Meta do celular: telas de uso diário em até 2,5 alturas de tela (etapa de teste `telas_no_celular`).

| Bloco | O que estava | O que ficou | Por quê |
|---|---|---|---|
| 1. Sessões no celular | A aba Sessões tinha 6,3 alturas de tela: tabela de cinco colunas que, no celular, virava blocos com rótulos empilhados, e até quatro botões por sessão (e um "Ações" vazio nas passadas) | **2,2 alturas de tela.** "Próximas sessões" (de hoje em diante e as passadas sem presença) com uma linha por sessão; "Histórico (n sessões)" recolhido. Presente, Falta e Falta justificada num controle só (grupo), e só a partir do dia da sessão: antes dele, só a falta justificada (a regra do sistema). Lembrete virou link de texto. Nas outras tabelas, no celular, rótulo e valor na mesma linha, célula vazia escondida e papéis de tabela para o leitor de tela | Corrige a regressão da rodada anterior; a aba é usada todo dia pelo estagiário |
| 2. Evoluções e abas do caso | Todas as evoluções abertas, com o texto inteiro (5,4 alturas de tela no celular); o lembrete de como escrever no topo, para todos; no celular, as abas que não cabiam (Documentos, Área restrita) ficavam fora da tela sem sinal nenhum | **"Em andamento"** (rascunho, enviada, devolvida) sempre à vista; **"Validadas"** com só a última aberta (traz o plano da sessão anterior) e as outras em "Ver anteriores (n)": supervisora 2,0 alturas de tela; estagiária com o rascunho aberto 2,7 (a meta de 2,5 fecha no Bloco 3, com o cabeçalho em uma linha). O lembrete foi para dentro de "Nova evolução". A faixa de abas rola até a aba atual e esmaece a ponta que tem mais abas | O que precisa de ação fica primeiro; o histórico continua a um toque |
| 3. Resumo e cabeçalho do caso | Resumo com 4,9 alturas de tela: anamnese inteira, tabela de consentimentos e passagem do caso sempre abertas; ficha em uma coluna; cabeçalho em cinco linhas | **2,4 alturas de tela.** Anamnese com Demanda e Objetivos à vista e o resto em "Ver anamnese completa"; **Consentimentos** e **Passagem do caso** recolhidos, abrindo sozinhos quando há pendência (falta um consentimento obrigatório; passagem em andamento), e fechados já dizem o essencial ("4 de 5 concedidos", "veio da Dupla 2 em…"); ficha em duas colunas também no celular; cabeçalho com "‹ Casos" na linha do nome e quem atende na linha da idade (de 150 para 119 px). Evoluções da estagiária com o rascunho aberto: 2,6 | O caso abre no que importa para o atendimento; o resto continua a um toque. O selo de risco já aparecia em todas as abas |
| 4. Proteção contra perda de dados | Com duas abas abertas, a última a gravar apagava o que a outra tinha feito; cópia que não abria (ou de versão antiga) era trocada pelos dados de demonstração sem aviso; triagem interrompida perdia tudo | A aba abre na hora o que a outra gravou (se a pessoa está digitando, o texto fica e só os dados por trás são atualizados); aviso claro quando a cópia não abre ou foi substituída por uma versão nova; **rascunho da triagem** guardado por inscrição, que volta quando a técnica retorna, com "Descartar rascunho" | Nada se perde calado. O rascunho fica só na memória da sessão: dado pessoal não vai para o aparelho e some ao sair da conta |
| 5. Triagem em etapas | Triagem e cadastro direto numa página só, com 25 a 28 campos (3,6 alturas de tela no celular); para alocar sem contrato ou com risco sem descrição, o erro só aparecia no fim; o campo "Serviço para onde a pessoa foi encaminhada" aparecia mesmo com o atendimento na clínica | **Quatro etapas** (Identificação, Acolhimento e risco, Consentimentos, Destino), com uma faixa numerada no topo: no celular, a etapa mais longa tem 2,3 alturas de tela. "Continuar" confere a etapa antes de seguir (CPF, aviso de privacidade, demanda, descrição do risco); "Voltar" e a faixa voltam sem conferir. A etapa 4 traz o **resumo para conferir** (com "Alterar" em cada etapa) antes de "Concluir triagem". Se o "Concluir" achar erro, a triagem volta sozinha à etapa do campo. O rascunho lembra a etapa. O alerta de risco aparece só quando há risco; o grupo some quando o encaminhamento é externo; "Marcar como duplicada" foi para o aviso de duplicidade | Uma decisão por vez e o erro na hora, perto do campo. É o mesmo formulário (só a etapa atual aparece): as regras do "Concluir" e o caso que nasce continuam iguais |
| 6. Textos do paciente, da inscrição e das mensagens | Inscrição numa página só, com o aviso de urgência em três linhas e o de protótipo no topo; o campo do responsável legal para todos; "Meus dados (LGPD)" cheio de artigos de lei no meio do texto, tabela de autorizações que no celular virava blocos longos (4,2 alturas de tela); "Sem permissão." sem dizer o que fazer | **Inscrição em 2 etapas** (Seus dados; O atendimento), 1,7 altura de tela cada no celular: no topo, só "É urgente?" em uma linha; o responsável legal aparece só para menor de 18 anos; o aviso de privacidade e o de protótipo ficam na etapa 2, antes de enviar; Enter na etapa 1 vale como "Continuar"; mensagens de erro dizem o que fazer. **"Meus dados"** em linguagem simples ("O que a clínica guarda", "O que você autoriza", "Quem acessou o seu prontuário") e os artigos num "Saiba mais: o que diz a lei"; autorizações e acessos em lista; "Fazer um pedido" recolhido (3,5 alturas de tela). **Acesso negado** diz o motivo e o próximo passo, conforme o perfil (estagiário: "fale com o seu supervisor"; técnica sem o motivo do acesso: "abra o caso e registre o motivo"; primeiro acesso pendente: o que falta) | Quem lê é o paciente, às vezes em sofrimento: frase curta, sem jargão, e a lei a um toque para quem quer conferir. As etapas usam o mesmo mecanismo da triagem (`PEP.form`) |
| 7. Entrada e navegação | Na entrada, a fila de espera era uma linha no meio da página, abaixo de oito contas de demonstração; o menu da técnica tinha 9 itens; "Duplas e trios" no menu da supervisão; para escrever a evolução de uma sessão, a estagiária abria o caso, a aba Evoluções, "Nova evolução" e escolhia a sessão | **Dois caminhos** na entrada: "Entrar" (equipe e pacientes em atendimento) e "Quero atendimento" (fila de espera), os dois na primeira tela do celular; contas de demonstração recolhidas (um toque abre). Menu da técnica com 8 itens: "Buscar" saiu, porque o campo de busca já está no Início e em Casos (na tela de resultados, "Casos" fica marcado). "Duplas" no menu. **Atalhos:** a sessão de hoje no painel tem "Registrar presença"; com a presença registrada, a sessão ganha "Registrar evolução" (no painel e na aba Sessões), que abre a "Nova evolução" já com a sessão escolhida e o cursor no texto. Capturas da instalação geradas de novo | Quem procura atendimento acha o caminho sem passar pelo login; a tarefa mais repetida do estagiário (sessão → presença → evolução) ficou a dois toques. O atalho só navega: quem grava é a "Nova evolução", com as regras de sempre |
| 8. Telas de gestão | Indicadores sem filtro e sem exportação; contas da equipe numa tabela com dois ou três botões por linha (Estudantes com 4,9 alturas de tela no celular); dupla nova saía "Dupla/Trio/Quarteto 3" e as listas de escolha mostravam só "Dupla 1"; pedido LGPD dizia "responder até" sem dizer quanto faltava | **Indicadores com filtro** de período (tudo, 12, 6 ou 3 meses) e de grupo (a supervisão só vê os dela), a mesma conta no site e no banco (`app.indicadores` com `p_meses` e `p_grupo`). **Exportar** num botão só, que abre a escolha do formato: **planilha do Excel (.xlsx)** com uma aba por tabela, **CSV** (abre em qualquer planilha), **JSON** (o mesmo formato que o banco devolve) e **PDF** (a impressão da tela, com a descrição do filtro). A Auditoria ganhou o mesmo menu (Excel, CSV e JSON). Toda exportação fica na auditoria. **Contas** em lista com uma ação à vista ("Gerar senha provisória"; desativada: "Reativar") e as outras em "Mais ações"; importação recolhida: Estudantes com 3,0 alturas de tela. **Duplas** com quem está nelas ("Dupla 1 · Bia e Caio") e os casos que atendem; dupla nova recebe o próximo número ("Dupla 3"). **Pedidos LGPD** com o prazo legal em cada um ("faltam 2 dias", "vencido há 3 dias"), o mais urgente primeiro, e pendência no painel da técnica a 3 dias do prazo | O que a gestão usa para decidir sai do sistema no formato de quem vai ler, sem nome de paciente. Uma ação por linha deixa a tela leve; as outras continuam a um toque |
| 9. Desempenho da primeira visita | No celular em 4G lento, 6,7 s até a tela pronta na primeira visita, com só 278 KB: os 30 scripts desciam um de cada vez, porque a política de segurança no `<head>` desliga a busca antecipada do Chrome | `defer` em todos os scripts: descem juntos e rodam na mesma ordem. **2,2 s** até a tela pronta no site publicado (LCP 2,9 s, 2,1 s sem a animação de boas-vindas; computador, de 2,1 para 0,6 s). Sem juntar arquivos e sem etapa de montagem: a regra "sem build" continua. Ferramenta `ferramentas/medir_desempenho.py` e relatório `docs/desempenho.md`; o teste confere que os scripts descem numa leva só | A primeira visita é a de quem procura a clínica pelo celular. A causa era a ordem de download, não o tamanho; por isso não foi preciso juntar os scripts (o que pediria uma decisão do grupo) |

## Minimalismo, rodapé, boas-vindas e segurança (29/11/2026, branch `minimalismo-e-seguranca`)

Pedido do grupo: design mais limpo (principalmente no celular), rodapé no lugar, animação ao entrar e ao abrir o site, e um teste de segurança com criptografia onde faltasse. Ficou o que o grupo já tinha decidido: os nomes do grupo na entrada e no rodapé, o logotipo da Faculdade e a frase que explica cada aba do caso.

| O que estava | O que ficou | Por quê |
|---|---|---|
| Rodapé grande, repetindo textos, e no meio da tela quando a página era curta (faixa vazia embaixo) | Rodapé enxuto (quem fez, os links e o encarregado) e sempre no fim da tela: o corpo da página virou uma coluna em que o conteúdo empurra o rodapé | "O rodapé fica saindo do lugar" |
| Cartões com contorno, avisos em caixas coloridas inteiras | Cartões sem contorno, com sombra leve e mais respiro; avisos com fundo suave e uma faixa de cor à esquerda; títulos de seção um pouco menores; textos de apoio mais discretos | Menos "caixas dentro de caixas": o olho vai para o conteúdo (no alto contraste, os contornos voltam) |
| Entrada com um cartão para cada coisa e os nomes do grupo duas vezes | Fila de espera numa linha; "Feito por" numa linha discreta; "Restaurar dados" como link pequeno | A entrada ficou 15% menor no celular |
| Tabelas espremidas no celular (texto quebrando palavra por palavra) | No celular, cada linha vira um bloco, com o nome da coluna em cima de cada dado; no computador nada muda | Consentimentos, auditoria e pedidos legíveis no celular |
| Sem animação ao entrar | Ao abrir o site, os anéis do Vinculum giram e se encaixam e a entrada sobe; ao entrar (login), as boas-vindas: o topo e a barra chegam, os anéis giram, os blocos do painel sobem e os números dão um pulinho | Pedido do grupo; respeita "reduzir movimento" |
| Cópia de trabalho com os prontuários e anexos **em texto aberto** no navegador | **Criptografia AES-GCM de 256 bits** (`js/cofre.js`): chave criada por navegador, não exportável; IV novo a cada gravação; cópia adulterada não decifra; cópia antiga é regravada cifrada | Teste de segurança: era o ponto sem criptografia |
| O site abria dentro de outro (iframe) | Dentro de uma moldura, esconde tudo e só oferece abrir direto | Contra clickjacking (o GitHub Pages não deixa mandar o cabeçalho que proíbe) |

**Teste de segurança (29/11):** texto malicioso em todos os campos de texto, em 26 telas de 4 perfis: nenhum virou HTML (todo texto já passava por `PEP.util.esc`, e a CSP bloqueia script embutido). A CSP já tinha `object-src 'none'`, `base-uri 'self'` e `form-action 'self'`; senhas com PBKDF2 (600 mil iterações), auditoria encadeada por hash, verificação em duas etapas e sessão só na aba continuam. O que faltava era a criptografia do que fica guardado no navegador e a proteção contra moldura: as duas entraram. Limite honesto: a criptografia protege o dado guardado, não a tela aberta (quem está logado vê o que o perfil pode ver). Testes novos: etapa `seguranca_e_criptografia` (10 verificações) e as animações de entrada na etapa `jeito_de_app`.

## Jeito de app e animações por navegação (29/11/2026)

Análise do aplicativo com o Lighthouse (telas públicas, celular): acessibilidade 100, boas práticas 100, SEO 63 de propósito (o site pede para não ser indexado: prontuário não pode aparecer em buscador) e desempenho 80. O que mais pesava era a ordem de carregamento: o JSON só começava a baixar depois de todos os scripts, e até lá a tela ficava em branco.

| O que estava | O que ficou | Por quê |
|---|---|---|
| O JSON começava a baixar só depois dos 24 scripts | Começa junto com eles (`js/dados.js`); a primeira chamada usa esse download, "Restaurar dados" baixa de novo | A primeira tela aparece mais cedo, principalmente em internet lenta |
| Tela em branco até os dados chegarem | "Carregando o Vinculum…" com os anéis pulsando (parados com "reduzir movimento") | A pessoa sabe que está carregando |
| Toda navegação animava a tela inteira | Outra tela ou outro paciente: tela inteira. Outra aba do mesmo caso (ou outra visão da agenda): só o conteúdo, e a aba escolhida dá um pulinho. Semana ou mês seguinte na agenda: o conteúdo vem da direita; o anterior, da esquerda | O que não mudou fica parado: a pessoa não perde o lugar |
| Instalado, o ícone era só um atalho | Atalhos no toque longo do ícone (Agenda e Minha conta); capturas de tela na janela de instalação (feitas com o modo discreto); abrir de novo foca a janela que já está aberta | Como um aplicativo da loja |
| Ícone sem aviso de pendência | Selo com o número de pendências: evoluções a terminar (estagiário), para validar (supervisão) ou pessoas na fila (técnica). Só o número; paciente e direção não têm; apaga ao sair | Funciona no Windows, no macOS e no iPhone/iPad instalados (neste, depois de permitir notificações) |
| Botões com o atraso do "toque duplo para zoom" e o quadrado cinza do toque | Toque imediato (`touch-action: manipulation`; o zoom com dois dedos continua), sem o quadrado cinza; menus e botões não selecionam texto num toque longo | Resposta de aplicativo nativo |
| No aplicativo instalado, puxar a tela para baixo recarregava | Sem "puxar para recarregar" e sem o efeito elástico, só no aplicativo instalado | Recarregar no meio de uma evolução fazia perder o lugar |

Notificações no celular: estudo completo em [`docs/notificacoes.md`](docs/notificacoes.md) (funciona no Android, no iPhone instalado e no computador; precisa do servidor, então entra quando o Supabase for ligado). Testes novos: etapa `jeito_de_app` (12 verificações).

## Sugestões do grupo (novembro de 2026, branch `sugestoes-dilson`)

Pontos que o Dilson levantou ao revisar o projeto (11/11/2026), com o que o grupo decidiu. **As mudanças de requisito devem ser confirmadas com o cliente.**

| Sugestão | O que ficou | Por quê |
|---|---|---|
| A técnica localizar o paciente mais fácil | Campo "Localizar paciente" no painel da técnica e no topo da lista de casos; leva à busca de sempre | No celular, "Buscar" ficava escondido em "Mais". O termo continua só na memória da página, nunca no endereço |
| O supervisor, ao montar as duplas, ver todos os estudantes cadastrados | "Todos os estudantes cadastrados" na tela de duplas, com a situação de cada um (sem grupo, sem dupla, em qual dupla); quem está sem grupo entra direto numa dupla do grupo dele | Antes o supervisor só via quem a direção já tinha posto no grupo. Quem já está numa dupla ou em outro grupo não é puxado: muda pela direção, para o histórico de quem atendeu com quem não se perder |
| O supervisor cadastrar estudantes | A supervisão também importa a turma ou cadastra um por um (tela "Estudantes"). A direção continua cadastrando, colocando no grupo, encerrando o estágio e cuidando das contas da equipe | Decisão do grupo: os dois cadastram. As contas da equipe (senha provisória, desativar) ficam só com a direção |
| A técnica cadastrar paciente que não está na fila | "Cadastrar paciente que não está na fila" na tela da fila: a mesma triagem, com o formulário vazio, o período de preferência e a confirmação de que o aviso de privacidade foi explicado. A inscrição nasce com origem "equipe" e já sai triada (não aparece na fila) | Procura presencial e encaminhamento da rede. Tudo é conferido antes de gravar; quem já está na fila é mandado para a inscrição dele |
| Dupla, trio ou quarteto com o paciente definido pelo supervisor | Até 4 estagiários por dupla, trio ou quarteto (`regras.maxEstagiariosPorDupla`, conferido também no banco). Quem atribui o paciente continua sendo o supervisor, sem limite de pacientes | Decisão do grupo: o limite é de pessoas, não de pacientes |

Testes novos: etapa `sugestoes_do_grupo` no teste do site (29 verificações, com 4 telas no axe-core) e a seção 6l no teste do banco (21 verificações, com as tentativas de burlar pela API). Ao escrever o teste do banco apareceu um erro na regra nova (coluna sem o nome da tabela fazia a conferência "a dupla é do mesmo grupo" passar sempre); corrigido antes do commit.

## Ideias de outra proposta, trazidas e melhoradas (dezembro de 2026, branch `final-itens-referencia`)

Comparamos o Vinculum com outra proposta de prontuário para o mesmo serviço-escola (código público, versão de 19/11/2026) e trouxemos seis ideias boas, cada uma com uma melhoria.

| Ideia | Como ficou no Vinculum | O que melhoramos |
|---|---|---|
| Registrar quem consulta a auditoria | Abrir, filtrar e verificar a trilha geram evento | O termo filtrado não é gravado (pode ser nome de paciente) |
| Senha do técnico antes de mexer em contas | Gerar senha provisória, desativar ou reativar conta, desligar duas etapas e restaurar cópia pedem a identidade | Quem tem verificação em duas etapas confirma com o código do celular; vale 5 minutos; erros contam para o bloqueio |
| Paginação | Auditoria, fila, casos e contas, 20 por página | Foco anunciado ao trocar de página; busca nas contas sem o termo no endereço; a auditoria deixou de cortar em 200 |
| Pedidos de agendamento registrados pelo técnico | A técnica registra o que chega por telefone, e-mail ou presencialmente | O paciente também pede pelo portal (sem texto livre); prazo de resposta; recusa com motivo; atender um cancelamento cancela a sessão |
| Anexos reais com Word até 10 MB | PDF, imagem e Word, conferidos pelo conteúdo | O paciente baixa só o que a equipe liberou; o hash é recalculado a cada abertura e arquivo alterado não abre |
| Backup cifrado com restauração | Cópia .vinculum com dados e anexos, AES-256 com a senha da cópia | A restauração confere senha, SHA-256, versão e a cadeia da auditoria antes de trocar, e mostra o resumo |

## Ajustes do celular pedidos pelo grupo (02/12/2026, branch `ajustes-celular`)

Correções a partir das capturas do celular enviadas pelo grupo. Cada uma tem verificação na etapa `ajustes_do_celular` do teste do site.

| O que o grupo viu | O que mudou |
|---|---|
| "Falta sem justificativa" cobria o "Total" na tabela do Início | O rótulo da coluna deixou de ficar "solto" (absolute) e a célula cresce junto com ele. A tabela "Ver os números" do gráfico ficou compacta: uma linha por mês |
| Ainda aparecia "Protótipo acadêmico · dados fictícios" | A faixa do topo e a nota do rodapé saíram. A descrição do site e do aplicativo também mudou. O aviso da fila de espera ("nenhuma clínica recebe esta inscrição") continua só enquanto o banco não está ligado, porque alguém de fora pode se inscrever de verdade |
| "Sobre" longo e com pessoas de versões antigas | O "Sobre" agora é curto: o que é o Vinculum, três frases e quem fez. A arquitetura fica no README e na apresentação |
| "Encerrar estágio" era um botão grande colado em cada nome | Agora cada pessoa ocupa uma linha, com a inicial, o nome e "Encerrar estágio" discreto à direita. O leitor de tela ouve "Encerrar estágio de Bia". Em "Alocar", o nome, o grupo e o botão ficam alinhados |
| Importar estudantes era complicado | A lista é colada direto da planilha (Excel ou Google Planilhas), com as colunas em qualquer ordem e com ou sem cabeçalho. O arquivo é conferido assim que é escolhido. O resultado mostra quantas linhas estão prontas e quais têm problema, com o motivo, e as contas são criadas com um toque |
| Agenda: o "Mostrar" caía sozinho na linha de baixo | "Sala", a lista e "Mostrar" ficam numa linha só |
| Animação no login | Depois de entrar aparece a abertura com as duas marcas: os anéis e o nome do Vinculum e, embaixo, a logo da Faculdade. Dura 1,5 s e um toque pula. Não aparece com "reduzir movimento" nem ao reabrir com a sessão aberta |
| Tirar o zoom do app | Na tela de toque, a pinça não dá mais zoom: o CSS bloqueia no Android e o gesto é cancelado no iPhone. Para quem precisa de letra maior, o "A+" do menu da conta agora vai até 200% (WCAG 1.4.4). No computador, o zoom do navegador continua |

## Dados de exemplo em volume e lint (02/12/2026, branch `dados-e-lint`)

- **Histórico de atendimentos:** `ferramentas/gerar_historico.py` acrescenta 14 casos já encerrados, com 174 sessões, 149 evoluções validadas (cada uma com as duas assinaturas), anamnese, consentimentos e encerramento (alta, abandono com tentativa de contato ou encaminhamento). São 8 casos do 1º semestre, da "Dupla 2026.1" e do "Trio 2026.1", com estudantes que já saíram, e 6 casos breves das duplas de agora. O gráfico deixou de ter meses zerados: julho 24, agosto 5 (férias), setembro 35, outubro 34, novembro 27. Os casos ativos não mudaram.
- **O acesso nasce e morre com o vínculo, também no histórico:** a estagiária de agora não vê os casos do semestre anterior, nem os de outra equipe. O banco confere isso (teste do RLS), e a estudante que já saiu não vê nada. A dupla de um semestre que acabou vira uma linha "Semestres anteriores" na tela de duplas. Os casos encerrados ficam recolhidos no fim de "Casos", e as contas desativadas no fim de "Contas".
- **Lint:** ESLint 9 com as regras escritas em `eslint.config.mjs`. Ele aponta erros reais (variável inexistente ou esquecida), barra comandos perigosos (`eval`, `new Function`) e mantém o padrão ES5 do site. Roda no GitHub antes dos testes. No código só apareceram duas coisas: um nome de variável usado duas vezes na triagem, sem efeito, mas confuso, e uma variável esquecida no teste do banco.

## Dois endereços: sistema e demonstração (03/12/2026, branch `endereco-demo`)

- **O mesmo código em dois endereços** (`js/ambiente.js`). A raiz é o sistema da clínica: com o banco ligado, mostra só os dados reais e some com as contas e o "Restaurar dados de demonstração". O `/demo/` é a demonstração: sempre os dados fictícios do JSON, guardados só no navegador, e **nunca usa o banco**, mesmo com ele ligado (`js/repositorio.js`). Assim a banca e quem quiser conhecer testam à vontade sem chegar perto de dado real.
- **Como funciona:** `demo/index.html` é o `index.html` com `<html data-ambiente="demo">` e os arquivos apontando uma pasta acima. Ele é gerado por `ferramentas/gerar_demo.py` (mudou o `index.html`, rode de novo; o teste do site confere). Na demonstração, as chaves do navegador ganham `-demo` (`vinculo-dados-v2-demo`, `vinculo-sessao-v2-demo`): a sessão e os dados de lá não se misturam com os do sistema. Sem manifesto: quem instala o aplicativo instala o sistema da clínica.
- **Na entrada da demonstração:** "Demonstração com dados fictícios" e as contas já abertas. Quem chega pelo QR Code toca numa conta e em Entrar.
- **Sem internet:** o `sw.js` guarda as duas páginas (`./` e `demo/`) e devolve a certa (cópia `vinculum-2`).
- **Testes:** etapa `endereco_de_demonstracao`, com a página gerada em dia, os arquivos vindos da raiz, o login com conta de demonstração, as chaves separadas e, com o banco ligado (simulado), a demonstração ainda no navegador e o sistema sem as contas.

## Libras no celular (03/12/2026, publicado)

- **O que o grupo viu no iPhone:** a janela do VLibras grande e sem nenhum ícone (nem o X de fechar, nem o menu, nem os controles). Os ícones do VLibras 7 são máscaras CSS com imagens do gov.br, que redireciona para o jsDelivr; o Safari do iPhone não as mostrava.
- **Ícones:** o site baixa cada ícone uma vez e entrega ao VLibras como arquivo local (`blob:`, já liberado na CSP), além do nome antigo da máscara (`-webkit-mask-image`), que o Safari entende.
- **Fechar:** enquanto o tradutor está aberto, aparece o botão **"Fechar Libras"** do próprio site, embaixo à esquerda; a tecla Esc também fecha. Com o tradutor aberto, o VLibras pega todo toque na página para traduzir o texto tocado; o toque no "Fechar Libras" é tratado antes (na janela, na fase de captura) e não vai para o VLibras.
- **Tamanho:** abre sempre a janela pequena (o "Expandir" do VLibras voltava sozinho a cada abertura) e, no celular, a janela fica com 85% do tamanho.
- **Testes:** a etapa do Libras ao vivo confere os ícones locais, o "Fechar Libras" em tela cheia, a reabertura pequena e o Esc.

## App limpo: sem rodapé, relógio e sino (03/12/2026, publicado)

Pedido do grupo: tirar o rodapé e tudo o que não serve num app; data e hora bem discretas; notificações com um ícone; app bem limpo.

| Antes | Agora |
|---|---|
| Rodapé verde em toda tela (quem fez, cinco links, encarregado) | Sem rodapé. Na entrada ficam só os links **Privacidade · Termos · Sobre**, porque o aviso de privacidade precisa estar à vista antes de entrar ou se inscrever (LGPD). Depois de entrar, tudo isso está no "Mais"; o contato do encarregado continua no aviso de privacidade |
| Quadro "Feito por" com os nomes do grupo na entrada | Os nomes ficam no "Sobre" (e nos slides) |
| Botão da conta com avatar e nome (no computador) | Só o avatar com a inicial; o nome aparece dentro do menu. Para o visitante, só o ícone de acessibilidade |
| Sem data e hora | No topo, em duas linhas pequenas: **15:55** e **qui, 3 dez**. Atualiza sozinho; com texto grande no celular, fica só a hora |
| Pendências só no Início | **Sino** no topo com o número de avisos (vermelho quando há algo urgente). Toque abre a lista, com o urgente primeiro; tocar num aviso leva ao caso. São as mesmas pendências do Início (`PEP.telas.avisos(u)`), mais as evoluções para validar (supervisão), a fila (técnica) e, para o paciente, a sessão da semana ainda sem confirmação |
| Frase explicando a página "Mais" | Saiu (cada item continua com a sua descrição curta) |

Testes: etapa nova `app_limpo` (relógio, sino por perfil, painel, um painel de cada vez, Esc, toque leva ao caso, axe com o painel aberto, texto em 200% num celular de 360 px).

## Apresentação final no repositório (03/12/2026, branch `apresentacao`)

A apresentação da banca agora também está no GitHub, na pasta `apresentacao/`, e abre pelo site em **https://isaacjesusjj.github.io/prontuario-eletronico/apresentacao/**. É uma cópia da versão final dos slides (19 slides e o comparativo de reserva), com os vídeos, as imagens e as notas do orador.

- **Como usar:** setas, espaço ou toque nos lados trocam de slide; **V** (ou o botão "Vídeo" sobre o celular) toca o vídeo; **N** mostra as notas do orador; **F** põe em tela cheia. O endereço guarda o slide (`#5` abre o quinto). O comparativo de reserva fica escondido e só abre por `#comparativo`.
- **Arquivos:** `index.html` (os slides), `slides.css` (o visual dos slides), `visor.css` e `apresentacao.js` (tamanho, navegação, vídeos e notas) e `midia/` (10 vídeos, as primeiras imagens deles, os prints, o QR Code e os logotipos; cerca de 14 MB).
- **Sem servidor de terceiros:** a fonte vem de `fontes/`, como no site, e a página tem a própria política de segurança (CSP).
- **Sem cópia no aparelho:** o `sw.js` deixa a pasta `apresentacao/` de fora, para não guardar vídeos grandes e não trocar a página do sistema que fica guardada para abrir sem internet.
- Testes: etapa nova `apresentacao` (abre na capa, todos os arquivos existem, setas e endereço, vídeo toca e pausa, notas, reserva, axe e o service worker).

## Registro de decisões

| Decisão | Escolha | Motivo |
|---|---|---|
| Nome | Vinculum (antes Vínculo) | "Laço", em latim: remete ao vínculo terapêutico, ao problema do paciente que não volta e ao acesso que nasce e morre com o vínculo de estágio |
| Identidade visual | Verde da Faculdade Santa Casa (`#007931`), uma fonte só (Public Sans), logotipo da Faculdade com autorização | Escolha do grupo; tons ajustáveis no topo de `css/estilo.css` |
| VLibras | Endereço oficial (vlibras.gov.br/app), carregado só quando a pessoa pede; na CSP, só o gov.br, as APIs do VLibras e o caminho dele no jsDelivr | Libras funcionando sem abrir o site para scripts de terceiros nem para estatística de uso |
| Navegação | Barra embaixo no celular e no tablet em pé; coluna à esquerda a partir de 960 px; preferências e Sair no menu da conta | O sistema será usado mais em celular e tablet |
| Tecnologia das telas | HTML, CSS e JS puros | Exigência da Etapa 4 e facilidade para explicar o código |
| Banco | PostgreSQL no Supabase, região São Paulo | Volume pequeno; regras de acesso no próprio banco (RLS); login com MFA; dados no Brasil; custo zero no PIC |
| Dados | JSON com uma coleção por tabela, sem dados repetidos; listas e regras em `_config` | A migração vira "uma coleção = uma tabela"; regra muda sem mexer no código |
| Exportação (Bloco 8) | Um botão "Exportar" com a escolha recolhida: Excel (.xlsx), CSV, JSON e PDF. O .xlsx é montado no próprio navegador (`js/exportar.js`: ZIP sem compressão com os XML do Office Open XML); o PDF é a impressão da tela | A política de segurança não carrega biblioteca de terceiros; cada formato serve a um leitor (planilha, sistema, papel). Só números agregados saem, e cada exportação fica na auditoria |
| Desempenho (Bloco 9) | `defer` em todos os scripts, sem juntar arquivos | A lentidão vinha dos scripts descendo um de cada vez (a meta CSP desliga a busca antecipada do Chrome), não do tamanho; com `defer`, 6,7 s viram 2,2 s no celular em 4G lento, e o projeto continua sem etapa de montagem (`docs/desempenho.md`) |
| Senha | NIST SP 800-63B-4: 15 caracteres, sem regra de composição, lista de senhas comuns; PBKDF2 600 mil | Recomendação atual; regras de símbolo geram senhas piores |
| CPF repetido no formulário público | Mesma mensagem para todos; duplicidade só para a equipe | Avisar "CPF já cadastrado" revelaria quem é paciente da clínica |
| Datas da demonstração | Relativas a `_meta.dataBase`, no site e na migração para o banco (o `dados-demo.sql` sai com as datas do dia em que é gerado) | A demonstração não "envelhece" até o dia da apresentação |
| Fontes | Servidas pelo próprio site | Nenhum dado de navegação vai para terceiros |
| Tamanho da dupla | Dupla, trio ou quarteto: até 4 estagiários (`regras.maxEstagiariosPorDupla`) | Sugestão do grupo; a regra muda sem mexer no código, e o banco confere o mesmo número |
| Cadastro de estudantes | Direção e supervisão | O supervisor monta as duplas sem esperar a direção; vínculo no grupo, encerramento e contas da equipe continuam com a direção |
| Paciente fora da fila | A técnica cadastra pela mesma triagem; a inscrição guarda a origem (`formulario` ou `equipe`) | Mesmas regras, consentimentos e auditoria da triagem; a origem mostra quanto da procura vem por fora da fila |
| Aplicativo (PWA) | Manifesto + service worker próprios, sem biblioteca; rede primeiro, cópia só para quando a internet cai; só arquivos do próprio site; registrado só no endereço publicado (https) | Instala e abre sem internet sem mudar a tecnologia (HTML, CSS e JS puros); dado de paciente nunca fica na cópia; os testes locais não são afetados |
| Animações | Curtas (até meio segundo), só depois de ação da pessoa, desligáveis no menu da conta e pelo aparelho | Ajudam a perceber a mudança sem atrapalhar quem está escrevendo; acessibilidade (WCAG 2.3.3) |
| Criptografia no navegador | AES-GCM 256 (Web Crypto), chave não exportável por navegador, IV novo a cada gravação; nunca grava em texto aberto (sem criptografia disponível, fica só na memória e avisa) | Prontuário guardado no aparelho não pode ser lido fora do site; sem biblioteca de terceiros |
| Minimalismo | Cartões sem contorno, avisos com faixa de cor, tabelas que viram lista no celular, rodapé enxuto e sempre no fim; sem tirar informação obrigatória | Pedido do grupo: design mais limpo, principalmente no celular |
| Rascunho da triagem | Só na memória da página, por inscrição; some ao sair da conta ou trocar de pessoa | Recupera a triagem interrompida sem gravar dado pessoal (nome, CPF, demanda) no aparelho |
| Selo no ícone | Só o número de pendências, só para a equipe | Ícone fica à vista na tela do celular: nada que identifique paciente |
| Notificações | Estudadas, não implementadas: Web Push com texto sempre genérico, opt-in, inscrição apagada ao sair | Precisam de servidor; tela de bloqueio é pública (detalhes em `docs/notificacoes.md`) |
| Exclusões | Nada é apagado; correção por adendo, revogação por novo registro, sessão cancelada | Imutabilidade do prontuário e trilha completa |
| Notificação compulsória | Só o supervisor registra; o sistema sugere o órgão, a lei e o prazo, e a supervisão decide | Res. CFP 05/2025, art. 7º, III: a responsabilidade técnica é do supervisor |
| Plano de segurança | Modelo de Stanley e Brown, em versões, feito com o paciente e assinado pela supervisão | Intervenção breve com evidência; o paciente precisa ter o plano à mão |
| Revisor de escrita | Regras transparentes em `_config.revisorEscrita`, sem IA; só aponta, não corrige nem bloqueia | O texto clínico não sai do navegador e a supervisão ajusta as regras |
| "Quem acessou" para o paciente | Categorias ("Abriu o prontuário"), não o texto interno da auditoria; para menor de idade, sem o motivo | LGPD, arts. 9º e 18; o portal pode estar com o responsável (Código de Ética, art. 13) |
| Aviso de falta pelo paciente | Lista fechada de motivos, sem texto livre | O sistema não é canal de crise; o aviso lembra CVV 188 e SAMU 192 |
| Documentos psicológicos | Cinco modalidades da Res. CFP 06/2019, com as seções em `_config.listas.modalidadesDocumento`; o documento nunca muda: entrega, devolutiva e anulação são registros novos | A norma que todo psicólogo usa; nada é apagado |
| Comunicações a terceiros | Tabela própria, com fundamento obrigatório para comunicação autorizada, requisição e quebra de sigilo; visível ao paciente por padrão, escondida só com motivo | LGPD, art. 18, VII; Código de Ética, arts. 10 e 13 |
| Gráfico | HTML e CSS próprios (sem biblioteca), colunas empilhadas, cores validadas para daltonismo; a direção recebe só os totais de `app.indicadores` | Nada de servidor de terceiros; o número é o mesmo no site e no banco |
| Busca de paciente | Só entre os casos visíveis; o termo fica na memória da página, não no endereço | O endereço vai para o histórico do navegador: nome de paciente não pode ir junto |
| Transição de semestre | Resumo de transferência (rascunho gerado do prontuário, sem IA) validado pela supervisão; passagem registrada em tabela própria; sem resumo, só com justificativa | O caso continua; quem atende muda. A nova dupla precisa saber o que foi feito, e a anterior perde o acesso (Código de Ética, art. 15) |
| Demonstração | Endereço próprio (`/demo/`), mesmo código, sempre com os dados fictícios no navegador; o sistema da clínica, na raiz, sem contas de demonstração | A banca e o público testam sem risco de ver ou gravar dado real, e o sistema de verdade não tem senha conhecida por todos |
| Verificação em duas etapas | Código do aplicativo autenticador (TOTP) e códigos de recuperação; obrigatória para a equipe só em produção; paciente não é obrigado | Senha vazada sozinha não abre o prontuário; o portal do paciente precisa ser simples |

## ODS (Agenda 2030 da ONU)

- **ODS 3 — Saúde e bem-estar:** mais continuidade no cuidado em saúde mental.
- **ODS 4 — Educação de qualidade:** formação supervisionada dos estudantes de Psicologia.

## Créditos

- **Etapa 1 (requisitos, 1º semestre de 2026):** Adônis Silveira, Isaac Jesus, Felipe Moretti e Giovane Guedes.
- **Protótipo de telas v1:** Daniel Dantas, Dilson Rodrigues, Gustavo Santos e Ryan Mendes.

## Próximas etapas

1. Etapa 1 revisada: correções acima, ODS e casos de uso atualizados ([`docs/diagramas.md`](docs/diagramas.md)).
2. Etapa 2: baixa fidelidade ([`docs/baixa-fidelidade/`](docs/baixa-fidelidade/)), diagrama de navegação e DER ([`docs/diagramas.md`](docs/diagramas.md)).
3. Etapa 3: protótipo de alta fidelidade no Figma (feito pelo grupo, a partir das telas do site).
4. Ligar o banco: seguir [`banco/README.md`](banco/README.md).
5. Andamento detalhado e próximos passos: [`docs/progresso.md`](docs/progresso.md).
6. Produção: MFA obrigatório para a equipe, login institucional, assinatura avançada (gov.br) para documentos enviados a terceiros, Edge Functions (link do paciente, convite por e-mail, desligar o MFA de quem perdeu o celular), backup no plano Pro.

## Referências

- Lei Geral de Proteção de Dados — Lei nº 13.709/2018; Res. CD/ANPD nº 15/2024 (incidentes); Enunciado CD/ANPD nº 1/2023 (crianças e adolescentes)
- Resolução CFP nº 05/2025 (estágios e serviço-escola; art. 5º suspenso por liminar do STF na ADI 7911)
- Resolução CFP nº 01/2009 (registro documental e prontuário)
- Código de Ética Profissional do Psicólogo (Resolução CFP nº 10/2005)
- Resolução CFP nº 06/2019 (documentos), nº 31/2022 (avaliação psicológica e SATEPSI), nº 09/2024 (atendimento por TDICs)
- Lei nº 13.787/2018 (guarda de prontuário em meio digital); Lei nº 14.063/2020 (assinaturas eletrônicas)
- Marco Civil da Internet — Lei nº 12.965/2014, art. 15
- Lei Brasileira de Inclusão — Lei nº 13.146/2015, art. 63; ABNT NBR 17225:2025 (WCAG 2.2)
- NIST SP 800-63B-4 (2025); OWASP Password Storage Cheat Sheet; RFC 6238 (código de uso único por tempo, TOTP)
- Notificação compulsória: ECA (Lei nº 8.069/1990), arts. 13 e 245; Lei nº 13.819/2019, art. 6º; Lei nº 10.778/2003 (redação da Lei nº 13.931/2019); Estatuto da Pessoa Idosa (Lei nº 10.741/2003), art. 19; Lei Brasileira de Inclusão, art. 26; Portaria GM/MS nº 1.271/2014
- Plano de segurança: Stanley, B. e Brown, G. K. (2012). Safety Planning Intervention. *Cognitive and Behavioral Practice*, 19(2), 256–264
