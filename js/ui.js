/* =========================================================
   ui.js — topo (marca e menu da conta), navegação por perfil
   (barra embaixo no celular, coluna à esquerda no computador),
   rodapé, página "Mais" e pequenos componentes.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.ui = (function () {
  var esc = function (t) { return PEP.util.esc(t); };
  function el(id) { return document.getElementById(id); }

  // Ícones de traço (desenhados para o projeto; herdam a cor do texto)
  var ICONES = {
    inicio: '<path d="M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    casos: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
    agenda: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    buscar: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    validar: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.3 2.4 2.4 4.8-5.2"/>',
    fila: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1.1"/><circle cx="4.8" cy="12" r="1.1"/><circle cx="4.8" cy="17.5" r="1.1"/>',
    pessoas: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.5 5.5a3.3 3.3 0 0 1 0 6.3M17.5 13.8a6 6 0 0 1 3.5 5.7"/>',
    indicadores: '<path d="M4 20h16"/><path d="M7 16.5v-5M12 16.5V7M17 16.5v-8"/>',
    auditoria: '<path d="M12 3.5 19 6v5.5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z"/><path d="m9 12 2.2 2.2L15 10.5"/>',
    pedidos: '<path d="M4 13.5 6.5 5h11l2.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M4 13.5h4.5l1 2.5h5l1-2.5H20"/>',
    plano: '<path d="M12 20s-7.5-4.6-8.5-9.6A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 8.5 2.8C19.5 15.4 12 20 12 20z"/>',
    prontuario: '<path d="M6.5 3.5h7l4 4V20a.5.5 0 0 1-.5.5H6.5A.5.5 0 0 1 6 20V4a.5.5 0 0 1 .5-.5z"/><path d="M13.5 3.5V8H18M9 12.5h6M9 16h6"/>',
    dados: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    estudantes: '<circle cx="10" cy="8.5" r="3.3"/><path d="M4 19.5a6 6 0 0 1 12 0M19 8v6M16 11h6"/>',
    conta: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
    acessibilidade: '<circle cx="12" cy="4.8" r="1.6"/><path d="M5 8.5c2.3.7 4.6 1 7 1s4.7-.3 7-1M12 9.5V14m0 0-3 6m3-6 3 6"/>',
    // Marcas de lista de verificação (passagem do caso): feito, impede, atenção
    impede: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
    atencao: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5M12 17v.2"/>',
    mais: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>'
  };
  function icone(nome) {
    return '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONES[nome] || '') + '</svg>';
  }
  // Marca do Vinculum: dois anéis entrelaçados (o símbolo fica no index.html)
  function aneis() { return '<svg class="aneis" viewBox="0 0 42 28" aria-hidden="true" focusable="false"><use href="#aneis"></use></svg>'; }

  // Navegação de cada perfil: cada um vê só o que precisa (princípio da necessidade).
  // [endereço, nome, ícone, outros endereços que deixam o item marcado]
  // No celular cabem 5 itens na barra; se houver mais, os 4 primeiros ficam e o resto vai para "Mais".
  var MENUS = {
    estagiario: [['#/painel', 'Início', 'inicio'], ['#/casos', 'Casos', 'casos', ['#/caso/', '#/documento/']], ['#/agenda', 'Agenda', 'agenda'], ['#/busca', 'Buscar', 'buscar']],
    supervisor: [['#/painel', 'Início', 'inicio'], ['#/supervisao', 'Validação', 'validar'], ['#/casos', 'Casos', 'casos', ['#/caso/', '#/documento/', '#/imprimir/']],
      ['#/agenda', 'Agenda', 'agenda'], ['#/alocacao', 'Duplas', 'pessoas'], ['#/estudantes', 'Estudantes', 'estudantes'], ['#/indicadores', 'Indicadores', 'indicadores'], ['#/busca', 'Buscar', 'buscar']],
    // Técnica: sem "Buscar" (o campo de busca fica no Início e em Casos; a tela de resultados deixa "Casos" marcado)
    tecnico: [['#/painel', 'Início', 'inicio'], ['#/fila', 'Fila', 'fila', ['#/triagem/']], ['#/casos', 'Casos', 'casos', ['#/caso/', '#/documento/', '#/imprimir/', '#/paciente/', '#/busca']],
      ['#/agenda', 'Agenda', 'agenda'], ['#/alocacao', 'Alocação', 'pessoas'], ['#/solicitacoes', 'Pedidos', 'pedidos', ['#/pedidos-lgpd', '#/pedidos-agenda']],
      ['#/indicadores', 'Indicadores', 'indicadores'], ['#/auditoria', 'Auditoria', 'auditoria', ['#/copia-seguranca']]],
    paciente: [['#/painel', 'Início', 'inicio'], ['#/agenda', 'Sessões', 'agenda'], ['#/meu-prontuario', 'Prontuário', 'prontuario'],
      ['#/meu-plano', 'Meu plano', 'plano'], ['#/meus-dados', 'Meus dados', 'dados']],
    direcao: [['#/painel', 'Início', 'inicio'], ['#/indicadores', 'Indicadores', 'indicadores'], ['#/alocacao', 'Grupos', 'pessoas'], ['#/estudantes', 'Estudantes', 'estudantes']]
  };
  var CABEM_NA_BARRA = 5;
  // O que tem em cada item, em uma frase (aparece na página "Mais"), para quem chega agora entender
  var DESCRICOES = {
    '#/painel': 'Resumo do dia: números, pendências e próximas sessões.',
    '#/casos': 'Pacientes em atendimento e o prontuário de cada um.',
    '#/agenda': 'Sessões por dia, semana ou mês, com a sala.',
    '#/busca': 'Encontrar um paciente pelo nome, entre os casos que você pode ver.',
    '#/supervisao': 'Evoluções enviadas pelos estagiários, para validar ou devolver.',
    '#/alocacao': 'Grupos de estágio, duplas, trios e quartetos, e os pacientes de cada um.',
    '#/indicadores': 'Números do serviço, sem nomes: atendimentos, faltas e abandono.',
    '#/fila': 'Pessoas inscritas esperando atendimento, para triar.',
    '#/solicitacoes': 'Pedidos dos pacientes: cópia do prontuário e direitos da LGPD.',
    '#/auditoria': 'Quem fez o quê e quando, com verificação contra adulteração.',
    '#/estudantes': 'Cadastrar estudantes: importar a turma ou um por um, com senha provisória.',
    '#/meu-prontuario': 'Pedir a cópia do seu prontuário.',
    '#/meu-plano': 'O plano de segurança que você fez com quem te atende.',
    '#/meus-dados': 'Seus dados, quem acessou o seu prontuário e seus pedidos pela LGPD.',
    '#/conta': 'Trocar a senha e ligar a verificação em duas etapas.'
  };
  function itensExtras(u) {
    var itens = MENUS[u.perfil] || [];
    return itens.length > CABEM_NA_BARRA ? itens.slice(CABEM_NA_BARRA - 1) : [];
  }

  // Nome do paciente nas telas: no modo discreto (js/privacidade.js), só as iniciais e um código
  function discreto() { return PEP.privacidade && PEP.privacidade.discreto(); }
  function nomePaciente(p, codigo) {
    if (!p) return 'sem cadastro';
    var n = p.nomeSocial || p.nome;
    return discreto() ? PEP.privacidade.iniciais(n) + (codigo ? ' · ' + codigo : '') : n;
  }
  function nomeInscricao(i) { return discreto() ? PEP.privacidade.iniciais(i.nome) + ' · ' + i.id : i.nome; }

  function nomeUsuario(id) {
    if (id === 'visitante') return 'Visitante';
    var u = PEP.util.porId(PEP.db.usuarios, id);
    if (!u) return id || 'ninguém';
    if (u.nome) return u.nome;
    var p = PEP.regras.pacienteDoUsuario(u);
    return p ? nomePaciente(p, p.id) : u.login;
  }

  function pacienteDoCaso(caso) { return PEP.util.porId(PEP.db.pacientes, caso.pacienteId); }
  function nomePacienteDoCaso(caso) { return nomePaciente(pacienteDoCaso(caso), caso.id); }
  function idade(p) { return PEP.util.idade(p.dataNascimento); }

  // ---------- Menu da conta (preferências da tela, Minha conta e Sair) ----------
  // Fica num botão só no topo, para o topo caber no celular. Abre e fecha com clique,
  // fecha com Esc (o foco volta ao botão), ao clicar fora, ao sair dele com Tab e ao trocar de tela.
  var contaAberta = false, ultimoUsuario = null;

  function itemAlternar(acao, nome, ligado) {
    return '<li><button type="button" class="item-conta" data-acao="' + acao + '" aria-pressed="' + (ligado ? 'true' : 'false') + '">' + nome +
      '<span class="estado" aria-hidden="true">' + (ligado ? 'ligado' : 'desligado') + '</span></button></li>';
  }
  function preferenciasDeTela() {
    return '<li><div class="linha-fonte"><span id="rotulo-fonte">Tamanho do texto</span><span class="botoes" role="group" aria-labelledby="rotulo-fonte">' +
      '<button type="button" class="botao-acess" data-acao="fonte-menor">A−<span class="sr-only"> diminuir o texto</span></button>' +
      '<button type="button" class="botao-acess" data-acao="fonte-maior">A+<span class="sr-only"> aumentar o texto</span></button></span></div></li>' +
      itemAlternar('alto-contraste', 'Alto contraste', document.documentElement.classList.contains('contraste')) +
      itemAlternar('reduzir-movimento', 'Reduzir movimento', PEP.acessibilidade && PEP.acessibilidade.movimentoReduzido()) +
      '<li><button type="button" class="item-conta" data-acao="vlibras">Libras (VLibras)</button></li>' +
      // Só aparece quando o navegador oferece a instalação (js/aplicativo.js)
      (PEP.aplicativo && PEP.aplicativo.podeInstalar() ? '<li><button type="button" class="item-conta" data-acao="instalar-app">Instalar o Vinculum</button></li>' : '');
  }

  function desenharTopo(u) {
    var topo = el('topo');
    if ((u && u.id) !== ultimoUsuario) { contaAberta = false; ultimoUsuario = u && u.id; }
    // Se o foco estava num botão do topo, volta para o mesmo botão depois de redesenhar
    var ativo = document.activeElement, focoAcao = ativo && topo.contains(ativo) ? (ativo.getAttribute('data-acao') || ativo.id) : null;
    var html = '<a class="marca-topo" href="' + (u ? '#/painel' : '#/entrar') + '">' + aneis() + '<span class="nome-marca">Vinculum</span><span class="sr-only">: início</span></a>' +
      '<div class="topo-direita">';
    if (u) {
      var nome = nomeUsuario(u.id);
      html += '<button type="button" class="botao-conta" id="botao-conta" data-acao="menu-conta" aria-expanded="' + contaAberta + '" aria-controls="menu-conta">' +
        '<span class="avatar" aria-hidden="true">' + esc(String(nome).charAt(0).toUpperCase()) + '</span><span class="nome-conta">' + esc(nome) + '</span>' +
        '<span class="sr-only">Conta e preferências</span></button>' +
        '<div class="menu-conta" id="menu-conta"' + (contaAberta ? '' : ' hidden') + '>' +
        '<div class="menu-conta-quem"><strong>' + esc(nome) + '</strong><span>' + esc(u.cargo || PEP.regras.nomePerfil(u.perfil)) + '</span></div><ul>' +
        itemAlternar('modo-discreto', 'Modo discreto', discreto()) +
        '<li><button type="button" class="item-conta" data-acao="cobrir-tela">Cobrir a tela</button></li>' +
        preferenciasDeTela() +
        '<li><a class="item-conta" href="#/conta">Minha conta</a></li>' +
        '<li><button type="button" class="item-conta sair" data-acao="sair">Sair</button></li></ul></div>';
    } else {
      html += '<button type="button" class="botao-conta" id="botao-conta" data-acao="menu-conta" aria-expanded="' + contaAberta + '" aria-controls="menu-conta">' +
        icone('acessibilidade') + '<span class="texto-botao">Acessibilidade</span></button>' +
        '<div class="menu-conta" id="menu-conta"' + (contaAberta ? '' : ' hidden') + '><ul>' + preferenciasDeTela() + '</ul></div>';
    }
    topo.innerHTML = html + '</div>';
    if (focoAcao) {
      var volta = topo.querySelector('[data-acao="' + focoAcao + '"]') || el(focoAcao);
      if (volta) volta.focus();
    }
  }

  function alternarConta(abrir) {
    contaAberta = typeof abrir === 'boolean' ? abrir : !contaAberta;
    var b = el('botao-conta'), m = el('menu-conta');
    if (b) b.setAttribute('aria-expanded', contaAberta ? 'true' : 'false');
    if (m) m.hidden = !contaAberta;
  }
  function fecharConta(devolverFoco) {
    if (!contaAberta) return;
    alternarConta(false);
    if (devolverFoco && el('botao-conta')) el('botao-conta').focus();
  }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && contaAberta) fecharConta(true); });
  document.addEventListener('click', function (ev) {
    if (contaAberta && ev.target.closest && !ev.target.closest('.topo-direita')) fecharConta(false);
  });
  document.addEventListener('focusin', function (ev) {
    if (contaAberta && ev.target.closest && !ev.target.closest('.topo-direita') && !ev.target.closest('.cortina')) fecharConta(false);
  });

  // "Pular para o conteúdo": as rotas do site usam o # do endereço (#/rota). Se o link navegasse para #app,
  // o site leria "app" como rota e mostraria "Página não encontrada". Por isso o clique só leva o foco
  // ao conteúdo, sem mudar o endereço.
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest || !ev.target.closest('a.pular')) return;
    ev.preventDefault();
    el('app').focus();
  });

  // ---------- Navegação ----------
  function marcado(item, rotaAtual) {
    if (rotaAtual.indexOf(item[0]) === 0) return true;
    return (item[3] || []).some(function (r) { return rotaAtual.indexOf(r) === 0; });
  }
  function link(item, ativo) {
    return '<a href="' + item[0] + '"' + (ativo ? ' class="ativo" aria-current="page"' : '') + '>' + icone(item[2]) + '<span>' + esc(item[1]) + '</span></a>';
  }

  function desenharMenu(u, rotaAtual) {
    var menu = el('menu');
    var semMenu = !u || !!PEP.estado.pendenciaDeAcesso(u);
    document.body.classList.toggle('com-barra', !semMenu);
    document.querySelector('.layout').classList.toggle('sem-menu', semMenu);
    if (semMenu) { menu.innerHTML = ''; return; }
    var itens = MENUS[u.perfil] || [];
    var extras = itensExtras(u);
    var html = itens.map(function (item, i) {
      var extra = extras.length && i >= CABEM_NA_BARRA - 1;
      return '<li' + (extra ? ' class="so-largo"' : '') + '>' + link(item, marcado(item, rotaAtual)) + '</li>';
    }).join('');
    if (extras.length) {
      var maisAtivo = rotaAtual.indexOf('#/mais') === 0 || extras.some(function (item) { return marcado(item, rotaAtual); });
      html += '<li class="so-estreito">' + link(['#/mais', 'Mais', 'mais'], maisAtivo) + '</li>';
    }
    menu.innerHTML = '<ul>' + html + '</ul>';
  }

  // Página "Mais": o que não coube na barra de baixo, a conta e as páginas informativas
  function telaMais(u) {
    var linha = function (href, nome, ic) {
      return '<li><a href="' + href + '">' + icone(ic) + '<span>' + esc(nome) + (DESCRICOES[href] ? '<span class="descricao">' + esc(DESCRICOES[href]) + '</span>' : '') +
        '</span><span class="seta" aria-hidden="true">›</span></a></li>';
    };
    var extras = itensExtras(u);
    return '<h1>Mais</h1><p class="subtitulo">O que não coube na barra de baixo, a sua conta e as informações do sistema.</p>' +
      (extras.length ? '<ul class="lista-mais">' + extras.map(function (i) { return linha(i[0], i[1], i[2]); }).join('') + '</ul>' : '') +
      '<ul class="lista-mais">' + linha('#/conta', 'Minha conta', 'conta') + '</ul>' +
      '<h2>Sobre o Vinculum</h2><ul class="lista-mais">' + linha('#/sobre', 'Sobre o projeto', 'info') + linha('#/privacidade', 'Aviso de privacidade', 'dados') +
      linha('#/termos', 'Termos de uso', 'prontuario') + linha('#/acessibilidade', 'Acessibilidade', 'acessibilidade') + linha('#/regras', 'Regras e leis', 'auditoria') + '</ul>';
  }

  function desenharRodape() {
    var r = el('rodape');
    if (!r || r.innerHTML) return;
    var g = PEP.telas.GRUPO;
    // Rodapé enxuto: marca da Faculdade e quem fez numa linha, os links e o contato do encarregado (LGPD).
    // Fica sempre no fim da tela (CSS: body em coluna), mesmo quando a página é curta.
    r.innerHTML = '<div class="rodape-dentro"><div class="rodape-marca">' + PEP.telas.logoFaculdade(28, true) +
      '<p class="grupo">' + esc(g.slice(0, -1).join(', ') + ' e ' + g.slice(-1)) + ' <span>· PIC · Análise e Desenvolvimento de Sistemas · 2026</span></p></div>' +
      '<nav aria-label="Informações do site"><a href="#/sobre">Sobre o projeto</a><a href="#/privacidade">Privacidade</a>' +
      '<a href="#/termos">Termos de uso</a><a href="#/acessibilidade">Acessibilidade</a><a href="#/regras">Regras e leis</a></nav>' +
      '<p class="rodape-nota"><a href="#/privacidade#encarregado">Fale com o encarregado de dados</a></p></div>';
  }

  function definirTitulo(texto) {
    // Título neutro: nunca nome de paciente na aba do navegador
    // Na demonstração (/demo/), a aba diz que é a demonstração: ninguém confunde com o sistema da clínica
    document.title = (texto ? texto + ' · ' : '') + (PEP.ambiente.demo ? 'Vinculum · Demonstração' : 'Vinculum · Prontuário da Clínica-Escola');
  }

  // Abas que rolam para o lado (celular): a aba atual fica visível sem mexer na rolagem da página
  function mostrarAbaAtual() {
    document.querySelectorAll('.abas').forEach(function (nav) {
      var a = nav.querySelector('.ativa');
      if (!a || nav.scrollWidth <= nav.clientWidth) return;
      var n = nav.getBoundingClientRect(), r = a.getBoundingClientRect();
      // Só rola se a aba atual estiver cortada à direita; deixa um pedaço da próxima à vista
      if (r.right > n.right) nav.scrollLeft += r.right - n.right + 40;
    });
  }

  function etiquetaEvolucao(status) {
    return '<span class="etiqueta ' + status + '">' + esc(PEP.lista('statusEvolucao')[status] || status) + '</span>';
  }

  function etiquetaCaso(caso) {
    if (caso.status === 'encerrado') {
      var enc = PEP.regras.encerramentoDoCaso(caso);
      return '<span class="etiqueta rascunho">Encerrado' + (enc ? ' · ' + esc(enc.tipo) : '') + '</span>';
    }
    if (caso.status === 'aguardando-alocacao') return '<span class="etiqueta enviada">Aguardando alocação</span>';
    if (PEP.regras.emRiscoDeAbandono(caso)) return '<span class="etiqueta perigo">Risco de abandono</span>';
    return '<span class="etiqueta validada">Ativo</span>';
  }

  // Números em destaque numa linha só: lista de [valor, rótulo]
  function numeros(lista) {
    return '<div class="cartao numeros' + (lista.length === 4 ? ' quatro' : '') + '">' + lista.map(function (n) {
      return '<div><strong>' + esc(n[0]) + '</strong><span>' + esc(n[1]) + '</span></div>';
    }).join('') + '</div>';
  }
  function numero(valor, rotulo) {
    return '<div class="cartao"><div class="numero">' + esc(valor) + '</div><div class="numero-rotulo">' + esc(rotulo) + '</div></div>';
  }

  // Lista de pendências: [{ tipo: 'perigo'|'alerta'|'info', titulo (HTML já escapado), texto }]
  // ---------- Menu suspenso (Bloco 8) ----------
  // Um botão que abre uma lista curta de opções (<details class="suspenso">). Serve ao "Exportar" e ao
  // "Mais ações" de cada linha: a tela mostra uma ação só e guarda as outras aqui.
  // Fecha ao tocar fora e com Esc (o foco volta ao botão); a ação escolhida redesenha a tela.
  function menuSuspenso(texto, rotuloAcessivel, itens, classe) {
    if (!itens) return '';
    return '<details class="suspenso' + (classe ? ' ' + classe : '') + '"><summary class="botao secundario pequeno">' + texto +
      (rotuloAcessivel ? '<span class="sr-only"> ' + esc(rotuloAcessivel) + '</span>' : '') + '</summary>' +
      '<div class="suspenso-painel">' + itens + '</div></details>';
  }
  // "Exportar": um item por formato (PEP.exportar.FORMATOS); acao é a ação que gera o arquivo
  function menuExportar(acao, formatos) {
    return menuSuspenso('Exportar', '', formatos.map(function (f) {
      var x = PEP.exportar.FORMATOS[f];
      return '<button type="button" data-acao="' + acao + '" data-formato="' + f + '">' + x.nome + '<small>' + x.extensao + '</small></button>';
    }).join(''), 'exportar nao-imprimir');
  }
  document.addEventListener('click', function (ev) {
    Array.prototype.forEach.call(document.querySelectorAll('details.suspenso[open]'), function (d) {
      if (!d.contains(ev.target)) d.open = false;
    });
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape' || document.querySelector('dialog[open]')) return;   // com o diálogo aberto, o Esc é dele
    var aberto = document.activeElement && document.activeElement.closest ? document.activeElement.closest('details.suspenso[open]') : null;
    if (!aberto) return;
    aberto.open = false;
    aberto.querySelector('summary').focus();
  });

  // Atalho "Registrar evolução": abre a "Nova evolução" do caso já com a sessão escolhida (ação escrever-evolucao)
  function botaoEscreverEvolucao(casoId, sessaoId) {
    return '<button type="button" class="botao-texto" data-acao="escrever-evolucao" data-caso="' + esc(casoId) + '" data-sessao="' + esc(sessaoId) + '">Registrar evolução</button>';
  }
  function listaPendencias(itens, titulo) {
    var html = '<section class="cartao" aria-labelledby="titulo-pendencias"><div class="cabecalho-cartao"><h2 id="titulo-pendencias">' + esc(titulo || 'Pendências') + '</h2>' +
      (itens.length ? '<span class="contador" aria-label="' + itens.length + ' pendência(s)">' + itens.length + '</span>' : '') + '</div>';
    if (!itens.length) return html + '<p class="vazio">Tudo em dia.</p></section>';
    return html + '<ul class="lista-itens">' + itens.map(function (i) {
      return '<li class="' + i.tipo + '"><span class="sinal" aria-hidden="true"></span><div class="resto">' + i.titulo +
        (i.texto ? '<small>' + i.texto + '</small>' : '') + (i.acao || '') + '</div></li>';
    }).join('') + '</ul></section>';
  }

  // Acesso negado: além do motivo, o próximo passo, que depende do perfil (quem pode liberar o acesso)
  function proximoPasso(u) {
    if (!u) return 'Entre com a sua conta para continuar.';
    return {
      estagiario: 'Seus casos vêm da alocação na sua dupla: se falta algum, fale com o seu supervisor.',
      supervisor: 'Se precisa deste acesso, fale com a psicóloga técnica da clínica.',
      tecnico: 'Se precisa deste acesso, fale com a direção da clínica.',
      direcao: 'A direção acompanha a clínica pelos indicadores, sem abrir prontuários.',
      paciente: 'Pelo portal você vê o seu atendimento e os seus dados. Para outra coisa, fale com a clínica.'
    }[u.perfil] || '';
  }
  function semPermissao(motivo) {
    return '<h1>Acesso não permitido</h1><div class="aviso perigo">' + esc(motivo || 'Esta área não faz parte do seu perfil.') + ' ' +
      esc(proximoPasso(PEP.estado.usuarioAtual())) + '</div>' +
      '<a class="botao secundario" href="#/painel">Voltar ao início</a>';
  }

  // Lista de opções para <select> a partir de uma lista do JSON
  function opcoes(itens, selecionado) {
    return itens.map(function (i) {
      var valor = typeof i === 'string' ? i : (i.valor || i.id);
      var nome = typeof i === 'string' ? i : i.nome;
      return '<option value="' + esc(valor) + '"' + (valor === selecionado ? ' selected' : '') + '>' + esc(nome) + '</option>';
    }).join('');
  }

  var temporizador = null;
  // Aviso flutuante; "ms" é quanto tempo fica (padrão 3,5 s). Aviso com tempo próprio é importante:
  // continua à vista mesmo se a tela mudar logo em seguida (o inicio.js só esconde os avisos comuns)
  function toast(mensagem, ms) {
    var t = el('toast');
    t.textContent = mensagem;
    t.classList.add('visivel');
    t.setAttribute('data-importante', ms ? '1' : '0');
    clearTimeout(temporizador);
    temporizador = setTimeout(function () { t.classList.remove('visivel'); t.setAttribute('data-importante', '0'); }, ms || 3500);
  }

  // ---------- Diálogo de confirmação do próprio Vinculum (no lugar do window.confirm) ----------
  // Usa o elemento <dialog> do HTML: prende o foco dentro, fecha com Esc e, ao fechar, o navegador
  // devolve o foco ao botão que abriu. O foco começa em "Cancelar" (as ações confirmadas aqui são
  // difíceis de desfazer). "seguir" só roda se a pessoa confirmar.
  // Uso: PEP.ui.confirmar({ titulo, texto, botao, perigo }, function () { ...faz a ação... })
  // ---------- Paginação das listas longas (auditoria, fila, casos, contas) ----------
  // Mostra regras.itensPorPagina por vez. A página fica na memória da tela (PEP.telas._paginas), que é
  // apagada ao trocar de usuário; nada vai para o endereço. Devolve os itens da página e os controles.
  function paginar(chave, lista) {
    var por = PEP.regra('itensPorPagina') || 20, total = Math.max(1, Math.ceil(lista.length / por));
    var memoria = PEP.telas._paginas || (PEP.telas._paginas = {});
    var pagina = Math.min(Math.max(1, memoria[chave] || 1), total);
    memoria[chave] = pagina;
    var botao = function (n, texto, desligado) {
      return '<button type="button" class="botao secundario pequeno" data-acao="pagina" data-lista="' + chave + '" data-pagina="' + n + '"' + (desligado ? ' disabled' : '') + '>' + texto + '</button>';
    };
    return {
      itens: lista.slice((pagina - 1) * por, pagina * por),
      controles: total < 2 ? '' : '<nav class="paginacao" aria-label="Páginas da lista">' + botao(pagina - 1, '‹ Anterior', pagina === 1) +
        '<span class="pequeno" id="pag-' + chave + '" tabindex="-1">Página ' + pagina + ' de ' + total + ' · ' + lista.length + ' itens</span>' +
        botao(pagina + 1, 'Próxima ›', pagina === total) + '</nav>'
    };
  }

  // A caixa do diálogo é uma só, criada na primeira vez e reaproveitada
  function caixaDialogo() {
    var d = document.getElementById('dialogo');
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'dialogo';
      d.className = 'dialogo';
      d.setAttribute('aria-labelledby', 'dialogo-titulo');
      d.setAttribute('aria-describedby', 'dialogo-texto');
      document.body.appendChild(d);
    }
    if (d.open) d.close();
    // Ao fechar, o foco volta ao botão que abriu. Se a tela foi redesenhada enquanto o diálogo estava
    // aberto (por exemplo, uma tentativa errada gravada na auditoria), procura o botão equivalente.
    var origem = document.activeElement, acao = origem && origem.getAttribute && origem.getAttribute('data-acao'), id = origem && origem.getAttribute && origem.getAttribute('data-id');
    d.onclose = function () {
      setTimeout(function () {   // depois do foco que o próprio navegador devolve ao fechar
        if (document.activeElement && document.activeElement !== document.body) return;
        var alvo = origem && document.body.contains(origem) ? origem : acao && document.querySelector('[data-acao="' + acao + '"]' + (id ? '[data-id="' + id + '"]' : ''));
        if (!alvo) return;
        // O botão pode estar num menu recolhido (details) que o redesenho fechou: reabre para o foco chegar nele
        var menu = alvo.closest && alvo.closest('details');
        if (menu && !menu.open) menu.open = true;
        alvo.focus();
      }, 0);
    };
    return d;
  }
  function paragrafos(texto) { return String(texto).split('\n\n').map(function (p) { return '<p>' + esc(p) + '</p>'; }).join(''); }

  function confirmar(opcoes, seguir) {
    var d = caixaDialogo();
    d.innerHTML = '<h2 id="dialogo-titulo">' + esc(opcoes.titulo) + '</h2>' +
      '<div id="dialogo-texto">' + paragrafos(opcoes.texto) + '</div>' +
      '<div class="dialogo-botoes"><button type="button" class="botao secundario" data-resposta="nao">Cancelar</button>' +
      '<button type="button" class="botao' + (opcoes.perigo === false ? '' : ' perigo') + '" data-resposta="sim">' + esc(opcoes.botao) + '</button></div>';
    d.onclick = function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-resposta]');
      if (!b) return;
      d.close();
      if (b.getAttribute('data-resposta') === 'sim') seguir();
    };
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    d.querySelector('[data-resposta="nao"]').focus();
  }

  // Confirmação com identidade, para ações sensíveis (contas): o mesmo diálogo, com um campo a mais.
  // Quem tem a verificação em duas etapas digita o código do aplicativo; quem não tem, a senha.
  // Confirmada há pouco (PEP.estado.identidadeRecente), vira a confirmação simples.
  function confirmarComIdentidade(opcoes, seguir) {
    if (PEP.estado.identidadeRecente()) return confirmar(opcoes, seguir);
    var u = PEP.estado.usuarioAtual();
    if (!u) return;
    var porCodigo = !!u.mfaAtivo, d = caixaDialogo();
    d.innerHTML = '<form id="form-identidade" novalidate><h2 id="dialogo-titulo">' + esc(opcoes.titulo) + '</h2>' +
      '<div id="dialogo-texto">' + paragrafos(opcoes.texto) + '<p class="pequeno suave">Para continuar, confirme que é você.</p></div>' +
      '<div class="campo"><label for="id-segredo">' + (porCodigo ? 'Código do aplicativo autenticador' : 'Sua senha') + '</label>' +
      (porCodigo ? '<input id="id-segredo" inputmode="numeric" autocomplete="one-time-code" maxlength="9">' : '<input id="id-segredo" type="password" autocomplete="current-password">') + '</div>' +
      '<div class="dialogo-botoes"><button type="button" class="botao secundario" data-resposta="nao">Cancelar</button>' +
      '<button type="submit" class="botao' + (opcoes.perigo === false ? '' : ' perigo') + '">' + esc(opcoes.botao) + '</button></div></form>';
    var f = d.querySelector('form'), campo = d.querySelector('#id-segredo');
    d.onclick = function (ev) { if (ev.target.closest && ev.target.closest('[data-resposta="nao"]')) d.close(); };
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var botao = f.querySelector('[type="submit"]');
      botao.disabled = true;
      PEP.estado.confirmarIdentidade(campo.value).then(function (r) {
        botao.disabled = false;
        if (r.ok) { d.close(); seguir(); return; }
        campo.value = '';
        PEP.form.aplicar(f, [['id-segredo', r.motivo === 'bloqueado' ? 'Muitas tentativas. Tente de novo em ' + r.segundos + ' s.' : (porCodigo ? 'Código incorreto.' : 'Senha incorreta.')]]);
      });
    };
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    campo.focus();
  }

  return {
    confirmar: confirmar, confirmarComIdentidade: confirmarComIdentidade, paginar: paginar,
    nomeUsuario: nomeUsuario, pacienteDoCaso: pacienteDoCaso, nomePacienteDoCaso: nomePacienteDoCaso, nomePaciente: nomePaciente, nomeInscricao: nomeInscricao, idade: idade,
    desenharTopo: desenharTopo, desenharMenu: desenharMenu, desenharRodape: desenharRodape, definirTitulo: definirTitulo, mostrarAbaAtual: mostrarAbaAtual,
    alternarConta: alternarConta, fecharConta: fecharConta, telaMais: telaMais, icone: icone, aneis: aneis,
    etiquetaEvolucao: etiquetaEvolucao, etiquetaCaso: etiquetaCaso, numero: numero, numeros: numeros, listaPendencias: listaPendencias, semPermissao: semPermissao, proximoPasso: proximoPasso, botaoEscreverEvolucao: botaoEscreverEvolucao, menuSuspenso: menuSuspenso, menuExportar: menuExportar,
    opcoes: opcoes, toast: toast
  };
})();
