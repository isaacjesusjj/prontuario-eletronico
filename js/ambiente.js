/* =========================================================
   ambiente.js — em qual dos dois endereços o site está.
   O mesmo código serve os dois:
   - a raiz (…/prontuario-eletronico/): o sistema da clínica.
     Com o banco ligado (js/config-banco.js), dados reais e
     sem contas de demonstração.
   - …/demo/: a demonstração, para a banca e para quem quer
     conhecer. Sempre os dados fictícios do JSON, guardados só
     no navegador, com as contas de demonstração à vista.
     NUNCA usa o banco (js/repositorio.js garante).
   A página demo/index.html é gerada a partir do index.html por
   ferramentas/gerar_demo.py e marca <html data-ambiente="demo">.
   Este arquivo é o primeiro a carregar: os outros usam PEP.caminho
   para achar os arquivos da raiz (dados, imagens, sw.js).
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.ambiente = (function () {
  var demo = document.documentElement.getAttribute('data-ambiente') === 'demo';
  return {
    demo: demo,
    raiz: demo ? '../' : '',          // a demonstração fica uma pasta abaixo da raiz
    sufixo: demo ? '-demo' : ''       // chaves do navegador separadas: a demonstração não mistura com o sistema
  };
})();

// Endereço de um arquivo da raiz do site, visto da página atual (ex.: PEP.caminho('dados/dados-iniciais.json'))
PEP.caminho = function (arquivo) { return PEP.ambiente.raiz + arquivo; };
