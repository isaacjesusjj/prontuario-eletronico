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
   6) Selo no ícone do aplicativo com o número de pendências (sem nome nem conteúdo).
   7) Tabelas que viram lista no celular (cada dado com o nome da coluna).
   8) Abas que não cabem: rola até a aba atual e esmaece a ponta com mais abas.
   9) Sem zoom de pinça na tela de toque (como um aplicativo); o texto cresce até 200% pelo "A+".
   O resto do "jeito de app" fica no manifesto (atalhos no ícone, telas da instalação,
   abrir na janela já aberta) e na seção "Jeito de app" do css/estilo.css.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.aplicativo = (function () {
  // ---------- 1) Abrir sem internet ----------
  // O navegador só aceita service worker em https (ou no próprio computador). Ficamos só no https:
  // nos testes e no "python -m http.server" o site roda sempre da pasta, sem cópia guardada.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(PEP.caminho('sw.js')).catch(function () { /* navegador sem cópia offline: o site funciona igual */ });
    });
  }

  // ---------- 9) Sem zoom de pinça (pedido do grupo, 02/12) ----------
  // No celular, a pinça aumentava a tela inteira e a pessoa se perdia (barra de baixo fora de vista, tela
  // "solta" ao rolar). Agora: no Android, o CSS (touch-action: pan-x pan-y no html) não deixa; no iPhone, que
  // ignora isso, o evento de gesto é cancelado. Quem precisa de letra maior usa o "A+" do menu da conta, que vai
  // até 200% e reorganiza a tela (WCAG 1.4.4). O zoom do computador (Ctrl +) continua: só a tela de toque muda.
  var toque = false;
  try { toque = window.matchMedia('(pointer: coarse)').matches; } catch (e) { toque = false; }
  if (toque) {
    document.documentElement.classList.add('sem-pinca');
    ['gesturestart', 'gesturechange'].forEach(function (nome) {
      document.addEventListener(nome, function (ev) { ev.preventDefault(); }, { passive: false });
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
        : 'Sem internet. O Vinculum continua funcionando neste aparelho.';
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
  // ---------- 7) Tabelas que viram lista no celular ----------
  // Cada dado ganha o nome da coluna (data-rotulo): no celular, o CSS mostra a linha como um bloco, com o
  // nome em cima de cada dado (seção "Tabelas no celular" do css/estilo.css). No computador nada muda.
  // Fica de fora o calendário do mês (table.mes), que é uma grade de verdade.
  function rotularTabelas() {
    // A tabela de números do gráfico (.tabela-numeros) também fica: cabe na largura do celular e, empilhada,
    // virava quatro linhas por mês (02/12)
    var tabelas = document.querySelectorAll('#app table:not(.mes):not(.empilhavel):not(.tabela-numeros)');
    for (var t = 0; t < tabelas.length; t++) {
      var tab = tabelas[t], cab = tab.querySelectorAll('thead th');
      if (!cab.length) continue;
      var nomes = Array.prototype.map.call(cab, function (th) { return th.textContent.trim(); });
      Array.prototype.forEach.call(tab.querySelectorAll('tbody tr'), function (tr) {
        tr.setAttribute('role', 'row');
        Array.prototype.forEach.call(tr.children, function (celula, i) {
          celula.setAttribute('role', celula.tagName === 'TH' ? 'rowheader' : 'cell');
          if (celula.tagName === 'TD' && nomes[i] !== undefined) celula.setAttribute('data-rotulo', nomes[i]);
        });
      });
      // Papéis de tabela explícitos: no celular o CSS muda o "display" das células, e sem eles alguns
      // leitores de tela deixam de reconhecer a tabela (navegar por linha e coluna)
      tab.setAttribute('role', 'table');
      Array.prototype.forEach.call(tab.querySelectorAll('thead, tbody'), function (g) { g.setAttribute('role', 'rowgroup'); });
      Array.prototype.forEach.call(tab.querySelectorAll('thead tr'), function (tr) { tr.setAttribute('role', 'row'); });
      Array.prototype.forEach.call(cab, function (th) { th.setAttribute('role', 'columnheader'); });
      tab.classList.add('empilhavel');
    }
  }

  // ---------- 8) Abas que não cabem na tela (celular) ----------
  // Rola a faixa até a aba atual (antes, "Documentos" ou "Encerramento" ficavam fora da tela) e marca as
  // pontas com mais abas escondidas, para o CSS esmaecer aquele lado.
  function marcarPontas(nav) {
    var fim = nav.scrollWidth - nav.clientWidth;
    nav.classList.toggle('tem-mais-esq', nav.scrollLeft > 4);
    nav.classList.toggle('tem-mais-dir', fim - nav.scrollLeft > 4);
  }
  function ajustarAbas() {
    var navs = document.querySelectorAll('#app nav.abas');
    for (var i = 0; i < navs.length; i++) {
      var nav = navs[i], ativa = nav.querySelector('[aria-current="page"], .ativa');
      if (ativa && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = ativa.offsetLeft - nav.offsetLeft - (nav.clientWidth - ativa.offsetWidth) / 2;
      marcarPontas(nav);
      if (!nav.getAttribute('data-pontas')) {
        nav.setAttribute('data-pontas', '1');
        nav.addEventListener('scroll', function (ev) { marcarPontas(ev.currentTarget); }, { passive: true });
      }
    }
  }
  window.addEventListener('resize', ajustarAbas);

  // ---------- 6) Selo no ícone do aplicativo (número de pendências) ----------
  // Com o Vinculum instalado, o ícone mostra quantas coisas esperam a pessoa, como um app nativo:
  // o mesmo primeiro número do painel. Só o número: nunca nome nem conteúdo clínico (o ícone fica
  // à vista na tela do celular). Paciente e direção não têm selo. Funciona no Windows, no macOS e no
  // iPhone/iPad instalados (neste, depois de permitir notificações); no Android o sistema não mostra.
  function contarParaOSelo(u) {
    if (!u || !PEP.db) return 0;
    var meusCasos = function () { return PEP.regras.casosVisiveis(u).map(function (c) { return c.id; }); };
    if (u.perfil === 'estagiario') {   // evoluções a terminar (devolvidas e rascunhos)
      var ids = meusCasos();
      return PEP.db.evolucoes.filter(function (e) { return ids.indexOf(e.casoId) !== -1 && e.autorId === u.id && (e.status === 'devolvida' || e.status === 'rascunho'); }).length;
    }
    if (u.perfil === 'supervisor') {   // evoluções para validar
      var dele = meusCasos();
      return PEP.db.evolucoes.filter(function (e) { return dele.indexOf(e.casoId) !== -1 && e.status === 'enviada'; }).length;
    }
    if (u.perfil === 'tecnico') return PEP.db.inscricoes.filter(function (i) { return i.status === 'aguardando'; }).length;   // na fila
    return 0;
  }
  var ultimoSelo = null;
  function atualizarSelo() {
    if (typeof navigator.setAppBadge !== 'function') return;   // navegador sem selo: segue sem
    var n = 0;
    try { n = contarParaOSelo(PEP.estado && PEP.estado.usuarioAtual()); } catch (e) { n = 0; }
    if (n === ultimoSelo) return;
    ultimoSelo = n;
    (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () { /* sem permissão: segue sem */ });
  }

  window.addEventListener('DOMContentLoaded', function () {
    var app = document.getElementById('app');
    // Depois de cada desenho da tela: caixas de texto do tamanho do texto e o selo do ícone em dia
    if (app) new MutationObserver(function () { crescerTodas(); rotularTabelas(); ajustarAbas(); atualizarSelo(); }).observe(app, { childList: true });
  });

  return { podeInstalar: podeInstalar, instalar: instalar, mostrarConexao: mostrarConexao, contarParaOSelo: contarParaOSelo };
})();
