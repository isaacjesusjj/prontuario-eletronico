/* =========================================================
   movimento.js — animações curtas que ajudam a perceber o que mudou.
   Regras (para não atrapalhar quem está escrevendo um prontuário):
   - Só anima o que mudou por ação da pessoa: trocar de tela, abrir o menu da conta,
     abrir um "Ver mais" (<details>) e trocar o alto contraste.
   - Ao abrir o site e ao entrar (login), uma pequena boas-vindas: os anéis do Vinculum giram e se
     encaixam, o topo e a barra chegam e os blocos do painel sobem em sequência. Ao entrar pelo login,
     antes, a abertura com as marcas do Vinculum e da Faculdade (1,5 s; um toque pula).
   - A animação depende do tipo de navegação: outra tela ou outro paciente, a tela entra inteira;
     outra aba do mesmo caso (ou outra visão da agenda), só o conteúdo; semana ou mês seguinte
     na agenda, o conteúdo desliza do lado certo. Quando a tela é
     redesenhada depois de salvar, nada se mexe (a pessoa não perde o lugar).
   - Curtas (até meio segundo) e sem piscar (WCAG 2.3.3).
   - Com "reduzir movimento" ligado, no aparelho ou no menu da conta, nada anima.
   A outra parte (toque nos botões, diálogo, avisos) é só CSS: seção "Movimento" do css/estilo.css.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.movimento = (function () {
  var CURVA = 'cubic-bezier(.2, .8, .2, 1)';      // sai rápido e assenta devagar
  var MOLA = 'cubic-bezier(.34, 1.56, .64, 1)';   // passa um pouco do ponto e volta (o "pulinho")

  // Pode animar? Não, se o aparelho ou o menu da conta pedem menos movimento
  function ligado() {
    if (document.documentElement.classList.contains('sem-movimento')) return false;
    try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch (e) { return false; }
    return typeof document.body.animate === 'function';
  }
  // Uma animação nunca pode quebrar a tela: se o navegador não souber animar, segue sem
  function animar(el, quadros, opcoes) {
    try { return el.animate(quadros, opcoes); } catch (e) { return null; }
  }
  function lista(seletor, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(seletor)); }

  // ---------- Troca de tela ----------
  // Os blocos da tela nova sobem em sequência; o ícone do item escolhido no menu dá um pulinho;
  // as colunas do gráfico crescem a partir do eixo.
  function entrarNaTela() {
    if (!ligado()) return;
    lista('#app > *').slice(0, 8).forEach(function (bloco, n) {
      animar(bloco, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
        { duration: 260, delay: n * 35, easing: CURVA, fill: 'backwards' });
    });
    var icone = document.querySelector('.menu a.ativo svg');
    if (icone) animar(icone, [{ transform: 'scale(.75)' }, { transform: 'none' }], { duration: 320, easing: MOLA });
    lista('#app .grafico-pilha').forEach(function (coluna, n) {
      animar(coluna, [{ transform: 'scaleY(0)' }, { transform: 'none' }],
        { duration: 450, delay: 150 + n * 40, easing: CURVA, fill: 'backwards' });
    });
  }
  // ---------- Outra aba ou outra página da mesma tela ----------
  // Trocar de aba no caso (Resumo → Sessões) ou de visão na agenda (Semana → Mês): o cabeçalho e as abas
  // ficam parados, só o conteúdo aparece, e a aba escolhida dá um pulinho.
  // Semana ou mês seguinte na agenda: o conteúdo vem da direita; o anterior, da esquerda.
  var RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
  function partes(url) { return (String(url).split('#')[1] || '').replace(/^\//, '').split('/'); }
  function conteudoDaTela() {
    var blocos = lista('#app > *'), corte = -1;
    for (var i = 0; i < blocos.length; i++) if (blocos[i].matches('nav.abas, .agenda-topo')) { corte = i; break; }
    return blocos.slice(corte >= 0 ? corte + 1 : 1, (corte >= 0 ? corte + 1 : 1) + 6);
  }
  function outraParte(antes, depois) {
    if (!ligado()) return;
    var conteudo = conteudoDaTela();
    if (antes[1] === depois[1] && RE_DATA.test(antes[2] || '') && RE_DATA.test(depois[2] || '') && antes[2] !== depois[2]) {
      var lado = depois[2] > antes[2] ? 1 : -1;   // datas no formato AAAA-MM-DD comparam como texto
      conteudo.forEach(function (bloco, n) {
        animar(bloco, [{ opacity: 0, transform: 'translateX(' + (lado * 24) + 'px)' }, { opacity: 1, transform: 'none' }],
          { duration: 240, delay: n * 25, easing: CURVA, fill: 'backwards' });
      });
      return;
    }
    conteudo.forEach(function (bloco, n) {
      animar(bloco, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, delay: n * 25, easing: CURVA, fill: 'backwards' });
    });
    var aba = document.querySelector('#app nav.abas [aria-current="page"], #app .seletor .ativo');
    if (aba) animar(aba, [{ transform: 'scale(.92)' }, { transform: 'none' }], { duration: 260, easing: MOLA });
  }

  // ---------- Etapas de um formulário (triagem) ----------
  // Para a frente, a etapa nova vem da direita; para trás, da esquerda (como virar a página).
  function trocarEtapa(secao, lado) {
    if (!ligado() || !secao) return;
    animar(secao, [{ opacity: 0, transform: 'translateX(' + (lado * 20) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: CURVA });
  }

  // ---------- Entrar no aplicativo (depois do login) ----------
  // Uma pequena "cerimônia" de boas-vindas: o topo e a barra de navegação chegam, os anéis do Vinculum
  // giram e se encaixam, os blocos do painel sobem em sequência e os números dão um pulinho.
  // Telas de antes do aplicativo (entrada, termo, troca de senha provisória, duas etapas):
  var TELAS_DE_ENTRADA = { '': 1, entrar: 1, 'esqueci-senha': 1, termo: 1, 'trocar-senha': 1, 'configurar-mfa': 1 };
  function encaixarAneis(aneis, atraso) {
    if (aneis) animar(aneis, [{ opacity: 0, transform: 'rotate(-160deg) scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: atraso || 0, easing: MOLA, fill: 'backwards' });
  }
  function entrarNoApp() {
    if (!ligado()) return;
    var topo = document.getElementById('topo'), menu = document.getElementById('menu');
    if (topo) animar(topo, [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: CURVA });
    if (menu && menu.children.length) {
      var largo = window.matchMedia('(min-width: 960px)').matches;   // computador: coluna à esquerda; celular: barra embaixo
      animar(menu, [{ opacity: 0, transform: largo ? 'translateX(-24px)' : 'translateY(100%)' }, { opacity: 1, transform: 'none' }],
        { duration: 420, delay: 120, easing: CURVA, fill: 'backwards' });
    }
    encaixarAneis(document.querySelector('.marca-topo .aneis'), 150);
    lista('#app > *').slice(0, 8).forEach(function (bloco, n) {
      animar(bloco, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 180 + n * 60, easing: CURVA, fill: 'backwards' });
    });
    lista('#app .numeros strong').forEach(function (numero, n) {
      animar(numero, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 320 + n * 80, easing: MOLA, fill: 'backwards' });
    });
    lista('#app .grafico-pilha').forEach(function (coluna, n) {
      animar(coluna, [{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 520, delay: 450 + n * 45, easing: CURVA, fill: 'backwards' });
    });
  }
  // A tela de entrada: os anéis grandes giram e se encaixam, a faixa verde e o cartão do login sobem
  function abrirEntrada() {
    if (!ligado()) return;
    encaixarAneis(document.querySelector('.faixa-entrada .marca-grande .aneis'), 0);
    lista('.faixa-entrada > *').concat(lista('#app .entrada > *').slice(0, 5)).forEach(function (bloco, n) {
      animar(bloco, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 80 + n * 55, easing: CURVA, fill: 'backwards' });
    });
  }

  function logado() { try { return !!PEP.estado.usuarioAtual(); } catch (e) { return false; } }

  // ---------- Abertura depois do login (02/12, pedido do grupo) ----------
  // Uma tela verde, por cima de tudo, com as duas marcas: os anéis do Vinculum se encaixam, o nome sobe e,
  // embaixo, a logo da Faculdade de Ciências Médicas da Santa Casa de São Paulo. Em 1,5 s ela some e o Início
  // já está pronto atrás (com as boas-vindas de sempre). Tocar na tela ou apertar uma tecla pula a abertura.
  // Só ao entrar pelo login (reabrir o site com a sessão aberta não repete) e nunca com "reduzir movimento".
  // É enfeite: aria-hidden, sem foco e sem texto novo para o leitor de tela.
  var DURACAO_ABERTURA = 1500;
  function abertura(depois) {
    if (!ligado() || document.getElementById('abertura')) return depois();
    var capa = document.createElement('div');
    capa.id = 'abertura';
    capa.className = 'abertura';
    capa.setAttribute('aria-hidden', 'true');
    capa.innerHTML = '<div class="abertura-centro"><p class="abertura-marca">' + PEP.ui.aneis() + '<span>Vinculum</span></p>' +
      '<span class="abertura-linha"></span>' + PEP.telas.logoFaculdade(40, true) + '</div>';
    document.body.appendChild(capa);
    encaixarAneis(capa.querySelector('.aneis'), 60);
    var subir = [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }];
    animar(capa.querySelector('.abertura-marca span'), subir, { duration: 480, delay: 260, easing: CURVA, fill: 'backwards' });
    animar(capa.querySelector('.abertura-linha'), [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 420, delay: 480, easing: CURVA, fill: 'backwards' });
    animar(capa.querySelector('.logo-inst'), subir, { duration: 480, delay: 600, easing: CURVA, fill: 'backwards' });
    var fechada = false, relogio;
    function tirar() { if (capa.parentNode) capa.parentNode.removeChild(capa); }
    function fechar() {
      if (fechada) return;
      fechada = true;
      window.clearTimeout(relogio);
      document.removeEventListener('keydown', fechar, true);
      capa.style.pointerEvents = 'none';   // enquanto some, o toque já chega à tela de baixo
      depois();   // o Início entra enquanto a capa some
      var saida = animar(capa, [{ opacity: 1 }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 380, easing: CURVA, fill: 'forwards' });
      if (saida) saida.onfinish = tirar;
      window.setTimeout(tirar, 600);   // garantia: a capa nunca fica presa na tela
    }
    relogio = window.setTimeout(fechar, DURACAO_ABERTURA);
    capa.addEventListener('click', fechar);
    document.addEventListener('keydown', fechar, true);
  }

  // O inicio.js desenha a tela nova no "hashchange"; o requestAnimationFrame espera o desenho terminar.
  // Mesma tela = mesma rota e mesmo registro (o caso c01 nas suas abas) ou a agenda em qualquer visão.
  // Outro paciente ou outra tela: a entrada completa. Da entrada para dentro do aplicativo: as boas-vindas.
  window.addEventListener('hashchange', function (ev) {
    var antes = partes(ev.oldURL), depois = partes(ev.newURL);
    var mesmaTela = antes[0] === depois[0] && (antes[1] === depois[1] || depois[0] === 'agenda');
    var entrou = TELAS_DE_ENTRADA[antes[0]] && !TELAS_DE_ENTRADA[depois[0]];
    window.requestAnimationFrame(function () {
      if (entrou && logado()) abertura(entrarNoApp);   // a abertura é só para quem entrou (visitante indo à fila ou ao "Sobre" não vê)
      else if (entrou) entrarNoApp();
      else if (depois[0] === 'entrar' && antes[0] !== 'entrar') abrirEntrada();   // saiu da conta
      else if (mesmaTela) outraParte(antes, depois);
      else entrarNaTela();
    });
  });

  // ---------- Primeira tela, depois do "Carregando" ----------
  // Quando o site abre, o "Carregando" (anéis pulsando) dá lugar à primeira tela: a entrada, com os anéis
  // se encaixando, ou, se a sessão continua aberta, as boas-vindas do aplicativo.
  (function primeiraTela() {
    var app = document.getElementById('app');
    if (!app || !window.MutationObserver) return;
    var vigia = new MutationObserver(function () {
      if (app.querySelector('.carregando')) return;
      vigia.disconnect();
      window.requestAnimationFrame(function () {
        var logado = false;
        try { logado = !!PEP.estado.usuarioAtual(); } catch (e) { logado = false; }
        if (logado && !TELAS_DE_ENTRADA[document.body.getAttribute('data-tela') || '']) entrarNoApp(); else abrirEntrada();
      });
    });
    vigia.observe(app, { childList: true });
  })();

  // ---------- Menu da conta e avisos ----------
  // Ao abrir, desce do botão. Envolve a função do ui.js (ela continua fazendo tudo o que fazia).
  // O painel do sino desce do mesmo jeito.
  function descer(nomeFuncao, idPainel) {
    var original = PEP.ui[nomeFuncao];
    PEP.ui[nomeFuncao] = function () {
      var resposta = original.apply(this, arguments);
      var painel = document.getElementById(idPainel);
      if (painel && !painel.hidden && ligado()) {
        animar(painel, [{ opacity: 0, transform: 'translateY(-6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: CURVA });
      }
      return resposta;
    };
  }
  descer('alternarConta', 'menu-conta');
  descer('alternarAvisos', 'painel-avisos');

  // ---------- "Ver mais" (<details>) ----------
  // Ao abrir, o conteúdo aparece deslizando (só quando a pessoa abre: clique, Enter ou Espaço)
  document.addEventListener('click', function (ev) {
    var resumo = ev.target && ev.target.closest ? ev.target.closest('summary') : null;
    if (!resumo || !ligado()) return;
    var detalhes = resumo.parentElement;
    window.requestAnimationFrame(function () {   // espera o navegador abrir
      if (!detalhes || !detalhes.open) return;
      Array.prototype.forEach.call(detalhes.children, function (filho) {
        if (filho.tagName !== 'SUMMARY') animar(filho, [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: CURVA });
      });
    });
  });

  // ---------- Alto contraste ----------
  // As cores mudam suave em vez de piscar de uma vez (classe trocando-cores, por 0,4 s)
  var alternarContraste = PEP.acessibilidade.alternarContraste;
  PEP.acessibilidade.alternarContraste = function () {
    var raiz = document.documentElement;
    if (ligado()) {
      raiz.classList.add('trocando-cores');
      window.setTimeout(function () { raiz.classList.remove('trocando-cores'); }, 400);
    }
    return alternarContraste.apply(this, arguments);
  };

  return { ligado: ligado, entrarNaTela: entrarNaTela, trocarEtapa: trocarEtapa };
})();
