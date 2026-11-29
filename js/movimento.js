/* =========================================================
   movimento.js — animações curtas que ajudam a perceber o que mudou.
   Regras (para não atrapalhar quem está escrevendo um prontuário):
   - Só anima o que mudou por ação da pessoa: trocar de tela, abrir o menu da conta,
     abrir um "Ver mais" (<details>) e trocar o alto contraste.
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

  // O inicio.js desenha a tela nova no "hashchange"; o requestAnimationFrame espera o desenho terminar.
  // Mesma tela = mesma rota e mesmo registro (o caso c01 nas suas abas) ou a agenda em qualquer visão.
  // Outro paciente ou outra tela: a entrada completa.
  window.addEventListener('hashchange', function (ev) {
    var antes = partes(ev.oldURL), depois = partes(ev.newURL);
    var mesmaTela = antes[0] === depois[0] && (antes[1] === depois[1] || depois[0] === 'agenda');
    window.requestAnimationFrame(function () { if (mesmaTela) outraParte(antes, depois); else entrarNaTela(); });
  });

  // ---------- Menu da conta ----------
  // Ao abrir, desce do botão. Envolve a função do ui.js (ela continua fazendo tudo o que fazia).
  var alternarConta = PEP.ui.alternarConta;
  PEP.ui.alternarConta = function () {
    var resposta = alternarConta.apply(this, arguments);
    var menu = document.getElementById('menu-conta');
    if (menu && !menu.hidden && ligado()) {
      animar(menu, [{ opacity: 0, transform: 'translateY(-6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: CURVA });
    }
    return resposta;
  };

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

  return { ligado: ligado, entrarNaTela: entrarNaTela };
})();
