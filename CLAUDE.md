# CLAUDE.md — Vinculum

Contexto para o Claude Code trabalhar neste repositório. A visão geral do produto está no `README.md`; aqui ficam as regras de trabalho e o que não pode quebrar.

## O projeto

- Nome do sistema: **Vinculum** (antes Vínculo). O endereço do site e as chaves guardadas no navegador (`vinculo-*`) continuam iguais.
- Prontuário eletrônico da clínica-escola de Psicologia, feito no PIC (Projeto Integrador de Curso) de Análise e Desenvolvimento de Sistemas, Faculdade de Ciências Médicas da Santa Casa de São Paulo, 2º semestre de 2026.
- Grupo: Daniel Dantas, Dilson Rodrigues e Isaac de Jesus Lima.
- Site: https://isaacjesusjj.github.io/prontuario-eletronico/ (GitHub Pages, branch `main`, pasta raiz). Todo push na `main` publica o site.
- Etapas do PIC: 1) requisitos, ODS e casos de uso; 2) baixa fidelidade, diagrama de navegação e DER; 3) alta fidelidade no Figma (feita pelo grupo); 4) front-end funcional (este site). AV1 = etapas 1 e 2 (peso 4); AV2 = etapas 3 e 4 (peso 6).
- O professor avalia no papel de PO e quer entender principalmente **o JSON**: como os dados estão organizados, por que o sistema funciona e como os dados viram o banco. Ao preparar explicações para ele, siga a ordem problema → valor → evidência → próximo passo.

## Comandos

- Rodar: `python -m http.server 8000` na raiz e abrir http://localhost:8000. Com dois cliques no `index.html` não funciona, porque o navegador bloqueia o `fetch` do JSON e a criptografia.
- Preparar os testes (uma vez): `pip install playwright && python -m playwright install chromium`, `cd testes && npm install` e `cd banco && npm install`.
- Antes de todo commit, rode o lint e os três testes, e só siga com tudo verde:
  - `testes/node_modules/.bin/eslint .` → sem erros (regras em `eslint.config.mjs`: erros reais, segurança e o padrão ES5 do site).
  - `python ferramentas/validar_json.py` → 0 problemas. O aviso da sessão do caso c03 sem evolução é um cenário de propósito (mostra o alerta de 48 h).
  - `python testes/testar_site.py` → hoje 671 de 671 (98 telas no axe-core).
  - `cd banco && python3 migrar_json.py && node testar_banco.mjs` → hoje 239 de 239.
  - No GitHub, o lint e os três rodam sozinhos a cada envio (`.github/workflows/testes.yml`, aba Actions).
- Os testes reescrevem `testes/resultado-testes.md` e `banco/resultado-teste.md` mesmo quando só a data muda. Commite esses arquivos apenas quando o resultado mudar de verdade.
- O `banco/migrar_json.py` anda as datas como o site (`_meta.dataBase` vira hoje, no fuso de São Paulo), então o `banco/dados-demo.sql` muda todo dia. Commite-o só quando o JSON ou a migração mudar.

## Arquitetura em poucas linhas

