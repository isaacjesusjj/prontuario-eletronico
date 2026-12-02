/* =========================================================
   inicio.js — navegação por hash (#/rota), título de cada
   tela, primeiro acesso (senha provisória e termo), aviso de
   inatividade e inicialização.
   Os dados vêm de dados/dados-iniciais.json, por isso o site
   precisa ser aberto por um servidor (GitHub Pages ou Live Server).
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.app = (function () {
  var ultimaRotaAuditada = '';
  var navegou = true;
  var primeiraTela = true; // na abertura, o foco fica no começo da página (o 1º Tab vai para "Pular para o conteúdo")

  // Rotas abertas (não precisam de login)
  var PUBLICAS = { entrar: 1, 'esqueci-senha': 1, inscricao: 1, 'inscricao-ok': 1, sobre: 1, privacidade: 1, termos: 1, acessibilidade: 1, regras: 1, acesso: 1 };
  // Páginas informativas que continuam abertas durante o primeiro acesso
  var INFORMATIVAS = { sobre: 1, privacidade: 1, termos: 1, acessibilidade: 1, regras: 1 };

  // Títulos da aba: nunca levam nome de paciente
  var TITULOS = {
    entrar: 'Entrar', 'esqueci-senha': 'Esqueci minha senha', inscricao: 'Fila de espera', 'inscricao-ok': 'Inscrição recebida', sobre: 'Sobre o projeto', privacidade: 'Aviso de privacidade',
    termos: 'Termos de uso', acessibilidade: 'Acessibilidade', regras: 'Regras e leis', acesso: 'Leitura do prontuário', painel: 'Início', casos: 'Casos',
    caso: 'Prontuário', imprimir: 'Cópia do prontuário', supervisao: 'Validação de evoluções', fila: 'Fila de espera', triagem: 'Triagem', alocacao: 'Alocação',
    agenda: 'Agenda', indicadores: 'Indicadores', solicitacoes: 'Pedidos: cópia do prontuário', 'meu-prontuario': 'Meu prontuário', 'meus-dados': 'Meus dados',
    'meu-plano': 'Meu plano de segurança',
    auditoria: 'Auditoria', 'pedidos-lgpd': 'Pedidos: direitos LGPD', 'pedidos-agenda': 'Pedidos: agendamento', 'copia-seguranca': 'Cópia de segurança', conta: 'Minha conta', estudantes: 'Estudantes e contas', paciente: 'Editar cadastro',
    'trocar-senha': 'Primeiro acesso', termo: 'Termo de responsabilidade', 'configurar-mfa': 'Verificação em duas etapas', busca: 'Busca de paciente', documento: 'Documento psicológico',
    mais: 'Mais'
  };

  function lerRota() {
    var partes = (window.location.hash || '#/entrar').replace(/^#\/?/, '').split('/');
    return { nome: partes[0] || 'entrar', p1: partes[1] || '', p2: partes[2] || '' };
  }

  // Registra na auditoria cada abertura de prontuário (uma vez por navegação)
  function auditarAbertura(u, rota) {
    if (!navegou || (rota.nome !== 'caso' && rota.nome !== 'documento')) return;
    if (rota.p1 === ultimaRotaAuditada) return;
    ultimaRotaAuditada = rota.p1;
    var doc = rota.nome === 'documento' ? PEP.util.porId(PEP.db.documentos, rota.p1) : null;
    var c = PEP.util.porId(PEP.db.casos, doc ? doc.casoId : rota.p1);
    if (!c) return;
    // A técnica sem motivo vê só a capa do caso: o evento é registrado quando ela informa o motivo
    if (PEP.regras.podeVerCaso(u, c) && PEP.regras.precisaJustificar(u, c)) { ultimaRotaAuditada = ''; return; }
    PEP.estado.registrarAuditoria(PEP.regras.podeVerCaso(u, c) ? 'Abriu o prontuário' + (doc ? ' (documento psicológico)' : '') : 'Tentativa de acesso negada ao prontuário', c.id);
  }

  function conteudo(u, rota) {
    var T = PEP.telas;
    switch (rota.nome) {
      case 'entrar': return T.entrar();
      case 'esqueci-senha': return T.esqueciSenha();
      case 'inscricao': return T.inscricao();
      case 'inscricao-ok': return T.inscricaoConcluida();
      case 'sobre': return T.sobre();
      case 'privacidade': return T.privacidade();
      case 'termos': return T.termos();
      case 'acessibilidade': return T.acessibilidade();
      case 'regras': return T.regras();
      case 'acesso': return T.acessoLink(rota.p1);
      case 'trocar-senha': return T.trocarSenhaObrigatoria(u);
      case 'termo': return T.termo(u);
      case 'configurar-mfa': return T.configurarMfa(u);
      case 'painel': return T.painel(u);
      case 'busca': return T.busca(u);
      case 'documento': return T.documento(u, rota.p1);
      case 'casos': return T.casos(u);
      case 'caso': return T.caso(u, rota.p1, rota.p2 || 'resumo');
      case 'imprimir': return T.imprimir(u, rota.p1);
      case 'supervisao': return T.supervisao(u);
      case 'fila': return T.fila(u);
      case 'triagem': return T.triagem(u, rota.p1);
      case 'paciente': return T.editarPaciente(u, rota.p1);
      case 'alocacao': return T.alocacao(u);
      case 'estudantes': return T.estudantes(u);
      case 'agenda': return T.agenda(u, rota.p1, rota.p2);
      case 'indicadores': return T.indicadores(u);
      case 'solicitacoes': return T.solicitacoes(u);
      case 'pedidos-lgpd': return T.pedidosLgpd(u);
      case 'pedidos-agenda': return T.pedidosAgenda(u);
      case 'copia-seguranca': return T.copiaSeguranca(u);
      case 'meu-prontuario': return T.meuProntuario(u);
      case 'meus-dados': return T.meusDados(u);
      case 'meu-plano': return T.meuPlano(u);
      case 'auditoria': return T.auditoria(u);
      case 'conta': return T.conta(u);
      case 'mais': return PEP.ui.telaMais(u);
      default: return '<h1>Página não encontrada</h1><a href="#/painel">Voltar ao início</a>';
    }
  }

  // O que as telas guardam na memória da página (termo da busca, filtros, senha provisória recém-gerada...)
  // é apagado quando muda quem está usando: em computador compartilhado, nada sobra para a próxima pessoa.
  // A leitura pelo link temporário (visitante) não passa por aqui: quem cuida dela é a troca de rota.
  var ultimoUsuarioId;
  function limparMemoriaDasTelas() {
    Object.keys(PEP.telas).forEach(function (k) {
      if (k.charAt(0) === '_' && k !== '_linkLiberado' && typeof PEP.telas[k] !== 'function') PEP.telas[k] = null;
    });
  }

  function renderizar() {
    if (!PEP.db) return; // o JSON ainda não terminou de carregar
    var u = PEP.estado.usuarioAtual();
    var idAtual = u ? u.id : null;
    if (ultimoUsuarioId !== undefined && idAtual !== ultimoUsuarioId) limparMemoriaDasTelas();
    ultimoUsuarioId = idAtual;
    var rota = lerRota();
    if (!u && !PUBLICAS[rota.nome]) { window.location.hash = '#/entrar'; rota = lerRota(); }
    if (u && (rota.nome === 'entrar' || rota.nome === 'esqueci-senha')) { window.location.hash = '#/painel'; rota = lerRota(); }
    // Primeiro acesso: MFA obrigatório, troca da senha provisória e aceite do termo vêm antes de tudo
    var pendencia = PEP.estado.pendenciaDeAcesso(u);
    // Códigos de recuperação recém-gerados aparecem uma vez só: a tela fica neles até a pessoa dizer que guardou
    if (u && PEP.telas._mfaCodigos && (rota.nome === 'conta' || rota.nome === 'configurar-mfa')) pendencia = rota.nome;
    if (pendencia && rota.nome !== pendencia && !INFORMATIVAS[rota.nome]) { window.location.hash = '#/' + pendencia; rota = lerRota(); }
    if (!pendencia && (rota.nome === 'trocar-senha' || rota.nome === 'termo' || rota.nome === 'configurar-mfa')) { window.location.hash = '#/painel'; rota = lerRota(); }

    if (rota.nome === 'caso' || rota.nome === 'documento') auditarAbertura(u, rota);
    else if (navegou) ultimaRotaAuditada = '';
    // Quem consulta a trilha de auditoria também fica registrado nela (uma vez por navegação)
    if (rota.nome === 'auditoria' && navegou && u && PEP.regras.podeVerAuditoria(u)) PEP.estado.registrarAuditoria('Consultou a trilha de auditoria', '—');
    if (navegou) carregarDoServidor(u, rota);

    document.body.setAttribute('data-tela', rota.nome);   // o CSS ajusta o topo na entrada
    PEP.ui.desenharTopo(u);
    PEP.ui.desenharMenu(u, window.location.hash);
    PEP.ui.desenharRodape();
    PEP.ui.definirTitulo(TITULOS[rota.nome] || '');
    var app = document.getElementById('app');
    try {
      app.innerHTML = conteudo(u, rota);
      PEP.ui.mostrarAbaAtual();
    } catch (erro) {
      app.innerHTML = '<h1>Erro ao montar a tela</h1><div class="aviso perigo">Use "Sair" e entre de novo. Se continuar, restaure os dados de demonstração.</div>';
      if (window.console) console.error(erro);
    }
    if (navegou) {
      window.scrollTo(0, 0);
      if (!primeiraTela) app.focus({ preventScroll: true });
      var anuncio = document.getElementById('anuncio');
      if (anuncio) anuncio.textContent = 'Página: ' + (TITULOS[rota.nome] || '');
    }
    navegou = false;
    primeiraTela = false;
  }

  // ---------- Inatividade: aviso 1 minuto antes de encerrar (WCAG 2.2, critério 2.2.1) ----------
  // No aviso, o texto que estava sendo escrito numa evolução é guardado como rascunho (só o autor vê).
  var rascunhosGuardados = null;
  function verificarInatividade() {
    var aviso = document.getElementById('aviso-sessao');
    var inativo = PEP.estado.tempoInativo();
    if (inativo === null) { aviso.hidden = true; rascunhosGuardados = null; return; }
    var limite = PEP.regra('inatividadeMinutos') * 60000;
    if (inativo >= limite) { aviso.hidden = true; rascunhosGuardados = null; renderizar(); return; }
    var faltam = Math.ceil((limite - inativo) / 1000);
    if (faltam <= 60) {
      if (rascunhosGuardados === null) rascunhosGuardados = PEP.acoes._guardarRascunhosAbertos();
      aviso.hidden = false;
      document.getElementById('aviso-sessao-texto').textContent = 'Por segurança, sua sessão vai encerrar em ' + faltam + ' segundos por falta de uso.' +
        (rascunhosGuardados ? ' O texto que você estava escrevendo foi guardado como rascunho.' : '');
    } else { aviso.hidden = true; rascunhosGuardados = null; }
  }

  function continuarSessao() {
    PEP.estado.marcarAtividade(true);
    document.getElementById('aviso-sessao').hidden = true;
    rascunhosGuardados = null;
    PEP.ui.toast('Sessão mantida.');
  }

  // Banco ligado: os indicadores vêm prontos do servidor (app.indicadores). Busca ao abrir a tela
  // de indicadores ou o painel da direção; a tela mostra "Carregando…" até chegar.
  function carregarDoServidor(u, rota) {
    var ad = PEP.repo.adaptador();
    if (!ad.remoto || !u || !ad.indicadores) return;
    if (rota.nome === 'meus-dados' && u.perfil === 'paciente' && !PEP.telas._acessosRemotos) {
      ad.acessosAoMeuProntuario().then(function (l) { PEP.telas._acessosRemotos = l; renderizar(); },
        function () { PEP.ui.toast('Não foi possível carregar a lista de acessos.'); });
    }
    var precisa = rota.nome === 'indicadores' || (rota.nome === 'painel' && u.perfil === 'direcao');
    // O painel usa os números sem filtro; a tela Indicadores, o filtro escolhido (cada um guarda a sua chave)
    var filtro = rota.nome === 'indicadores' ? (PEP.telas._filtroIndicadores || {}) : {};
    var chave = PEP.telas.chaveFiltro(filtro);
    if (!precisa || (PEP.telas._indicadoresRemotos && PEP.telas._indicadoresRemotosChave === chave)) return;
    ad.indicadores(filtro).then(function (ind) { PEP.telas._indicadoresRemotos = ind; PEP.telas._indicadoresRemotosChave = chave; renderizar(); },
      function () { PEP.ui.toast('Não foi possível carregar os indicadores do servidor.'); });
  }

  ['click', 'keydown', 'touchstart'].forEach(function (tipo) {
    document.addEventListener(tipo, function () { PEP.estado.marcarAtividade(); }, { passive: true });
  });
  setInterval(function () { if (PEP.db) verificarInatividade(); }, 5000);

  window.addEventListener('hashchange', function () {
    navegou = true;
    PEP.ui.fecharConta(false);   // trocar de tela fecha o menu da conta
    var aviso = document.getElementById('toast');
    if (aviso.getAttribute('data-importante') !== '1') aviso.classList.remove('visivel');   // aviso importante continua
    var rota = lerRota();
    if (rota.nome !== 'solicitacoes') PEP.telas._ultimoLink = null;
    if (rota.nome !== 'auditoria') PEP.telas._verificacao = null;
    if (rota.nome !== 'acesso') PEP.telas._linkLiberado = null;
    if (rota.nome !== 'estudantes') PEP.telas._importacao = null;
    PEP.telas._senhaGerada = null;   // senha provisória: mostrada uma vez, some ao trocar de tela
    if (rota.nome !== 'conta' && rota.nome !== 'configurar-mfa') { PEP.telas._mfaNovo = null; PEP.telas._mfaCodigos = null; }
    if (rota.nome !== 'caso') PEP.telas._modalidadeDoc = null;   // formulário de documento começa de novo em outro caso
    if (rota.nome !== 'indicadores' && rota.nome !== 'painel') PEP.telas._indicadoresRemotos = null; // ao voltar, busca números novos
    if (rota.nome !== 'meus-dados') PEP.telas._acessosRemotos = null;
    renderizar();
  });

  // A ação que já registrou a abertura (ex.: motivo da técnica) avisa, para não registrar duas vezes
  function marcarAberturaRegistrada(casoId) { ultimaRotaAuditada = casoId; navegou = true; }

  return { renderizar: renderizar, continuarSessao: continuarSessao, marcarAberturaRegistrada: marcarAberturaRegistrada };
})();

// Inicialização: primeiro lê o JSON de dados, depois desenha a tela
PEP.carregarDadosJson()
  .then(function () { return PEP.estado.carregar(); })   // a cópia guardada é cifrada: abrir é assíncrono
  .then(function () {
    // Banco ligado e sessão aberta: busca de novo os dados que o usuário pode ver
    var ad = PEP.repo.adaptador();
    return ad.remoto && ad.temSessao() ? ad.carregar() : null;
  })
  .then(function () {
    PEP.app.renderizar();
    var aviso = PEP.estado.avisoDeCarga();   // cópia guardada que não pôde ser usada: diz o que aconteceu
    if (aviso) PEP.ui.toast(aviso, 9000);
  })
  .catch(function (erro) {
    document.getElementById('app').innerHTML =
      '<h1>Não foi possível abrir</h1><div class="aviso perigo"><strong>Não foi possível ler os dados (dados/dados-iniciais.json).</strong> ' +
      'Abra o site por um servidor (ex.: GitHub Pages ou a extensão Live Server), não com duplo clique no arquivo.</div>';
    if (window.console) console.error(erro);
  });
