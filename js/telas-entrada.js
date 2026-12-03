/* =========================================================
   telas-entrada.js — login, fila de espera pública e
   página "Sobre" (o que é o Vinculum e quem fez).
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
    return '<img class="logo-inst' + (branco ? ' branco' : '') + '" src="' + PEP.caminho('img/logo-fcmsantacasa' + (branco ? '-branco' : '') + '.png') + '" width="' + w + '" height="' + h +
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
    // Contas de demonstração: só sem o banco. Com o banco ligado, o site é o da clínica e cada pessoa tem a sua conta.
    // No endereço /demo/ (js/ambiente.js) elas já vêm abertas: é por lá que a banca entra pelo QR Code.
    var demonstracao = !PEP.repo.adaptador().remoto;
    var contas = !demonstracao ? '' : PEP.config().demo.contasDestaque.map(function (id) {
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
      '<p class="suave pequeno" style="margin-top:-.3rem">' + (PEP.ambiente.demo ? 'Demonstração com dados fictícios: escolha uma conta abaixo.' : 'Equipe da clínica e pacientes em atendimento.') + '</p>' +
      '<div class="aviso perigo" id="login-erro" role="alert" hidden></div>' +
      '<div class="campo"><label for="lg-usuario">Usuário ou e-mail</label>' +
      '<input id="lg-usuario" name="usuario" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>' +
      '<div class="campo"><label for="lg-senha">Senha</label>' +
      '<div class="senha-linha"><input id="lg-senha" name="senha" type="password" autocomplete="current-password" required>' +
      '<button type="button" class="botao secundario pequeno" data-acao="mostrar-senha" data-alvo="lg-senha" aria-pressed="false">Mostrar</button></div>' +
      '<a class="link-senha" href="#/esqueci-senha">Esqueci minha senha</a></div>' +
      '<button class="botao largo" type="submit" id="lg-entrar">Entrar</button></form>' +
      (demonstracao ? '<details class="ver-completa contas-demo-detalhes"' + (PEP.ambiente.demo ? ' open' : '') + '><summary>Contas de demonstração</summary>' +
      '<p class="suave pequeno" style="margin:0">Contas fictícias: toque numa conta e depois em <strong>Entrar</strong>. Senha de todas: <strong>' + esc(meta.senhaDemonstracao || '') + '</strong>.</p>' +
      '<div class="contas-demo">' + contas + '</div></details>' : '') + '</div>' +
      '<section class="cartao caminho-atendimento" aria-labelledby="titulo-atendimento"><h2 id="titulo-atendimento">Quero atendimento</h2>' +
      '<p>Atendimento psicológico com estudantes de Psicologia, sob supervisão. Para começar, entre na fila de espera: leva 2 minutos.</p>' +
      '<a class="botao secundario largo" href="#/inscricao">Entrar na fila de espera</a></section>' +
      '<section class="equipe-projeto" aria-labelledby="titulo-equipe"><h2 id="titulo-equipe" class="sr-only">Quem fez o Vinculum</h2>' +
      '<p class="suave pequeno">Feito por</p><ul>' + PEP.telas.GRUPO.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
      '<p class="suave pequeno">PIC · Análise e Desenvolvimento de Sistemas · FCMSCSP, 2026 · <a href="#/sobre">Sobre o projeto</a></p></section>' +
      (demonstracao ? '<button class="link-discreto" data-acao="restaurar">Restaurar dados de demonstração</button>' : '') + '</div>';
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

  // Sem o banco ligado (dados no navegador), nenhuma clínica recebe a inscrição. Quem chegar aqui
  // procurando ajuda de verdade precisa saber disso e para onde ir. Com o banco ligado, o aviso some sozinho.
  function avisoPrototipo() {
    if (PEP.repo.adaptador().remoto) return '';
    return '<div class="aviso alerta" role="note"><strong>Modo de demonstração.</strong> Nenhuma clínica recebe esta inscrição: os dados ficam só neste navegador. ' +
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

  // "Sobre": curto e direto (02/12, pedido do grupo). A arquitetura e o banco ficam no README e na apresentação.
  PEP.telas.sobre = function () {
    var g = PEP.telas.GRUPO;
    return '<h1>Sobre o Vinculum</h1>' + PEP.telas.logoFaculdade(32) +
      '<div class="cartao sobre"><p class="sobre-abertura">O Vinculum é o prontuário eletrônico da clínica-escola de Psicologia da Faculdade de Ciências Médicas da Santa Casa de São Paulo. ' +
      'Reúne num só lugar a fila de espera, a triagem, as sessões, as evoluções e a supervisão dos estagiários.</p>' +
      '<p>O nome vem do latim <em>vinculum</em>, laço: o vínculo entre o paciente e a clínica, que o sistema ajuda a manter.</p></div>' +
      '<div class="cartao"><h2>Em poucas palavras</h2><ul class="lista-sobre">' +
      '<li><strong>Sigilo.</strong> Cada pessoa vê só o que o seu papel permite, e todo acesso fica registrado.</li>' +
      '<li><strong>Supervisão.</strong> A evolução só vale com a assinatura do supervisor do caso.</li>' +
      '<li><strong>Continuidade.</strong> Faltas e risco de abandono aparecem a tempo de a equipe agir.</li></ul></div>' +
      '<div class="cartao"><h2>Quem fez</h2><p>' + esc(g.slice(0, -1).join(', ') + ' e ' + g.slice(-1)) + '.</p>' +
      '<p class="suave pequeno">Projeto Integrador de Análise e Desenvolvimento de Sistemas, 2026. ' +
      'Veja também as <a href="#/regras">regras e leis</a>, o <a href="#/privacidade">aviso de privacidade</a>, os <a href="#/termos">termos de uso</a> e a <a href="#/acessibilidade">acessibilidade</a>.</p></div>';
  };
})();
