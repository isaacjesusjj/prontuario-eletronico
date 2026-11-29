/* =========================================================
   movimento.js — animações curtas que ajudam a perceber o que mudou.
   Regras (para não atrapalhar quem está escrevendo um prontuário):
   - Só anima o que mudou por ação da pessoa: trocar de tela, abrir o menu da conta,
     abrir um "Ver mais" (<details>) e trocar o alto contraste. Quando a tela é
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
  // O inicio.js desenha a tela nova no "hashchange"; o requestAnimationFrame espera o desenho terminar
  window.addEventListener('hashchange', function () { window.requestAnimationFrame(entrarNaTela); });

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
