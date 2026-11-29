/* =========================================================
   telas-entrada.js — login, fila de espera pública e
   página "Sobre" (projeto, arquitetura e banco de dados).
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;
PEP.telas = PEP.telas || {};

(function () {
  var esc = function (t) { return PEP.util.esc(t); };

  // Segundo passo do login (verificação em duas etapas): a senha já conferiu, falta o código
  PEP.telas.entrarCodigo = function () {
    return '<h1>Verificação em duas etapas</h1>' +
      '<form class="cartao" data-form="mfa" style="max-width:480px" novalidate>' +
      '<p>Digite o código de 6 dígitos que aparece agora no seu aplicativo autenticador.</p>' +
      '<div class="aviso perigo" id="mfa-erro" role="alert" hidden></div>' +
      '<div class="campo"><label for="lg-codigo">Código</label><input id="lg-codigo" name="codigo" type="text" autocomplete="one-time-code" maxlength="9" required>' +
      '<span class="dica">Perdeu o celular? Use um dos códigos de recuperação (formato abcd-efgh); cada um vale uma vez.</span></div>' +
      '<div class="linha"><button class="botao" type="submit" id="lg-confirmar">Confirmar</button>' +
      '<button type="button" class="botao secundario" data-acao="cancelar-mfa">Voltar</button></div></form>';
  };

  // Logotipo da Faculdade (uso autorizado para o projeto acadêmico), servido pelo próprio site.
  // Versão verde para fundo claro e versão branca (oficial da Faculdade) para fundo verde.
  // O arquivo tem 303 × 85 px: até 32 px de altura ele fica nítido também em celular de tela densa.
  PEP.telas.logoFaculdade = function (altura, branco) {
    var h = altura || 32, w = Math.round(h * 303 / 85);
    return '<img class="logo-inst' + (branco ? ' branco' : '') + '" src="img/logo-fcmsantacasa' + (branco ? '-branco' : '') + '.png" width="' + w + '" height="' + h +
      '" alt="Faculdade de Ciências Médicas da Santa Casa de São Paulo">';
  };

  // Quem fez o projeto: aparece na entrada, no "Sobre" e no rodapé de todas as telas
  PEP.telas.GRUPO = ['Daniel Dantas', 'Dilson Rodrigues', 'Isaac de Jesus Lima'];

  // Faixa verde do alto da entrada: a marca do sistema em destaque e a da Faculdade embaixo, menor
  function faixaEntrada() {
    return '<section class="faixa-entrada" aria-labelledby="titulo-marca"><div class="entrada">' +
      '<h1 class="marca-grande" id="titulo-marca">' + PEP.ui.aneis() + 'Vinculum</h1>' +
      '<p class="apresentacao">Prontuário eletrônico da clínica-escola de Psicologia: da fila de espera ao encerramento do caso, com supervisão em cada registro.</p>' +
      PEP.telas.logoFaculdade(32, true) + '</div></section>';
  }

  PEP.telas.entrar = function () {
    if (PEP.estado.lerMfaPendente()) return PEP.telas.entrarCodigo();
    var meta = PEP.db._meta || {};
    var motivo = PEP.estado.lerMotivoSaida();
    var contas = PEP.config().demo.contasDestaque.map(function (id) {
      var u = PEP.util.porId(PEP.db.usuarios, id);
      if (!u) return '';
      return '<button type="button" class="perfil-cartao" data-acao="preencher-login" data-login="' + esc(u.login) + '">' +
        '<strong>' + esc(PEP.ui.nomeUsuario(u.id)) + '</strong><span class="perfil-tipo">' + esc(PEP.regras.nomePerfil(u.perfil)) + '</span></button>';
    }).join('');

    // Dois caminhos separados (Bloco 7): "Entrar" (quem já tem conta: equipe e pacientes em atendimento)
    // e "Quero atendimento" (quem procura a clínica). As contas de demonstração ficam recolhidas.
    return faixaEntrada() + '<div class="entrada">' +
      (motivo ? '<div class="aviso alerta" role="status">Sua sessão foi encerrada por ' + (motivo === 'inatividade' ? PEP.regra('inatividadeMinutos') + ' minutos sem uso' : 'tempo máximo de uso') + '. Entre de novo para continuar.</div>' : '') +
      '<div class="cartao"><form data-form="login" novalidate aria-labelledby="titulo-entrar">' +
      '<h2 id="titulo-entrar">Entrar</h2>' +
      '<p class="suave pequeno" style="margin-top:-.3rem">Equipe da clínica e pacientes em atendimento.</p>' +
      '<div class="aviso perigo" id="login-erro" role="alert" hidden></div>' +
      '<div class="campo"><label for="lg-usuario">Usuário ou e-mail</label>' +
      '<input id="lg-usuario" name="usuario" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>' +
      '<div class="campo"><label for="lg-senha">Senha</label>' +
      '<div class="senha-linha"><input id="lg-senha" name="senha" type="password" autocomplete="current-password" required>' +
      '<button type="button" class="botao secundario pequeno" data-acao="mostrar-senha" data-alvo="lg-senha" aria-pressed="false">Mostrar</button></div>' +
      '<a class="link-senha" href="#/esqueci-senha">Esqueci minha senha</a></div>' +
      '<button class="botao largo" type="submit" id="lg-entrar">Entrar</button></form>' +
      '<details class="ver-completa contas-demo-detalhes"><summary>Contas de demonstração</summary>' +
      '<p class="suave pequeno" style="margin:0">Contas fictícias: toque numa conta e depois em <strong>Entrar</strong>. Senha de todas: <strong>' + esc(meta.senhaDemonstracao || '') + '</strong>.</p>' +
      '<div class="contas-demo">' + contas + '</div></details></div>' +
      '<section class="cartao caminho-atendimento" aria-labelledby="titulo-atendimento"><h2 id="titulo-atendimento">Quero atendimento</h2>' +
      '<p>Atendimento psicológico com estudantes de Psicologia, sob supervisão. Para começar, entre na fila de espera: leva 2 minutos.</p>' +
      '<a class="botao secundario largo" href="#/inscricao">Entrar na fila de espera</a></section>' +
      '<section class="equipe-projeto" aria-labelledby="titulo-equipe"><h2 id="titulo-equipe" class="sr-only">Quem fez o Vinculum</h2>' +
      '<p class="suave pequeno">Feito por</p><ul>' + PEP.telas.GRUPO.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
      '<p class="suave pequeno">PIC · Análise e Desenvolvimento de Sistemas · FCMSCSP, 2026 · <a href="#/sobre">Sobre o projeto</a></p></section>' +
      '<button class="link-discreto" data-acao="restaurar">Restaurar dados de demonstração</button></div>';
  };

  // "Esqueci minha senha": tela curta, por perfil. No protótipo não há envio de e-mail: quem cuida
  // das contas gera uma senha provisória, e a pessoa cria a dela no primeiro acesso.
  // Com o banco ligado, o Supabase Auth manda o link para o e-mail (mesma resposta, exista ou não a conta).
  PEP.telas.esqueciSenha = function () {
    var remoto = PEP.repo.adaptador().remoto;
    return faixaEntrada() + '<div class="entrada">' +
      '<div class="cartao"><a href="#/entrar" class="voltar">‹ Entrar</a><h2 style="margin-top:.3rem">Esqueci minha senha</h2>' +
      (remoto ?
        '<form data-form="recuperar-senha" novalidate><div class="campo"><label for="es-email">Seu e-mail cadastrado</label>' +
        '<input id="es-email" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></div>' +
        '<button class="botao largo" type="submit">Enviar link para criar outra senha</button>' +
        '<p class="suave pequeno" id="es-resposta" role="status" style="margin:.6rem 0 0"></p></form>' :
        '<p>Você recebe uma <strong>senha provisória</strong> e, ao entrar com ela, cria a sua.</p>') +
      '</div>' +
      '<section class="cartao" aria-labelledby="titulo-quem-gera"><h2 id="titulo-quem-gera">Quem gera a senha provisória</h2><ul class="lista-itens">' +
      '<li><span class="sinal info" aria-hidden="true"></span><div class="resto"><strong>Estudantes, supervisão e equipe</strong>' +
      '<small>Peça a senha provisória à coordenação do curso.</small></div></li>' +
      '<li><span class="sinal info" aria-hidden="true"></span><div class="resto"><strong>Paciente</strong>' +
      '<small>Fale com a psicóloga técnica da clínica-escola. Ela confere quem é você antes de gerar a senha provisória.</small></div></li></ul></section>' +
      '<p class="suave pequeno">Ninguém da clínica pede a sua senha. Não envie senha por mensagem.</p>' +
      (remoto ? '' : '<div class="aviso info pequeno"><strong>Na demonstração:</strong> a direção (<code>marta.direcao</code>) gera a senha provisória da equipe em "Estudantes"; ' +
        'a técnica (<code>ana.tecnica</code>) gera a do paciente no Resumo do caso dele.</div>') +
      '<a class="botao secundario largo" href="#/entrar">Voltar para entrar</a></div>';
  };

  // No protótipo (dados no navegador), nenhuma clínica recebe a inscrição. Quem chegar aqui
  // procurando ajuda de verdade precisa saber disso e para onde ir.
  function avisoPrototipo() {
    if (PEP.repo.adaptador().remoto) return '';
    return '<div class="aviso alerta" role="note"><strong>Protótipo acadêmico.</strong> Nenhuma clínica recebe esta inscrição: os dados ficam só neste navegador. ' +
      'Se você procura atendimento psicológico, procure a UBS mais perto de você ou o CAPS da sua cidade. Em crise: CVV 188 (24 horas) · SAMU 192.</div>';
  }

  // Fila de espera online: poucos campos, aviso de urgência, aviso de privacidade e CPF validado
  // Inscrição na fila em 2 etapas (PEP.form, em validadores.js): "Seus dados" e "O atendimento". No topo, só o
  // aviso de urgência, em uma linha. O aviso de protótipo e o de privacidade ficam na etapa 2, antes de enviar.
  var ETAPAS_INSCRICAO = ['Seus dados', 'O atendimento'];
  PEP.telas.inscricao = function () {
    var periodos = PEP.ui.opcoes(PEP.lista('periodos'));
    function botao(para, texto, secundario) { return PEP.form.botaoEtapa('etapa-inscricao', para, texto, secundario); }
    return '<a href="#/entrar" class="voltar">‹ Voltar</a>' +
      '<h1>Fila de espera da clínica-escola</h1>' +
      '<div class="aviso perigo" role="note"><strong>É urgente?</strong> Não espere a fila: CVV 188 (24 horas), SAMU 192 ou a UPA mais próxima.</div>' +
      '<form class="cartao em-etapas" data-form="inscricao" id="form-inscricao" data-etapa="1" novalidate>' +
      PEP.form.faixaEtapas('etapa-inscricao', ETAPAS_INSCRICAO, 'Etapas da inscrição') +
      // 1. Quem é a pessoa e como falar com ela
      PEP.form.etapa('f', 1, ETAPAS_INSCRICAO,
        '<p class="suave pequeno">Campos com * são obrigatórios.</p>' +
        '<div class="grade-2">' +
        '<div class="campo"><label for="f-nome">Nome completo *</label><input id="f-nome" name="nome" type="text" required maxlength="80" autocomplete="name"></div>' +
        '<div class="campo"><label for="f-social">Nome que prefere usar</label><input id="f-social" name="social" type="text" maxlength="80"><span class="dica">Opcional. Respeitamos o nome social.</span></div>' +
        '<div class="campo"><label for="f-nasc">Data de nascimento *</label><input id="f-nasc" name="nascimento" type="date" required autocomplete="bday"></div>' +
        '<div class="campo"><label for="f-cpf">CPF *</label><input id="f-cpf" name="cpf" type="text" inputmode="numeric" data-mascara="cpf" maxlength="14" placeholder="000.000.000-00" autocomplete="off">' +
        '<label class="check pequeno" style="margin:.3rem 0 0"><input type="checkbox" id="f-semcpf" name="semcpf"> <span>Não tenho CPF (a equipe confirma quem você é no primeiro encontro)</span></label></div>' +
        '<div class="campo"><label for="f-tel">Telefone para contato *</label><input id="f-tel" name="telefone" type="tel" data-mascara="telefone" maxlength="15" placeholder="(11) 90000-0000" autocomplete="tel"></div>' +
        '<div class="campo"><label for="f-email">E-mail</label><input id="f-email" name="email" type="email" maxlength="254" autocomplete="email"><span class="dica">Opcional.</span></div>' +
        '</div>' +
        // Aparece só para menor de 18 anos (pela data de nascimento)
        '<div class="campo" id="linha-resp" hidden><label for="f-resp">Nome do responsável legal *</label><input id="f-resp" name="responsavel" type="text" maxlength="80">' +
        '<span class="dica">Quem tem menos de 18 anos se inscreve com a autorização do responsável.</span></div>',
        botao(2, 'Continuar')) +
      // 2. O que a pessoa procura, o período e o aviso de privacidade
      PEP.form.etapa('f', 2, ETAPAS_INSCRICAO,
        '<div class="campo"><label for="f-resumo">Em poucas palavras, o que te traz aqui? *</label>' +
        '<span class="dica" id="f-resumo-dica">Não precisa contar detalhes. Vamos conversar com calma no primeiro encontro. Até 140 caracteres.</span>' +
        '<input id="f-resumo" name="resumo" type="text" required maxlength="140" aria-describedby="f-resumo-dica"></div>' +
        // Aparece se o relato tiver sinal de urgência (_config.listas.sinaisUrgencia): urgência não espera a fila
        '<div class="aviso perigo" id="f-urgencia" role="alert" hidden><strong>O que você escreveu pode ser urgente.</strong> Não espere a fila: ' +
        'ligue <strong>188 (CVV, 24 horas)</strong>, <strong>192 (SAMU)</strong> ou vá à UPA mais próxima. Se quiser, termine a inscrição também: a equipe vai procurar você primeiro.</div>' +
        '<div class="campo"><label for="f-periodo">Melhor período</label><select id="f-periodo" name="periodo">' + periodos + '</select></div>' +
        '<div class="aviso info pequeno"><strong>Seus dados.</strong> Servem só para organizar a fila e falar com você, e só a equipe da clínica vê. ' +
        'Você pode sair da fila, corrigir ou consultar seus dados quando quiser. <a href="#/privacidade" target="_blank" rel="noopener">Ler o aviso completo</a> (abre em nova aba).</div>' +
        '<label class="check"><input type="checkbox" name="ciente" id="f-ciente"> <span>Li o aviso de privacidade e quero entrar na fila. *</span></label>' +
        '<label class="check" id="linha-resp-ok" hidden><input type="checkbox" name="responsavelOk" id="f-respok"> <span>Sou responsável legal e autorizo esta inscrição. *</span></label>' +
        avisoPrototipo(),
        botao(1, 'Voltar', true) + '<button class="botao" type="submit">Enviar inscrição</button>') +
      '</form>';
  };

  PEP.telas.inscricaoConcluida = function () {
    // Mesma mensagem para todos: o formulário público não revela se o CPF já tem cadastro
    return avisoPrototipo() + '<div class="cartao"><h1>Inscrição recebida</h1>' +
      '<p>A equipe da clínica-escola vai entrar em contato pelo telefone informado. Se você já tiver cadastro ou outra inscrição, a equipe junta as informações.</p>' +
      '<p class="suave">Se a situação ficar urgente enquanto você espera: SAMU 192 · CVV 188 (24 horas).</p>' +
      '<a class="botao secundario" href="#/entrar">Voltar ao início</a></div>';
  };

  PEP.telas.sobre = function () {
    return '<h1>Sobre o Vinculum</h1>' + PEP.telas.logoFaculdade(32) +
      '<div class="cartao"><h2>O projeto</h2>' +
      '<p>Protótipo funcional do Projeto Integrador de Curso (PIC) de Análise e Desenvolvimento de Sistemas, Faculdade de Ciências Médicas da Santa Casa de São Paulo, 2º semestre de 2026.</p>' +
      '<p><strong>Grupo:</strong> ' + esc(PEP.telas.GRUPO.slice(0, -1).join(', ') + ' e ' + PEP.telas.GRUPO.slice(-1)) + '.</p>' +
      '<p><strong>O nome:</strong> <em>vinculum</em> é "laço", em latim. O sistema existe para manter o vínculo entre o paciente e a clínica-escola, e o acesso de cada pessoa nasce e termina com o vínculo de estágio.</p>' +
      '<p class="suave"><strong>Versões anteriores:</strong> Etapa 1, requisitos (Adônis Silveira, Isaac Jesus, Felipe Moretti e Giovane Guedes, 1º semestre de 2026); ' +
      'protótipo de telas v1 (Daniel Dantas, Dilson Rodrigues, Gustavo Santos e Ryan Mendes).</p></div>' +
      '<div class="cartao"><h2>O problema que o sistema ataca</h2>' +
      '<p>Registros em papel e pacientes que vêm uma vez e não voltam. O Vinculum registra faltas, abre um fluxo de contato quando há duas faltas seguidas e mostra os motivos de abandono nos indicadores.</p></div>' +
      '<div class="cartao"><h2>Como está construído</h2><div class="tabela-rolagem"><table><caption class="sr-only">Arquitetura atual e alvo</caption>' +
      '<thead><tr><th scope="col">Camada</th><th scope="col">Hoje (protótipo)</th><th scope="col">Produção (próxima etapa)</th></tr></thead><tbody>' +
      '<tr><td>Telas</td><td>HTML, CSS e JavaScript puros, no GitHub Pages</td><td>As mesmas telas, no mesmo endereço</td></tr>' +
      '<tr><td>Dados</td><td>JSON com uma coleção por tabela; cópia no navegador</td><td>PostgreSQL no Supabase, região São Paulo</td></tr>' +
      '<tr><td>Troca</td><td colspan="2"><code>js/config-banco.js</code>: muda o adaptador de <code>local</code> para <code>supabase</code>. As telas não mudam.</td></tr>' +
      '<tr><td>Login</td><td>Hash PBKDF2 com sal, bloqueio por tentativas, sessão que expira</td><td>Supabase Auth com MFA e, depois, login institucional</td></tr>' +
      '<tr><td>Quem vê o quê</td><td>Regras em <code>js/permissoes.js</code></td><td>As mesmas regras como políticas RLS no banco (<code>banco/schema.sql</code>)</td></tr>' +
      '<tr><td>Auditoria</td><td>Cadeia de hash verificável na tela</td><td>Tabela só de inserção, com trigger e cadeia de hash no banco</td></tr>' +
      '<tr><td>Arquivos</td><td>IndexedDB do navegador, com tipo, tamanho e hash conferidos</td><td>Supabase Storage em bucket privado</td></tr>' +
      '</tbody></table></div>' +
      '<p class="suave pequeno">Projeção de volume (cenário atual: 800 estudantes, 400 pacientes por semestre): cerca de 109 MB de banco por ano e 2,1 GB em 20 anos de guarda (mais 2,9 GB de anexos). Premissas em <code>banco/projecao.py</code>.</p></div>' +
      '<div class="cartao"><h2>Regras e leis</h2><p>Cada regra do sistema tem a norma de origem e a tela em que aparece: <a href="#/regras">ver a matriz de regras e leis</a>. ' +
      'Veja também o <a href="#/privacidade">aviso de privacidade</a>, os <a href="#/termos">termos de uso</a> e a <a href="#/acessibilidade">declaração de acessibilidade</a>.</p></div>' +
      '<div class="cartao"><h2>ODS (ONU)</h2><p><strong>ODS 3, Saúde e bem-estar:</strong> mais continuidade no cuidado em saúde mental. ' +
      '<strong>ODS 4, Educação de qualidade:</strong> formação supervisionada dos estudantes de Psicologia.</p></div>' +
      '<div class="aviso alerta"><strong>O que ainda é simulado:</strong> os dados ficam no navegador de quem usa, e as regras rodam no navegador. ' +
      'Com o banco ligado, as mesmas regras passam a ser aplicadas pelo servidor.</div>';
  };
})();