- HTML, CSS e JavaScript puros, sem framework nem build. Scripts clássicos (sem `type="module"`), carregados em ordem no `index.html` com `defer` (baixam juntos; sem ele, a meta CSP desliga a busca antecipada do Chrome e os 30 arquivos descem um de cada vez), todos pendurados no objeto global `PEP`. Script novo entra com `defer`; o teste `desempenho` confere. Para medir a primeira visita: `python ferramentas/medir_desempenho.py` (relatório em `docs/desempenho.md`).
- `js/inicio.js` inicializa: lê o JSON (`js/dados.js`), desloca as datas para que `_meta.dataBase` vire o dia de hoje, carrega a cópia de trabalho (`js/estado.js`) e desenha a tela pela rota `#/rota/...`.
- Cada tela (`js/telas-*.js`) é uma função que devolve o HTML montado a partir dos dados. Risco e segurança ficam em `js/telas-risco.js`; o revisor de escrita em `js/revisor.js` (regras em `_config.revisorEscrita`); o modo discreto em `js/privacidade.js`. Botões têm `data-acao` e formulários têm `data-form`. O `js/acoes.js` trata todos por delegação: confere a permissão, grava pelo repositório, registra a auditoria e redesenha.
- Toda gravação passa por `js/repositorio.js`. O adaptador é escolhido em `js/config-banco.js`: `'local'` hoje (JSON + cópia no navegador) e `'supabase'` quando o banco for ligado.
- `js/permissoes.js` espelha as políticas RLS de `banco/schema.sql`. Mudou um, mude o outro e rode os dois testes.
- Toda ação repete as condições que a tela usa para mostrar o botão (estado do caso, listas do `_config`, permissão): pelo console, qualquer ação pode ser chamada direto. As funções `pode...`/`eh...` respondem `false` para registro que não existe, e a guarda `comGuarda` (fim do `js/acoes.js`) nega tudo a visitante e, com termo ou senha provisória pendente, o que não for do primeiro acesso. A etapa `regras_nas_acoes` do teste do site confere isso.
- Texto digitado por usuário sempre passa por `PEP.util.esc()` antes de entrar no HTML (a etapa `seguranca_e_criptografia` injeta texto malicioso em todos os campos e confere 26 telas).
- O que fica no navegador é cifrado (`js/cofre.js`, AES-GCM 256, chave não exportável no IndexedDB): a cópia de trabalho (`vinculo-dados-v2`) e os anexos. `PEP.estado.carregar()` é assíncrono e `salvar()` grava por uma fila; nunca grave dado do prontuário em texto aberto no `localStorage`. Com duas abas abertas, o evento `storage` traz para esta aba o que a outra gravou (nada é sobrescrito); cópia que não abre ou é substituída gera aviso (`avisoDeCarga`). Rascunho de formulário com dado pessoal (ex.: triagem) fica só na memória da página (`PEP.telas._*`, limpo ao trocar de usuário), nunca no aparelho. Dentro de uma moldura (iframe), o site se esconde (`js/seguranca.js`, contra clickjacking).
- Aplicativo: `manifest.webmanifest` e os ícones `img/icone-*.png` (gerados por `ferramentas/gerar_icones.py`) deixam instalar na tela inicial; o `sw.js` abre sem internet (rede primeiro, cópia só dos arquivos do próprio site, registrado em `js/aplicativo.js` só em https). Arquivo novo carregado pelo `index.html` entra na cópia sozinho; trocar `CACHE` no `sw.js` apaga as cópias antigas. O manifesto tem atalhos no ícone e capturas da janela de instalação (`img/captura-*.jpg`, geradas por `ferramentas/gerar_capturas.py`: gere de novo quando o visual mudar). O selo no ícone (`js/aplicativo.js`) mostra só o número de pendências e só para a equipe. Notificações: estudo em `docs/notificacoes.md` (precisam do servidor; texto sempre genérico).
- Animações ficam em `js/movimento.js` (troca de tela, menu da conta, "Ver mais", gráfico) e na seção "Movimento" do `css/estilo.css`. Só animam depois de ação da pessoa (nunca no redesenho depois de salvar) e respeitam "reduzir movimento" do aparelho e do menu da conta (classe `sem-movimento`): animação nova usa `PEP.movimento.ligado()`. A cortina nunca anima. O tipo de animação depende da navegação: outra tela ou outro paciente, a tela inteira; outra aba do mesmo caso, só o conteúdo; semana ou mês seguinte na agenda, desliza do lado certo. Ao abrir o site e ao entrar (login), as boas-vindas (anéis que se encaixam, topo e barra que chegam). Ao entrar pelo login, antes, a abertura (`#abertura`, 1,5 s, um toque pula) com as marcas do Vinculum e da Faculdade; nos testes, `Sessao.entrar()` pula com um toque (`pular_abertura`). Nos testes, `Sessao.esperar_animacoes()` antes de medir posição; o `axe()` já espera e volta ao topo; `clicar()` abre o "Ver mais" fechado antes de clicar dentro dele (como a pessoa faria).
- Formulários em etapas (`PEP.form`, em `js/validadores.js`): triagem em 4 (Identificação, Acolhimento e risco, Consentimentos, Destino com resumo) e inscrição pública em 2 (Seus dados, O atendimento). Um formulário só (classe `em-etapas`), em que só a etapa atual aparece. "Continuar" confere a etapa (`errosEtapaTriagem` e `errosInscricao` no `js/acoes.js`); o envio final confere tudo de novo, e o `PEP.form.aplicar` volta à etapa do primeiro erro. Nos testes, `Sessao.mostrar/preencher/escolher/marcar` vão à etapa do campo pela faixa, `continuar()` toca o botão da etapa à vista e `etapa()` diz a etapa atual.
- Texto para o paciente: linguagem simples, frase curta; artigo de lei só no "Saiba mais". Acesso negado (`negar()` no `js/acoes.js`, `PEP.ui.semPermissao`) diz o motivo e o próximo passo pelo perfil (`PEP.ui.proximoPasso`).
- Visual minimalista (29/11): cartões sem contorno, avisos com faixa de cor à esquerda, tabelas que viram lista no celular (`js/aplicativo.js` põe o nome da coluna em cada dado), rodapé enxuto e sempre no fim da tela (corpo em coluna). Tela nova segue o mesmo: pouco texto visível, explicação longa em "Ver mais". Meta do celular: tela de uso diário em até 2,5 alturas de tela, conferida na etapa `telas_no_celular`; lista longa vira "próximas à vista + histórico recolhido" (como a aba Sessões).
- Zoom: na tela de toque, a pinça não dá zoom (`html.sem-pinca` com `touch-action: pan-x pan-y` e o `gesturestart` do iPhone cancelado, em `js/aplicativo.js`). O texto cresce até 200% pelo "A+" (`NIVEIS` em `js/acessibilidade.js`). Nunca use `user-scalable=no` nem `maximum-scale` no viewport: o axe-core reprova, e o zoom do computador continua valendo.
- Sem avisos de "protótipo" na tela (pedido do grupo, 02/12). O aviso da fila de espera ("nenhuma clínica recebe esta inscrição") aparece só com o adaptador local e some sozinho com o banco ligado.
- A CSP do `index.html` não permite scripts, fontes ou chamadas a servidores de terceiros. As fontes ficam em `fontes/`. Única exceção: o VLibras (Libras), carregado só quando a pessoa pede (`js/acessibilidade.js`): a CSP libera `https://vlibras.gov.br`, as APIs `*.vlibras.gov.br` e só o caminho `https://cdn.jsdelivr.net/gh/spbgovbr-vlibras/` (para onde o gov.br redireciona). O estatístico de uso do VLibras (PostHog) fica bloqueado de propósito.

