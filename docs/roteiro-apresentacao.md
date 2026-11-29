# Roteiro de apresentação — Vinculum (03/12/2026)

Duração sugerida: 12 minutos de site + o diagnóstico de viabilidade nos slides. A divisão entre os integrantes é só uma sugestão.

## Antes de começar

1. Abra o site pelo link: https://isaacjesusjj.github.io/prontuario-eletronico/
2. Na tela de login, clique em **"Restaurar dados de demonstração"** (link discreto no fim da tela). Isso também ajusta as datas: a sessão "de hoje" cai no dia da apresentação.
3. Navegador em tela cheia, zoom entre 100% e 125%.
4. Para trocar de perfil, toque no botão da conta (a letra no canto superior direito) → **Sair**. Senha de todas as contas: **demonstracao2026**.
5. Para mostrar no celular: abra o mesmo link no telefone, ou no computador use a ferramenta de desenvolvedor (F12 → ícone de celular). A navegação fica na barra de baixo.
6. **Abra o site uma vez com internet** no computador e no celular da apresentação, de preferência na véspera. Depois disso ele abre mesmo se a internet cair: a faixa "Sem internet" avisa, e o protótipo continua funcionando no aparelho.

## Cola de logins

| Quem | Perfil | Usuário |
|---|---|---|
| Ana Lúcia | Psicóloga técnica | `ana.tecnica` |
| Helena | Supervisora do Grupo A | `helena.supervisora` |
| Bia | Estagiária (Grupo A, Dupla 1) — ainda não aceitou o termo | `bia.estagiaria` |
| Enzo | Estagiário (Grupo B, Trio 1) | `enzo.estagiario` |
| Iara | Estagiária do semestre passado (vínculo encerrado) | `iara.estagiaria` |
| Paciente Exemplo 01 | Paciente | `paciente01` |
| Marta | Direção do curso | `marta.direcao` |

## 1. Abertura, fila e CPF — Isaac (2 min)

- O problema: registros em papel e pacientes que vêm uma vez e não voltam.
- **Entrar na fila de espera** → enviar vazio: os campos com erro ficam marcados e o foco vai para o primeiro.
- Digite o CPF `123.456.789-00` → "CPF inválido" (dígito verificador).
- Frase: "Se o CPF já estiver cadastrado, o formulário **não avisa**: isso revelaria quem é paciente da clínica. Quem vê é a equipe."

## 2. Login e primeiro acesso — Isaac (1,5 min)

- `bia.estagiaria` com senha errada → mensagem genérica. "Com 5 erros, bloqueia por 30 segundos; se continuar errando, 60 s, 2 min... até 15 min. A senha digitada nunca é gravada."
- Login certo → **Termo de responsabilidade e sigilo** antes de tudo (Res. CFP 05/2025, art. 10, III). Sem aceitar, não navega.
- "A senha não fica no JSON: só o hash, com 600 mil iterações."

## 3. Psicóloga técnica — Daniel (2 min)

- `ana.tecnica` → **Fila de espera**: a inscrição **i05** aparece com "CPF já cadastrado".
- **Triar** → aviso: o novo caso fica ligado ao cadastro que já existe, sem duplicar o paciente.
- Mostre os **consentimentos por finalidade**: cada um com data, quem registrou e versão do termo.
- **Auditoria** → **Verificar integridade**: "Cadeia íntegra".

## 4. Estagiária — Dilson (2 min)

- `bia.estagiaria` → **Paciente Exemplo 01** → **Sessões** → sessão de **hoje** → **Presente**.
- **Lembrete WhatsApp** numa sessão futura: a mensagem não tem nome do serviço nem conteúdo clínico.
- **Evoluções** → **Nova evolução** → tema, intervenção e plano → **Assinar e enviar à supervisão**.
- **Agenda** → semana e mês.
- Tente abrir um caso do Enzo: **acesso não permitido** (e a tentativa vai para a auditoria).

## 5. Supervisora — Isaac (1,5 min)

- `helena.supervisora` → **Validação** → **Validar e assinar**. A evolução validada não tem mais campo de edição: correção só por **adendo**.
- Aba **Área restrita** → **Supervisão**: orientações fora do prontuário (o paciente não recebe isso na cópia).

## 6. Abandono de tratamento — Daniel (1 min)

