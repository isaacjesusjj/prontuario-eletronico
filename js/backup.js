/* =========================================================
   backup.js — cópia de segurança cifrada (só no modo do navegador).
   A técnica gera um arquivo com TODOS os dados e os anexos, cifrado
   com uma senha da cópia: a chave sai da senha por PBKDF2 (600 mil
   voltas, como as senhas de login) e cifra com AES-GCM de 256 bits.
   Sem a senha, o arquivo não serve para nada; se alguém mexer nele,
   o AES-GCM acusa. A restauração confere tudo ANTES de trocar os
   dados: senha, impressão digital (SHA-256) do conteúdo, versão dos
   dados e a cadeia da auditoria. Com o banco ligado, o backup é o
   diário do Supabase (plano Pro), e esta tela só explica isso.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.backup = (function () {
  var FORMATO = 'vinculum-backup';

  // Base64 em pedaços (arquivos grandes estouram o btoa de uma vez só)
  function paraBase64(bytes) {
    var partes = [];
    for (var i = 0; i < bytes.length; i += 0x8000) partes.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
    return btoa(partes.join(''));
  }
  function deBase64(texto) {
    var bin = atob(texto), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // Chave AES-GCM a partir da senha da cópia (PBKDF2-SHA-256)
  function chaveDaSenha(senha, sal, iteracoes) {
    var c = window.crypto.subtle;
    return c.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }

  // Junta os anexos guardados neste navegador (o conteúdo, já decifrado do cofre local)
  function lerAnexos() {
    var lista = PEP.db.anexos.filter(function (a) { return a.arquivoId; }), arquivos = {};
    return Promise.all(lista.map(function (a) {
      return PEP.arquivos.obter(a.arquivoId).then(function (blob) {
        if (!blob) return null;
        return blob.arrayBuffer().then(function (buf) { arquivos[a.arquivoId] = { tipo: blob.type, dados: paraBase64(new Uint8Array(buf)) }; });
      });
    })).then(function () { return arquivos; });
  }

  // Gera o arquivo cifrado. Devolve { blob, nome, resumo }.
  function gerar(senha, autor) {
    return lerAnexos().then(function (arquivos) {
      var conteudo = { db: PEP.db, arquivos: arquivos };
      var texto = JSON.stringify(conteudo);
      var miolo = { formato: FORMATO, criadoEm: PEP.util.agora(), criadoPor: autor, versaoDados: PEP.db._meta.versao,
        resumo: resumoDe(PEP.db, Object.keys(arquivos).length), hash: PEP.seguranca.sha256(texto), conteudo: texto };
      var sal = window.crypto.getRandomValues(new Uint8Array(16)), iv = window.crypto.getRandomValues(new Uint8Array(12));
      var iteracoes = PEP.regra('pbkdf2Iteracoes') || 600000;
      return chaveDaSenha(senha, sal, iteracoes).then(function (chave) {
        return window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, chave, new TextEncoder().encode(JSON.stringify(miolo)));
      }).then(function (cifrado) {
        var arquivo = { formato: FORMATO, versao: 1, cifra: 'AES-GCM-256', derivacao: 'PBKDF2-SHA-256', iteracoes: iteracoes,
          sal: paraBase64(sal), iv: paraBase64(iv), dados: paraBase64(new Uint8Array(cifrado)) };
        var nome = 'vinculum-copia-' + PEP.util.agora().replace(/[^0-9]/g, '').slice(0, 12) + '.vinculum';
        return { blob: new Blob([JSON.stringify(arquivo)], { type: 'application/octet-stream' }), nome: nome, resumo: miolo.resumo };
      });
    });
  }

  function resumoDe(db, nArquivos) {
    return { pacientes: db.pacientes.length, casos: db.casos.length, evolucoes: db.evolucoes.length, eventosAuditoria: db.auditoria.length, arquivos: nArquivos };
  }

  // Abre e CONFERE a cópia, sem trocar nada. Devolve { ok, motivo } ou { ok: true, miolo, db, arquivos }.
  function conferir(textoArquivo, senha) {
    var arquivo;
    try { arquivo = JSON.parse(textoArquivo); } catch (e) { return Promise.resolve({ ok: false, motivo: 'Este arquivo não é uma cópia do Vinculum.' }); }
    if (!arquivo || arquivo.formato !== FORMATO || !arquivo.dados) return Promise.resolve({ ok: false, motivo: 'Este arquivo não é uma cópia do Vinculum.' });
    return chaveDaSenha(senha, deBase64(arquivo.sal), arquivo.iteracoes).then(function (chave) {
      return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64(arquivo.iv) }, chave, deBase64(arquivo.dados));
    }).then(function (claro) {
      var miolo = JSON.parse(new TextDecoder().decode(claro));
      if (PEP.seguranca.sha256(miolo.conteudo) !== miolo.hash) return { ok: false, motivo: 'O conteúdo da cópia não confere com a impressão digital (SHA-256).' };
      if (miolo.versaoDados !== PEP.db._meta.versao) return { ok: false, motivo: 'Esta cópia é de outra versão dos dados (' + miolo.versaoDados + '). Use uma cópia desta versão.' };
      var conteudo = JSON.parse(miolo.conteudo);
      var cadeia = PEP.estado.verificarAuditoria(conteudo.db.auditoria);
      if (!cadeia.ok) return { ok: false, motivo: 'A trilha de auditoria da cópia está quebrada no evento ' + (cadeia.quebraEm + 1) + ': a cópia não é restaurada.' };
      return { ok: true, miolo: miolo, db: conteudo.db, arquivos: conteudo.arquivos };
    }, function () {
      // O AES-GCM falha com a senha errada E com qualquer byte alterado no arquivo
      return { ok: false, motivo: 'Senha da cópia errada, ou o arquivo foi alterado.' };
    });
  }

  // Troca os dados pelos da cópia já conferida e devolve os anexos ao cofre deste navegador
  function aplicar(conferida) {
    PEP.db = conferida.db;
    var ids = Object.keys(conferida.arquivos || {});
    return Promise.all(ids.map(function (id) {
      var a = conferida.arquivos[id];
      return PEP.arquivos.repor(id, deBase64(a.dados), a.tipo);
    })).then(function () { return PEP.estado.salvar(); });
  }

  return { gerar: gerar, conferir: conferir, aplicar: aplicar };
})();
