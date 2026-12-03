/* =========================================================
   acessibilidade.js — tamanho do texto, alto contraste,
   reduzir movimento e VLibras (tradução para Libras do Governo Federal).
   Referências: ABNT NBR 17225:2025 (baseada na WCAG 2.2) e
   Lei Brasileira de Inclusão (Lei 13.146/2015, art. 63).
   As preferências ficam só neste navegador.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.acessibilidade = (function () {
  var CHAVE = 'vinculo-acessibilidade';
  // % do tamanho do texto. Vai até 200% (WCAG 1.4.4): no celular, o zoom de pinça está desligado (aplicativo.js)
  var NIVEIS = [100, 112.5, 125, 150, 175, 200];
  var GRANDE = 3;   // a partir de 150%, o CSS enxuga o topo no celular (classe fonte-maxima)
  var pref = { fonte: 0, contraste: false, semMovimento: false };

  // "Reduzir movimento" (WCAG 2.3.3): desliga as animações (js/movimento.js e seção Movimento do CSS).
  // Se o próprio aparelho já pede menos movimento, as animações ficam desligadas de qualquer jeito.
  function movimentoReduzidoNoAparelho() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  function ler() { try { pref = JSON.parse(localStorage.getItem(CHAVE)) || pref; } catch (e) { /* usa o padrão */ } }
  function gravar() { try { localStorage.setItem(CHAVE, JSON.stringify(pref)); } catch (e) { /* ignora */ } }

  function aplicar() {
    document.documentElement.style.fontSize = NIVEIS[pref.fonte] + '%';
    document.documentElement.classList.toggle('fonte-maxima', pref.fonte >= GRANDE);   // o CSS enxuga o topo no celular
    document.documentElement.classList.toggle('contraste', !!pref.contraste);
    var b = document.querySelector('[data-acao="alto-contraste"]');
    if (b) {
      b.setAttribute('aria-pressed', pref.contraste ? 'true' : 'false');
      var estado = b.querySelector('.estado');   // "ligado/desligado" no menu da conta
      if (estado) estado.textContent = pref.contraste ? 'ligado' : 'desligado';
    }
    document.documentElement.classList.toggle('sem-movimento', !!pref.semMovimento);
    var reduzido = movimentoReduzido();
    var m = document.querySelector('[data-acao="reduzir-movimento"]');
    if (m) {
      m.setAttribute('aria-pressed', reduzido ? 'true' : 'false');
      var estadoM = m.querySelector('.estado');
      if (estadoM) estadoM.textContent = reduzido ? 'ligado' : 'desligado';
    }
  }
  function movimentoReduzido() { return !!pref.semMovimento || movimentoReduzidoNoAparelho(); }

  function alternarMovimento() {
    if (movimentoReduzidoNoAparelho()) {
      PEP.ui.toast('As animações já estão desligadas pela configuração do aparelho ("reduzir movimento").');
      return;
    }
    pref.semMovimento = !pref.semMovimento;
    gravar(); aplicar();
    PEP.ui.toast(pref.semMovimento ? 'Animações desligadas.' : 'Animações ligadas.');
  }

  function mudarFonte(passo) {
    pref.fonte = Math.max(0, Math.min(NIVEIS.length - 1, pref.fonte + passo));
    gravar(); aplicar();
    PEP.ui.toast('Tamanho do texto: ' + NIVEIS[pref.fonte] + '%');
  }

  function alternarContraste() {
    pref.contraste = !pref.contraste;
    gravar(); aplicar();
    PEP.ui.toast(pref.contraste ? 'Alto contraste ativado.' : 'Alto contraste desativado.');
  }

  // ---------- VLibras (tradutor de Libras do Governo Federal) ----------
  // Só é baixado quando a pessoa pede: o site não depende dele para funcionar.
  // Endereço oficial do VLibras 7. O gov.br entrega a página do avatar (o boneco 3D, num iframe) e redireciona
  // os outros arquivos para o jsDelivr; por isso a política de segurança (CSP, no index.html) libera o
  // vlibras.gov.br e só o caminho do VLibras no jsDelivr. O estatístico de uso que vem no VLibras (PostHog,
  // nos EUA) fica de fora da CSP: num prontuário, nenhum dado de navegação vai para terceiros.
  var VLIBRAS = 'https://vlibras.gov.br/app';
  var vlibras = 'parado';   // parado → carregando → pronto
  // No celular, a janela do VLibras pode ficar em tela cheia ("Expandir", e ela volta assim toda vez que reabre)
  // e, em alguns aparelhos, o X dela fica difícil de achar. O site garante duas coisas:
  // - o tradutor sempre abre no tamanho pequeno;
  // - enquanto ele está aberto, aparece o botão "Fechar Libras" do próprio site (e a tecla Esc também fecha).
  // A janela do VLibras fica dentro de um "shadow DOM" aberto: os botões dela são achados pelo nome (aria-label).
  var botaoFechar = null;
  function raizVlibras() { return document.getElementById('vlibras-app-root'); }
  function botaoDoVlibras(rotulo) {
    var r = raizVlibras();
    return r && r.shadowRoot ? r.shadowRoot.querySelector('button[aria-label="' + rotulo + '"]') : null;
  }
  function librasAberto() { return !!(botaoFechar && !botaoFechar.hidden); }
  function mostrarFecharLibras(mostrar) {
    if (!botaoFechar) {
      botaoFechar = document.createElement('button');
      botaoFechar.type = 'button';
      botaoFechar.id = 'fechar-libras';
      botaoFechar.className = 'botao fechar-libras';
      botaoFechar.innerHTML = '<span aria-hidden="true">✕</span> Fechar Libras';
    }
    if (mostrar) document.body.appendChild(botaoFechar);   // o último da página: fica por cima da janela do VLibras
    botaoFechar.hidden = !mostrar;
  }
  function fecharVlibras() {
    var x = botaoDoVlibras('Fechar');
    if (x) x.click();
    mostrarFecharLibras(false);
  }
  // Ícones do VLibras no iPhone: cada ícone é uma máscara CSS (mask-image) com uma imagem do gov.br, que redireciona
  // para o jsDelivr. No Safari do iPhone essas máscaras não apareciam (a janela ficava sem o X, o menu e os controles).
  // Correção: o site baixa cada ícone uma vez (a CSP já libera esses endereços no connect-src) e entrega ao VLibras
  // como arquivo local (blob:), sem redirecionamento. Também acrescenta o nome antigo da máscara (-webkit-), que o Safari entende.
  var iconesLocais = {};
  function iconeLocal(el) {
    var m = /url\((["']?)(https:\/\/[^"')]+)\1\)/.exec(el.style.getPropertyValue('--icon') || '');
    if (!m) return;
    var endereco = m[2];
    if (!iconesLocais[endereco]) {
      iconesLocais[endereco] = fetch(endereco).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(function (blob) { return URL.createObjectURL(blob); });
    }
    iconesLocais[endereco].then(function (local) { el.style.setProperty('--icon', 'url("' + local + '")'); }, function () { /* fica o original */ });
  }
  function corrigirIcones(raiz) {
    var estilo = document.createElement('style');
    estilo.textContent = 'i[style*="--icon"]{-webkit-mask-image:var(--icon);-webkit-mask-size:contain;-webkit-mask-position:center;-webkit-mask-repeat:no-repeat}';
    raiz.appendChild(estilo);
    var trocar = function () { Array.prototype.forEach.call(raiz.querySelectorAll('[style*="--icon"]'), iconeLocal); };
    trocar();
    // A janela redesenha partes (menu, velocidade, emoções): os ícones novos também são trocados
    new MutationObserver(trocar).observe(raiz, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  }

  // Espera a janela do VLibras aparecer (ela é montada depois do download), volta para o tamanho pequeno e mostra o "Fechar Libras"
  function ajustarJanelaLibras() {
    var tentativas = 0;
    (function esperar() {
      var r = raizVlibras();
      if (!r || !botaoDoVlibras('Fechar')) { if (++tentativas < 200) setTimeout(esperar, 150); return; }
      // O VLibras volta à tela cheia um instante depois de abrir: confere por 3 s e diminui se for o caso
      var conferencias = 0;
      (function diminuir() {
        if (r.getAttribute('data-expanded') === 'true') { var menor = botaoDoVlibras('Diminuir'); if (menor) { menor.click(); return; } }
        if (++conferencias < 20) setTimeout(diminuir, 150);
      })();
      if (!r.getAttribute('data-vinculum')) {
        r.setAttribute('data-vinculum', 'ok');
        corrigirIcones(r.shadowRoot);
        // O X do próprio VLibras também esconde o nosso botão
        r.shadowRoot.addEventListener('click', function (ev) {
          if (ev.target.closest && ev.target.closest('button[aria-label="Fechar"]')) mostrarFecharLibras(false);
        });
      }
      mostrarFecharLibras(true);
    })();
  }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && librasAberto()) fecharVlibras(); });
  // Com o tradutor aberto, o VLibras pega todo toque na página (na captura, pelo body) para traduzir o texto tocado,
  // e o toque não chega ao botão. Este ouvinte fica na janela (window), que recebe o toque antes do body:
  // o toque no "Fechar Libras" fecha o tradutor e não vai para o VLibras.
  window.addEventListener('click', function (ev) {
    if (!librasAberto() || !botaoFechar.contains(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    fecharVlibras();
  }, true);

  function abrirVlibras() {
    PEP.ui.fecharConta(false);   // o menu da conta sai da frente do tradutor
    if (vlibras === 'pronto') { window.VLibrasWidget.open(); ajustarJanelaLibras(); return; }
    if (vlibras === 'carregando') return;
    vlibras = 'carregando';
    PEP.ui.toast('Carregando o VLibras…');
    window.VLibrasWidget = { path: VLIBRAS };
    var s = document.createElement('script');
    s.src = VLIBRAS + '/vlibras-plugin.js';
    s.onload = function () {
      try {
        new window.VLibras.Widget({ rootPath: VLIBRAS });
        vlibras = 'pronto';
        window.VLibrasWidget.open();   // abre o tradutor na hora (o botão azul do VLibras fica na lateral da tela)
        ajustarJanelaLibras();
        // O botão azul do VLibras (na lateral) também reabre o tradutor: o mesmo ajuste vale para ele
        if (window.VLibrasWidget.initBtn) window.VLibrasWidget.initBtn.addEventListener('click', ajustarJanelaLibras);
        // O VLibras manda ao servidor do governo o texto escolhido para traduzir: a pessoa precisa saber
        PEP.ui.toast('VLibras aberto. O texto que você tocar vai para o serviço do governo, que traduz para Libras.');
      } catch (e) { vlibras = 'parado'; PEP.ui.toast('Não foi possível iniciar o VLibras.'); }
    };
    s.onerror = function () { vlibras = 'parado'; PEP.ui.toast('Não foi possível carregar o VLibras (sem conexão com o serviço do governo).'); };
    document.body.appendChild(s);
  }

  ler();
  aplicar();
  return { aplicar: aplicar, mudarFonte: mudarFonte, alternarContraste: alternarContraste, abrirVlibras: abrirVlibras, fecharVlibras: fecharVlibras,
    alternarMovimento: alternarMovimento, movimentoReduzido: movimentoReduzido };
})();