- `bia.estagiaria` → **Paciente Exemplo 02** → **Sessões**: duas faltas seguidas abriram o **fluxo de abandono**.
- Registre o contato com o motivo → **Encerrar por abandono e liberar a vaga**.
- Frase-chave: "Antes, a vaga era só realocada. Agora a clínica sabe **por que** o paciente saiu."

## 7. Paciente e LGPD — Dilson (1,5 min)

- `paciente01` → **Meus dados (LGPD)**: dados guardados, autorizações (revogar lembretes) e pedido ao encarregado.
- **Prontuário** → **Pedir cópia**. Depois, `ana.tecnica` → **Pedidos** → **Cópia do prontuário** → identidade conferida → **gerar link de leitura** (72 h, pede a data de nascimento).

## 8. Direção, rodízio e fechamento — Dilson (1 min)

- `marta.direcao` → **Indicadores** (sem nomes) → **Grupos** → **Encerrar estágio**: o acesso termina na hora (o aviso diz quantos casos ficam sem dupla, sem nome de paciente).
- `iara.estagiaria`: entra, mas não vê nenhum caso (vínculo do semestre passado).
- Botão da conta (no topo, à direita): tamanho do texto, alto contraste, **Reduzir movimento** e **Libras** (o avatar do VLibras abre e sinaliza; toque num texto, como o título, para ver a tradução). Rodapé: **Regras e leis** (cada regra com a norma) e **Acessibilidade**.
- Passe para os slides: "Agora, por que isso é viável."

## 9. Diferenciais — se sobrar tempo, ou para as perguntas (3 min)

Escolha dois ou três, conforme o tempo.

- **Risco e segurança:** `helena.supervisora` → **Paciente Exemplo 03** → **Risco**: avaliação com nível e condutas, ciência da supervisão e **plano de segurança** em versões (o paciente lê no portal). Depois, `rafael.supervisor` → **Paciente Exemplo 04** (adolescente): **notificação ao Conselho Tutelar**, com a lei e o prazo à vista. Frase: "Só o supervisor registra a notificação; o sistema sugere, a supervisão decide. E o relato de violência não vai na cópia entregue ao responsável."
- **Revisor de escrita:** `bia.estagiaria` → **Paciente Exemplo 01** → **Evoluções** → **Nova evolução** → digite "Paciente alega que a mãe é manipuladora": o revisor aponta "alega" e "manipuladora", sem corrigir nem bloquear. Botão **Ver como o paciente lê**. Frase: "Não usa inteligência artificial: o texto não sai do navegador e as regras são da supervisão."
- **Privacidade:** `ana.tecnica` → abra **Paciente Exemplo 01**: antes do conteúdo clínico, ela registra o **motivo do acesso**. Depois, `paciente01` → **Meus dados** → **Quem acessou o seu prontuário**. No topo, **Discreto** (iniciais no lugar de nomes) e **Cobrir tela**.
- **Falta avisada:** `paciente01` → próxima sessão → **Não vou poder ir** → motivo da lista. "A falta avisada não conta como abandono, e o motivo vira indicador."
- **Urgência na fila:** **Entrar na fila de espera** → em "Em poucas palavras, o que te traz aqui?", escreva "Não aguento mais, preciso de ajuda" (um dos sinais de urgência): os contatos de crise aparecem na hora, e a inscrição sobe para o topo da fila da técnica.
- **Transição de semestre:** `duda.estagiaria` → **Paciente Exemplo 03** → **Evoluções** → **Resumo de transferência**: o rascunho já vem com período, sessões, demanda e objetivos. Complete as três seções e envie; `helena.supervisora` valida. Depois, `marta.direcao` → **Grupos de estágio** → **Encerrar estágio** de Duda e de Lia: o aviso diz que o caso fica sem dupla. `helena.supervisora` → o painel avisa → **Passagem do caso** → **Dupla 1** → paciente avisado → **Passar o caso**. Frase: "O caso não se perde na troca de semestre: a nova dupla lê o resumo, e a anterior perde o acesso na hora."
- **Documentos psicológicos:** `bia.estagiaria` → **Paciente Exemplo 01** → **Documentos** → **Emitir documento psicológico** → **Declaração** → escreva "crise de ansiedade" no texto: o sistema recusa (declaração não leva situação clínica). Depois, **Relatório psicológico**: as seções da Res. CFP 06/2019 aparecem sozinhas. `helena.supervisora` → **Abrir** → **Assinar como supervisor** → **Imprimir**: páginas numeradas e protocolo de entrega.
- **Comunicações:** na mesma aba, **Registrar comunicação** (encaminhamento, requisição, quebra de sigilo). `paciente01` → **Meus dados** → "Com quem seus dados foram compartilhados".
- **Busca e contato de emergência:** item **Buscar** da barra de navegação (procura só nos casos da pessoa). No cadastro, o contato de emergência aparece na aba Risco.
- **Gráfico e salas:** no painel de `helena.supervisora`, o gráfico de atendimentos por mês: passe o mouse ou use Tab numa coluna; "Ver os números" abre a tabela. Em **Sessões**, agende escolhendo a sala: a sala ocupada é recusada. Em **Agenda**, o filtro **Sala** mostra a ocupação.
- **Contas:** `marta.direcao` → **Estudantes** → **Gerar senha provisória** (aparece uma vez; no banco fica só o hash).
- **Verificação em duas etapas:** **Minha conta** → **Ativar a verificação em duas etapas** → a chave para o aplicativo autenticador. Se alguém do grupo tiver o app no celular, mostre ao vivo: depois de **Sair**, a senha certa não basta. Ao terminar, use **"Restaurar dados de demonstração"**.
- **Sugestões do grupo:** `ana.tecnica` → no painel, **Localizar paciente** → digite "Exemplo" → Enter: abre a busca, e o termo não vai para o endereço da página. Na **Fila**, **Cadastrar paciente que não está na fila**: a mesma triagem, vazia; sem confirmar que o aviso de privacidade foi explicado, nada é gravado. Depois, `helena.supervisora` → **Duplas e trios** (no celular, em **Mais**): em "Todos os estudantes cadastrados", Hugo está "sem grupo" → escolha **Dupla 1** → **Incluir**: a dupla vira trio. O limite é de quatro estagiários; o quinto é recusado, também no banco. Frase: "A supervisão monta as duplas vendo todos os estudantes e também cadastra a turma, em **Estudantes**. Quem atribui o paciente continua sendo o supervisor."
- **Aplicativo no celular:** no celular, abra o site → botão da conta → **Instalar o Vinculum** (no Android, e no computador com Chrome ou Edge; no iPhone, Safari → **Compartilhar** → **Adicionar à Tela de Início**; se já estiver instalado, o botão não aparece: abra pelo ícone). O Vinculum abre pelo ícone, sem a barra do navegador; no Android, o toque longo no ícone mostra os atalhos **Agenda** e **Minha conta**. No computador, instalado, o ícone mostra só o número de pendências (evoluções para validar, por exemplo). Sem internet: F12 → **Network** → **Offline** → recarregue: o site abre pela cópia guardada, com a faixa "Sem internet". Frase: "A cópia guarda só os arquivos do próprio site. Quando o banco for ligado, dado de paciente nunca fica nela, e o ícone nunca mostra nome."