## JSON (`dados/dados-iniciais.json`)

- Uma coleção = uma tabela de `banco/schema.sql`. O `id` é a chave primária e as relações são feitas por id, sem dados repetidos.
- Listas de opções e regras numéricas ficam em `_config` (`listas`, `regras`, `termos`, `demo`), não no código. Ex.: `regras.faltasSeguidasLimite`, `regras.tentativasLogin`, `demo.contasDestaque`.
- **Mudou o JSON → troque `_meta.versao`.** Sem isso, quem já abriu o site continua com a cópia antiga guardada no navegador.
- As datas são escritas como se hoje fosse `_meta.dataBase`; o site desloca todas.
- Histórico de exemplo (ids começando com `h`): 14 casos encerrados, com sessões, evoluções validadas e encerramento, gerados por `ferramentas/gerar_historico.py` (sorteio com semente fixa; rodar de novo troca, não duplica). Os do 1º semestre são da "Dupla 2026.1" e do "Trio 2026.1", com estudantes de contas desativadas: a dupla de agora não os vê. Mudou o gerador: rode-o, troque `_meta.versao` e os testes. Os casos c01 a c07 continuam os cenários dos testes.
- Senhas só como hash PBKDF2 (`js/seguranca.js`). A senha das contas de demonstração está em `_meta.senhaDemonstracao`. Nunca grave senha em texto.
- Só dados fictícios. Nunca coloque dado real de paciente, nem em exemplo, teste ou captura de tela.
- Coleção ou campo novo: atualize junto `banco/schema.sql`, `banco/migrar_json.py`, `ferramentas/validar_json.py` e os testes.

