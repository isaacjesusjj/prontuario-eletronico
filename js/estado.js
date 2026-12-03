/* =========================================================
   estado.js — utilitários, sessão do usuário, login e
   auditoria com cadeia de hash.
   Os dados ficam no navegador (localStorage) só no protótipo;
   a troca para o banco acontece em js/repositorio.js.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

PEP.util = (function () {
  // Escapa texto antes de colocar no HTML (evita injeção de código)
  function esc(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function porId(lista, id) {
    for (var i = 0; i < lista.length; i++) { if (lista[i].id === id) return lista[i]; }
    return null;
  }

  function novoId(prefixo) {
    return prefixo + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function dd(n) { return n < 10 ? '0' + n : '' + n; }

  // Data de hoje no formato AAAA-MM-DD (horário local)
  function hoje() {
    var d = new Date();
    return d.getFullYear() + '-' + dd(d.getMonth() + 1) + '-' + dd(d.getDate());
  }

  // Data e hora agora no formato AAAA-MM-DDTHH:MM
  function agora() {
    var d = new Date();
    return hoje() + 'T' + dd(d.getHours()) + ':' + dd(d.getMinutes());
  }

  function paraUtc(iso) { var p = iso.slice(0, 10).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  function diasEntre(a, b) { return Math.round((paraUtc(b) - paraUtc(a)) / 86400000); }
  function somarDias(iso, n) {
    var d = new Date(paraUtc(iso) + n * 86400000);
    return d.getUTCFullYear() + '-' + dd(d.getUTCMonth() + 1) + '-' + dd(d.getUTCDate());
  }
  function diaDaSemana(iso) { return new Date(paraUtc(iso)).getUTCDay(); } // 0 = domingo

  function idade(nascimento) {
    if (!nascimento) return null;
    var h = hoje().split('-').map(Number), n = nascimento.split('-').map(Number);
    var anos = h[0] - n[0];
    if (h[1] < n[1] || (h[1] === n[1] && h[2] < n[2])) anos--;
    return anos;
  }

  // "2026-08-19" -> "19/08/2026"; "2026-08-19T16:10" -> "19/08/2026 16:10"
  function formatarData(texto) {
    if (!texto) return 'sem data';
    var partes = String(texto).split('T');
    var d = partes[0].split('-');
    if (d.length !== 3) return esc(texto); // fora do formato: devolve escapado (o resultado vai direto para o HTML)
    var data = d[2] + '/' + d[1] + '/' + d[0];
    return partes[1] ? data + ' ' + partes[1].slice(0, 5) : data;
  }

  // Data curta para listas: "Hoje", "Amanhã" ou "qua, 11/11" (dia da semana ajuda a lembrar a sessão)
  var SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  function diaRelativo(iso) {
    if (!iso || String(iso).split('-').length !== 3) return formatarData(iso);
    var n = diasEntre(hoje(), iso);
    if (n === 0) return 'Hoje';
    if (n === 1) return 'Amanhã';
    var d = String(iso).slice(0, 10).split('-');
    return SEMANA[diaDaSemana(iso)] + ', ' + d[2] + '/' + d[1] + (d[0] !== hoje().slice(0, 4) ? '/' + d[0] : '');
  }

  return { esc: esc, porId: porId, novoId: novoId, hoje: hoje, agora: agora, diasEntre: diasEntre, somarDias: somarDias,
    diaDaSemana: diaDaSemana, idade: idade, formatarData: formatarData, diaRelativo: diaRelativo };
})();

PEP.estado = (function () {
  // No endereço de demonstração (/demo/) as chaves ganham "-demo": os dados fictícios e a sessão de lá
  // nunca se misturam com os do sistema da clínica, que fica no mesmo site (js/ambiente.js)
  var CHAVE_DADOS = 'vinculo-dados-v2' + PEP.ambiente.sufixo;
  var CHAVE_SESSAO = 'vinculo-sessao-v2' + PEP.ambiente.sufixo;      // sessionStorage: fecha a aba, acaba a sessão
  var CHAVE_TENTATIVAS = 'vinculo-tentativas-v2' + PEP.ambiente.sufixo;
  var memoria = {};                              // reserva caso o navegador bloqueie o armazenamento
  var motivoSaida = '';

  function ler(area, chave) {
    try { return window[area].getItem(chave); } catch (e) { return memoria[area + chave] || null; }
  }
  function gravar(area, chave, valor) {
    try { window[area].setItem(chave, valor); } catch (e) { memoria[area + chave] = valor; }
  }
  function remover(area, chave) {
    try { window[area].removeItem(chave); } catch (e) { /* ignora */ }
    delete memoria[area + chave];
  }

  function versaoDoJson() {
    var d = PEP._dadosJson;
    return d && d._meta ? d._meta.versao : '';
  }

  // Usa a cópia guardada no navegador se for da mesma versão do JSON.
  // A cópia fica cifrada (js/cofre.js): abrir é assíncrono, por isso devolve uma promessa.
  // Uma cópia antiga em texto aberto (de antes da criptografia) ainda é lida uma vez e regravada cifrada.
  // Quando a cópia guardada não pôde ser usada, a pessoa precisa saber (antes o site recomeçava calado)
  var avisoCarga = '';
  var AVISO_NAO_ABRIU = 'A cópia guardada neste navegador não pôde ser aberta (foi alterada fora do site ou a chave foi apagada). ' +
    'O Vinculum recomeçou com os dados de demonstração.';
  function avisoDeCarga() { var a = avisoCarga; avisoCarga = ''; return a; }

  function carregar() {
    // Com o banco ligado, os dados chegam depois do login (só o que o usuário pode ver)
    if (PEP.repo.adaptador().remoto) { PEP.db = PEP.repo.adaptador().estruturaVazia(); return Promise.resolve(); }
    var salvo = ler('localStorage', CHAVE_DADOS);
    var cifrada = PEP.cofre.ehCifrado(salvo);
    var naoAbriu = false;
    var abrir = !salvo ? Promise.resolve(null) : (cifrada ? PEP.cofre.decifrarTexto(salvo) : Promise.resolve(salvo));
    return abrir.then(function (texto) { return texto ? JSON.parse(texto) : null; }, function () { naoAbriu = true; return null; })   // não decifra: recomeça
      .then(function (dados) {
        if (dados && dados._meta && dados._meta.versao === versaoDoJson()) {
          PEP.db = dados;
          if (!cifrada) salvar();   // cópia antiga em texto aberto: regrava cifrada
          return;
        }
        if (naoAbriu) avisoCarga = AVISO_NAO_ABRIU;
        else if (dados && dados._meta) avisoCarga = 'Os dados de demonstração foram atualizados para a versão ' + versaoDoJson() + ': o que estava guardado neste navegador foi substituído.';
        PEP.db = PEP.criarDadosIniciais();
        salvar();
      }, function () { avisoCarga = AVISO_NAO_ABRIU; PEP.db = PEP.criarDadosIniciais(); salvar(); });
  }

  // ---------- Duas abas abertas ----------
  // Antes, a última aba a gravar vencia: a cópia velha de uma aba apagava o que tinha sido feito na outra.
  // Agora, quando outra aba grava, esta abre a cópia nova na hora. Se a pessoa está digitando, a tela não é
  // redesenhada (o texto não some), mas os dados por trás já estão em dia: a próxima gravação não apaga nada.
  window.addEventListener('storage', function (ev) {
    if (ev.key !== CHAVE_DADOS || !ev.newValue || !PEP.cofre.ehCifrado(ev.newValue)) return;
    if (PEP.repo && PEP.repo.adaptador().remoto) return;
    PEP.cofre.decifrarTexto(ev.newValue).then(function (texto) {
      var dados = JSON.parse(texto);
      if (!dados || !dados._meta || dados._meta.versao !== versaoDoJson()) return;
      PEP.db = dados;
      memoria.dados = texto;
      var foco = document.activeElement;
      var digitando = !!(foco && foco.closest && foco.closest('#app') && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName));
      if (!digitando && PEP.app) PEP.app.renderizar();
      if (PEP.ui) PEP.ui.toast(digitando ? 'Outra aba salvou mudanças: os dados desta aba já estão em dia; a tela se atualiza na próxima ação.'
        : 'Atualizado com o que foi salvo em outra aba.');
    }).catch(function () { /* cópia que não abre: a próxima carga avisa */ });
  });

  // Gravação cifrada. A foto dos dados é tirada na hora (JSON.stringify) e as gravações entram numa fila:
  // a mais nova nunca é sobrescrita por uma mais antiga que terminou de cifrar depois.
  var avisouEspaco = false, filaDeGravacao = Promise.resolve();
  function avisarQueNaoGuardou() {
    if (!avisouEspaco && PEP.ui) {
      avisouEspaco = true;
      PEP.ui.toast('Atenção: o navegador não deixou guardar os dados (espaço cheio, bloqueado ou sem criptografia). O que for feito agora se perde ao recarregar.');
    }
  }
  function salvar() {
    var texto = JSON.stringify(PEP.db);
    memoria.dados = texto;   // reserva em memória (só nesta página)
    if (!PEP.cofre.disponivel()) { avisarQueNaoGuardou(); return Promise.resolve(); }   // nunca grava em texto aberto
    filaDeGravacao = filaDeGravacao.then(function () { return PEP.cofre.cifrarTexto(texto); })
      .then(function (cifrado) { window.localStorage.setItem(CHAVE_DADOS, cifrado); avisouEspaco = false; })
      .catch(function () { avisarQueNaoGuardou(); });
    return filaDeGravacao;
  }

  function restaurar() {
    if (PEP.repo.adaptador().remoto) return;
    PEP.db = PEP.criarDadosIniciais();
    remover('localStorage', CHAVE_TENTATIVAS);
    salvar();
    if (PEP.arquivos) PEP.arquivos.limparTudo();
  }

  // ---------- Sessão ----------
  function lerSessao() {
    try { return JSON.parse(ler('sessionStorage', CHAVE_SESSAO) || 'null'); } catch (e) { return null; }
  }

  function usuarioAtual() {
    var s = lerSessao();
    if (!s || !PEP.db) return null;
    var agoraMs = Date.now();
    var inativo = (PEP.regra('inatividadeMinutos') || 15) * 60000;
    var maximo = (PEP.regra('sessaoMaximaHoras') || 12) * 3600000;
    if (agoraMs - s.ultimoUso > inativo || agoraMs - s.inicio > maximo) {
      motivoSaida = agoraMs - s.ultimoUso > inativo ? 'inatividade' : 'expirada';
      registrarAuditoria('Sessão encerrada por ' + (motivoSaida === 'inatividade' ? 'inatividade' : 'tempo máximo'), '—', s.usuarioId);
      remover('sessionStorage', CHAVE_SESSAO);
      return null;
    }
    var u = PEP.util.porId(PEP.db.usuarios, s.usuarioId);
    return u && u.ativo ? u : null;
  }

  var ultimaMarca = 0;
  function marcarAtividade(forcar) {
    var agoraMs = Date.now();
    if (!forcar && agoraMs - ultimaMarca < 10000) return;
    ultimaMarca = agoraMs;
    var s = lerSessao();
    if (s) { s.ultimoUso = agoraMs; gravar('sessionStorage', CHAVE_SESSAO, JSON.stringify(s)); }
  }

  // Último acesso e tentativas sem sucesso desde então (boa prática de segurança, SBIS): a pessoa percebe
  // se alguém tentou entrar com o usuário dela. Calculado da auditoria antes de registrar esta entrada.
  function resumoDoUltimoAcesso(usuario) {
    var eventos = PEP.db.auditoria || [], login = String(usuario.login || '').toLowerCase(), i = eventos.length;
    // A trilha está em ordem: procura a última entrada desta conta (a hora guarda só até o minuto, a ordem é exata)
    while (i-- > 0) { if (eventos[i].usuarioId === usuario.id && eventos[i].acao === 'Entrou no sistema') break; }
    if (i < 0) return null;
    var falhas = eventos.slice(i + 1).filter(function (a) {
      return a.usuarioId === 'visitante' && String(a.alvo).toLowerCase() === login && /sem sucesso|incorreto/.test(a.acao);
    }).length;
    return { em: eventos[i].em, falhas: falhas };
  }
  function lerUltimoAcesso() { var s = lerSessao(); return s && !s.ultimoAcessoDispensado ? s.ultimoAcesso || null : null; }
  function dispensarUltimoAcesso() { var s = lerSessao(); if (s) { s.ultimoAcessoDispensado = true; gravar('sessionStorage', CHAVE_SESSAO, JSON.stringify(s)); } }

  function entrar(usuario) {
    var agoraMs = Date.now();
    gravar('sessionStorage', CHAVE_SESSAO, JSON.stringify({ usuarioId: usuario.id, inicio: agoraMs, ultimoUso: agoraMs, ultimoAcesso: resumoDoUltimoAcesso(usuario) }));
    motivoSaida = ''; // o aviso de "sessão encerrada" some quando a pessoa entra de novo
    registrarAuditoria('Entrou no sistema', '—');
  }

  // ---------- Confirmação de identidade antes de ações sensíveis ----------
  // Gerar senha provisória, desativar conta e desligar a verificação em duas etapas pedem que a pessoa
  // prove de novo que é ela (alguém pode ter deixado o computador aberto). Quem tem a verificação em duas
  // etapas digita o código do aplicativo; quem não tem, a senha. Vale por regras.reautenticacaoMinutos e
  // some ao sair. Os erros contam para o mesmo bloqueio progressivo do login.
  var identidadeConfirmadaEm = 0;
  function identidadeRecente() {
    return identidadeConfirmadaEm > 0 && Date.now() - identidadeConfirmadaEm < (PEP.regra('reautenticacaoMinutos') || 5) * 60000;
  }
  function confirmarIdentidade(segredo) {
    var u = usuarioAtual();
    if (!u) return Promise.resolve({ ok: false, motivo: 'invalido' });
    var alvo = String(u.login).toLowerCase(), espera = segundosBloqueado(alvo);
    if (espera) return Promise.resolve({ ok: false, motivo: 'bloqueado', segundos: espera });
    var ad = PEP.repo.adaptador(), conferencia;
    if (ad.remoto) conferencia = ad.confirmarIdentidade(segredo);   // banco ligado: quem confere é o servidor
    else if (u.mfaAtivo) conferencia = conferirCodigoLocal(u, segredo);
    else conferencia = PEP.seguranca.conferirSenha(segredo, u.senhaHash);
    return conferencia.then(function (ok) {
      if (!ok) return registrarFalha(alvo, 'Confirmação de identidade sem sucesso', alvo);
      limparFalhas(alvo);
      identidadeConfirmadaEm = Date.now();
      registrarAuditoria('Confirmou a identidade para uma ação sensível', '—');
      return { ok: true };
    });
  }

  function sair() {
    identidadeConfirmadaEm = 0;
    registrarAuditoria('Saiu do sistema', '—');
    remover('sessionStorage', CHAVE_SESSAO);
    if (PEP.repo.adaptador().sair) PEP.repo.adaptador().sair();
  }

  // Milissegundos desde o último uso (null se ninguém estiver logado)
  function tempoInativo() {
    var s = lerSessao();
    return s ? Date.now() - s.ultimoUso : null;
  }

  function lerMotivoSaida() { return motivoSaida; }

  // ---------- Login ----------
  // Bloqueio por usuário digitado (guardado no navegador para valer mesmo se recarregar a página).
  // A mensagem é sempre genérica: não revela se o usuário existe.
  function lerTentativas() { try { return JSON.parse(ler('localStorage', CHAVE_TENTATIVAS) || '{}'); } catch (e) { return {}; } }
  function registroDe(t, alvo) { return t[alvo] || { falhas: 0, bloqueadoAte: 0, bloqueios: 0 }; }
  function segundosBloqueado(alvo) {
    var reg = registroDe(lerTentativas(), alvo);
    return Date.now() < reg.bloqueadoAte ? Math.ceil((reg.bloqueadoAte - Date.now()) / 1000) : 0;
  }

  // Senha ou código errados: conta a tentativa e, a cada N erros, bloqueia por um tempo cada vez maior
  // rotulo = o que vai para a auditoria como alvo (o login da conta, ou "(usuário não cadastrado)")
  function registrarFalha(alvo, acao, rotulo) {
    var t = lerTentativas(), reg = registroDe(t, alvo);
    reg.falhas++;
    rotulo = rotulo || alvo;
    registrarAuditoria(acao, rotulo || '—', 'visitante'); // nunca grava a senha nem o código
    if (reg.falhas >= (PEP.regra('tentativasLogin') || 5)) {
      reg.falhas = 0;
      reg.bloqueios = (reg.bloqueios || 0) + 1;
      // Bloqueio progressivo: 30 s, 60 s, 2 min, 4 min... até o teto. Quem tenta adivinhar a senha
      // fica cada vez mais lento; quem só errou a senha uma vez quase não sente (NIST SP 800-63B-4).
      var base = PEP.regra('bloqueioLoginSegundos') || 30, teto = PEP.regra('bloqueioLoginMaximoSegundos') || 900;
      var segundos = Math.min(base * Math.pow(2, reg.bloqueios - 1), teto);
      reg.bloqueadoAte = Date.now() + segundos * 1000;
      registrarAuditoria('Login bloqueado temporariamente (' + segundos + ' s)', rotulo || '—', 'visitante');
    }
    t[alvo] = reg;
    gravar('localStorage', CHAVE_TENTATIVAS, JSON.stringify(t));
    var bloqueado = reg.bloqueadoAte > Date.now();
    return { ok: false, motivo: bloqueado ? 'bloqueado' : 'invalido', segundos: bloqueado ? Math.ceil((reg.bloqueadoAte - Date.now()) / 1000) : 0 };
  }
  function limparFalhas(alvo) {
    var t = lerTentativas();
    delete t[alvo];
    gravar('localStorage', CHAVE_TENTATIVAS, JSON.stringify(t));
  }

  // Verificação em duas etapas: depois da senha certa, quem tem MFA ainda não entra. Fica "pendente"
  // (só na memória desta página, por 5 minutos) até digitar o código do app ou um código de recuperação.
  var mfaPendente = null; // { usuarioId, alvo, ate, fatorId }
  function lerMfaPendente() { if (mfaPendente && Date.now() > mfaPendente.ate) mfaPendente = null; return mfaPendente; }
  function cancelarMfa() { mfaPendente = null; }

  function autenticar(login, senha) {
    var digitado = String(login || '').trim().toLowerCase(), remoto = PEP.repo.adaptador().remoto;
    var achado = null;
    (PEP.db.usuarios || []).forEach(function (u) {
      if (String(u.login).toLowerCase() === digitado || String(u.email || '').toLowerCase() === digitado) achado = u;
    });
    // Os erros são contados por conta (login e e-mail da mesma pessoa somam no mesmo contador). Na auditoria
    // vai o login da conta; texto que não é de nenhuma conta não é gravado (quem digita a senha no campo
    // errado não deixa a senha na trilha).
    var alvo = achado ? String(achado.login).toLowerCase() : digitado;
    var rotulo = achado || remoto ? alvo : '(usuário não cadastrado)';
    var espera = segundosBloqueado(alvo);
    if (espera) return Promise.resolve({ ok: false, motivo: 'bloqueado', segundos: espera });
    var falhou = function () { return registrarFalha(alvo, 'Tentativa de login sem sucesso', rotulo); };
    var deuCerto = function (usuario) { limparFalhas(alvo); entrar(usuario); return { ok: true, usuario: usuario }; };
    var pedirCodigo = function (usuario, fatorId) {
      mfaPendente = { usuarioId: usuario.id, alvo: alvo, ate: Date.now() + 5 * 60000, fatorId: fatorId || null };
      return { ok: false, motivo: 'mfa' };
    };

    // Banco ligado: quem confere a senha (e diz se há segundo fator) é o Supabase Auth, no servidor
    var ad = PEP.repo.adaptador();
    if (ad.remoto) {
      return ad.autenticar(digitado, senha).then(function (r) {
        if (r.ok) return deuCerto(r.usuario);
        return r.motivo === 'mfa' ? pedirCodigo(r.usuario, r.fatorId) : falhou();
      });
    }

    if (!PEP.seguranca.suportaCripto()) return Promise.resolve({ ok: false, motivo: 'sem-cripto' });
    // Mesmo sem usuário, calcula um hash: o tempo de resposta não denuncia se a conta existe
    var guardado = achado ? achado.senhaHash : PEP.db.usuarios[0].senhaHash;
    return PEP.seguranca.conferirSenha(senha, guardado).then(function (confere) {
      if (!(achado && confere && achado.ativo)) return falhou();
      return achado.mfaAtivo ? pedirCodigo(achado) : deuCerto(achado);
    });
  }

  // Código de 6 dígitos do app, ou código de recuperação ("abcd-efgh", vale uma vez)
  function conferirCodigoLocal(u, codigo) {
    var c = String(codigo || '').trim().toLowerCase();
    if (/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(c)) {
      var h = PEP.seguranca.sha256(c), lista = u.mfaRecuperacao || [];
      if (lista.indexOf(h) === -1) return Promise.resolve(false);
      PEP.repo.atualizar('usuarios', u.id, { mfaRecuperacao: lista.filter(function (x) { return x !== h; }) });
      registrarAuditoria('Entrou com um código de recuperação (verificação em duas etapas)', u.id, u.id);
      return Promise.resolve(true);
    }
    if (!u.mfaSegredo) return Promise.resolve(false);
    return PEP.seguranca.conferirTotp(u.mfaSegredo, c, u.mfaUltimoPasso).then(function (passo) {
      if (passo) PEP.repo.atualizar('usuarios', u.id, { mfaUltimoPasso: passo });   // o mesmo código não serve de novo
      return !!passo;
    });
  }

  function confirmarMfa(codigo) {
    var p = lerMfaPendente();
    if (!p) return Promise.resolve({ ok: false, motivo: 'expirou' });
    var espera = segundosBloqueado(p.alvo);
    if (espera) return Promise.resolve({ ok: false, motivo: 'bloqueado', segundos: espera });
    var ad = PEP.repo.adaptador();
    var u = PEP.util.porId(PEP.db.usuarios, p.usuarioId);
    var conferencia = ad.remoto ? ad.verificarMfa(p.fatorId, codigo) : conferirCodigoLocal(u, codigo);
    return conferencia.then(function (ok) {
      if (!ok) return registrarFalha(p.alvo, 'Código da verificação em duas etapas incorreto');
      mfaPendente = null;
      u = PEP.util.porId(PEP.db.usuarios, p.usuarioId);   // com o banco ligado, os dados chegaram de novo
      limparFalhas(p.alvo);
      entrar(u);
      return { ok: true, usuario: u };
    });
  }

  // MFA exigido para o perfil (regras.mfaObrigatoria + regras.mfaPerfisObrigatorios)...
  function mfaExigido(u) {
    return !!(u && PEP.regra('mfaObrigatoria') && (PEP.regra('mfaPerfisObrigatorios') || []).indexOf(u.perfil) !== -1);
  }
  // ... e ainda não configurado
  function precisaConfigurarMfa(u) { return mfaExigido(u) && !u.mfaAtivo; }

  // O usuário precisa configurar o MFA, trocar a senha (provisória) ou aceitar um termo antes de usar o sistema.
  // O MFA obrigatório vem primeiro: com o banco ligado, a conta sem o segundo fator não grava nada
  // (nem a troca de senha nem o aceite do termo), porque app.usuario_atual() fica vazio até o código.
  function pendenciaDeAcesso(u) {
    if (!u) return '';
    if (precisaConfigurarMfa(u)) return 'configurar-mfa';
    if (u.senhaProvisoria) return 'trocar-senha';
    var termo = u.perfil === 'paciente' ? 'uso' : 'sigilo';
    var versao = PEP.config().termos[termo];
    var aceitou = PEP.db.aceites.some(function (a) { return a.usuarioId === u.id && a.termo === termo && a.versao === versao; });
    return aceitou ? '' : 'termo';
  }

  // ---------- Auditoria com cadeia de hash ----------
  // Cada evento guarda o hash do anterior. Se alguém alterar ou apagar um evento,
  // a conta deixa de fechar a partir dele (é assim que se detecta adulteração).
  function conteudoDoEvento(ev) { return JSON.stringify([ev.id, ev.em, ev.usuarioId, ev.acao, ev.alvo, ev.hashAnterior]); }

  function selarAuditoria(lista) {
    var anterior = '0';
    lista.forEach(function (ev) {
      ev.hashAnterior = anterior;
      ev.hash = PEP.seguranca.sha256(conteudoDoEvento(ev));
      anterior = ev.hash;
    });
  }

  function registrarAuditoria(acao, alvo, usuarioId) {
    if (!PEP.db) return;
    var lista = PEP.db.auditoria;
    var u = usuarioId ? null : (lerSessao() || {});
    var ev = {
      id: PEP.util.novoId('au'),
      em: PEP.util.agora(),
      usuarioId: usuarioId || (u && u.usuarioId) || 'visitante',
      acao: acao,
      alvo: alvo || '—',
      hashAnterior: lista.length ? lista[lista.length - 1].hash : '0'
    };
    ev.hash = PEP.seguranca.sha256(conteudoDoEvento(ev));
    PEP.repo.inserir('auditoria', ev);
    PEP.repo.salvar();
  }

  // Confere a cadeia de hashes da auditoria (a desta página, ou a lista dada: por exemplo, a de uma cópia de segurança)
  function verificarAuditoria(listaDada) {
    var lista = listaDada || PEP.db.auditoria, anterior = '0';
    for (var i = 0; i < lista.length; i++) {
      var ev = lista[i];
      if (ev.hashAnterior !== anterior || ev.hash !== PEP.seguranca.sha256(conteudoDoEvento(ev))) {
        return { ok: false, total: lista.length, quebraEm: i, evento: ev };
      }
      anterior = ev.hash;
    }
    return { ok: true, total: lista.length };
  }

  return {
    carregar: carregar, avisoDeCarga: avisoDeCarga, salvar: salvar, restaurar: restaurar,
    usuarioAtual: usuarioAtual, marcarAtividade: marcarAtividade, tempoInativo: tempoInativo, entrar: entrar, sair: sair, lerMotivoSaida: lerMotivoSaida,
    autenticar: autenticar, pendenciaDeAcesso: pendenciaDeAcesso, lerMfaPendente: lerMfaPendente, cancelarMfa: cancelarMfa, confirmarMfa: confirmarMfa,
    precisaConfigurarMfa: precisaConfigurarMfa, mfaExigido: mfaExigido, lerUltimoAcesso: lerUltimoAcesso, dispensarUltimoAcesso: dispensarUltimoAcesso,
    registrarAuditoria: registrarAuditoria, selarAuditoria: selarAuditoria, verificarAuditoria: verificarAuditoria,
    confirmarIdentidade: confirmarIdentidade, identidadeRecente: identidadeRecente
  };
})();