## Provas ao vivo (F12)

- **Network:** recarregue e mostre `dados-iniciais.json` (200) e que **nenhum** arquivo vem de outro site.
- **Console:** `PEP.db.usuarios[0].senhaHash` → mostra `pbkdf2-sha256$600000$...` (nada de senha).
- **Console (como Bia):** `PEP.regras.podeVerCaso(PEP.estado.usuarioAtual(), PEP.util.porId(PEP.db.casos, 'c04'))` → `false`.
- **Console (como Ana):** `PEP.db.auditoria[1].acao = 'apaguei'` → **Auditoria** → **Verificar integridade** → "Cadeia quebrada no evento 2".
- **Console:** `PEP.validar.cpf('123.456.789-00')` → `false`.
- **Application:** `sessionStorage` tem a sessão (some ao fechar a aba). Em `localStorage`, a cópia dos dados (`vinculo-dados-v2`) aparece só como `{"cofre":1,"alg":"AES-GCM-256",...}`: nenhum nome, nenhum texto clínico. A chave fica no IndexedDB (`vinculo-cofre`), e nem o próprio site consegue lê-la.

## Perguntas prováveis

- **Quais as stacks?** Hoje: HTML, CSS e JavaScript puros no GitHub Pages. Banco: PostgreSQL no Supabase (região São Paulo), com Supabase Auth e Storage. A troca é `js/config-banco.js`.
- **O banco aguenta?** ~109 MB por ano no cenário atual (2,1 GB em 20 anos, mais 2,9 GB de anexos); ~21 GB em 20 anos no cenário ×10. O pico é de ~47 pessoas ao mesmo tempo. Cabe no plano Pro do Supabase (US$ 25/mês, 8 GB de banco); quem mais cresce é a auditoria (registro de quem abriu cada prontuário). Detalhes em `docs/banco-de-dados.md`.
- **Por que não MySQL?** Também aguentaria, mas não tem regra de acesso por linha: o sigilo ficaria só no código.
- **Como provam que funciona?** 510 verificações automáticas no site (79 telas conferidas no teste de acessibilidade), 222 no banco (PostgreSQL de verdade, quase metade tentando burlar as regras) e o validador do JSON. Os três rodam sozinhos no GitHub a cada envio (aba **Actions**).
- **E se alguém chamar a API direto?** O banco aplica as mesmas regras (RLS e triggers): a estagiária só recebe as linhas dos casos dela e não consegue, por exemplo, gravar uma evolução já "validada".
- **E se roubarem a senha?** Com a verificação em duas etapas, a senha sozinha não abre nada, nem no banco. Em produção, ela é obrigatória para a equipe.
- **E se alguém copiar os dados do navegador?** A cópia guardada no aparelho é cifrada (AES-GCM de 256 bits) com uma chave que não sai do navegador, e uma cópia alterada fora do site não abre. A criptografia protege o que fica guardado, não a tela aberta: quem entra vê só o que o perfil dele pode ver. Com o banco ligado, os dados ficam no Supabase (disco cifrado, tráfego por HTTPS), não no aparelho.
- **E se o paciente estiver em risco?** O risco é registrado no caso, a supervisão precisa dar ciência, a notificação obrigatória tem órgão e prazo à vista e o plano de segurança fica com o paciente. O sistema não é canal de crise: mostra CVV 188 e SAMU 192.
- **A técnica vê tudo?** Vê a parte operacional de todos os casos; o conteúdo clínico de um caso que não é da equipe dela só com o motivo registrado, e o paciente vê quem acessou.
- **E quando o estagiário sai no fim do semestre?** Ele escreve o resumo de transferência, a supervisão valida, e o caso passa para a nova dupla com registro. A dupla anterior perde o acesso na hora; o prontuário continua inteiro.
- **Usa inteligência artificial?** Não. O revisor de escrita segue regras transparentes que a supervisão ajusta; nenhum texto clínico sai do sistema.
- **Por que a senha não exige símbolo?** O NIST proibiu regras de composição em 2025: elas levam a senhas previsíveis. Vale o comprimento (15 caracteres) e a lista de senhas comuns.
- **Os dados são reais?** Não. Tudo é fictício; CPFs gerados por algoritmo.
- **Por que a direção não vê o prontuário?** Sigilo: a função dela é acadêmica; indicadores bastam.
- **Por que o paciente pode ler o prontuário?** É direito dele (Res. CFP 05/2025, art. 13). Por isso o registro é técnico e a supervisão fica separada.
- **E o Figma?** É a Etapa 3, feita a partir das telas do site.
- **Tem aplicativo?** Tem: o Vinculum instala na tela inicial do celular e do computador e abre sem internet, sem passar por loja. Na App Store seria preciso um aplicativo nativo, conta paga de desenvolvedor e a revisão da Apple; para o PIC, a instalação pela tela inicial resolve, e o aplicativo se atualiza sozinho a cada publicação.
- **E notificação no celular?** Está estudada em `docs/notificacoes.md`: funciona no Android, no iPhone com o Vinculum instalado e no computador, mas o envio precisa do servidor, então entra quando o banco for ligado. O texto é sempre genérico: nem nome, nem conteúdo clínico.
- **Por que trio e quarteto?** Decisão do grupo a partir de uma sugestão do Dilson: o limite é de pessoas (até 4 estagiários), não de pacientes. Direção e supervisão cadastram os estudantes; a supervisão monta as duplas e atribui os pacientes. Ainda precisa ser confirmado com o cliente.

## Plano B

- **Sem internet:** se o site já foi aberto uma vez no aparelho, ele abre pela cópia guardada (aparece a faixa "Sem internet"). Se nunca foi aberto: abra a pasta no VS Code com a extensão **Live Server**.
- **Algo estranho na tela:** **Sair** → **"Restaurar dados de demonstração"**.
- **VLibras não abre:** depende do site do governo e da internet; mostre a declaração de acessibilidade. Se perguntarem de privacidade: o VLibras só carrega quando a pessoa pede, envia ao governo só o texto escolhido e o estatístico de uso dele fica bloqueado.