## Regras de negócio que não podem quebrar

- Evolução: rascunho → enviada → (devolvida ⇄ reenviada) → validada, com assinatura do estagiário e do supervisor do caso → bloqueada. Depois de validada, nada é editado nem apagado: correção só por adendo, com autor, data e motivo.
- Nada é apagado em lugar nenhum: revogação vira novo registro e sessão é cancelada, não excluída.
- Estudantes: direção e supervisão cadastram (`podeCadastrarEstudantes`). A importação aceita a lista colada da planilha (tabulação, ";" ou ","), com as colunas em qualquer ordem: o e-mail é a célula com "@" e a matrícula a de 6 a 12 letras ou números (`conferirLinhas` no `js/acoes.js`); a direção coloca no grupo e encerra o estágio (`podeGerirEstudantes`); a supervisão inclui quem está sem grupo direto numa dupla do próprio grupo (`podeIncluirNaDupla`). Dupla de semestre anterior (todos os vínculos encerrados e sem caso ativo, `subgrupoEncerrado`) fica só numa linha de histórico na tela de duplas e fora das listas de escolha. Dupla, trio ou quarteto: até `regras.maxEstagiariosPorDupla` (4) estagiários ativos; o banco confere em `app.alocacao_tamanho`. Quem atribui o paciente à dupla é o supervisor.
- A técnica cadastra quem não está na fila pela mesma triagem (`#/triagem/novo`): tudo é conferido antes de gravar, e a inscrição nasce com `origem: 'equipe'` (o formulário público grava `'formulario'`; o banco só aceita `'equipe'` da técnica).
- O acesso nasce e morre com o vínculo. O estagiário só vê os casos da própria dupla ou trio, com alocação ativa. O supervisor vê só os casos dos seus grupos. O técnico vê todos, com auditoria. A direção vê só indicadores agregados, nunca prontuário. O paciente vê só o próprio prontuário, pelo pedido de cópia ou pelo link temporário.
- Ficam fora do prontuário e da cópia do paciente: as orientações de supervisão e o material de avaliação psicológica.
- Abandono: `faltasSeguidasLimite` faltas seguidas sem justificativa abrem o fluxo de contato. A vaga só é liberada com tentativa de contato registrada, e o motivo alimenta os indicadores.
- Presença e falta só a partir do dia da sessão (a falta justificada pode vir antes). Agendamento só de hoje em diante.
- Login: mensagem de erro genérica, bloqueio progressivo após `tentativasLogin` erros (até `bloqueioLoginMaximoSegundos`) e auditoria das tentativas sem a senha. A sessão encerra por inatividade e o texto em edição vira rascunho antes.
- Verificação em duas etapas (TOTP): o mesmo código não vale duas vezes; códigos de recuperação de uso único, guardados só como hash. No banco, `app.mfa_ok()` dentro de `app.usuario_atual()`: quem ligou o MFA e entrou só com a senha (aal1) não vê nada. `regras.mfaObrigatoria` fica `false` no protótipo e `true` em produção (junto com `app.mfa_obrigatoria()`).
- Risco: registrado no caso, não muda depois; a supervisão dá ciência; a notificação compulsória só o supervisor registra. Na cópia ao responsável de criança ou adolescente, relato de violência e notificação ficam de fora.
- Técnica fora da equipe do caso registra o motivo antes de abrir o conteúdo clínico (vale `justificativaValidadeHoras`). O paciente vê "quem acessou" por categoria; para menor de idade, sem o motivo.
- Transição de semestre: caso que já tem dupla só muda de dupla pela passagem (tabela `transferencias`, trigger `app.transferencia_regras`): técnica ou supervisor do caso (este, só dentro do grupo), nenhuma evolução esperando a supervisão, paciente avisado e resumo de transferência validado (evolução `tipo: 'transferencia'`, sem sessão) ou justificativa. Cada resumo vale para uma passagem.
- Documento psicológico (Res. CFP 06/2019): modalidade e seções obrigatórias em `_config.listas.modalidadesDocumento` (o banco confere as mesmas em `app.documento_regras`); só vale com a assinatura do supervisor; o documento nunca muda: entrega, devolutiva e anulação vão em `eventos_documento`. Declaração sem termo clínico (`listas.termosClinicosDeclaracao`, orientação no site).
- Comunicação a terceiros (`comunicacoes`): fundamento obrigatório em comunicação autorizada, requisição e quebra de sigilo; quebra de sigilo só supervisor ou técnica; o paciente vê o que ficou visível, e esconder exige motivo.
- Busca de paciente: só nos casos visíveis, e o termo nunca vai para o endereço da página.
- Sala: toda sessão nova tem sala (`_config.listas.salas`); duas sessões agendadas não ocupam a mesma sala em horários sobrepostos (o banco confere em `app.sessao_regras`); o paciente não troca a sala.
- Gráfico (`js/grafico.js`): atendimentos por mês vêm de `indicadores().porMes`, a mesma conta de `app.indicadores`; cores em `--grafico-1..3` (validadas para daltonismo, com versão para o alto contraste).
- Indicadores: filtro de período (3, 6 ou 12 meses; vazio = tudo) e de grupo em `indicadores(u, filtro)` (`js/permissoes.js`) e em `app.indicadores(p_limite_faltas, p_meses, p_grupo)`; o grupo só restringe o que a pessoa já vê. Mudou um, mude o outro.
- Exportação (`js/exportar.js`): Excel (.xlsx montado no navegador, sem biblioteca), CSV (";", BOM e célula que começa com = + - @ ganha apóstrofo), JSON e PDF (impressão da tela). O botão é `PEP.ui.menuExportar`; toda exportação registra auditoria e só leva o que a pessoa já vê. Menus com uma ação à vista e o resto recolhido usam `PEP.ui.menuSuspenso` (`details.suspenso`).
- O paciente só avisa falta de sessão futura, com motivo de lista fechada (sem texto livre: o sistema não é canal de crise).
- Pedido de agendamento (`pedidosAgenda`; no banco, `pedidos_agenda` e `app.pedido_agenda_regras`): o paciente pede pelo portal outro horário (de uma sessão) ou um horário novo, só com o período preferido (sem texto livre); a técnica registra o que chega por telefone, e-mail ou presencialmente, com o canal. Um pedido aberto por sessão. A dupla do caso ou a técnica responde em até `regras.prazoRespostaAgendaDias`; recusar exige motivo, e atender um cancelamento cancela a sessão.
- Anexos: PDF, JPG, PNG ou Word (.docx) até `regras.uploadMaxMB` (10), conferidos pelo conteúdo (o Word, pela pasta `word/` dentro do ZIP). A equipe decide ao anexar se o paciente pode baixar (`visivelPaciente`; no banco, `visivel_paciente` e `app.paciente_pode_baixar`); material de avaliação psicológica nunca. Antes de abrir, o SHA-256 é recalculado: se não bater com o registrado, o arquivo não abre e o caso vai para a auditoria.
- Cópia de segurança (`js/backup.js`, `#/copia-seguranca`, só a técnica e só no modo do navegador): arquivo `.vinculum` com dados e anexos, cifrado com AES-GCM 256 e chave da senha da cópia por PBKDF2 (`regras.pbkdf2Iteracoes`). A restauração confere antes de trocar (senha, SHA-256 do conteúdo, `_meta.versao` e a cadeia da auditoria), mostra o resumo e pede a confirmação de identidade. Com o banco ligado, o backup é o diário do Supabase e a tela só explica.
- Ações sensíveis (gerar senha provisória, desativar/reativar conta, desligar a verificação em duas etapas, restaurar cópia) usam `PEP.ui.confirmarComIdentidade`: senha, ou o código do app para quem tem MFA; vale por `regras.reautenticacaoMinutos`.
- Lembretes nunca têm conteúdo clínico. Não existe chat entre paciente e equipe.
- Base normativa: Res. CFP 05/2025 e 01/2009, Código de Ética Profissional do Psicólogo e LGPD. Os artigos estão na skill do projeto e na tela "Regras e leis" do site (`#/regras`).

