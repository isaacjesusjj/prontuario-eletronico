/* =========================================================
   cofre.js — criptografia dos dados guardados no navegador.
   No protótipo (adaptador "local"), a cópia de trabalho com os
   prontuários fica no localStorage e os anexos no IndexedDB.
   Antes ficavam em texto aberto: quem abrisse as ferramentas do
   navegador, ou copiasse a pasta do perfil, lia tudo.
   Agora tudo é cifrado com AES-GCM de 256 bits (Web Crypto, a
   criptografia do próprio navegador):
   - A chave é criada uma vez por navegador e guardada no IndexedDB
     como "não exportável": nenhum código, nem o do próprio site,
     consegue ler a chave; só pedir ao navegador para cifrar ou decifrar.
   - Cada gravação usa um vetor de inicialização (IV) novo, aleatório.
   - AES-GCM também confere a integridade: dado alterado fora do site
     não decifra (o site descarta e recomeça com os dados de demonstração).
   Limite honesto: protege o dado guardado, não a tela aberta. Quem usa
   o site logado vê o que o perfil dele pode ver (as regras continuam em
   js/permissoes.js). Com o banco ligado, os dados ficam no Supabase,
   que cifra o disco, e trafegam por HTTPS.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.cofre = (function () {
  var BANCO = 'vinculo-cofre', LOJA = 'chaves', NOME_CHAVE = 'dados';
  var chaveEmUso = null;   // promessa da chave (pedida uma vez por página)

  function disponivel() { return !!(window.crypto && window.crypto.subtle && window.indexedDB); }

  // Lê ou guarda um valor no IndexedDB do cofre (a CryptoKey vai inteira: o navegador guarda sem expor)
  function operar(modo, fn) {
    return new Promise(function (ok, falha) {
      var req = window.indexedDB.open(BANCO, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(LOJA); };
      req.onerror = function () { falha(req.error); };
      req.onsuccess = function () {
        var db = req.result, tx = db.transaction(LOJA, modo), r = fn(tx.objectStore(LOJA));
        tx.oncomplete = function () { ok(r && r.result); db.close(); };
        tx.onerror = function () { falha(tx.error); db.close(); };
      };
    });
  }

  // A chave deste navegador: usa a guardada ou cria uma nova (AES-GCM, 256 bits, não exportável)
  function chave() {
    if (!chaveEmUso) {
      chaveEmUso = operar('readonly', function (loja) { return loja.get(NOME_CHAVE); }).then(function (guardada) {
        if (guardada) return guardada;
        return window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
          .then(function (nova) { return operar('readwrite', function (loja) { return loja.put(nova, NOME_CHAVE); }).then(function () { return nova; }); });
      });
      chaveEmUso.catch(function () { chaveEmUso = null; });   // falhou: tenta de novo na próxima vez
    }
    return chaveEmUso;
  }

  // Base64 (para guardar bytes como texto no localStorage)
  function paraBase64(bytes) {
    var b = new Uint8Array(bytes), s = '';
    for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function deBase64(texto) {
    var s = atob(texto), b = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }

  // Bytes → { iv, dados } cifrados. O IV de 12 bytes é novo a cada vez (nunca repetir IV com a mesma chave)
  function cifrarBytes(bytes) {
    var iv = window.crypto.getRandomValues(new Uint8Array(12));
    return chave().then(function (k) { return window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, bytes); })
      .then(function (cifrado) { return { iv: iv, dados: new Uint8Array(cifrado) }; });
  }
  function decifrarBytes(pacote) {
    return chave().then(function (k) { return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: pacote.iv }, k, pacote.dados); })
      .then(function (claro) { return new Uint8Array(claro); });
  }

  // Texto → texto cifrado pronto para o localStorage: {"cofre":1,"iv":"…","dados":"…"}
  function cifrarTexto(texto) {
    return cifrarBytes(new TextEncoder().encode(texto)).then(function (p) {
      return JSON.stringify({ cofre: 1, alg: 'AES-GCM-256', iv: paraBase64(p.iv), dados: paraBase64(p.dados) });
    });
  }
  function ehCifrado(texto) { return typeof texto === 'string' && texto.indexOf('{"cofre":') === 0; }
  function decifrarTexto(texto) {
    var p = JSON.parse(texto);
    return decifrarBytes({ iv: deBase64(p.iv), dados: deBase64(p.dados) }).then(function (b) { return new TextDecoder().decode(b); });
  }

  return { disponivel: disponivel, cifrarTexto: cifrarTexto, decifrarTexto: decifrarTexto, ehCifrado: ehCifrado,
    cifrarBytes: cifrarBytes, decifrarBytes: decifrarBytes, chave: chave };
})();
