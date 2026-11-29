/* =========================================================
   aplicativo.js — o Vinculum como aplicativo no celular e no computador.
   1) Abrir sem internet: registra o sw.js (só no site publicado, em https).
   2) Instalar na tela inicial: o manifesto (manifest.webmanifest) e os ícones
      (img/icone-*.png) já bastam; quando o navegador oferece a instalação, aparece
      "Instalar o Vinculum" no menu da conta (Chrome, Edge e Android).
   3) Aviso de conexão: sem internet, uma faixa avisa o que acontece; quando a
      conexão volta, um aviso rápido.
   4) A cor da barra do celular acompanha o alto contraste.
   5) Caixas de texto crescem com o texto (a evolução não fica presa numa caixinha).
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.aplicativo = (function () {
  // ---------- 1) Abrir sem internet ----------
  // O navegador só aceita service worker em https (ou no próprio computador). Ficamos só no https:
  // nos testes e no "python -m http.server" o site roda sempre da pasta, sem cópia guardada.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* navegador sem cópia offline: o site funciona igual */ });
    });
  }

  // ---------- 2) Instalar na tela inicial ----------
  // O navegador avisa (beforeinstallprompt) quando dá para instalar. Em vez da faixa dele, que aparece
  // em qualquer momento, guardamos o pedido e mostramos o botão no menu da conta. No iPhone não existe
  // esse aviso: lá a pessoa usa "Compartilhar > Adicionar à Tela de Início" (o manifesto já cuida do resto).
  var pedidoInstalar = null;
  function redesenhar() { if (PEP.db && PEP.app) PEP.app.renderizar(); }
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    pedidoInstalar = ev;
    redesenhar();
  });
  window.addEventListener('appinstalled', function () {
    pedidoInstalar = null;
    redesenhar();
    PEP.ui.toast('Vinculum instalado. Abra pelo ícone na tela inicial.');
  });
  function podeInstalar() { return !!pedidoInstalar; }
  function instalar() {
    if (!pedidoInstalar) { PEP.ui.toast('Este navegador não oferece a instalação. No iPhone: Compartilhar > Adicionar à Tela de Início.'); return; }
    var pedido = pedidoInstalar;
    pedidoInstalar = null;          // o navegador só deixa pedir uma vez
    PEP.ui.fecharConta(false);
    pedido.prompt();
    pedido.userChoice.then(redesenhar, redesenhar);
  }

  // ---------- 3) Aviso de conexão ----------
  // Com o adaptador local (hoje), tudo fica neste aparelho e o protótipo segue funcionando.
  // Com o banco ligado, as gravações precisam da internet: o aviso diz para esperar.
  function mostrarConexao() {
    var aviso = document.getElementById('aviso-conexao');
    if (!aviso) return;
    var semInternet = navigator.onLine === false;
    if (semInternet) {
      var remoto = PEP.repo && PEP.repo.adaptador().remoto;
      aviso.textContent = remoto
        ? 'Sem internet. O que está na tela continua aqui, mas nada é salvo até a conexão voltar.'
        : 'Sem internet. O protótipo continua funcionando neste aparelho.';
    }
    aviso.hidden = !semInternet;
  }
  window.addEventListener('offline', mostrarConexao);
  window.addEventListener('online', function () { mostrarConexao(); PEP.ui.toast('Conexão de volta.'); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostrarConexao); else mostrarConexao();

  // ---------- 4) Cor da barra do celular ----------
  // Verde da FCMSCSP; no alto contraste, preta (como o topo).
  function corDaBarra() {
    var meta = document.querySelector('meta[name="theme-color"]');
    var cor = document.documentElement.classList.contains('contraste') ? '#000000' : '#007931';
    if (meta && meta.getAttribute('content') !== cor) meta.setAttribute('content', cor);
  }
  new MutationObserver(corDaBarra).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  corDaBarra();

  // ---------- 5) Caixas de texto que crescem com o texto ----------
  // A caixa nunca fica menor do que foi desenhada; só cresce quando o texto passa do tamanho dela.
  // Quem preferir pode continuar puxando o canto da caixa.
  function crescer(caixa) {
    if (!caixa.offsetHeight) return;   // escondida (ex.: dentro de um "Ver mais" fechado)
    var minima = Number(caixa.getAttribute('data-altura-minima')) || caixa.offsetHeight;
    caixa.setAttribute('data-altura-minima', minima);
    var bordas = caixa.offsetHeight - caixa.clientHeight;
    caixa.style.height = 'auto';
    caixa.style.height = Math.max(minima, caixa.scrollHeight + bordas) + 'px';
  }
  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.tagName === 'TEXTAREA') crescer(ev.target);
  });
  // Tela redesenhada com texto já escrito (rascunho, devolução): a caixa já abre do tamanho do texto
  function crescerTodas() {
    var caixas = document.querySelectorAll('#app textarea');
    for (var i = 0; i < caixas.length; i++) if (caixas[i].value) crescer(caixas[i]);
  }
  window.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    if (app) new MutationObserver(crescerTodas).observe(app, { childList: true });
  });

  return { podeInstalar: podeInstalar, instalar: instalar, mostrarConexao: mostrarConexao };
})();
