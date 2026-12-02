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
  function abrirVlibras() {
    PEP.ui.fecharConta(false);   // o menu da conta sai da frente do tradutor
    if (vlibras === 'pronto') { window.VLibrasWidget.open(); return; }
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
        // O VLibras manda ao servidor do governo o texto escolhido para traduzir: a pessoa precisa saber
        PEP.ui.toast('VLibras aberto. O texto que você tocar vai para o serviço do governo, que traduz para Libras.');
      } catch (e) { vlibras = 'parado'; PEP.ui.toast('Não foi possível iniciar o VLibras.'); }
    };
    s.onerror = function () { vlibras = 'parado'; PEP.ui.toast('Não foi possível carregar o VLibras (sem conexão com o serviço do governo).'); };
    document.body.appendChild(s);
  }

  ler();
  aplicar();
  return { aplicar: aplicar, mudarFonte: mudarFonte, alternarContraste: alternarContraste, abrirVlibras: abrirVlibras,
    alternarMovimento: alternarMovimento, movimentoReduzido: movimentoReduzido };
})();