## Como trabalhar aqui

- Português do Brasil em textos, comentários, commits e respostas.
- Código simples e comentado: o grupo precisa explicar cada parte na banca.
- Não mude o visual (verde da FCMSCSP `#007931`, uma fonte só, Public Sans; logotipo da Faculdade em `img/`; variáveis no topo de `css/estilo.css`) sem pedido do grupo. O site é pensado primeiro para celular: barra de navegação embaixo (até 5 itens, o resto em "Mais", em `PEP.ui` MENUS; a técnica não tem "Buscar": a busca fica no Início e em Casos), preferências e Sair no menu da conta do topo. Correção de erro ou de acessibilidade pode, desde que seja avisada.
- Quando o grupo mandar uma versão nova, faça primeiro um commit com a versão deles como veio e depois um commit separado com as correções, para a revisão ficar visível.
- Registre mudanças relevantes no `README.md` (registro de correções e registro de decisões).
- Ao terminar, relate o que mudou e por quê: o grupo apresenta e precisa saber o que dizer.

## Pendências

- O andamento detalhado (o que foi feito, o que falta e o próximo passo) está em `docs/progresso.md`. Revisão técnica independente (relatório em `docs/revisao-tecnica.md`, com as decisões pendentes D-01 a D-07) e visual sem "cara de IA" publicados na `main` em 14/11/2026 (antes: commit `31bd555`). As melhorias de novembro (branch `andamento-06-11`) foram publicadas na `main` em 08/11/2026.
- Validar com o cliente: perda de vaga também com 3 faltas intercaladas (`regras.faltasIntercaladasSugestao`), as mudanças nos requisitos da Etapa 1 (tabela no README) e "800 usuários simultâneos" × "800 estudantes".
- Ligar o banco: seguir `banco/README.md` e trocar o adaptador em `js/config-banco.js`. A explicação do banco e das projeções de uso (para o professor) está em `docs/banco-de-dados.md`; os números saem de `python banco/projecao.py`. Mudou o schema ou as premissas: atualize o documento junto.
- O grupo decidiu deixar as escalas PHQ-9 e GAD-7 para depois (se entrarem, só com as pontuações). O Figma (Etapa 3) ainda não tem as telas novas.
- O resumo para a banca e a lista do que validar, e com quem, estão em `docs/relatorio-final.md`.
- Validar com a supervisão e o jurídico/encarregado: níveis e condutas de risco, órgãos e prazos de notificação, plano de segurança, motivos de acesso e de falta, regras do revisor de escrita, seções do resumo de transferência e dos documentos psicológicos, o artigo da Res. CFP 13/2022 citado no contrato e a guarda de menor contada a partir dos 18 anos.
- Produção: ligar o MFA obrigatório para a equipe, login institucional, assinatura avançada (gov.br) para documentos enviados a terceiros, Edge Functions (link do paciente, convite por e-mail, desligar o MFA de quem perdeu o celular) e backup.

## Skill do projeto

`.claude/skills/prontuario-clinica-escola-psicologia/` reúne o conhecimento clínico, ético e legal do domínio: CFP, LGPD, UX clínica e o modelo de domínio de um serviço-escola. Use ao propor telas, dados ou regras.
