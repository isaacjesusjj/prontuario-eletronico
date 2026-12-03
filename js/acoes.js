/* =========================================================
   acoes.js — o que acontece quando o usuário clica ou envia
   um formulário. Cada botão tem data-acao="nome-da-acao".
   Ordem de toda ação: confere a permissão → valida → grava
   pela camada de dados (PEP.repo) → registra na auditoria →
   salva → redesenha a tela.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;

(function () {
  var U = function () { return PEP.util; };
  var R = function () { return PEP.regras; };
  var V = function () { return PEP.validar; };
  var repo = function () { return PEP.repo; };

  function el(id) { return document.getElementById(id); }
  function val(id) { var e = el(id); return e ? String(e.value || '').trim() : ''; }
  function marcado(id) { var e = el(id); return !!(e && e.checked); }
  function usuario() { return PEP.estado.usuarioAtual(); }
  function caso(id) { return repo().porId('casos', id); }
  function evolucao(id) { return repo().porId('evolucoes', id); }
  // Ação negada: o motivo e o próximo passo. A tela não mostra o botão nesses casos; chega aqui quem ficou com
  // uma tela antiga aberta, perdeu o vínculo no meio do caminho ou chamou a ação pelo console.
  var PRIMEIRO_ACESSO = { termo: 'aceite o termo', 'trocar-senha': 'troque a senha provisória', 'configurar-mfa': 'ligue a verificação em duas etapas' };
  function fecharMenus() { Array.prototype.forEach.call(document.querySelectorAll('details.suspenso[open]'), function (d) { d.open = false; }); }
  function negar(motivo) {
    var u = usuario(), pendente = u && PEP.estado.pendenciaDeAcesso(u);
    if (!u) return PEP.ui.toast('Sem permissão: entre com a sua conta para continuar.');
    if (pendente) return PEP.ui.toast('Sem permissão por enquanto: antes, ' + PRIMEIRO_ACESSO[pendente] + '.');
    PEP.ui.toast('Sem permissão' + (motivo ? ': ' + motivo : ' para esta ação') + '. ' + PEP.ui.proximoPasso(u), 7000);
  }
  // Conteúdo clínico: a técnica fora da equipe do caso precisa antes registrar o motivo do acesso
  function negarClinico(u, c) {
    if (u && c && u.perfil === 'tecnico' && R().podeVerCaso(u, c) && !R().podeVerConteudoClinico(u, c)) {
      return PEP.ui.toast('Sem permissão por enquanto: abra o caso e registre o motivo do acesso ao conteúdo clínico.', 7000);
    }
    return negar();
  }

  // Cada ação confere por conta própria o que a tela já confere para mostrar o botão (esconder o botão
  // não é defesa). Estes ajudantes servem para isso.
  // Valor de lista fechada do JSON: aceita lista de textos ou de objetos com "id" ou "valor"
  function naLista(nome, valor) {
    return PEP.lista(nome).some(function (x) { return (typeof x === 'string' ? x : (x.id || x.valor)) === valor; });
  }
  // Data AAAA-MM-DD que existe de verdade (31/02 não passa) e hora HH:MM válida
  function dataExiste(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    var p = d.split('-').map(Number), x = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return x.getUTCFullYear() === p[0] && x.getUTCMonth() === p[1] - 1 && x.getUTCDate() === p[2];
  }
  function horaExiste(h) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(h); }

  // Data e hora local (AAAA-MM-DDTHH:MM) daqui a "ms" milissegundos
  function dataHora(ms) {
    var d = new Date(Date.now() + (ms || 0)), dd = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + dd(d.getMonth() + 1) + '-' + dd(d.getDate()) + 'T' + dd(d.getHours()) + ':' + dd(d.getMinutes());
  }

  // Grava, registra na auditoria, avisa e redesenha a tela
  function concluir(mensagem, acaoAuditoria, alvo) {
    if (acaoAuditoria) PEP.estado.registrarAuditoria(acaoAuditoria, alvo);
    repo().salvar();
    if (mensagem) PEP.ui.toast(mensagem);
    PEP.app.renderizar();
  }

  function assinar(tipo, alvoId, u, papel, conteudo) {
    repo().inserir('assinaturas', { alvoTipo: tipo, alvoId: alvoId, usuarioId: u.id, papel: papel, em: U().agora(),
      hash: conteudo ? PEP.seguranca.sha256(conteudo) : null });
  }

  var CAMPOS_ANAMNESE = ['demanda', 'objetivos', 'queixa', 'sintomas', 'historicoFamiliar', 'medicacoes', 'historicoClinico'];

  // Texto da evolução: mínimo de 10 caracteres e máximo da regra (o banco confere o mesmo)
  function erroTextoEvolucao(campoId, texto) {
    var max = PEP.regra('evolucaoMaxCaracteres');
    if (texto.length < 10) return [[campoId, 'Escreva a evolução (pelo menos 10 caracteres).']];
    if (texto.length > max) return [[campoId, 'Use no máximo ' + max + ' caracteres: registre tema, intervenção e plano, não o relato detalhado.']];
    return [];
  }
  // Resumo de transferência: cada seção de _config.listas.secoesResumoTransferencia precisa estar preenchida
  function erroSecoesResumo(campoId, texto) {
    var faltam = R().secoesFaltandoNoResumo(texto);
    return faltam.length ? [[campoId, 'Complete antes de enviar: ' + faltam.join(', ') + '.']] : [];
  }

  function cancelarSessoesFuturas(casoId) {
    PEP.db.sessoes.filter(function (s) { return s.casoId === casoId && s.presenca === 'agendada'; })
      .forEach(function (s) { repo().atualizar('sessoes', s.id, { presenca: 'cancelada' }); });
  }

  // ---------- Identificação do paciente (triagem e edição) ----------
  function lerIdentificacao(p) {
    return {
      nome: val(p + '-nome'), nomeSocial: val(p + '-social'), dataNascimento: val(p + '-nasc'),
      cpf: V().soDigitos(val(p + '-cpf')), telefone: V().soDigitos(val(p + '-tel')), email: val(p + '-email'),
      responsavelNome: val(p + '-resp'), responsavelTelefone: V().soDigitos(val(p + '-resptel')), canalLembrete: val(p + '-canal'),
      emergenciaNome: val(p + '-emnome'), emergenciaVinculo: val(p + '-emvinc'), emergenciaTelefone: V().soDigitos(val(p + '-emtel'))
    };
  }

  // ---------- Inscrição pública na fila (2 etapas) ----------
  function lerInscricao(form) {
    var f = form.elements;
    return { nome: f.nome.value.trim(), social: f.social.value.trim(), nasc: f.nascimento.value, cpf: V().soDigitos(f.cpf.value), semCpf: f.semcpf.checked,
      telefone: V().soDigitos(f.telefone.value), email: f.email.value.trim(), responsavel: f.responsavel.value.trim(), resumo: f.resumo.value.trim() };
  }
  // Etapa 1: dados da pessoa (e o responsável, se menor). Etapa 2: o motivo, o aviso lido e a autorização do responsável.
  // As mensagens dizem o que fazer, em linguagem simples (quem lê é o paciente).
  function errosInscricao(n) {
    var form = el('form-inscricao'), f = form.elements, d = lerInscricao(form), erros = [];
    var dn = V().dataNascimento(d.nasc), menor = dn.ok && U().idade(d.nasc) < 18;
    if (n === 1) {
      if (!V().nome(d.nome)) erros.push(['f-nome', 'Escreva seu nome completo, só com letras.']);
      if (d.social && !V().nome(d.social)) erros.push(['f-social', 'Use só letras no nome que prefere usar.']);
      if (!dn.ok) erros.push(['f-nasc', dn.msg]);
      if (!d.semCpf && !V().cpf(d.cpf)) erros.push(['f-cpf', d.cpf ? 'CPF inválido: confira os números.' : 'Informe o CPF ou marque "Não tenho CPF".']);
      if (!V().telefone(d.telefone)) erros.push(['f-tel', 'Telefone inválido: use DDD + número, ex.: (11) 91234-5678.']);
      if (d.email && !V().email(d.email)) erros.push(['f-email', 'E-mail inválido: confira se tem @ e o endereço completo.']);
      if (menor && !V().nome(d.responsavel)) erros.push(['f-resp', 'Quem tem menos de 18 anos precisa informar o responsável legal.']);
    }
    if (n === 2) {
      if (d.resumo.length < 3) erros.push(['f-resumo', 'Conte em poucas palavras o que te traz aqui.']);
      if (!f.ciente.checked) erros.push(['f-ciente', 'Para entrar na fila, leia o aviso de privacidade e marque esta caixa.']);
      if (menor && !f.responsavelOk.checked) erros.push(['f-respok', 'O responsável precisa marcar que autoriza a inscrição.']);
    }
    return erros;
  }

  // ---------- Triagem em etapas ----------
  // Cada etapa tem a sua conferência. "Continuar" confere a etapa antes de seguir; o "Concluir" confere tudo de novo.
  // Etapa 1: identificação (no cadastro direto, também período, "não tem CPF" e aviso de privacidade)
  function errosIdentificacaoTriagem(inscricaoId) {
    var novo = inscricaoId === 'novo', i = novo ? null : repo().porId('inscricoes', inscricaoId);
    var d = lerIdentificacao('tr'), semCpf = novo ? marcado('tr-semcpf') : !!(i && i.semCpf);
    var existente = d.cpf ? PEP.db.pacientes.filter(function (p) { return p.cpf === d.cpf; })[0] : null;
    var erros = errosIdentificacao('tr', d, { semCpfPermitido: semCpf, ignorar: novo ? {} : { inscricaoId: inscricaoId }, pacientePermitido: existente && existente.id });
    if (!novo) return erros;
    if (semCpf && d.cpf) erros.push(['tr-cpf', 'Marcou que a pessoa não tem CPF: apague o número ou desmarque a opção.']);
    if (d.cpf && PEP.db.inscricoes.some(function (x) { return x.status === 'aguardando' && x.cpf === d.cpf; })) {
      erros.push(['tr-cpf', 'Esta pessoa já está na fila de espera: abra a inscrição dela na fila para triar.']);
    }
    if (['Manhã', 'Tarde', 'Noite'].indexOf(val('tr-periodo')) === -1) erros.push(['tr-periodo', 'Escolha o período de preferência.']);
    if (!marcado('tr-aviso')) erros.push(['tr-aviso', 'Explique à pessoa o aviso de privacidade antes de cadastrar.']);
    return erros;
  }
  // Etapa 2: demanda e, se houver risco, a descrição do que foi observado
  function errosAcolhimentoTriagem() {
    var erros = [];
    if (val('tr-demanda').length < 5) erros.push(['tr-demanda', 'Descreva a demanda identificada.']);
    if (val('tr-risco') === 'risco' && val('tr-rk-desc').length < 10) erros.push(['tr-rk-desc', 'Descreva o que foi observado ou dito (pelo menos 10 caracteres).']);
    return erros;
  }
  // Etapa 3 (consentimentos) não tem conferência própria: o contrato só é exigido se a etapa 4 alocar a um grupo
  function errosEtapaTriagem(n, inscricaoId) {
    if (n === 1) return errosIdentificacaoTriagem(inscricaoId);
    if (n === 2) return errosAcolhimentoTriagem();
    return [];
  }

  // Técnica cadastra quem não está na fila (procura presencial, encaminhamento da rede): valida o formulário
  // inteiro da triagem e só então cria a inscrição, com origem "equipe". Devolve a inscrição, ou null se houver erro.
  function cadastrarForaDaFila(u) {
    var d = lerIdentificacao('tr'), semCpf = marcado('tr-semcpf');
    var existente = d.cpf ? PEP.db.pacientes.filter(function (p) { return p.cpf === d.cpf; })[0] : null;
    var erros = errosIdentificacaoTriagem('novo').concat(errosAcolhimentoTriagem());
    if (val('tr-destino') === 'externo') {
      if (val('tr-encaminhado').length < 3) erros.push(['tr-encaminhado', 'Informe o serviço para onde a pessoa foi encaminhada.']);
    } else {
      if (val('tr-grupo') && !marcado('tr-c-contrato')) erros.push(['tr-c-contrato', 'Para alocar a um grupo, registre o contrato terapêutico.']);
      if (existente && PEP.db.casos.some(function (c) { return c.pacienteId === existente.id && c.status !== 'encerrado'; })) {
        PEP.ui.toast('Este paciente já tem um caso em andamento: não é possível abrir outro.');
        return null;
      }
    }
    if (!PEP.form.aplicar(el('form-triagem'), erros)) return null;
    var demanda = val('tr-demanda');
    var i = repo().inserir('inscricoes', { nome: d.nome, nomeSocial: d.nomeSocial, dataNascimento: d.dataNascimento, cpf: semCpf ? '' : d.cpf, semCpf: semCpf,
      telefone: d.telefone, email: d.email, responsavelNome: d.responsavelNome, resumo: demanda.slice(0, 140), sinalUrgencia: R().temSinalDeUrgencia(demanda),
      periodo: val('tr-periodo'), data: U().hoje(), status: 'aguardando', avisoVersao: PEP.config().termos.privacidade,
      duplicidade: existente ? { tipo: 'paciente', id: existente.id } : null, casoId: null, encaminhadoPara: '', riscoTriagem: '', origem: 'equipe' });
    PEP.estado.registrarAuditoria('Cadastrou pessoa que não estava na fila', i.id);
    return i;
  }

  function errosIdentificacao(p, d, opcoes) {
    var e = [];
    if (!V().nome(d.nome)) e.push([p + '-nome', 'Informe o nome completo (só letras, de 2 a 80 caracteres).']);
    if (d.nomeSocial && !V().nome(d.nomeSocial)) e.push([p + '-social', 'Nome social com caracteres inválidos.']);
    var dn = V().dataNascimento(d.dataNascimento);
    if (!dn.ok) e.push([p + '-nasc', dn.msg]);
    if (d.cpf) {
      if (!V().cpf(d.cpf)) e.push([p + '-cpf', 'CPF inválido: confira os números.']);
      else {
        var dup = V().cpfJaCadastrado(d.cpf, opcoes.ignorar);
        if (dup && dup.tipo === 'paciente' && dup.id !== opcoes.pacientePermitido) e.push([p + '-cpf', 'Este CPF já está cadastrado para outro paciente.']);
      }
    } else if (!opcoes.semCpfPermitido) e.push([p + '-cpf', 'Informe o CPF.']);
    if (!V().telefone(d.telefone)) e.push([p + '-tel', 'Telefone inválido: use DDD + número, ex.: (11) 91234-5678.']);
    if (d.email && !V().email(d.email)) e.push([p + '-email', 'E-mail inválido.']);
    if (dn.ok && U().idade(d.dataNascimento) < 18 && !V().nome(d.responsavelNome)) e.push([p + '-resp', 'Menor de 18 anos: informe o responsável legal.']);
    if (d.responsavelTelefone && !V().telefone(d.responsavelTelefone)) e.push([p + '-resptel', 'Telefone do responsável inválido.']);
    // Contato de emergência: opcional, mas nome e telefone vão juntos
    if (d.emergenciaNome && !V().nome(d.emergenciaNome)) e.push([p + '-emnome', 'Nome do contato de emergência com caracteres inválidos.']);
    if (d.emergenciaNome && !d.emergenciaTelefone) e.push([p + '-emtel', 'Informe o telefone do contato de emergência.']);
    if (d.emergenciaTelefone && !V().telefone(d.emergenciaTelefone)) e.push([p + '-emtel', 'Telefone do contato de emergência inválido.']);
    if (d.emergenciaTelefone && !d.emergenciaNome) e.push([p + '-emnome', 'Informe o nome do contato de emergência.']);
    if (d.emergenciaVinculo.length > 40) e.push([p + '-emvinc', 'Use no máximo 40 caracteres.']);
    return e;
  }

  // ---------- Importação de estudantes (CSV) ----------
  // Importação de estudantes (simplificada em 02/12): aceita o que a pessoa copia da planilha da universidade.
  // - Separador: tabulação (copiar do Excel ou do Google Planilhas), ponto e vírgula ou vírgula.
  // - Colunas em qualquer ordem: o e-mail é a célula com "@", a matrícula é a de 6 a 12 letras ou números
  //   (com pelo menos um número) e o nome é a que sobra. Aspas da planilha são tiradas.
  // - Cabeçalho (linha sem "@" que fala em nome, matrícula ou e-mail) é pulado sozinho.
  function separarCelulas(l) {
    var sep = l.indexOf('\t') !== -1 ? '\t' : (l.indexOf(';') !== -1 ? ';' : ',');
    return l.split(sep).map(function (x) { return x.trim().replace(/^"(.*)"$/, '$1').trim(); }).filter(Boolean);
  }
  function lerLinhaEstudante(c) {
    var r = { nome: '', matricula: '', email: '' }, resto = [];
    c.forEach(function (x) {
      if (!r.email && x.indexOf('@') !== -1) r.email = x.toLowerCase();
      else if (!r.matricula && /^[A-Za-z0-9]{6,12}$/.test(x) && /\d/.test(x)) r.matricula = x;
      else resto.push(x);
    });
    r.nome = resto.join(' ');
    // Sem "@" em nenhuma célula, a posição decide (nome; matrícula; e-mail), para o erro apontar o campo certo
    if (!r.email && c.length >= 3) { r.nome = c[0]; r.matricula = r.matricula || c[1]; r.email = c[2].toLowerCase(); }
    return r;
  }
  function conferirLinhas(texto) {
    var linhas = String(texto || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (linhas.length && linhas[0].indexOf('@') === -1 && /matr[ií]cula|e-?mail/i.test(linhas[0])) linhas.shift();
    var vistos = { mat: {}, email: {}, login: {} };
    return linhas.slice(0, 500).map(function (l, i) {
      var c = separarCelulas(l);
      var r = lerLinhaEstudante(c);
      r.n = i + 1;
      r.login = r.email.split('@')[0];
      if (c.length < 3) r.erro = 'faltam colunas (nome, matrícula e e-mail)';
      else if (!V().nome(r.nome)) r.erro = 'nome inválido';
      else if (!V().matricula(r.matricula)) r.erro = 'matrícula inválida';
      else if (!V().email(r.email)) r.erro = 'e-mail inválido';
      else if (vistos.mat[r.matricula] || PEP.db.usuarios.some(function (u) { return u.matricula === r.matricula; })) r.erro = 'matrícula já cadastrada';
      else if (vistos.email[r.email] || PEP.db.usuarios.some(function (u) { return String(u.email).toLowerCase() === r.email; })) r.erro = 'e-mail já cadastrado';
      else if (vistos.login[r.login] || PEP.db.usuarios.some(function (u) { return u.login === r.login; })) r.erro = 'usuário já existe';
      vistos.mat[r.matricula] = vistos.email[r.email] = vistos.login[r.login] = true;
      return r;
    });
  }

  PEP.acoes = {
    // ----- Menu da conta, acessibilidade e entrada -----
    'menu-conta': function () { PEP.ui.alternarConta(); },
    avisos: function () { PEP.ui.alternarAvisos(); },
    'fonte-menor': function () { PEP.acessibilidade.mudarFonte(-1); },
    'fonte-maior': function () { PEP.acessibilidade.mudarFonte(1); },
    'alto-contraste': function () { PEP.acessibilidade.alternarContraste(); },
    'reduzir-movimento': function () { PEP.acessibilidade.alternarMovimento(); },
    'instalar-app': function () { PEP.aplicativo.instalar(); },
    vlibras: function () { PEP.acessibilidade.abrirVlibras(); },
    'modo-discreto': function () { PEP.privacidade.alternarDiscreto(); },
    'cobrir-tela': function () { PEP.privacidade.cobrir(); },
    'descobrir-tela': function () { PEP.privacidade.descobrir(); },
    'continuar-sessao': function () { PEP.app.continuarSessao(); },

    'mostrar-senha': function (b) {
      var campo = el(b.getAttribute('data-alvo'));
      if (!campo) return;
      var mostrar = campo.type === 'password';
      campo.type = mostrar ? 'text' : 'password';
      b.setAttribute('aria-pressed', mostrar ? 'true' : 'false');
      b.textContent = mostrar ? 'Ocultar' : 'Mostrar';
    },
    // Conta de demonstração: só preenche o formulário; quem entra é o botão "Entrar"
    'preencher-login': function (b) {
      if (!el('lg-usuario') || repo().adaptador().remoto) return;   // com o banco ligado não há conta de demonstração
      el('lg-usuario').value = b.getAttribute('data-login');
      el('lg-senha').value = PEP.db._meta.senhaDemonstracao;
      el('login-erro').hidden = true;
      el('lg-entrar').focus();
    },
    sair: function () {
      if (usuario()) PEP.estado.sair();   // se a sessão já expirou, só volta para a entrada
      window.location.hash = '#/entrar';
      PEP.app.renderizar();
    },
    restaurar: function () {
      if (repo().adaptador().remoto) return;   // com o banco ligado, os dados são os da clínica: nada a restaurar
      PEP.ui.confirmar({ titulo: 'Restaurar os dados de demonstração?', texto: 'As alterações feitas neste navegador serão perdidas.', botao: 'Restaurar' }, function () {
        PEP.estado.restaurar();
        PEP.ui.toast('Dados de demonstração restaurados.');
        PEP.app.renderizar();
      });
    },
    // Cópia do prontuário: só a técnica (com o motivo de acesso), o supervisor do caso ou a leitura pelo link
    // temporário. Sem essa conferência, qualquer pessoa gravava "gerou cópia" na auditoria de qualquer caso.
    imprimir: function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso')), link = repo().porId('linksAcesso', PEP.telas._linkLiberado);
      var equipe = !!u && !!c && (u.perfil === 'tecnico' || R().ehSupervisorDoCaso(u, c)) && R().podeVerConteudoClinico(u, c);
      if (!c || !(equipe || (link && link.casoId === c.id))) return negar();
      PEP.estado.registrarAuditoria('Gerou cópia do prontuário (PDF)', c.id);
      if (typeof window.print === 'function') window.print();
    },

    // ----- Primeiro acesso e conta -----
    'aceitar-termo': function (b) {
      var u = usuario();
      if (!marcado('tm-ok')) { PEP.form.aplicar(document, [['tm-ok', 'Marque a caixa para confirmar que leu o termo.']]); return; }
      var termo = b.getAttribute('data-termo');
      if (!u || termo !== (u.perfil === 'paciente' ? 'uso' : 'sigilo') || !PEP.config().termos[termo]) return negar();
      repo().inserir('aceites', { usuarioId: u.id, termo: termo, versao: PEP.config().termos[termo], em: U().agora() });
      window.location.hash = '#/painel';
      concluir('Termo aceito. Bom trabalho!', 'Aceitou o termo de ' + (termo === 'sigilo' ? 'responsabilidade e sigilo' : 'uso e privacidade') + ' (v' + PEP.config().termos[termo] + ')', u.id);
    },

    // ----- Paciente -----
    'confirmar-sessao': function (b) {
      var u = usuario(), s = repo().porId('sessoes', b.getAttribute('data-id')), c = s && caso(s.casoId);
      if (!u || !c || u.perfil !== 'paciente' || c.pacienteId !== u.pacienteId) return negar();
      // Só confirma sessão que ainda vai acontecer (não a que passou nem a que o paciente avisou que não vai)
      if (s.presenca !== 'agendada' || (s.data + 'T' + s.hora) <= U().agora()) return PEP.ui.toast('Esta sessão não pode mais ser confirmada.');
      repo().atualizar('sessoes', s.id, { confirmada: true });
      concluir('Presença confirmada. Obrigado por avisar!', 'Confirmou presença na sessão', s.casoId);
    },
    'avisar-falta': function (b) {
      var u = usuario(), s = repo().porId('sessoes', b.getAttribute('data-id'));
      if (!s || !R().podeAvisarFalta(u, s)) return negar();
      var motivo = val('mf-' + s.id);
      if (!PEP.lista('motivosFaltaPaciente').some(function (m) { return m.id === motivo; })) return PEP.ui.toast('Escolha o motivo.');
      repo().atualizar('sessoes', s.id, { presenca: 'falta-justificada', avisoPaciente: true, motivoFalta: motivo, avisadoEm: U().agora() });
      concluir('Aviso enviado. A falta avisada não conta como abandono; a clínica pode oferecer outro horário.', 'Avisou que não vai à sessão', s.casoId);
    },
    'solicitar-copia': function () {
      var u = usuario();
      if (!u || u.perfil !== 'paciente') return negar();
      var casos = PEP.db.casos.filter(function (c) { return c.pacienteId === u.pacienteId; });
      if (!casos.length) return PEP.ui.toast('Nenhum prontuário encontrado.');
      // Um pedido por vez: enquanto a cópia não for entregue, não abre outro
      if (PEP.db.solicitacoes.some(function (x) { return x.pacienteId === u.pacienteId && x.status !== 'entregue'; })) {
        return PEP.ui.toast('Você já tem um pedido em andamento. A equipe vai entregar a cópia.');
      }
      var c = casos[casos.length - 1];
      repo().inserir('solicitacoes', { pacienteId: u.pacienteId, casoId: c.id, em: U().agora(), status: 'recebida', forma: '', entregueEm: '', conferidoPor: null, entreguePor: null });
      concluir('Pedido enviado. A equipe vai conferir sua identidade e entregar a cópia.', 'Solicitou acesso ao prontuário', c.id);
    },
    'paciente-consentimento': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso')), fin = b.getAttribute('data-fin');
      var f = PEP.lista('finalidadesConsentimento').filter(function (x) { return x.id === fin; })[0];
      if (u.perfil !== 'paciente' || !c || c.pacienteId !== u.pacienteId || !f || f.obrigatoria) return negar();
      var conceder = b.getAttribute('data-valor') === 'sim';
      repo().inserir('consentimentos', { casoId: c.id, finalidade: fin, concedido: conceder, termoVersao: PEP.config().termos.consentimento, registradoPor: u.id, em: U().agora() });
      concluir(conceder ? 'Autorização registrada.' : 'Autorização revogada. Vale a partir de agora.', (conceder ? 'Concedeu' : 'Revogou') + ' consentimento: ' + fin, c.id);
    },
    'pedido-titular': function () {
      var u = usuario(), p = R().pacienteDoUsuario(u);
      if (!p) return negar();
      var desc = val('pt-desc');
      if (!naLista('tiposPedidoTitular', val('pt-tipo'))) return PEP.ui.toast('Escolha o tipo de pedido.');
      if (desc.length < 5) { PEP.form.aplicar(el('form-titular'), [['pt-desc', 'Descreva o pedido em poucas palavras.']]); return; }
      repo().inserir('pedidosTitular', { titularTipo: 'paciente', titularId: p.id, tipo: val('pt-tipo'), descricao: desc, em: U().agora(), status: 'aberto', resposta: '', respondidoPor: null, respondidoEm: null });
      concluir('Pedido enviado. A resposta vem em até ' + PEP.regra('prazoRespostaTitularDias') + ' dias.', 'Fez pedido de titular (LGPD): ' + val('pt-tipo'), p.id);
    },

    // ----- Anamnese, demanda e objetivos (versionados) -----
    'salvar-anamnese': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!R().podeEditarAnamnese(u, c)) return negar();
      var erros = [], max = PEP.regra('anamneseCampoMaxCaracteres');
      if (val('an-demanda').length < 5) erros.push(['an-demanda', 'Descreva a demanda.']);
      if (val('an-objetivos').length < 5) erros.push(['an-objetivos', 'Descreva os objetivos.']);
      CAMPOS_ANAMNESE.forEach(function (k) { if (val('an-' + k).length > max) erros.push(['an-' + k, 'Use no máximo ' + max + ' caracteres: o prontuário é conciso.']); });
      if (!PEP.form.aplicar(el('form-anamnese'), erros)) return;
      var atual = R().anamneseAtual(c);
      var nova = { casoId: c.id, versao: (atual.versao || 0) + 1, autorId: u.id, em: U().agora() };
      CAMPOS_ANAMNESE.forEach(function (k) { nova[k] = val('an-' + k); });
      repo().inserir('anamneses', nova);
      assinar('anamnese', nova.id, u, u.perfil === 'supervisor' ? 'supervisor' : 'estagiario', JSON.stringify(nova));
      concluir('Versão ' + nova.versao + ' salva. As anteriores continuam guardadas.', 'Registrou versão ' + nova.versao + ' da anamnese', c.id);
    },
    'assinar-anamnese': function (b) {
      var u = usuario(), a = repo().porId('anamneses', b.getAttribute('data-id')), c = a && caso(a.casoId);
      if (!c || !R().podeAssinarAnamnese(u, c)) return negar();
      // Uma assinatura da supervisão por versão (clicar de novo não grava outra)
      if (R().assinaturasDe('anamnese', a.id).some(function (x) { return x.papel === 'supervisor'; })) return PEP.ui.toast('Esta versão já está assinada pela supervisão.');
      assinar('anamnese', a.id, u, 'supervisor', null);
      concluir('Versão assinada pela supervisão.', 'Assinou anamnese (versão ' + a.versao + ')', c.id);
    },
    'registrar-consentimento': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!u || !c || u.perfil !== 'tecnico' || c.status === 'encerrado') return negar();
      var conceder = b.getAttribute('data-valor') === 'sim', fin = b.getAttribute('data-fin');
      var f = PEP.lista('finalidadesConsentimento').filter(function (x) { return x.id === fin; })[0];
      if (!f) return negar();
      // O contrato terapêutico é a base do atendimento: não se revoga; quem não quer continuar encerra o caso
      if (f.obrigatoria && !conceder) return PEP.ui.toast('O contrato terapêutico não é revogado: para parar o atendimento, registre o encerramento do caso.');
      repo().inserir('consentimentos', { casoId: c.id, finalidade: fin, concedido: conceder, termoVersao: PEP.config().termos.consentimento, registradoPor: u.id, em: U().agora() });
      concluir(conceder ? 'Concessão registrada.' : 'Revogação registrada.', 'Registrou consentimento ' + fin + ': ' + (conceder ? 'sim' : 'não'), c.id);
    },

    // ----- Evoluções -----
    // Modelo de evolução (_config.listas.modelosEvolucao): entra no fim do texto, sem apagar o que já foi escrito
    'inserir-modelo': function (b) {
      var alvo = el(b.getAttribute('data-alvo'));
      var m = PEP.lista('modelosEvolucao').filter(function (x) { return x.id === b.getAttribute('data-modelo'); })[0];
      if (!alvo || !m) return;
      alvo.value = alvo.value.trim() ? alvo.value.replace(/\s+$/, '') + '\n\n' + m.texto : m.texto;
      alvo.dispatchEvent(new Event('input', { bubbles: true }));   // atualiza o contador e o revisor
      alvo.focus();
    },
    'fechar-aviso-acesso': function () { PEP.estado.dispensarUltimoAcesso(); PEP.app.renderizar(); },
    // Trilha de auditoria (com o filtro da tela) em planilha do Excel, CSV ou JSON (PEP.exportar).
    // No CSV, separador ";" (Excel em português) e proteção contra fórmula: célula que começa com = + - @
    // ganha um apóstrofo (OWASP, CSV injection). Na planilha do Excel, texto nunca vira fórmula.
    'exportar-auditoria': function (b) {
      var u = usuario(), formato = b.getAttribute('data-formato') || 'csv';
      if (!R().podeVerAuditoria(u)) return negar();
      if (['xlsx', 'csv', 'json'].indexOf(formato) === -1) return;
      fecharMenus();
      var eventos = PEP.telas.auditoriaFiltrada();
      var titulo = PEP.config().instituicao.nome + ' · Vinculum · trilha de auditoria exportada em ' + U().formatarData(U().agora()) + ' por ' + u.nome;
      var tabela = { nome: 'Auditoria', colunas: ['Quando', 'Usuário (id)', 'Nome', 'Perfil', 'Ação', 'Alvo', 'Hash anterior', 'Hash'],
        linhas: eventos.map(function (a) {
          var x = PEP.util.porId(PEP.db.usuarios, a.usuarioId);
          return [a.em, a.usuarioId, PEP.ui.nomeUsuario(a.usuarioId), x ? R().nomePerfil(x.perfil) : '', a.acao, a.alvo, a.hashAnterior || '', a.hash || ''];
        }) };
      var nome = 'auditoria-vinculo-' + U().hoje() + PEP.exportar.FORMATOS[formato].extensao, tipo = PEP.exportar.FORMATOS[formato].tipo;
      if (formato === 'csv') PEP.exportar.baixar(nome, PEP.exportar.csv(titulo, [tabela]), tipo);
      if (formato === 'xlsx') PEP.exportar.baixar(nome, PEP.exportar.xlsx([tabela]), tipo);
      if (formato === 'json') PEP.exportar.baixar(nome, PEP.exportar.json({ titulo: titulo, eventos: eventos }), tipo);
      concluir('Auditoria exportada (' + eventos.length + ' eventos, ' + PEP.exportar.FORMATOS[formato].nome.toLowerCase() + ').',
        'Exportou a trilha de auditoria (' + formato.toUpperCase() + ')', '—');
    },
    // Indicadores (com o filtro da tela) em planilha do Excel, CSV, JSON ou PDF. Só números agregados, sem
    // nomes: é o que a direção, a técnica e a supervisão (dos seus grupos) já veem na tela.
    'exportar-indicadores': function (b) {
      var u = usuario(), formato = b.getAttribute('data-formato');
      if (!R().podeVerIndicadores(u)) return negar();
      if (!PEP.exportar.FORMATOS[formato]) return;
      fecharMenus();
      var filtro = PEP.telas._filtroIndicadores || {}, ind = PEP.telas.indicadoresAtuais(u, filtro);
      if (!ind) return PEP.ui.toast('Os indicadores ainda estão carregando. Tente de novo em instantes.');
      PEP.estado.registrarAuditoria('Exportou indicadores agregados (' + formato.toUpperCase() + ')', 'indicadores');
      repo().salvar();
      if (formato === 'pdf') {   // a impressão da tela: o navegador oferece "Salvar como PDF"
        if (typeof window.print === 'function') window.print();
        return;
      }
      var titulo = 'Vinculum · indicadores da clínica-escola · ' + PEP.telas.descricaoFiltro(u, filtro) + ' · gerado em ' + U().formatarData(U().agora());
      var tabelas = PEP.telas.tabelasIndicadores(ind, u);
      var nome = 'indicadores-vinculum-' + U().hoje() + PEP.exportar.FORMATOS[formato].extensao, tipo = PEP.exportar.FORMATOS[formato].tipo;
      if (formato === 'xlsx') {
        // Primeira aba: de onde vêm os números (filtro, data, aviso de que não há dados pessoais)
        var sobre = { nome: 'Sobre', colunas: ['Vinculum · indicadores da clínica-escola'], linhas: [[PEP.telas.descricaoFiltro(u, filtro)],
          ['Gerado em ' + U().formatarData(U().agora()) + ' por ' + u.nome], ['Dados agregados, sem identificação de pacientes.']] };
        PEP.exportar.baixar(nome, PEP.exportar.xlsx([sobre].concat(tabelas)), tipo);
      }
      if (formato === 'csv') PEP.exportar.baixar(nome, PEP.exportar.csv(titulo, tabelas), tipo);
      // JSON: o mesmo formato que app.indicadores() devolve no banco, com o filtro e a data
      if (formato === 'json') PEP.exportar.baixar(nome, PEP.exportar.json({ sistema: 'Vinculum', geradoEm: U().agora(), filtro: { meses: Number(filtro.meses) || null, grupo: filtro.grupo || null },
        observacao: 'Dados agregados, sem identificação de pacientes.', indicadores: ind }), tipo);
      PEP.ui.toast('Indicadores exportados: ' + PEP.exportar.FORMATOS[formato].nome.toLowerCase() + '.');
    },
    'limpar-filtro-auditoria': function () { PEP.telas._filtroAuditoria = null; PEP.app.renderizar(); },

    'nova-evolucao': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!R().podeEscreverEvolucao(u, c)) return negar();
      var resumo = b.getAttribute('data-tipo') === 'transferencia', campo = resumo ? 'nova-transf' : 'nova-texto';
      var texto = val(campo), enviar = b.getAttribute('data-modo') === 'enviar';
      var erros = erroTextoEvolucao(campo, texto);
      if (resumo && enviar && !erros.length) erros = erroSecoesResumo(campo, texto);
      if (!PEP.form.aplicar(document, erros)) return;
      if (resumo && R().resumosDaPassagem(c).length) return PEP.ui.toast('O resumo de transferência desta passagem já foi escrito.');
      // A sessão escolhida precisa ser deste caso, com presença registrada e ainda sem evolução
      var sessaoId = resumo ? null : (val('nova-sessao') || null), sessao = sessaoId && repo().porId('sessoes', sessaoId);
      if (sessaoId && (!sessao || sessao.casoId !== c.id || sessao.presenca !== 'presente' ||
          PEP.db.evolucoes.some(function (x) { return x.sessaoId === sessaoId; }))) {
        PEP.form.aplicar(document, [['nova-sessao', 'Escolha uma sessão deste caso, com presença registrada e ainda sem evolução.']]);
        return;
      }
      var e = repo().inserir('evolucoes', { casoId: c.id, sessaoId: sessaoId, autorId: u.id, data: U().hoje(),
        status: enviar ? 'enviada' : 'rascunho', texto: texto, comentarioSupervisor: '', tipo: resumo ? 'transferencia' : 'sessao' });
      if (enviar) assinar('evolucao', e.id, u, 'estagiario', texto);
      var nome = resumo ? 'resumo de transferência' : 'evolução';
      concluir(enviar ? (resumo ? 'Resumo de transferência assinado e enviado à supervisão.' : 'Evolução assinada e enviada à supervisão.') : 'Rascunho salvo.',
        enviar ? 'Assinou e enviou ' + nome : 'Salvou rascunho de ' + nome, c.id);
    },
    'salvar-evolucao': function (b) {
      var u = usuario(), e = evolucao(b.getAttribute('data-id')), c = caso(e && e.casoId);
      if (!e || e.autorId !== u.id || !R().podeEscreverEvolucao(u, c) || e.status === 'validada' || e.status === 'enviada') return PEP.ui.toast('Esta evolução não pode ser editada.');
      var texto = val('ev-' + e.id), enviar = b.getAttribute('data-modo') === 'enviar';
      var erros = erroTextoEvolucao('ev-' + e.id, texto);
      if (e.tipo === 'transferencia' && enviar && !erros.length) erros = erroSecoesResumo('ev-' + e.id, texto);
      if (!PEP.form.aplicar(document, erros)) return;
      if (enviar) {
        repo().atualizar('evolucoes', e.id, { texto: texto, status: 'enviada', comentarioSupervisor: '' });
        assinar('evolucao', e.id, u, 'estagiario', texto);
        concluir('Evolução assinada e enviada à supervisão.', 'Assinou e enviou evolução', c.id);
      } else {
        repo().atualizar('evolucoes', e.id, { texto: texto });
        concluir('Rascunho salvo.', 'Salvou rascunho de evolução', c.id);
      }
    },
    'validar-evolucao': function (b) {
      var u = usuario(), e = evolucao(b.getAttribute('data-id')), c = caso(e && e.casoId);
      if (!R().podeValidar(u, c) || e.status !== 'enviada') return negar();
      repo().atualizar('evolucoes', e.id, { status: 'validada' });
      assinar('evolucao', e.id, u, 'supervisor', e.texto);
      concluir('Evolução validada e bloqueada.', 'Validou e assinou evolução', c.id);
    },
    'devolver-evolucao': function (b) {
      var u = usuario(), e = evolucao(b.getAttribute('data-id')), c = caso(e && e.casoId);
      if (!R().podeValidar(u, c) || e.status !== 'enviada') return negar();
      var comentario = val('com-' + e.id);
      if (comentario.length < 5) { PEP.form.aplicar(document, [['com-' + e.id, 'Escreva um comentário para o estagiário.']]); return; }
      repo().atualizar('evolucoes', e.id, { status: 'devolvida', comentarioSupervisor: comentario });
      concluir('Evolução devolvida com comentário.', 'Devolveu evolução para ajuste', c.id);
    },
    'adicionar-adendo': function (b) {
      var u = usuario(), e = evolucao(b.getAttribute('data-id')), c = caso(e && e.casoId);
      if (!R().podeAdendo(u, c) || e.status !== 'validada') return negar();
      var texto = val('adtxt-' + e.id), motivo = val('admot-' + e.id), erros = [];
      // Adendo tem autor, data e motivo (da lista): é a única forma de corrigir uma evolução validada
      if (!naLista('motivosAdendo', motivo)) erros.push(['admot-' + e.id, 'Escolha o motivo do adendo.']);
      if (texto.length < 5) erros.push(['adtxt-' + e.id, 'Escreva o texto do adendo.']);
      if (!PEP.form.aplicar(document, erros)) return;
      repo().inserir('adendos', { evolucaoId: e.id, autorId: u.id, em: U().agora(), motivo: motivo, texto: texto });
      concluir('Adendo registrado. O texto original continua intacto.', 'Registrou adendo em evolução validada', c.id);
    },

    // Atalho "Registrar evolução" (painel e aba Sessões): abre a aba Evoluções do caso com a "Nova evolução"
    // aberta e a sessão escolhida. Só navega: quem grava é a "nova-evolucao", com as regras de sempre.
    'escrever-evolucao': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!c || !R().podeEscreverEvolucao(u, c)) return negar();
      PEP.telas._evolucaoDaSessao = b.getAttribute('data-sessao') || null;
      var destino = '#/caso/' + c.id + '/evolucoes';
      if (window.location.hash === destino) PEP.app.renderizar(); else window.location.hash = destino;
    },

    // ----- Sessões, faltas, lembretes e abandono -----
    'registrar-presenca': function (b) {
      var u = usuario(), s = repo().porId('sessoes', b.getAttribute('data-id')), c = caso(s && s.casoId);
      if (!R().podeRegistrarPresenca(u, c) || s.presenca !== 'agendada') return negar();
      var valor = b.getAttribute('data-valor');
      if (['presente', 'falta', 'falta-justificada'].indexOf(valor) === -1) return negar();
      // Presença ou falta só a partir do dia da sessão; a falta avisada (justificada) pode vir antes
      if (s.data > U().hoje() && valor !== 'falta-justificada') return PEP.ui.toast('Presença e falta só podem ser registradas a partir do dia da sessão.');
      // Presença registrada não muda depois: confirma antes a falta, que conta para o fluxo de abandono
      var registrar = function () {
        repo().atualizar('sessoes', s.id, { presenca: valor, presencaRegistradaPor: u.id });
        var msg = R().emRiscoDeAbandono(c) ? 'Faltas seguidas: o fluxo de abandono foi aberto.' : 'Presença registrada.';
        concluir(msg, 'Registrou presença: ' + valor, c.id);
      };
      if (valor !== 'falta') return registrar();
      PEP.ui.confirmar({ titulo: 'Registrar falta sem justificativa?', botao: 'Registrar falta',
        texto: 'Sessão de ' + U().formatarData(s.data) + '. A falta conta para o fluxo de abandono e não pode ser desfeita.' }, registrar);
    },
    'agendar-sessao': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!R().podeRegistrarPresenca(u, c)) return negar();
      var d = val('ag-data'), h = val('ag-hora'), sala = val('ag-sala');
      var erros = [];
      if (PEP.lista('salas').indexOf(sala) === -1) erros.push(['ag-sala', 'Escolha a sala.']);
      if (!dataExiste(d)) erros.push(['ag-data', 'Informe uma data válida.']);
      else if (d < U().hoje()) erros.push(['ag-data', 'Escolha uma data a partir de hoje.']);
      if (!horaExiste(h)) erros.push(['ag-hora', 'Informe uma hora válida.']);
      else if (h < '07:00' || h > '21:00') erros.push(['ag-hora', 'A clínica atende das 7h às 21h.']);
      // A mesma dupla (ou o mesmo paciente) não pode ter sessões que se sobreponham: cada uma ocupa a duração da regra
      var duracao = PEP.regra('duracaoSessaoMinutos') || 50;
      var minutos = function (hhmm) { var p = hhmm.split(':'); return Number(p[0]) * 60 + Number(p[1]); };
      var conflito = !erros.length && PEP.db.sessoes.some(function (s) {
        if (s.data !== d || s.presenca !== 'agendada') return false;
        var outro = caso(s.casoId);
        var mesmaEquipe = s.casoId === c.id || (c.subgrupoId && outro && outro.subgrupoId === c.subgrupoId);
        return mesmaEquipe && Math.abs(minutos(s.hora) - minutos(h)) < duracao;
      });
      if (conflito) erros.push(['ag-hora', 'A dupla ou trio já tem sessão nesse horário (cada sessão ocupa ' + duracao + ' minutos).']);
      // Sala: a mesma sala não recebe duas sessões que se sobreponham (o banco confere o mesmo, entre todas as duplas)
      var salaOcupada = !erros.length && PEP.db.sessoes.some(function (s) {
        return s.data === d && s.presenca === 'agendada' && s.sala === sala && Math.abs(minutos(s.hora) - minutos(h)) < duracao;
      });
      if (salaOcupada) erros.push(['ag-sala', 'A ' + sala + ' já está ocupada nesse horário. Escolha outra sala ou outro horário.']);
      if (!PEP.form.aplicar(document, erros)) return;
      repo().inserir('sessoes', { casoId: c.id, data: d, hora: h, sala: sala, presenca: 'agendada', confirmada: false });
      concluir('Sessão agendada para ' + U().formatarData(d) + ' às ' + h + ' na ' + sala + '.', 'Agendou sessão', c.id);
    },
    lembrete: function (b) {
      var u = usuario(), s = repo().porId('sessoes', b.getAttribute('data-id')), c = s && caso(s.casoId);
      if (!c || !R().podeRegistrarPresenca(u, c)) return negar();
      var p = PEP.ui.pacienteDoCaso(c), canal = b.getAttribute('data-canal');
      // Só com autorização, pelo canal que o paciente escolheu no cadastro, e de sessão que ainda vai acontecer
      if (!R().canaisDeLembrete(c).some(function (x) { return x === canal; })) return PEP.ui.toast('O paciente não autorizou lembretes por este canal.');
      if (s.presenca !== 'agendada' || s.data < U().hoje()) return PEP.ui.toast('Lembrete só de sessão agendada, de hoje em diante.');
      // Sem nome do serviço, do profissional nem conteúdo clínico
      var msg = 'Olá! Lembrete: você tem um horário agendado em ' + U().formatarData(s.data) + ' às ' + s.hora +
        '. Se não puder vir, avise com antecedência respondendo esta mensagem.';
      var url;
      if (canal === 'whatsapp') {
        var tel = PEP.ui.idade(p) < 18 && p.responsavelTelefone ? p.responsavelTelefone : p.telefone;
        url = 'https://wa.me/55' + V().soDigitos(tel) + '?text=' + encodeURIComponent(msg);
      } else {
        if (!p.email) return PEP.ui.toast('Paciente sem e-mail cadastrado.');
        url = 'mailto:' + encodeURIComponent(p.email) + '?subject=' + encodeURIComponent('Lembrete de horário') + '&body=' + encodeURIComponent(msg);
      }
      repo().inserir('lembretes', { sessaoId: s.id, canal: canal, em: U().agora(), enviadoPor: u.id });
      concluir('Lembrete aberto no ' + (canal === 'whatsapp' ? 'WhatsApp' : 'e-mail') + '. Confira e envie.', 'Gerou lembrete de sessão (' + canal + ')', c.id);
      window.open(url, '_blank', 'noopener');
    },
    'registrar-contato': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      // Tentativa de contato faz parte do fluxo de abandono: só existe com as faltas seguidas da regra
      if (!c || !R().podeRegistrarPresenca(u, c) || !R().emRiscoDeAbandono(c)) return negar();
      var resultado = val('ct-resultado'), canal = val('ct-canal'), motivo = val('ct-motivo');
      if (!naLista('canaisContato', canal) || !naLista('resultadosContato', resultado) || (motivo && !naLista('motivosAbandono', motivo))) {
        return PEP.ui.toast('Escolha o canal, o resultado e o motivo nas listas.');
      }
      repo().inserir('contatos', { casoId: c.id, em: U().hoje(), canal: canal, resultado: resultado, motivo: motivo, registradoPor: u.id });
      concluir(resultado === 'Retornará' ? 'Contato registrado. Agende a próxima sessão.' : 'Tentativa de contato registrada.', 'Registrou tentativa de contato', c.id);
    },
    'encerrar-abandono': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      // Abandono só pelo fluxo de faltas (faltas seguidas da regra) e com tentativa de contato feita NESTE fluxo:
      // contato antigo, de uma sequência de faltas anterior em que o paciente voltou, não vale
      if (!c || !R().podeEncerrar(u, c) || !R().emRiscoDeAbandono(c)) return negar();
      var contatos = R().contatosDoFluxoDeAbandono(c);
      if (!contatos.length) return PEP.ui.toast('Registre ao menos uma tentativa de contato antes de liberar a vaga.');
      var pend = R().pendenciasParaEncerrar(c);
      if (pend.bloqueiam.length) return PEP.ui.toast('Antes de encerrar: ' + pend.bloqueiam.join('; ') + '.');
      var comMotivo = contatos.filter(function (ct) { return ct.motivo; });
      var motivo = comMotivo.length ? comMotivo[comMotivo.length - 1].motivo : 'Não informado';
      repo().inserir('encerramentos', { casoId: c.id, data: U().hoje(), tipo: 'abandono', motivo: motivo, destino: '', registradoPor: u.id,
        registro: 'Encerrado por abandono após ' + R().faltasSeguidas(c) + ' faltas seguidas e ' + contatos.length + ' tentativa(s) de contato. Vaga liberada para a fila.' });
      repo().atualizar('casos', c.id, { status: 'encerrado' });
      cancelarSessoesFuturas(c.id);
      concluir('Caso encerrado e vaga liberada.', 'Encerrou caso por abandono e liberou a vaga', c.id);
    },
    'encerrar-caso': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!R().podeEncerrar(u, c)) return negar();
      var tipo = val('enc-tipo'), motivo = val('enc-motivo'), destino = val('enc-destino'), registro = val('enc-registro');
      // Abandono só pelo fluxo de faltas: é ele que exige a tentativa de contato e guarda o motivo
      if (tipo === 'abandono' || !PEP.lista('tiposEncerramento').some(function (t) { return t.valor === tipo; })) {
        return PEP.ui.toast('Abandono é registrado pelo fluxo de faltas, depois da tentativa de contato.');
      }
      var pend = R().pendenciasParaEncerrar(c);
      if (pend.bloqueiam.length) return PEP.ui.toast('Antes de encerrar: ' + pend.bloqueiam.join('; ') + '.');
      var erros = [];
      if (motivo.length < 3) erros.push(['enc-motivo', 'Informe o motivo do encerramento.']);
      if (tipo === 'encaminhamento' && destino.length < 3) erros.push(['enc-destino', 'Informe o serviço da rede que vai receber o paciente.']);
      if (registro.length < 10) erros.push(['enc-registro', 'Escreva o registro: o que foi feito e como o paciente foi orientado.']);
      if (!PEP.form.aplicar(document, erros)) return;
      repo().inserir('encerramentos', { casoId: c.id, data: U().hoje(), tipo: tipo, motivo: motivo, destino: tipo === 'encaminhamento' ? destino : '',
        registro: registro, registradoPor: u.id });
      repo().atualizar('casos', c.id, { status: 'encerrado' });
      cancelarSessoesFuturas(c.id);
      concluir('Caso encerrado.', 'Encerrou caso (' + tipo + ')', c.id);
    },

    // ----- Documentos, anexos, área restrita e supervisão -----
    // ----- Documentos psicológicos (Res. CFP 06/2019) -----
    'escolher-modalidade': function (b) {
      PEP.telas._modalidadeDoc = b.getAttribute('data-id');
      PEP.app.renderizar();
      if (el('dp-solicitante')) el('dp-solicitante').focus();
    },
    'assinar-documento': function (b) {
      var u = usuario(), d = repo().porId('documentos', b.getAttribute('data-id')), c = caso(d && d.casoId);
      if (!R().ehSupervisorDoCaso(u, c) || R().eventoDoDocumento(d, 'anulacao')) return negar();
      if (!R().assinadoPeloSupervisor('documento', d.id)) assinar('documento', d.id, u, 'supervisor', R().conteudoAssinadoDocumento(d));
      concluir('Documento assinado: agora tem validade.', 'Assinou documento psicológico', c.id);
    },
    // Entrega (protocolo), devolutiva feita, devolutiva não feita (com motivo) e anulação (com motivo)
    'registrar-evento-documento': function (b) {
      var u = usuario(), d = repo().porId('documentos', b.getAttribute('data-id')), tipo = b.getAttribute('data-tipo'), c = d && caso(d.casoId);
      if (!u || !c || ['entrega', 'devolutiva', 'sem-devolutiva', 'anulacao'].indexOf(tipo) === -1) return negar();
      if (tipo === 'entrega' && R().eventoDoDocumento(d, 'entrega')) return PEP.ui.toast('A entrega deste documento já foi registrada.');
      var pode = tipo === 'anulacao' ? R().podeAnularDocumento(u, d) : R().podeRegistrarEntrega(u, d) && (tipo === 'entrega' || R().devolutivaPendente(d));
      if (!pode) return negar();
      var ev = { documentoId: d.id, casoId: c.id, tipo: tipo, em: U().agora(), para: '', observacao: '', registradoPor: u.id }, erros = [];
      if (tipo === 'entrega') { ev.para = val('ev-para'); if (ev.para.length < 3) erros.push(['ev-para', 'Informe a quem o documento foi entregue.']); }
      if (tipo === 'sem-devolutiva') { ev.observacao = val('ev-motivo-dev'); if (ev.observacao.length < 10) erros.push(['ev-motivo-dev', 'Explique por que a devolutiva não foi feita (pelo menos 10 caracteres).']); }
      if (tipo === 'anulacao') { ev.observacao = val('ev-motivo-anul'); if (ev.observacao.length < 10) erros.push(['ev-motivo-anul', 'Explique o motivo da anulação (pelo menos 10 caracteres).']); }
      if (!PEP.form.aplicar(document, erros)) return;
      repo().inserir('eventosDocumento', ev);
      var textos = { entrega: ['Entrega registrada.', 'Registrou a entrega de documento psicológico'], devolutiva: ['Devolutiva registrada.', 'Registrou a devolutiva de documento psicológico'],
        'sem-devolutiva': ['Motivo registrado.', 'Registrou que a devolutiva não foi feita'], anulacao: ['Documento anulado: continua no prontuário, sem validade.', 'Anulou documento psicológico'] };
      concluir(textos[tipo][0], textos[tipo][1], c.id);
    },
    'imprimir-documento': function (b) {
      var u = usuario(), d = repo().porId('documentos', b.getAttribute('data-id')), c = d && caso(d.casoId);
      if (!u || !c || !R().documentoValido(d)) return negar();
      if (!R().podeVerConteudoClinico(u, c)) return negarClinico(u, c);
      PEP.estado.registrarAuditoria('Gerou cópia de documento psicológico (impressão ou PDF)', d.casoId);
      if (typeof window.print === 'function') window.print();
    },
    anexar: function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!c || c.status !== 'ativo') return negar('o caso não está ativo');
      if (!R().podeVerConteudoClinico(u, c)) return negarClinico(u, c);
      var input = el('ax-arquivo');
      var file = input && input.files && input.files[0];
      if (!file) { PEP.form.aplicar(document, [['ax-arquivo', 'Escolha um arquivo.']]); return; }
      b.disabled = true;
      PEP.arquivos.guardar(file, c.id).then(function (r) {
        b.disabled = false;
        if (r.erro) { PEP.form.aplicar(document, [['ax-arquivo', r.erro]]); return; }
        var paciente = el('ax-paciente');
        repo().inserir('anexos', { casoId: c.id, nome: V().nomeArquivoSeguro(file.name), tipo: file.type, tamanho: file.size, descricao: val('ax-desc') || '—',
          enviadoPor: u.id, em: U().hoje(), hash: r.hash, arquivoId: r.arquivoId, visivelPaciente: !!(paciente && paciente.checked) });
        concluir('Anexo guardado. Conteúdo conferido e hash registrado.', 'Anexou arquivo', c.id);
      }).catch(function () { b.disabled = false; PEP.ui.toast('Não foi possível guardar o arquivo neste navegador.'); });
    },
    // Abrir um anexo: a equipe com acesso ao conteúdo clínico, ou o paciente, se a equipe liberou.
    // Antes de abrir, o hash do arquivo é calculado de novo: se não bater com o registrado, ele não abre.
    'abrir-anexo': function (b) {
      var u = usuario(), a = repo().porId('anexos', b.getAttribute('data-id')), c = a && caso(a.casoId);
      if (!c) return negar();
      var doPaciente = u.perfil === 'paciente' && R().anexosDoPaciente(u).indexOf(a) !== -1;
      if (!doPaciente && !R().podeVerConteudoClinico(u, c)) return negarClinico(u, c);
      PEP.arquivos.obter(a.arquivoId).then(function (blob) {
        if (!blob) return PEP.ui.toast('Arquivo não encontrado neste navegador.');
        return blob.arrayBuffer().then(function (buf) {
          if (a.hash && PEP.seguranca.sha256Bytes(new Uint8Array(buf)) !== a.hash) {
            PEP.estado.registrarAuditoria('Anexo com conteúdo diferente do registrado (não aberto)', c.id);
            return PEP.ui.toast('Este arquivo não confere com o que foi anexado e não foi aberto. Avise a psicóloga técnica.');
          }
          PEP.estado.registrarAuditoria(doPaciente ? 'Paciente baixou anexo' : 'Abriu anexo', c.id);
          window.open(URL.createObjectURL(blob), '_blank', 'noopener');
        });
      });
    },
    'registrar-avaliacao': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!c || c.status !== 'ativo' || !(R().ehEstagiarioDoCaso(u, c) || R().ehSupervisorDoCaso(u, c))) return negar();
      var inst = val('av-inst');
      if (inst.length < 3) { PEP.form.aplicar(document, [['av-inst', 'Informe o instrumento.']]); return; }
      repo().inserir('avaliacoes', { casoId: c.id, instrumento: inst, aplicadoPor: u.id, em: U().hoje(), observacao: val('av-obs') || '—' });
      concluir('Registrado na área restrita.', 'Registrou aplicação de instrumento', c.id);
    },
    'registrar-orientacao': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!c || c.status !== 'ativo' || !R().podeEscreverOrientacao(u, c)) return negar();
      var texto = val('or-texto');
      if (texto.length < 5) { PEP.form.aplicar(document, [['or-texto', 'Escreva a orientação.']]); return; }
      repo().inserir('orientacoes', { casoId: c.id, supervisorId: u.id, em: U().agora(), texto: texto });
      concluir('Orientação registrada.', 'Registrou orientação de supervisão', c.id);
    },

    // ----- Motivo de acesso da técnica -----
    'justificar-acesso': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!u || u.perfil !== 'tecnico' || !R().podeVerCaso(u, c)) return negar();
      var m = document.querySelector('input[name="jt-motivo"]:checked'), detalhe = val('jt-detalhe'), erros = [];
      if (!m) erros.push(['jt-motivo-' + PEP.lista('motivosAcessoTecnico')[0].id, 'Escolha o motivo do acesso.']);
      else if (m.value === 'outro' && detalhe.length < 5) erros.push(['jt-detalhe', 'Descreva o motivo do acesso.']);
      if (!PEP.form.aplicar(el('form-justificativa'), erros)) return;
      var nome = PEP.lista('motivosAcessoTecnico').filter(function (x) { return x.id === m.value; })[0].nome;
      repo().inserir('acessosJustificados', { usuarioId: u.id, casoId: c.id, motivo: m.value, detalhe: detalhe, em: U().agora() });
      var destino = b.getAttribute('data-destino'), ad = repo().adaptador();
      var abrir = function () { PEP.app.marcarAberturaRegistrada(c.id); window.location.hash = destino; PEP.app.renderizar(); };
      // Grava o motivo primeiro; com o banco ligado, o conteúdo clínico só chega depois dele (o banco
      // filtra), então busca os dados de novo
      repo().salvar().then(function () {
        PEP.estado.registrarAuditoria('Abriu o prontuário com motivo: ' + nome, c.id);
        return ad.remoto ? ad.carregar() : null;
      }).then(abrir);
    },

    // ----- Revisor de escrita: como o paciente lê o registro -----
    'ver-como-paciente': function (b) {
      var alvo = b.getAttribute('data-alvo'), caixa = el(alvo + '-previa');
      if (!caixa) return;
      if (caixa.innerHTML) { caixa.innerHTML = ''; b.setAttribute('aria-expanded', 'false'); return; }
      caixa.innerHTML = '<div class="previa-paciente"><p class="suave pequeno">Assim este registro aparece na cópia que o paciente pode pedir a qualquer momento (Res. CFP 05/2025, art. 13):</p>' +
        '<div class="cartao"><strong>' + U().formatarData(U().hoje()) + '</strong><div class="texto">' + U().esc(val(alvo) || '(ainda vazio)') + '</div></div></div>';
      b.setAttribute('aria-expanded', 'true');
    },

    // ----- Risco e segurança -----
    'registrar-risco': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!R().podeRegistrarRisco(u, c)) return negar();
      var nivel = document.querySelector('input[name="rk-nivel"]:checked');
      var desc = val('rk-desc'), max = PEP.regra('riscoDescricaoMaxCaracteres'), erros = [];
      if (desc.length < 10) erros.push(['rk-desc', 'Descreva o que motivou a avaliação (pelo menos 10 caracteres).']);
      if (desc.length > max) erros.push(['rk-desc', 'Use no máximo ' + max + ' caracteres.']);
      if (!nivel || !naLista('niveisRisco', nivel.value)) erros.push(['rk-nivel-moderado', 'Escolha o nível do risco.']);
      if (!naLista('tiposRisco', val('rk-tipo'))) erros.push(['rk-tipo', 'Escolha o tipo de risco.']);
      if (!PEP.form.aplicar(el('form-risco'), erros)) return;
      var condutas = PEP.lista('condutasRisco').filter(function (x) { return marcado('rk-c-' + x.id); }).map(function (x) { return x.id; });
      repo().inserir('riscos', { casoId: c.id, registradoPor: u.id, em: U().agora(), tipo: val('rk-tipo'), nivel: nivel.value, descricao: desc, condutas: condutas,
        cienciaEm: null, cienciaPor: null, encerradoEm: null, encerradoPor: null, encerramentoNota: '' });
      concluir(nivel.value === 'alto' ? 'Risco alto registrado. Não deixe a pessoa sozinha e acione a supervisão agora.' : 'Avaliação registrada. A supervisão vê o aviso no painel.',
        'Registrou avaliação de risco (' + nivel.value + ')', c.id);
    },
    'dar-ciencia-risco': function (b) {
      var u = usuario(), r = repo().porId('riscos', b.getAttribute('data-id')), c = caso(r && r.casoId);
      if (!R().podeDarCiencia(u, c) || r.cienciaEm) return negar();
      repo().atualizar('riscos', r.id, { cienciaEm: U().agora(), cienciaPor: u.id });
      concluir('Ciência da supervisão registrada.', 'Deu ciência à avaliação de risco', c.id);
    },
    'registrar-notificacao': function (b) {
      var u = usuario(), r = repo().porId('riscos', b.getAttribute('data-id')), c = caso(r && r.casoId);
      if (!R().podeNotificar(u, c)) return negar();
      var orgao = val('nt-orgao-' + r.id);
      if (!PEP.lista('notificacoes').some(function (n) { return n.id === orgao; })) return PEP.ui.toast('Escolha o órgão notificado.');
      repo().inserir('notificacoes', { riscoId: r.id, casoId: c.id, orgao: orgao, em: U().agora(), registradoPor: u.id,
        protocolo: val('nt-prot-' + r.id), observacao: val('nt-obs-' + r.id) });
      concluir('Notificação registrada.', 'Registrou notificação compulsória (' + orgao + ')', c.id);
    },
    'encerrar-risco': function (b) {
      var u = usuario(), r = repo().porId('riscos', b.getAttribute('data-id')), c = caso(r && r.casoId);
      if (!R().podeEncerrarRisco(u, c) || !r.cienciaEm || r.encerradoEm) return negar();
      var nota = val('rk-nota-' + r.id);
      if (nota.length < 5) { PEP.form.aplicar(document, [['rk-nota-' + r.id, 'Escreva por que o acompanhamento deste risco pode ser encerrado.']]); return; }
      repo().atualizar('riscos', r.id, { encerradoEm: U().agora(), encerradoPor: u.id, encerramentoNota: nota });
      concluir('Acompanhamento do risco encerrado.', 'Encerrou acompanhamento de risco', c.id);
    },
    'salvar-plano': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso'));
      if (!R().podeEditarPlano(u, c)) return negar();
      var campos = PEP.lista('camposPlanoSeguranca'), max = PEP.regra('planoCampoMaxCaracteres'), erros = [];
      // O essencial de um plano: sinais de alerta, o que a pessoa pode fazer, a quem pedir ajuda e os serviços
      ['sinaisAlerta', 'estrategiasProprias', 'pessoasAjuda', 'servicos'].forEach(function (k) {
        if (val('pl-' + k).length < 3) erros.push(['pl-' + k, 'Campo essencial do plano.']);
      });
      campos.forEach(function (x) { if (val('pl-' + x.id).length > max) erros.push(['pl-' + x.id, 'Use no máximo ' + max + ' caracteres.']); });
      if (!marcado('pl-revisado')) erros.push(['pl-revisado', 'O plano é construído junto com o paciente: confirme que foi feito com ele.']);
      if (!PEP.form.aplicar(el('form-plano'), erros)) return;
      var atual = R().planoAtual(c);
      var novo = { casoId: c.id, versao: (atual ? atual.versao : 0) + 1, autorId: u.id, em: U().agora(), revisadoComPaciente: true };
      campos.forEach(function (x) { novo[x.id] = val('pl-' + x.id); });
      repo().inserir('planosSeguranca', novo);
      concluir('Plano de segurança salvo (versão ' + novo.versao + '). O paciente vê no portal.', 'Registrou plano de segurança (versão ' + novo.versao + ')', c.id);
    },
    'assinar-plano': function (b) {
      var u = usuario(), p = repo().porId('planosSeguranca', b.getAttribute('data-id')), c = caso(p && p.casoId);
      if (!R().ehSupervisorDoCaso(u, c)) return negar();
      if (!R().assinadoPeloSupervisor('plano', p.id)) assinar('plano', p.id, u, 'supervisor', null);
      concluir('Plano assinado pela supervisão.', 'Assinou plano de segurança (versão ' + p.versao + ')', c.id);
    },
    'imprimir-plano': function () {
      if (!usuario() || usuario().perfil !== 'paciente') return negar();
      PEP.estado.registrarAuditoria('Imprimiu o próprio plano de segurança', (usuario() && usuario().pacienteId) || '—');
      if (typeof window.print === 'function') window.print();
    },

    // ----- Fila, triagem, cadastro e alocação -----
    'concluir-triagem': function (b) {
      var u = usuario();
      if (!R().podeGerirFila(u)) return negar();
      var cadastroNovo = b.getAttribute('data-id') === 'novo';   // a técnica cadastra quem não está na fila
      var i = cadastroNovo ? null : repo().porId('inscricoes', b.getAttribute('data-id'));
      // Só a inscrição que ainda aguarda é triada (a segunda chamada criava paciente e caso em dobro)
      if (!cadastroNovo && (!i || i.status !== 'aguardando')) return PEP.ui.toast('Esta inscrição já foi triada ou saiu da fila.');
      if (cadastroNovo) {
        // Sem inscrição: confere TUDO antes de criar a inscrição (se faltar algo, nada fica gravado nem aparece na fila).
        // Depois, a inscrição nasce com origem "equipe" e segue exatamente a mesma triagem de quem veio pela fila.
        i = cadastrarForaDaFila(u);
        if (!i) return;
      }
      var risco = val('tr-risco') === 'risco';
      if (risco && (!naLista('tiposRisco', val('tr-rk-tipo')) || !naLista('niveisRisco', val('tr-rk-nivel')))) return PEP.ui.toast('Escolha o tipo e o nível do risco.');
      if (val('tr-grupo') && !repo().porId('grupos', val('tr-grupo'))) return PEP.ui.toast('Escolha um grupo da lista.');
      if (risco && val('tr-rk-desc').length < 10) { PEP.form.aplicar(el('form-triagem'), [['tr-rk-desc', 'Descreva o que foi observado ou dito (pelo menos 10 caracteres).']]); return; }
      if (val('tr-destino') === 'externo') {
        // Encaminhamento externo: registra para onde a pessoa foi e se havia risco (sem abrir caso)
        if (val('tr-encaminhado').length < 3) { PEP.form.aplicar(el('form-triagem'), [['tr-encaminhado', 'Informe o serviço para onde a pessoa foi encaminhada.']]); return; }
        repo().atualizar('inscricoes', i.id, { status: 'encaminhado-externo', encaminhadoPara: val('tr-encaminhado'), riscoTriagem: risco ? val('tr-rk-nivel') : '' });
        PEP.telas.descartarRascunhoTriagem(b.getAttribute('data-id'));   // triagem concluída: o rascunho some
        window.location.hash = '#/fila';
        return concluir('Encaminhamento externo registrado.', 'Triagem: encaminhamento externo' + (risco ? ' (risco sinalizado)' : ''), i.id);
      }
      var d = lerIdentificacao('tr');
      var existente = d.cpf ? PEP.db.pacientes.filter(function (p) { return p.cpf === d.cpf; })[0] : null;
      var erros = errosIdentificacaoTriagem(i.id).concat(errosAcolhimentoTriagem());
      var grupoId = val('tr-grupo') || null;
      if (grupoId && !marcado('tr-c-contrato')) erros.push(['tr-c-contrato', 'Para alocar a um grupo, registre o contrato terapêutico.']);
      if (!PEP.form.aplicar(el('form-triagem'), erros)) return;
      if (existente && PEP.db.casos.some(function (c) { return c.pacienteId === existente.id && c.status !== 'encerrado'; })) {
        return PEP.ui.toast('Este paciente já tem um caso em andamento: não é possível abrir outro.');
      }
      var paciente;
      if (existente) paciente = repo().atualizar('pacientes', existente.id, d);
      else { d.criadoEm = U().hoje(); paciente = repo().inserir('pacientes', d); }
      var novo = repo().inserir('casos', { pacienteId: paciente.id, grupoId: grupoId, subgrupoId: null, status: grupoId ? 'ativo' : 'aguardando-alocacao', inicio: U().hoje() });
      repo().inserir('anamneses', { casoId: novo.id, versao: 1, autorId: u.id, em: U().agora(), demanda: val('tr-demanda'), objetivos: 'A definir no início do atendimento.',
        queixa: '', sintomas: '', historicoFamiliar: '', medicacoes: '', historicoClinico: '' });
      PEP.lista('finalidadesConsentimento').forEach(function (f) {
        repo().inserir('consentimentos', { casoId: novo.id, finalidade: f.id, concedido: marcado('tr-c-' + f.id), termoVersao: PEP.config().termos.consentimento, registradoPor: u.id, em: U().agora() });
      });
      repo().atualizar('inscricoes', i.id, { status: 'triada', casoId: novo.id, riscoTriagem: risco ? val('tr-rk-nivel') : '' });
      if (risco) {
        // O caso já nasce com a avaliação de risco da triagem, aguardando a ciência da supervisão
        repo().inserir('riscos', { casoId: novo.id, registradoPor: u.id, em: U().agora(), tipo: val('tr-rk-tipo'), nivel: val('tr-rk-nivel'), descricao: val('tr-rk-desc'),
          condutas: [], cienciaEm: null, cienciaPor: null, encerradoEm: null, encerradoPor: null, encerramentoNota: '' });
      }
      PEP.telas.descartarRascunhoTriagem(b.getAttribute('data-id'));   // triagem concluída: o rascunho some
      window.location.hash = '#/fila';
      concluir(risco ? 'Triagem salva com risco: acione o supervisor e a rede agora.' : (existente ? 'Triagem concluída: novo caso ligado ao cadastro existente.' : 'Triagem concluída e caso criado.'),
        'Concluiu triagem' + (risco ? ' (risco sinalizado)' : '') + (existente ? ' (paciente já cadastrado)' : ''), novo.id);
    },
    // Ir para outra etapa da triagem. Para a frente, confere cada etapa do caminho e para na primeira com erro
    // (o PEP.form.aplicar mostra essa etapa e põe o foco no campo); para trás, só volta. Nada é gravado aqui:
    // todas as etapas são o mesmo formulário, e o caso só nasce no "Concluir".
    'etapa-triagem': function (b) {
      var f = el('form-triagem');
      if (!R().podeGerirFila(usuario()) || !f) return negar();
      var para = Number(b.getAttribute('data-para'));
      if (!(para >= 1 && para <= 4)) return;
      PEP.form.irParaEtapa(f, para, function (k) { return errosEtapaTriagem(k, f.getAttribute('data-inscricao')); });
    },
    // Inscrição pública: ir para outra etapa (para a frente, confere a etapa antes). Pública: é usada por visitantes.
    'etapa-inscricao': function (b) {
      var form = el('form-inscricao'), para = Number(b.getAttribute('data-para'));
      if (!form || !(para >= 1 && para <= 2)) return;
      PEP.form.irParaEtapa(form, para, errosInscricao);
    },
    'descartar-rascunho-triagem': function (b) {
      if (!R().podeGerirFila(usuario())) return negar();
      PEP.telas.descartarRascunhoTriagem(b.getAttribute('data-id'));
      PEP.app.renderizar();
      PEP.ui.toast('Rascunho descartado.');
    },
    'marcar-duplicada': function (b) {
      if (!R().podeGerirFila(usuario())) return negar();
      var i = repo().porId('inscricoes', b.getAttribute('data-id'));
      if (!i || i.status !== 'aguardando') return PEP.ui.toast('Esta inscrição já foi triada ou saiu da fila.');
      repo().atualizar('inscricoes', i.id, { status: 'duplicada' });
      PEP.telas.descartarRascunhoTriagem(i.id);
      window.location.hash = '#/fila';
      concluir('Inscrição marcada como duplicada e retirada da fila.', 'Marcou inscrição duplicada', i.id);
    },
    'salvar-paciente': function (b) {
      var u = usuario();
      if (!R().podeEditarCadastro(u)) return negar();
      var p = repo().porId('pacientes', b.getAttribute('data-id'));
      if (!p) return negar();
      var d = lerIdentificacao('pc');
      var erros = errosIdentificacao('pc', d, { semCpfPermitido: !p.cpf, ignorar: { pacienteId: p.id } });
      if (!PEP.form.aplicar(el('form-paciente'), erros)) return;
      repo().atualizar('pacientes', p.id, d);
      var c = PEP.db.casos.filter(function (x) { return x.pacienteId === p.id; }).pop();
      if (c) window.location.hash = '#/caso/' + c.id;
      concluir('Cadastro atualizado.', 'Editou cadastro do paciente', p.id);
    },
    'alocar-caso': function (b) {
      if (!R().podeGerirFila(usuario())) return negar();
      var c = caso(b.getAttribute('data-id'));
      // Só aloca caso que aguarda alocação: caso em andamento muda pela passagem, e caso encerrado não reabre
      if (!c || c.status !== 'aguardando-alocacao') return negar();
      if (!R().consentiu(c, 'contrato')) return PEP.ui.toast('Registre o contrato terapêutico nos consentimentos do caso antes de alocar.');
      var grupo = repo().porId('grupos', val('ag-' + c.id));
      if (!grupo) return PEP.ui.toast('Escolha o grupo.');
      repo().atualizar('casos', c.id, { grupoId: grupo.id, subgrupoId: null, status: 'ativo' });
      concluir('Caso alocado ao grupo. O supervisor define a dupla ou trio.', 'Alocou caso a grupo', c.id);
    },
    'alocar-estagiario': function (b) {
      if (!R().podeGerirEstudantes(usuario())) return negar();
      var id = b.getAttribute('data-id'), est = repo().porId('usuarios', id);
      if (!est || est.perfil !== 'estagiario' || !est.ativo) return negar();
      if (R().alocacaoDoEstagiario(id)) return PEP.ui.toast('Este estagiário já está alocado.');
      var g = repo().porId('grupos', val('gr-' + id));
      if (!g) return PEP.ui.toast('Escolha o grupo.');
      repo().inserir('alocacoes', { estagiarioId: id, grupoId: g.id, subgrupoId: null, inicio: U().hoje(), fim: null });
      concluir('Estagiário alocado ao ' + g.nome + '.', 'Alocou estagiário a grupo', g.id);
    },
    'encerrar-estagio': function (b) {
      if (!R().podeGerirEstudantes(usuario())) return negar();
      var id = b.getAttribute('data-id'), a = R().alocacaoDoEstagiario(id);
      if (!a) return;
      // Transição de semestre: avisa quais casos ficam sem ninguém da dupla (a supervisão faz a passagem)
      // A direção não vê nome de paciente: o aviso diz só quantos casos ficam sem dupla
      var orfaos = R().casosQueFicamSemDupla(id);
      var aviso = orfaos.length ? '\n\n' + orfaos.length + ' caso(s) ficam sem dupla ativa. Combine com a supervisão a passagem (resumo de transferência e nova dupla).' : '';
      PEP.ui.confirmar({ titulo: 'Encerrar o vínculo de estágio de ' + PEP.ui.nomeUsuario(id) + '?', botao: 'Encerrar vínculo',
        texto: 'O acesso aos casos termina agora; o histórico continua.' + aviso }, function () {
        repo().atualizar('alocacoes', a.id, { fim: U().hoje() });
        concluir('Vínculo encerrado. O acesso aos casos terminou; o histórico continua.' + (orfaos.length ? ' ' + orfaos.length + ' caso(s) aguardam a passagem para outra dupla.' : ''),
          'Encerrou vínculo de estágio', id);
      });
    },
    'definir-dupla': function (b) {
      var u = usuario(), g = repo().porId('grupos', b.getAttribute('data-grupo')), id = b.getAttribute('data-id');
      var a = R().alocacaoDoEstagiario(id);
      if (!g || g.supervisorId !== u.id || !a || a.grupoId !== g.id) return negar();
      // Só para quem está sem dupla (como na tela): trocar de dupla regravaria o vínculo e apagaria o histórico
      if (a.subgrupoId) return PEP.ui.toast('Este estagiário já está numa dupla ou trio.');
      var sub = repo().porId('subgrupos', val('dup-' + id));
      if (!sub || sub.grupoId !== g.id) return PEP.ui.toast('Crie uma dupla, trio ou quarteto primeiro.');
      if (R().vagasNaDupla(sub.id) <= 0) return PEP.ui.toast(sub.nome + ' já está completa (até ' + PEP.regra('maxEstagiariosPorDupla') + ' estagiários).');
      repo().atualizar('alocacoes', a.id, { subgrupoId: sub.id });
      concluir('Estagiário incluído na ' + sub.nome + '.', 'Definiu dupla/trio', g.id);
    },
    // Montar a dupla escolhendo na lista de todos os estudantes cadastrados (sugestão do grupo, 11/11):
    // quem está sem grupo ganha o vínculo de estágio no grupo deste supervisor, já na dupla escolhida;
    // quem está no grupo dele sem dupla só entra na dupla. Os outros (já numa dupla, ou em outro grupo) não são puxados.
    'incluir-na-dupla': function (b) {
      var u = usuario(), g = repo().porId('grupos', b.getAttribute('data-grupo')), id = b.getAttribute('data-id');
      var est = repo().porId('usuarios', id), sub = repo().porId('subgrupos', val('inc-' + id));
      if (!g || g.supervisorId !== u.id || !est) return negar();
      if (!sub || sub.grupoId !== g.id) return PEP.ui.toast('Crie uma dupla, trio ou quarteto primeiro.');
      if (!R().podeIncluirNaDupla(u, est, sub)) return PEP.ui.toast('Este estudante já está numa dupla ou em outro grupo.');
      if (R().vagasNaDupla(sub.id) <= 0) return PEP.ui.toast(sub.nome + ' já está completa (até ' + PEP.regra('maxEstagiariosPorDupla') + ' estagiários).');
      var a = R().alocacaoDoEstagiario(id);
      if (a) repo().atualizar('alocacoes', a.id, { subgrupoId: sub.id });
      else repo().inserir('alocacoes', { estagiarioId: id, grupoId: g.id, subgrupoId: sub.id, inicio: U().hoje(), fim: null });
      concluir(est.nome + ' incluído(a) na ' + sub.nome + '.', a ? 'Definiu dupla/trio' : 'Incluiu estudante no grupo e na dupla', g.id);
    },
    'nova-dupla': function (b) {
      var g = repo().porId('grupos', b.getAttribute('data-grupo'));
      if (!g || g.supervisorId !== usuario().id) return negar();
      // Nome "Dupla N" com o próximo número livre do grupo (antes, "Dupla/Trio/Quarteto N"). "Dupla" é o nome
      // de sempre da equipe de estagiários, tenha ela 2, 3 ou 4 pessoas; quem está nela aparece ao lado do nome.
      var usados = R().subgruposDoGrupo(g.id).map(function (s) { var m = /^(?:Dupla|Trio|Quarteto) (\d+)$/.exec(s.nome); return m ? Number(m[1]) : 0; });
      var n = Math.max.apply(null, [0].concat(usados)) + 1;
      repo().inserir('subgrupos', { grupoId: g.id, nome: 'Dupla ' + n });
      concluir('Nova dupla, trio ou quarteto criado.', 'Criou dupla/trio', g.id);
    },
    'atribuir-caso': function (b) {
      var c = caso(b.getAttribute('data-id'));
      if (!c || !R().ehSupervisorDoCaso(usuario(), c)) return negar();
      // Só atribui caso ativo que ainda não tem dupla: quem já tem dupla muda pela "Passagem do caso"
      if (c.status !== 'ativo' || c.subgrupoId) return PEP.ui.toast('Este caso já tem dupla: use a "Passagem do caso", no Resumo.');
      var sub = repo().porId('subgrupos', val('cs-' + c.id));
      if (!sub || sub.grupoId !== c.grupoId) return negar();
      if (!R().subgrupoTemEstagiarioAtivo(sub.id)) return PEP.ui.toast('Esta dupla ainda não tem estagiário: inclua alguém nela primeiro.');
      repo().atualizar('casos', c.id, { subgrupoId: sub.id });
      concluir('Caso atribuído à dupla.', 'Atribuiu caso a dupla/trio', c.id);
    },

    // ----- Estudantes (direção e supervisão cadastram; colocar no grupo e encerrar o estágio é da direção) -----
    'conferir-importacao': function () {
      if (!R().podeCadastrarEstudantes(usuario())) return negar();
      var campo = el('im-arquivo'), arq = campo && campo.files && campo.files[0];   // sem a tela aberta, não há arquivo
      var ler = arq ? arq.text() : Promise.resolve(val('im-texto'));
      ler.then(function (texto) {
        if (!String(texto || '').trim()) return PEP.ui.toast('Cole a lista ou escolha o arquivo.');
        PEP.telas._importacao = { texto: texto, linhas: conferirLinhas(texto) };
        PEP.app.renderizar();
        var res = el('im-resultado');
        if (res) res.focus();   // leitor de tela e celular vão direto ao resultado da conferência
      });
    },
    'importar-estudantes': function (b) {
      var u = usuario();
      if (!R().podeCadastrarEstudantes(u) || !PEP.telas._importacao) return negar();
      var validas = (PEP.telas._importacao.linhas || []).filter(function (l) { return !l.erro; });
      PEP.telas._importacao.linhas = [];   // uma importação por conferência (um segundo clique não cria as contas de novo)
      b.disabled = true;
      b.textContent = 'Criando contas…';
      var resultado = [];
      validas.reduce(function (promessa, l) {
        return promessa.then(function () {
          var senha = PEP.seguranca.senhaProvisoria();
          return PEP.seguranca.hashSenha(senha).then(function (hash) {
            repo().inserir('usuarios', { nome: l.nome, login: l.login, email: l.email, perfil: 'estagiario', cargo: 'Estágio em Psicologia', crp: null, matricula: l.matricula,
              pacienteId: null, senhaHash: hash, senhaProvisoria: true, ativo: true, criadoEm: U().hoje() });
            resultado.push({ nome: l.nome, login: l.login, senha: senha });
          });
        });
      }, Promise.resolve()).then(function () {
        PEP.telas._importacao = { resultado: resultado };
        concluir(resultado.length + ' conta(s) criada(s).', 'Importou ' + resultado.length + ' estudante(s)', '—');
      });
    },
    'fechar-importacao': function () { PEP.telas._importacao = null; PEP.app.renderizar(); },

    // ----- Contas: senha provisória, desativar/reativar e acesso do paciente ao portal -----
    'gerar-senha-provisoria': function (b) {
      var u = usuario(), alvo = repo().porId('usuarios', b.getAttribute('data-id'));
      if (!R().podeGerirConta(u, alvo) || !alvo.ativo) return negar();
      var ad = repo().adaptador(), alvoAuditoria = alvo.pacienteId || alvo.id;
      // Ação sensível: pede a confirmação de identidade (senha ou código do aplicativo)
      PEP.ui.confirmarComIdentidade({ titulo: (ad.remoto ? 'Enviar link de nova senha para ' : 'Gerar senha provisória para ') + PEP.ui.nomeUsuario(alvo.id) + '?',
        botao: ad.remoto ? 'Enviar link' : 'Gerar senha', perigo: false,
        texto: ad.remoto ? 'A pessoa recebe por e-mail um link para criar a senha nova.' : 'A senha atual deixa de valer. A provisória aparece uma vez e precisa ser trocada no primeiro acesso.' }, function () {
        if (ad.remoto) {
          // Banco ligado: a senha não passa pelo navegador de outra pessoa; o Supabase Auth manda o link de redefinição
          return ad.recuperarSenha(alvo.email).then(function () { concluir('Link para criar nova senha enviado ao e-mail da pessoa.', 'Enviou link de redefinição de senha', alvoAuditoria); });
        }
        b.disabled = true;
        var senha = PEP.seguranca.senhaProvisoria();
        PEP.seguranca.hashSenha(senha).then(function (hash) {
          repo().atualizar('usuarios', alvo.id, { senhaHash: hash, senhaProvisoria: true });
          PEP.telas._senhaGerada = { nome: PEP.ui.nomeUsuario(alvo.id), login: alvo.login, senha: senha };
          concluir('Senha provisória gerada.', 'Gerou senha provisória para a conta', alvoAuditoria);
        });
      });
    },
    'alternar-conta': function (b) {
      var u = usuario(), alvo = repo().porId('usuarios', b.getAttribute('data-id'));
      if (!R().podeGerirConta(u, alvo)) return negar();
      var ativar = !alvo.ativo;
      var aplicar = function () {
        repo().atualizar('usuarios', alvo.id, { ativo: ativar });
        concluir(ativar ? 'Conta reativada.' : 'Conta desativada: a pessoa não entra mais; o histórico continua.', (ativar ? 'Reativou' : 'Desativou') + ' a conta', alvo.pacienteId || alvo.id);
      };
      // Ação sensível: pede a confirmação de identidade (senha ou código do aplicativo)
      if (ativar) return PEP.ui.confirmarComIdentidade({ titulo: 'Reativar a conta de ' + PEP.ui.nomeUsuario(alvo.id) + '?', botao: 'Reativar conta', perigo: false,
        texto: 'A pessoa volta a entrar no sistema com a senha que já tinha.' }, aplicar);
      PEP.ui.confirmarComIdentidade({ titulo: 'Desativar a conta de ' + PEP.ui.nomeUsuario(alvo.id) + '?', botao: 'Desativar conta',
        texto: 'A pessoa não entra mais no sistema; o histórico continua.' }, aplicar);
    },
    'criar-acesso-portal': function (b) {
      var u = usuario(), p = repo().porId('pacientes', b.getAttribute('data-id'));
      if (!u || u.perfil !== 'tecnico' || !p || R().contaDoPaciente(p)) return negar();
      if (!V().email(p.email)) return PEP.ui.toast('Cadastre um e-mail válido do paciente para criar o acesso ao portal.');
      if (PEP.db.usuarios.some(function (x) { return String(x.email).toLowerCase() === p.email.toLowerCase(); })) return PEP.ui.toast('Este e-mail já é usado por outra conta.');
      if (repo().adaptador().remoto) return PEP.ui.toast('Com o banco ligado, o acesso é criado por convite de e-mail, numa função do servidor (veja banco/README.md).');
      // Usuário a partir do e-mail (sem repetir); a senha provisória aparece uma vez
      var base = p.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 50);
      if (base.length < 3) base = 'paciente' + base;
      var login = base, n = 2;
      while (PEP.db.usuarios.some(function (x) { return x.login === login; })) login = base + n++;
      var senha = PEP.seguranca.senhaProvisoria();
      b.disabled = true;
      PEP.seguranca.hashSenha(senha).then(function (hash) {
        repo().inserir('usuarios', { nome: null, login: login, email: p.email.toLowerCase(), perfil: 'paciente', cargo: 'Paciente', crp: null, matricula: null,
          pacienteId: p.id, senhaHash: hash, senhaProvisoria: true, ativo: true, criadoEm: U().hoje() });
        PEP.telas._senhaGerada = { nome: PEP.ui.nomePaciente(p, p.id), login: login, senha: senha };
        concluir('Acesso ao portal criado.', 'Criou acesso do paciente ao portal', p.id);
      });
    },
    'fechar-senha-gerada': function () { PEP.telas._senhaGerada = null; PEP.app.renderizar(); },
    // Esqueci a senha (banco ligado): a resposta é a mesma exista ou não o e-mail (não revela quem tem conta)

    // ----- Verificação em duas etapas -----
    'cancelar-mfa': function () { PEP.estado.cancelarMfa(); PEP.app.renderizar(); },
    'mfa-iniciar': function () {
      var u = usuario(), ad = repo().adaptador();
      if (!u) return;
      var mostrar = function (n) { PEP.telas._mfaNovo = n; PEP.app.renderizar(); if (el('mfa-codigo-novo')) el('mfa-codigo-novo').focus(); };
      if (ad.remoto) return ad.cadastrarMfa().then(mostrar, function () { PEP.ui.toast('Não foi possível iniciar a configuração. Tente de novo.'); });
      var segredo = PEP.seguranca.novoSegredoMfa();
      mostrar({ segredo: segredo, uri: PEP.seguranca.enderecoOtp(segredo, u.email || u.login) });
    },
    'mfa-cancelar': function () { PEP.telas._mfaNovo = null; PEP.app.renderizar(); },
    'mfa-fechar-codigos': function () { PEP.telas._mfaCodigos = null; PEP.app.renderizar(); },
    'mfa-desativar': function () {
      var u = usuario(), ad = repo().adaptador();
      if (!u || !u.mfaAtivo || PEP.estado.mfaExigido(u)) return negar();
      var codigo = val('mfa-codigo-atual');
      (ad.remoto ? ad.verificarMfa(u.mfaFatorId, codigo) : PEP.seguranca.conferirTotp(u.mfaSegredo, codigo, u.mfaUltimoPasso)).then(function (ok) {
        if (!ok) { PEP.form.aplicar(document, [['mfa-codigo-atual', 'Código incorreto.']]); return; }
        var fim = ad.remoto ? ad.desativarMfa(u.mfaFatorId).then(function () { u.mfaAtivo = false; }) :
          Promise.resolve(repo().atualizar('usuarios', u.id, { mfaAtivo: false, mfaSegredo: null, mfaRecuperacao: [], mfaDesde: null, mfaUltimoPasso: 0 }));
        fim.then(function () { concluir('Verificação em duas etapas desativada.', 'Desativou a verificação em duas etapas', u.id); });
      });
    },
    'mfa-novos-codigos': function () {
      var u = usuario();
      if (!u || !u.mfaAtivo || repo().adaptador().remoto) return negar();
      PEP.seguranca.conferirTotp(u.mfaSegredo, val('mfa-codigo-atual'), u.mfaUltimoPasso).then(function (passo) {
        if (!passo) { PEP.form.aplicar(document, [['mfa-codigo-atual', 'Código incorreto.']]); return; }
        var codigos = PEP.seguranca.codigosRecuperacao();
        repo().atualizar('usuarios', u.id, { mfaRecuperacao: codigos.map(function (c) { return PEP.seguranca.sha256(c); }), mfaUltimoPasso: passo });
        PEP.telas._mfaCodigos = codigos;
        concluir('Novos códigos gerados; os anteriores deixaram de valer.', 'Gerou novos códigos de recuperação', u.id);
      });
    },
    'desligar-mfa-conta': function (b) {
      var u = usuario(), alvo = repo().porId('usuarios', b.getAttribute('data-id'));
      if (!R().podeGerirConta(u, alvo) || !alvo.mfaAtivo) return negar();
      if (repo().adaptador().remoto) return PEP.ui.toast('Com o banco ligado, o segundo fator é removido por uma função do servidor (Supabase Auth, administração).');
      PEP.ui.confirmarComIdentidade({ titulo: 'Desligar a verificação em duas etapas de ' + PEP.ui.nomeUsuario(alvo.id) + '?', botao: 'Desligar',
        texto: 'Use só se a pessoa perdeu o celular e os códigos de recuperação.' }, function () {
        repo().atualizar('usuarios', alvo.id, { mfaAtivo: false, mfaSegredo: null, mfaRecuperacao: [], mfaDesde: null, mfaUltimoPasso: 0 });
        concluir('Verificação em duas etapas desligada: a pessoa configura de novo.', 'Desligou a verificação em duas etapas da conta (celular perdido)', alvo.pacienteId || alvo.id);
      });
    },

    // ----- Acesso do paciente ao prontuário -----
    'conferir-identidade': function (b) {
      var u = usuario();
      if (u.perfil !== 'tecnico') return negar();
      var s = repo().porId('solicitacoes', b.getAttribute('data-id'));
      if (!s || s.status !== 'recebida') return negar();
      repo().atualizar('solicitacoes', s.id, { status: 'identidade-conferida', conferidoPor: u.id });
      concluir('Identidade conferida.', 'Conferiu identidade para entrega de cópia', s.casoId);
    },
    'gerar-link': function (b) {
      var u = usuario();
      if (u.perfil !== 'tecnico') return negar();
      var s = repo().porId('solicitacoes', b.getAttribute('data-id'));
      if (!s || s.status !== 'identidade-conferida') return negar();
      var token = PEP.seguranca.tokenAleatorio(24);
      repo().inserir('linksAcesso', { solicitacaoId: s.id, casoId: s.casoId, tokenHash: PEP.seguranca.sha256(token), criadoPor: u.id, criadoEm: U().agora(),
        expiraEm: dataHora(PEP.regra('linkPacienteHoras') * 3600000), revogadoEm: null, acessos: 0, falhas: 0 });
      PEP.telas._ultimoLink = { url: window.location.origin + window.location.pathname + '#/acesso/' + token };
      concluir('Link gerado. Copie e envie ao paciente.', 'Gerou link de leitura do prontuário', s.casoId);
    },
    'copiar-link': function () {
      var campo = el('link-gerado');
      var feito = function () { PEP.ui.toast('Link copiado.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(campo.value).then(feito, function () { campo.select(); });
      else { campo.select(); feito(); }
    },
    'revogar-link': function (b) {
      if (usuario().perfil !== 'tecnico') return negar();
      var l = repo().porId('linksAcesso', b.getAttribute('data-id'));
      if (!l || l.revogadoEm) return negar();
      repo().atualizar('linksAcesso', l.id, { revogadoEm: U().agora() });
      concluir('Link revogado.', 'Revogou link de leitura', l.casoId);
    },
    'marcar-entregue': function (b) {
      var u = usuario();
      if (u.perfil !== 'tecnico') return negar();
      var s = repo().porId('solicitacoes', b.getAttribute('data-id'));
      // Entrega só depois de conferir a identidade, e com a forma de entrega da lista
      if (!s || s.status !== 'identidade-conferida') return negar();
      if (!naLista('formasEntrega', val('forma-' + s.id))) return PEP.ui.toast('Escolha a forma de entrega.');
      repo().atualizar('solicitacoes', s.id, { status: 'entregue', forma: val('forma-' + s.id), entregueEm: U().hoje(), entreguePor: u.id });
      PEP.telas._ultimoLink = null;
      concluir('Cópia entregue ao paciente.', 'Entregou cópia do prontuário', s.casoId);
    },
    'responder-titular': function (b) {
      var u = usuario();
      if (!R().podeAtenderTitular(u)) return negar();
      var p = repo().porId('pedidosTitular', b.getAttribute('data-id'));
      // A resposta dada ao titular não é sobrescrita (nada é apagado): complemento vira pedido novo
      if (!p || p.status !== 'aberto') return negar();
      var resp = val('resp-' + p.id);
      if (resp.length < 5) { PEP.form.aplicar(document, [['resp-' + p.id, 'Escreva a resposta ao titular.']]); return; }
      repo().atualizar('pedidosTitular', p.id, { status: 'respondido', resposta: resp, respondidoPor: u.id, respondidoEm: U().agora() });
      concluir('Resposta registrada.', 'Respondeu pedido de titular (LGPD)', p.id);
    },
    // ----- Pedidos de agendamento -----
    // Paciente, pelo portal: outro horário para uma sessão (data-sessao) ou um horário novo; só o período
    // preferido, de uma lista (sem texto livre: o sistema não é canal de crise)
    'pedir-agenda': function (b) {
      var u = usuario(), c = caso(b.getAttribute('data-caso')), sid = b.getAttribute('data-sessao') || null;
      if (!c || !R().podePedirAgenda(u, c)) return negar();
      var s = sid ? repo().porId('sessoes', sid) : null;
      if (sid && (!s || s.casoId !== c.id || s.presenca !== 'agendada' || s.data < U().hoje())) return negar();
      if (R().pedidoAgendaAberto(c.id, sid)) return PEP.ui.toast('Você já fez este pedido. A clínica vai responder.');
      var pref = val('pa-pref-' + (sid || c.id));
      if (pref && PEP.lista('periodos').indexOf(pref) === -1) return negar();
      repo().inserir('pedidosAgenda', { casoId: c.id, sessaoId: sid, tipo: sid ? 'remarcar' : 'agendar', canal: 'portal', preferencia: pref || '', observacao: '',
        em: U().agora(), registradoPor: u.id, status: 'aberto', resposta: '', respondidoPor: null, respondidoEm: null });
      concluir('Pedido enviado. A clínica responde em até ' + PEP.regra('prazoRespostaAgendaDias') + ' dias.', 'Pediu ' + (sid ? 'outro horário' : 'um horário') + ' pelo portal', c.id);
    },
    // Dupla do caso ou técnica: atende ou recusa (com motivo). Atender um cancelamento cancela a sessão.
    'responder-pedido-agenda': function (b) {
      var u = usuario(), p = repo().porId('pedidosAgenda', b.getAttribute('data-id')), c = p && caso(p.casoId);
      var resultado = b.getAttribute('data-resultado');
      if (!c || !R().podeResponderPedidoAgenda(u, c) || p.status !== 'aberto' || ['atendido', 'recusado'].indexOf(resultado) === -1) return negar();
      var resp = val('rpa-' + p.id);
      PEP.telas._pedidoAberto = p.id;   // se a tela for redesenhada, o "Responder" deste pedido continua aberto
      if (resultado === 'recusado' && resp.length < 5) { PEP.form.aplicar(document, [['rpa-' + p.id, 'Para recusar, escreva o motivo ao paciente.']]); return; }
      if (resp.length > 300) { PEP.form.aplicar(document, [['rpa-' + p.id, 'No máximo 300 caracteres.']]); return; }
      repo().atualizar('pedidosAgenda', p.id, { status: resultado, resposta: resp, respondidoPor: u.id, respondidoEm: U().agora() });
      var s = p.sessaoId ? repo().porId('sessoes', p.sessaoId) : null;
      if (resultado === 'atendido' && p.tipo === 'cancelar' && s && s.presenca === 'agendada') repo().atualizar('sessoes', s.id, { presenca: 'cancelada' });
      concluir(resultado === 'atendido' ? 'Pedido atendido.' : 'Pedido recusado; o paciente vê o motivo.', (resultado === 'atendido' ? 'Atendeu' : 'Recusou') + ' pedido de agendamento', c.id);
    },
    // ----- Cópia de segurança cifrada (técnica, modo do navegador) -----
    'gerar-copia': function (b) {
      var u = usuario();
      if (!u || u.perfil !== 'tecnico' || repo().adaptador().remoto) return negar();
      var senha = val('cs-senha'), min = PEP.regra('senhaMinimo'), erros = [];
      if (senha.length < min) erros.push(['cs-senha', 'Use pelo menos ' + min + ' caracteres.']);
      else if (senha !== val('cs-senha2')) erros.push(['cs-senha2', 'As duas senhas não são iguais.']);
      if (!PEP.form.aplicar(document, erros)) return;
      b.disabled = true;
      PEP.backup.gerar(senha, u.id).then(function (r) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(r.blob);
        a.download = r.nome;
        document.body.appendChild(a); a.click(); a.remove();
        concluir('Cópia gerada: ' + r.resumo.casos + ' casos e ' + r.resumo.arquivos + ' arquivo(s). Guarde o arquivo e a senha em lugares diferentes.', 'Gerou cópia de segurança cifrada', '—');
      }, function () { b.disabled = false; PEP.ui.toast('Não foi possível gerar a cópia neste navegador.'); });
    },
    'conferir-copia': function (b) {
      var u = usuario();
      if (!u || u.perfil !== 'tecnico' || repo().adaptador().remoto) return negar();
      var input = el('cs-arquivo'), file = input && input.files && input.files[0];
      if (!file) { PEP.form.aplicar(document, [['cs-arquivo', 'Escolha o arquivo da cópia.']]); return; }
      b.disabled = true;
      file.text().then(function (texto) { return PEP.backup.conferir(texto, val('cs-senha-r')); }).then(function (r) {
        b.disabled = false;
        if (!r.ok) { PEP.form.aplicar(document, [['cs-senha-r', r.motivo]]); return; }
        PEP.telas._copiaConferida = r;   // só na memória da página (some ao trocar de usuário)
        PEP.app.renderizar();
      });
    },
    'descartar-copia': function () { PEP.telas._copiaConferida = null; PEP.app.renderizar(); },
    'restaurar-copia': function () {
      var u = usuario(), c = PEP.telas._copiaConferida;
      if (!u || u.perfil !== 'tecnico' || repo().adaptador().remoto || !c || !c.ok) return negar();
      // Ação sensível: troca os dados de todos neste navegador. Pede a identidade e a confirmação.
      PEP.ui.confirmarComIdentidade({ titulo: 'Restaurar a cópia de ' + PEP.util.formatarData(c.miolo.criadoEm) + '?', botao: 'Restaurar',
        texto: 'Os dados atuais deste navegador são trocados pelos da cópia. O que foi feito depois dela se perde.' }, function () {
        PEP.backup.aplicar(c).then(function () {
          PEP.telas._copiaConferida = null;
          PEP.estado.registrarAuditoria('Restaurou cópia de segurança de ' + c.miolo.criadoEm, '—');
          PEP.ui.toast('Cópia restaurada. A trilha de auditoria registra a restauração.');
          PEP.app.renderizar();
        });
      });
    },
    // Paginação: troca a página da lista e leva o foco para o "Página X de Y" (o leitor de tela anuncia)
    pagina: function (b) {
      var chave = b.getAttribute('data-lista'), n = Number(b.getAttribute('data-pagina'));
      if (!/^[a-z-]+$/.test(chave) || !(n >= 1)) return;
      (PEP.telas._paginas || (PEP.telas._paginas = {}))[chave] = n;
      PEP.app.renderizar();
      var marca = el('pag-' + chave);
      if (marca) marca.focus();
    },
    'verificar-auditoria': function () {
      if (!R().podeVerAuditoria(usuario())) return negar();
      PEP.estado.registrarAuditoria('Verificou a integridade da auditoria', '—');
      var ad = repo().adaptador();
      if (ad.verificarAuditoria) {
        // Banco ligado: a cadeia é conferida pelo próprio banco (app.verificar_auditoria), não pela cópia da tela
        return ad.verificarAuditoria().then(function (r) { PEP.telas._verificacao = r; PEP.app.renderizar(); },
          function () { PEP.ui.toast('Não foi possível verificar no servidor. Tente de novo.'); });
      }
      PEP.telas._verificacao = PEP.estado.verificarAuditoria();
      PEP.app.renderizar();
    }
  };

  // Rascunhos abertos na tela são guardados quando a sessão está para encerrar por inatividade:
  // o texto que a pessoa estava escrevendo não se perde. Lê todos os editores antes de gravar
  // (gravar redesenha a tela) e registra um evento de auditoria por caso.
  PEP.acoes._guardarRascunhosAbertos = function () {
    var u = usuario();
    if (!u || u.perfil !== 'estagiario') return 0;
    var pendentes = [];
    var nova = el('nova-texto'), botaoNova = document.querySelector('[data-acao="nova-evolucao"]');
    if (nova && botaoNova && nova.value.trim().length >= 10) {
      pendentes.push({ casoId: botaoNova.getAttribute('data-caso'), texto: nova.value.trim(), sessaoId: val('nova-sessao') || null });
    }
    // Resumo de transferência novo: também é guardado (se a pessoa mexeu no modelo e ainda não há resumo desta passagem)
    var transf = el('nova-transf'), botaoTransf = document.querySelector('[data-acao="nova-evolucao"][data-tipo="transferencia"]');
    if (transf && botaoTransf) {
      var cTransf = caso(botaoTransf.getAttribute('data-caso'));
      if (cTransf && transf.value.trim().length >= 10 && transf.value.trim() !== R().modeloResumoTransferencia(cTransf).trim() && !R().resumosDaPassagem(cTransf).length) {
        pendentes.push({ casoId: cTransf.id, texto: transf.value.trim(), sessaoId: null, tipo: 'transferencia', campo: 'nova-transf' });
      }
    }
    if (pendentes.length && pendentes[0].casoId && !pendentes[0].tipo) pendentes[0].campo = 'nova-texto';
    document.querySelectorAll('textarea[id^="ev-"]').forEach(function (t) {
      var e = evolucao(t.id.slice(3));
      if (e && t.value.trim().length >= 10 && t.value.trim() !== e.texto) pendentes.push({ evolucao: e, texto: t.value.trim(), campo: t.id });
    });
    var casos = {}, guardados = {};
    pendentes.forEach(function (p) {
      var c = caso(p.evolucao ? p.evolucao.casoId : p.casoId);
      if (!c || !R().podeEscreverEvolucao(u, c) || erroTextoEvolucao('x', p.texto).length) return;
      if (p.evolucao) {
        if (p.evolucao.autorId !== u.id || (p.evolucao.status !== 'rascunho' && p.evolucao.status !== 'devolvida')) return;
        repo().atualizar('evolucoes', p.evolucao.id, { texto: p.texto });
      } else {
        repo().inserir('evolucoes', { casoId: c.id, sessaoId: p.sessaoId, autorId: u.id, data: U().hoje(), status: 'rascunho', texto: p.texto, comentarioSupervisor: '',
          tipo: p.tipo || 'sessao' });
      }
      guardados[p.campo] = true;
      casos[c.id] = true;
    });
    Object.keys(casos).forEach(function (id) { PEP.estado.registrarAuditoria('Rascunho guardado automaticamente (sessão encerrando por inatividade)', id); });
    if (Object.keys(casos).length) {
      // Gravar redesenha a tela: o que está digitado nos OUTROS campos (que não viraram rascunho) é reposto
      var digitado = {};
      document.querySelectorAll('#app textarea[id], #app input[type="text"][id]').forEach(function (t) { if (!guardados[t.id] && t.value) digitado[t.id] = t.value; });
      repo().salvar();
      PEP.app.renderizar();
      Object.keys(digitado).forEach(function (id) {
        var campo = el(id);
        if (!campo) return;
        var dobra = campo.closest('details');
        if (dobra) dobra.open = true;
        campo.value = digitado[id];
      });
    }
    return Object.keys(casos).length;
  };

  // ----- Formulários -----
  PEP.formularios = {
    login: function (form) {
      var botao = el('lg-entrar'), erro = el('login-erro');
      botao.disabled = true;
      botao.textContent = 'Conferindo…';
      PEP.estado.autenticar(form.elements.usuario.value, form.elements.senha.value).then(function (r) {
        botao.disabled = false;
        botao.textContent = 'Entrar';
        if (r.ok) {
          window.location.hash = '#/painel';
          PEP.app.renderizar();
          return;
        }
        if (r.motivo === 'mfa') {   // senha certa e MFA ativo: segundo passo, o código do aplicativo
          PEP.app.renderizar();
          if (el('lg-codigo')) el('lg-codigo').focus();
          return;
        }
        erro.textContent = r.motivo === 'bloqueado' ? 'Muitas tentativas sem sucesso. Aguarde ' + (r.segundos || 30) + ' segundos e tente de novo.' :
          r.motivo === 'sem-cripto' ? 'Abra o site pelo endereço https (GitHub Pages) ou por localhost: o navegador só libera a criptografia nesses endereços.' :
          'Usuário ou senha incorretos.';
        erro.hidden = false;
        form.elements.senha.value = '';
        form.elements.senha.focus();
      });
    },
    inscricao: function (form) {
      // Enter numa etapa que não é a última funciona como "Continuar" (confere a etapa e segue)
      if (PEP.form.etapaAtual(form) < 2) return PEP.form.irParaEtapa(form, PEP.form.etapaAtual(form) + 1, errosInscricao);
      var f = form.elements, d = lerInscricao(form);
      if (!PEP.form.aplicar(form, errosInscricao(1).concat(errosInscricao(2)))) return;
      // Duplicidade: fica sinalizada para a equipe, sem aparecer para quem preenche
      var dup = d.semCpf ? null : V().cpfJaCadastrado(d.cpf);
      var i = repo().inserir('inscricoes', { nome: d.nome, nomeSocial: d.social, dataNascimento: d.nasc, cpf: d.semCpf ? '' : d.cpf, semCpf: d.semCpf,
        telefone: d.telefone, email: d.email, responsavelNome: d.responsavel, resumo: d.resumo, sinalUrgencia: R().temSinalDeUrgencia(d.resumo), periodo: f.periodo.value,
        data: U().hoje(), status: 'aguardando', avisoVersao: PEP.config().termos.privacidade, duplicidade: dup, casoId: null, encaminhadoPara: '', riscoTriagem: '',
        origem: 'formulario' });
      PEP.estado.registrarAuditoria('Nova inscrição na fila de espera', i.id, 'visitante');
      window.location.hash = '#/inscricao-ok';
      PEP.app.renderizar();
    },
    'trocar-senha': function (form) {
      var u = usuario(), atual = el('ts-atual').value, nova = el('ts-nova').value, confirma = el('ts-confirma').value;
      var ad = repo().adaptador();
      if (ad.trocarSenha) {
        // Banco ligado: quem confere a senha atual e guarda a nova (com hash) é o Supabase Auth
        var av0 = PEP.seguranca.avaliarSenha(nova, { login: u.login, nome: PEP.ui.nomeUsuario(u.id), email: u.email });
        var erros0 = [];
        if (!av0.ok) erros0.push(['ts-nova', av0.erros.join(' ')]);
        if (confirma !== nova) erros0.push(['ts-confirma', 'As duas senhas não são iguais.']);
        if (!PEP.form.aplicar(form, erros0)) return;
        return ad.trocarSenha(u.email, atual, nova).then(function (r) {
          if (!r.ok) { PEP.form.aplicar(form, [['ts-atual', r.motivo === 'senha-atual' ? 'Senha atual incorreta.' : 'Não foi possível trocar a senha agora. Tente de novo.']]); return; }
          var eraProvisoria = u.senhaProvisoria;
          repo().atualizar('usuarios', u.id, { senhaProvisoria: false });
          if (eraProvisoria) window.location.hash = '#/painel';
          concluir('Senha alterada.', 'Trocou a senha', u.id);
        });
      }
      PEP.seguranca.conferirSenha(atual, u.senhaHash).then(function (confere) {
        var erros = [];
        if (!confere) erros.push(['ts-atual', 'Senha atual incorreta.']);
        var av = PEP.seguranca.avaliarSenha(nova, { login: u.login, nome: PEP.ui.nomeUsuario(u.id), email: u.email });
        if (!av.ok) erros.push(['ts-nova', av.erros.join(' ')]);
        else if (nova === atual) erros.push(['ts-nova', 'A nova senha precisa ser diferente da atual.']);
        if (confirma !== nova) erros.push(['ts-confirma', 'As duas senhas não são iguais.']);
        if (!PEP.form.aplicar(form, erros)) return;
        return PEP.seguranca.hashSenha(nova).then(function (hash) {
          var eraProvisoria = u.senhaProvisoria;
          repo().atualizar('usuarios', u.id, { senhaHash: hash, senhaProvisoria: false });
          if (eraProvisoria) window.location.hash = '#/painel';
          concluir('Senha alterada.', 'Trocou a senha', u.id);
        });
      });
    },
    // Documento psicológico: campos comuns, seções da modalidade, validade e, na declaração, nada clínico
    'emitir-documento': function (form) {
      var u = usuario(), c = caso(form.getAttribute('data-caso')), m = R().modalidadeDocumento(PEP.telas._modalidadeDoc);
      if (!m || !R().podeEmitirDocumento(u, c)) return negar();
      var v = function (id) { return el('dp-' + id) ? el('dp-' + id).value.trim() : ''; };
      var d = { casoId: c.id, tipo: m.id, titulo: v('titulo'), finalidade: v('finalidade'), destinatario: v('destinatario'), solicitante: v('solicitante'),
        conteudo: {}, validade: m.validade ? v('validade') : '', local: v('local'), emitidoEm: U().hoje(), autorId: u.id };
      var erros = [], maxSecao = PEP.regra('documentoSecaoMaxCaracteres');
      // Laudo só de caso com avaliação psicológica registrada (a tela avisa; a ação confere)
      if (m.exigeAvaliacao && !PEP.db.avaliacoes.some(function (a) { return a.casoId === c.id; })) {
        return PEP.ui.toast('Este caso não tem avaliação psicológica registrada: o laudo decorre de avaliação.');
      }
      if (d.titulo.length < 3) erros.push(['dp-titulo', 'Informe o título.']);
      if (d.solicitante.length < 3) erros.push(['dp-solicitante', 'Informe quem solicitou o documento.']);
      if (d.finalidade.length < 3) erros.push(['dp-finalidade', 'Informe a finalidade (Res. CFP 05/2025, art. 12).']);
      if (d.destinatario.length < 3) erros.push(['dp-destinatario', 'Informe o destinatário.']);
      if (m.validade && d.validade.length < 3) erros.push(['dp-validade', 'Informe o prazo de validade do conteúdo (Res. CFP 06/2019).']);
      m.secoes.forEach(function (sec) {
        var t = v('s-' + sec.id);
        if (t) d.conteudo[sec.id] = t;
        if (sec.obrigatoria && t.length < 10) erros.push(['dp-s-' + sec.id, 'Escreva esta seção (pelo menos 10 caracteres).']);
        else if (t.length > maxSecao) erros.push(['dp-s-' + sec.id, 'Use no máximo ' + maxSecao + ' caracteres nesta seção.']);
      });
      if (m.id === 'declaracao' && d.conteudo.informacao) {
        var termos = R().termosClinicosNoTexto(d.conteudo.informacao).map(function (t) { return t.trim(); });
        if (termos.length) erros.push(['dp-s-informacao', 'Declaração não traz sintoma, diagnóstico nem situação clínica (Res. CFP 06/2019, art. 9º). Revise: ' + termos.join(', ') + '.']);
      }
      if (!PEP.form.aplicar(form, erros)) return;
      var doc = repo().inserir('documentos', d), sup = R().ehSupervisorDoCaso(u, c);
      assinar('documento', doc.id, u, sup ? 'supervisor' : 'estagiario', R().conteudoAssinadoDocumento(doc));
      PEP.telas._modalidadeDoc = null;
      concluir('Documento emitido (' + m.nome + ')' + (sup ? ' e assinado.' : '. Falta a assinatura do supervisor.'), 'Emitiu documento psicológico (' + m.nome + ')', c.id);
    },
    // Comunicação a terceiros: o que foi informado, a quem, para quê e com qual fundamento
    'registrar-comunicacao': function (form) {
      var u = usuario(), c = caso(form.getAttribute('data-caso')), f = form.elements, t = R().tipoComunicacao(f.tipo.value);
      if (!t || !c || c.status !== 'ativo' || !R().podeRegistrarComunicacao(u, c, t.id)) return negar();
      var x = { casoId: c.id, tipo: t.id, data: f.data.value, destinatario: f.destinatario.value.trim(), finalidade: f.finalidade.value.trim(),
        fundamento: f.fundamento.value.trim(), conteudo: f.conteudo.value.trim(), visivelPaciente: f.visivel.checked,
        motivoOculto: f.visivel.checked ? '' : f.motivo.value.trim(), registradoPor: u.id, em: U().agora() };
      var erros = [];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.data) || x.data > U().hoje()) erros.push(['cm-data', 'Informe a data da comunicação (até hoje).']);
      if (x.destinatario.length < 3) erros.push(['cm-dest', 'Informe o destinatário.']);
      if (x.finalidade.length < 3) erros.push(['cm-fin', 'Informe a finalidade.']);
      if (t.exigeFundamento && x.fundamento.length < 5) erros.push(['cm-fund', 'Este tipo exige o fundamento (' + t.fundamentoDica + ').']);
      if (x.conteudo.length < 10) erros.push(['cm-conteudo', 'Descreva o que foi informado (só o necessário).']);
      else if (x.conteudo.length > PEP.regra('comunicacaoMaxCaracteres')) erros.push(['cm-conteudo', 'Use no máximo ' + PEP.regra('comunicacaoMaxCaracteres') + ' caracteres: só o necessário.']);
      if (!x.visivelPaciente && x.motivoOculto.length < 10) erros.push(['cm-motivo', 'Explique por que o paciente não vai ver este registro.']);
      if (!PEP.form.aplicar(form, erros)) return;
      repo().inserir('comunicacoes', x);
      concluir('Comunicação registrada.', 'Registrou comunicação a terceiros (' + t.nome + ')', c.id);
    },
    // Agenda: filtro por sala (para ver a ocupação). Fica na memória da página
    'filtrar-sala': function (form) {
      PEP.telas._salaAgenda = form.elements.sala.value;
      PEP.app.renderizar();
    },
    // Busca de paciente (menu). O termo fica só na memória da página, nunca no endereço: assim nome de
    // paciente não vai para o histórico do navegador
    // "Esqueci minha senha" com o banco ligado: o Supabase Auth manda o link. A resposta é a mesma
    // exista ou não a conta (não revela quem tem cadastro)
    'recuperar-senha': function (form) {
      var email = form.elements.email.value.trim(), ad = repo().adaptador();
      if (!ad.recuperarSenha) return;
      if (!V().email(email)) { PEP.form.aplicar(form, [['es-email', 'Digite o seu e-mail cadastrado.']]); return; }
      var avisar = function () { el('es-resposta').textContent = 'Se o e-mail estiver cadastrado, você vai receber um link para criar outra senha. Confira também a caixa de spam.'; };
      ad.recuperarSenha(email).then(avisar, avisar);
    },
    busca: function (form) {
      PEP.telas._busca = form.elements.termo.value.trim().slice(0, 60);
      if (window.location.hash !== '#/busca') { window.location.hash = '#/busca'; return; }
      PEP.app.renderizar();
      if (el('busca-paciente')) el('busca-paciente').focus();   // continua no campo para refinar a busca
    },
    // Técnica registra o pedido que chegou por telefone, e-mail ou presencialmente (com o canal)
    'registrar-pedido-agenda': function (form) {
      var u = usuario(), c = caso(form.getAttribute('data-caso')), f = form.elements;
      if (!c || !R().podeRegistrarPedidoAgenda(u, c)) return negar();
      var tipo = f.tipo.value, sid = f.sessao.value || null, canal = f.canal.value, pref = f.preferencia.value, obs = f.observacao.value.trim();
      var tipos = PEP.lista('tiposPedidoAgenda').map(function (x) { return x.valor; }), canais = PEP.lista('canaisPedidoAgenda').map(function (x) { return x.valor; });
      var s = sid ? repo().porId('sessoes', sid) : null, erros = [];
      if (tipos.indexOf(tipo) === -1) erros.push(['rpa-tipo', 'Escolha o tipo de pedido.']);
      if (tipo !== 'agendar' && !s) erros.push(['rpa-sessao', 'Escolha a sessão a remarcar ou cancelar.']);
      if (tipo === 'agendar' && sid) erros.push(['rpa-sessao', 'Novo horário não é de uma sessão: deixe "nenhuma".']);
      if (s && (s.casoId !== c.id || s.presenca !== 'agendada')) erros.push(['rpa-sessao', 'A sessão precisa ser deste caso e estar agendada.']);
      if (canais.indexOf(canal) === -1 || canal === 'portal') erros.push(['rpa-canal', 'Diga por onde o pedido chegou.']);
      if (pref && PEP.lista('periodos').indexOf(pref) === -1) erros.push(['rpa-pref', 'Período inválido.']);
      if (obs.length > 300) erros.push(['rpa-obs', 'No máximo 300 caracteres.']);
      if (!erros.length && R().pedidoAgendaAberto(c.id, sid)) erros.push(['rpa-sessao', 'Já existe um pedido em aberto para esta sessão.']);
      if (!PEP.form.aplicar(form, erros)) return;
      repo().inserir('pedidosAgenda', { casoId: c.id, sessaoId: tipo === 'agendar' ? null : sid, tipo: tipo, canal: canal, preferencia: pref || '', observacao: obs,
        em: U().agora(), registradoPor: u.id, status: 'aberto', resposta: '', respondidoPor: null, respondidoEm: null });
      concluir('Pedido registrado. A dupla do caso vê nas pendências.', 'Registrou pedido de agendamento (' + canal + ')', c.id);
    },
    // Busca nas contas (nome, usuário ou matrícula): o termo fica só na memória da tela, nunca no endereço
    'buscar-contas': function (form) {
      var u = usuario();
      if (!u || (u.perfil !== 'direcao' && u.perfil !== 'supervisor')) return negar();
      PEP.telas._buscaContas = form.elements.termo.value.trim();
      if (PEP.telas._paginas) { PEP.telas._paginas.contas = 1; PEP.telas._paginas.estudantes = 1; }
      PEP.app.renderizar();
    },
    'filtrar-auditoria': function (form) {
      var f = form.elements;
      if (!R().podeVerAuditoria(usuario())) return negar();
      PEP.telas._filtroAuditoria = { texto: f.texto.value.trim(), usuario: f.usuario.value, de: f.de.value, ate: f.ate.value };
      // A consulta fica registrada; o termo digitado não (pode ser nome de paciente)
      PEP.estado.registrarAuditoria('Filtrou a trilha de auditoria', '—');
      if (PEP.telas._paginas) PEP.telas._paginas.auditoria = 1;   // filtro novo começa na primeira página
      PEP.app.renderizar();
    },
    // Passagem do caso para outra dupla (transição de semestre). As mesmas regras valem no banco
    // (app.transferencia_regras), e é ele que muda a dupla do caso quando o banco está ligado.
    'passar-caso': function (form) {
      var u = usuario(), c = caso(form.getAttribute('data-caso'));
      if (!R().podePassarCaso(u, c)) return negar();
      if (R().checklistPassagem(c).some(function (i) { return i.bloqueia && !i.ok; })) {
        return PEP.ui.toast('Há evolução esperando a supervisão: valide ou devolva antes de passar o caso.');
      }
      var sub = repo().porId('subgrupos', form.elements.destino.value);
      if (!sub || !R().duplasDestino(u, c).some(function (s) { return s.id === sub.id; })) return negar();
      var resumo = R().resumoValidado(c), just = form.elements.justificativa ? form.elements.justificativa.value.trim() : '';
      var erros = [];
      if (!resumo && just.length < 10) erros.push(['pc-justificativa', 'Sem o resumo de transferência validado, explique o motivo (pelo menos 10 caracteres).']);
      if (!form.elements.avisado.checked) erros.push(['pc-avisado', 'A passagem só acontece com o paciente avisado da troca.']);
      if (!PEP.form.aplicar(form, erros)) return;
      var g = repo().porId('grupos', sub.grupoId);
      repo().inserir('transferencias', { casoId: c.id, deGrupoId: c.grupoId, deSubgrupoId: c.subgrupoId, paraGrupoId: sub.grupoId, paraSubgrupoId: sub.id,
        resumoId: resumo ? resumo.id : null, justificativa: resumo ? '' : just, pacienteAvisado: true, registradoPor: u.id, em: U().agora() });
      repo().atualizar('casos', c.id, { grupoId: sub.grupoId, subgrupoId: sub.id });
      concluir('Caso passado para ' + g.nome + ' · ' + sub.nome + '. A dupla anterior não acessa mais; o prontuário continua inteiro.', 'Passou o caso para outra dupla', c.id);
    },
    // Segundo passo do login: código do aplicativo ou código de recuperação
    mfa: function (form) {
      var botao = el('lg-confirmar'), erro = el('mfa-erro');
      botao.disabled = true;
      PEP.estado.confirmarMfa(form.elements.codigo.value).then(function (r) {
        botao.disabled = false;
        if (r.ok) { window.location.hash = '#/painel'; PEP.app.renderizar(); return; }
        if (r.motivo === 'expirou') { PEP.ui.toast('O tempo para digitar o código acabou. Entre de novo.'); PEP.app.renderizar(); return; }
        erro.textContent = r.motivo === 'bloqueado' ? 'Muitas tentativas sem sucesso. Aguarde ' + r.segundos + ' segundos e tente de novo.' : 'Código incorreto. Confira o aplicativo e tente de novo.';
        erro.hidden = false;
        form.elements.codigo.value = '';
        form.elements.codigo.focus();
      });
    },
    // Ativação do MFA: confere o primeiro código do aplicativo antes de ligar
    'mfa-ativar': function (form) {
      var u = usuario(), n = PEP.telas._mfaNovo, codigo = form.elements.codigo.value, ad = repo().adaptador();
      if (!u || !n) return;
      (ad.remoto ? ad.confirmarCadastroMfa(n.fatorId, codigo) : PEP.seguranca.conferirTotp(n.segredo, codigo)).then(function (ok) {
        if (!ok) { PEP.form.aplicar(form, [['mfa-codigo-novo', 'Código não confere. Confira a chave digitada e se o relógio do celular está certo.']]); return; }
        var campos = { mfaAtivo: true, mfaDesde: U().agora() };
        if (ad.remoto) { u.mfaAtivo = true; u.mfaDesde = campos.mfaDesde; u.mfaFatorId = n.fatorId; }
        else {
          var codigos = PEP.seguranca.codigosRecuperacao();
          campos.mfaSegredo = n.segredo;
          campos.mfaUltimoPasso = ok;   // o código usado na ativação não serve para entrar
          campos.mfaRecuperacao = codigos.map(function (c) { return PEP.seguranca.sha256(c); });
          PEP.telas._mfaCodigos = codigos;
          repo().atualizar('usuarios', u.id, campos);
        }
        PEP.telas._mfaNovo = null;
        window.location.hash = '#/conta';
        concluir('Verificação em duas etapas ativada.', 'Ativou a verificação em duas etapas', u.id);
      });
    },
    'abrir-link': function (form) {
      var token = form.elements.token.value, hash = PEP.seguranca.sha256(token);
      var link = PEP.db.linksAcesso.filter(function (l) { return l.tokenHash === hash; })[0];
      if (!link || link.revogadoEm || link.expiraEm < U().agora()) return PEP.app.renderizar();
      var c = caso(link.casoId), p = PEP.ui.pacienteDoCaso(c);
      var dono = PEP.db.usuarios.filter(function (x) { return x.pacienteId === p.id; })[0];
      if (form.elements.nascimento.value !== p.dataNascimento) {
        var falhas = (link.falhas || 0) + 1, limite = PEP.regra('tentativasLink') || 5;
        repo().atualizar('linksAcesso', link.id, falhas >= limite ? { falhas: falhas, revogadoEm: U().agora() } : { falhas: falhas });
        PEP.estado.registrarAuditoria(falhas >= limite ? 'Link de leitura bloqueado por tentativas' : 'Tentativa de abrir link de leitura sem sucesso', c.id, 'visitante');
        PEP.form.aplicar(form, [['lk-nasc', falhas >= limite ? 'Link bloqueado. Peça um novo à clínica.' : 'Data não confere. Tentativas restantes: ' + (limite - falhas) + '.']]);
        if (falhas >= limite) PEP.app.renderizar();
        return;
      }
      PEP.telas._linkLiberado = link.id;
      repo().atualizar('linksAcesso', link.id, { acessos: (link.acessos || 0) + 1, ultimoAcessoEm: U().agora() });
      PEP.estado.registrarAuditoria('Paciente leu o prontuário por link', c.id, dono ? dono.id : 'visitante');
      PEP.app.renderizar();
    }
  };

  // Um único "ouvinte" para todos os botões (delegação de eventos)
  // ---------- Guarda comum a todas as ações ----------
  // 1) Sem login, só funcionam as ações públicas (entrada, fila, acessibilidade, leitura pelo link).
  // 2) No primeiro acesso (verificação em duas etapas obrigatória, senha provisória ou termo ainda não
  //    aceito), só funcionam as ações dessa etapa: antes a regra valia só para a navegação.
  var PUBLICAS = { 'etapa-inscricao': 1, 'menu-conta': 1, 'fonte-menor': 1, 'fonte-maior': 1, 'alto-contraste': 1, 'reduzir-movimento': 1, 'instalar-app': 1, vlibras: 1, 'mostrar-senha': 1, 'preencher-login': 1,
    restaurar: 1, imprimir: 1, sair: 1, 'cancelar-mfa': 1, 'descobrir-tela': 1, login: 1, inscricao: 1, 'recuperar-senha': 1, mfa: 1, 'abrir-link': 1 };
  var DO_PRIMEIRO_ACESSO = { sair: 1, 'aceitar-termo': 1, 'trocar-senha': 1, 'mfa-iniciar': 1, 'mfa-cancelar': 1, 'mfa-ativar': 1, 'mfa-fechar-codigos': 1,
    'modo-discreto': 1, 'cobrir-tela': 1, 'continuar-sessao': 1 };
  function comGuarda(mapa) {
    Object.keys(mapa).forEach(function (nome) {
      var original = mapa[nome];
      if (nome.charAt(0) === '_' || PUBLICAS[nome] || typeof original !== 'function') return;
      mapa[nome] = function () {
        var u = usuario();
        if (!u) return negar();
        if (!DO_PRIMEIRO_ACESSO[nome] && PEP.estado.pendenciaDeAcesso(u)) return negar();
        return original.apply(this, arguments);
      };
    });
  }
  comGuarda(PEP.acoes);
  comGuarda(PEP.formularios);

  document.addEventListener('click', function (ev) {
    var alvo = ev.target.closest ? ev.target.closest('[data-acao]') : null;
    if (!alvo) return;
    var nome = alvo.getAttribute('data-acao');
    if (PEP.acoes[nome]) { ev.preventDefault(); PEP.acoes[nome](alvo); }
  });
  document.addEventListener('submit', function (ev) {
    var nome = ev.target.getAttribute('data-form');
    if (nome && PEP.formularios[nome]) { ev.preventDefault(); PEP.formularios[nome](ev.target); }
  });

  // Campos que reagem enquanto a pessoa digita
  var revisarDepois = null;
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    // Contador de caracteres dos textos com limite (evolução)
    var idContador = t.getAttribute && t.getAttribute('data-contador');
    if (idContador && el(idContador)) el(idContador).textContent = t.value.length + ' de ' + t.getAttribute('maxlength') + ' caracteres';
    // Revisor de escrita: roda quando a pessoa para de digitar (meio segundo), sem atrapalhar a escrita
    var idRevisor = t.getAttribute && t.getAttribute('data-revisor');
    if (idRevisor) {
      clearTimeout(revisarDepois);
      revisarDepois = setTimeout(function () {
        if (el(idRevisor)) el(idRevisor).innerHTML = t.value.trim() ? PEP.revisor.html(PEP.revisor.analisar(t.value)) : '';
      }, 500);
    }
    if (t.id === 'f-resumo' && el('f-urgencia')) el('f-urgencia').hidden = !R().temSinalDeUrgencia(t.value);
    if (t.id === 'f-nasc') {
      // Menor de 18 anos: aparecem o nome do responsável (etapa 1) e a autorização dele (etapa 2)
      var menor = !!(t.value && U().idade(t.value) < 18);
      ['linha-resp', 'linha-resp-ok'].forEach(function (id) { if (el(id)) el(id).hidden = !menor; });
    }
    if (t.id === 'f-semcpf' || t.id === 'f-cpf') { var cpf = el('f-cpf'); if (cpf) cpf.disabled = el('f-semcpf').checked; }
    if (t.id === 'ts-nova') {
      var u = usuario();
      var av = PEP.seguranca.avaliarSenha(t.value, u ? { login: u.login, nome: PEP.ui.nomeUsuario(u.id), email: u.email } : {});
      var barra = el('ts-barra');
      barra.style.width = (t.value ? (av.forca + 1) * 20 : 0) + '%';
      barra.className = 'forca-' + av.forca;
      el('ts-forca').textContent = t.value ? 'Força: ' + av.rotulo + (av.ok ? ' · atende às regras' : ' · ' + av.erros[0]) : 'Força: aparece enquanto você digita';
    }
  });
  document.addEventListener('change', function (ev) {
    // Importar estudantes: escolheu o arquivo, a conferência roda sozinha (um passo a menos)
    if (ev.target.id === 'im-arquivo' && ev.target.files && ev.target.files[0]) PEP.acoes['conferir-importacao']();
    if (ev.target.id === 'f-semcpf') { var cpf = el('f-cpf'); cpf.disabled = ev.target.checked; if (ev.target.checked) cpf.value = ''; }
    // Indicadores: trocar o período ou o grupo redesenha a tela (com o banco ligado, busca os números de novo)
    if ((ev.target.id === 'ind-periodo' || ev.target.id === 'ind-grupo') && el('ind-periodo')) {
      PEP.telas._filtroIndicadores = { meses: el('ind-periodo').value, grupo: el('ind-grupo') ? el('ind-grupo').value : '' };
      PEP.app.renderizar();
      if (el(ev.target.id)) el(ev.target.id).focus();   // o foco continua no filtro que a pessoa mexeu
    }
    // Triagem: os campos de risco e de encaminhamento aparecem só quando se aplicam
    if (ev.target.id === 'tr-risco' && el('tr-risco-detalhes')) el('tr-risco-detalhes').hidden = ev.target.value !== 'risco';
    if (ev.target.id === 'tr-destino' && el('tr-encaminhado-linha')) {
      el('tr-encaminhado-linha').hidden = ev.target.value !== 'externo';
      if (el('tr-grupo-linha')) el('tr-grupo-linha').hidden = ev.target.value === 'externo';   // encaminhada para fora: não vai a grupo
    }
  });
})();
