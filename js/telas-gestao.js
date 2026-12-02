/* =========================================================
   telas-gestao.js — validação do supervisor, fila de espera,
   triagem, edição de cadastro, alocação e estudantes.
   ========================================================= */
var PEP = window.PEP || {};
window.PEP = PEP;
PEP.telas = PEP.telas || {};

(function () {
  var esc = function (t) { return PEP.util.esc(t); };
  var data = function (t) { return PEP.util.formatarData(t); };
  var V = function () { return PEP.validar; };

  function diasDesde(dataIso) { return Math.max(0, PEP.util.diasEntre(dataIso, PEP.util.hoje())); }

  // ---------- Supervisor: fila de validação ----------
  PEP.telas.supervisao = function (u) {
    if (u.perfil !== 'supervisor') return PEP.ui.semPermissao();
    var ids = PEP.regras.casosVisiveis(u).map(function (c) { return c.id; });
    var fila = PEP.db.evolucoes.filter(function (e) { return ids.indexOf(e.casoId) !== -1 && e.status === 'enviada'; });
    var html = '<h1>Validação de evoluções</h1><p class="suave">Ao validar, você assina junto com o estagiário e o registro fica bloqueado. Para corrigir depois, só por adendo.</p>';
    if (!fila.length) return html + '<p class="vazio">Nenhuma evolução aguardando validação.</p>';
    return html + fila.map(function (e) {
      var c = PEP.util.porId(PEP.db.casos, e.casoId);
      return '<div class="cartao evolucao"><div class="linha entre"><strong>' + esc(PEP.ui.nomePacienteDoCaso(c)) + ' · ' + data(e.data) + '</strong>' + PEP.ui.etiquetaEvolucao(e.status) + '</div>' +
        '<p class="suave pequeno">por ' + esc(PEP.ui.nomeUsuario(e.autorId)) + '</p><div class="texto">' + esc(e.texto) + '</div>' +
        PEP.revisor.html(PEP.revisor.analisar(e.texto), true) +
        '<a class="botao pequeno" href="#/caso/' + c.id + '/evolucoes">Abrir para validar ou devolver</a></div>';
    }).join('');
  };

  function descreverDuplicidade(dup) {
    if (!dup) return '';
    if (dup.tipo === 'paciente') {
      var p = PEP.util.porId(PEP.db.pacientes, dup.id);
      var casos = PEP.db.casos.filter(function (c) { return c.pacienteId === dup.id; });
      var ult = casos[casos.length - 1];
      return 'CPF já cadastrado: ' + (p ? PEP.ui.nomePaciente(p, p.id) : dup.id) + (ult ? ' (último caso ' + ult.id + ', ' + (ult.status === 'encerrado' ? 'encerrado' : ult.status) + ')' : '');
    }
    var i = PEP.util.porId(PEP.db.inscricoes, dup.id);
    return 'CPF igual ao de outra inscrição na fila: ' + (i ? PEP.ui.nomeInscricao(i) + ' (' + data(i.data) + ')' : dup.id);
  }

  // ---------- Técnico: fila de espera ----------
  PEP.telas.fila = function (u) {
    if (!PEP.regras.podeGerirFila(u)) return PEP.ui.semPermissao();
    // Ordem de chegada; quem escreveu algo com sinal de urgência aparece primeiro (contato no mesmo dia)
    var fila = PEP.db.inscricoes.filter(function (i) { return i.status === 'aguardando'; })
      .sort(function (a, b) { return (b.sinalUrgencia ? 1 : 0) - (a.sinalUrgencia ? 1 : 0) || a.data.localeCompare(b.data); });
    var html = '<h1>Fila de espera</h1><p class="suave">Ordem de chegada; quem escreveu algo com sinal de urgência vem primeiro. Menores de idade e CPF já cadastrado aparecem sinalizados. Urgência não espera fila: contate no mesmo dia e encaminhe à rede.</p>';
    // Quem não está na fila (procura presencial, encaminhamento da rede): a técnica cadastra direto, pela mesma triagem
    html += '<p><a class="botao secundario" href="#/triagem/novo">Cadastrar paciente que não está na fila</a></p>';
    if (!fila.length) return html + '<p class="vazio">Fila vazia.</p>';
    var pagina = PEP.ui.paginar('fila', fila);
    return html + '<div class="cartao tabela-rolagem"><table><caption class="sr-only">Pessoas aguardando triagem</caption><thead><tr><th scope="col">Inscrição</th><th scope="col">Idade</th><th scope="col">Motivo (resumo)</th><th scope="col">Período</th><th scope="col">Espera</th><th scope="col"></th></tr></thead><tbody>' +
      pagina.itens.map(function (i) {
        var idade = PEP.util.idade(i.dataNascimento);
        return '<tr><td>' + esc(PEP.ui.nomeInscricao(i)) + '<br><span class="suave pequeno">desde ' + data(i.data) + '</span>' +
          (i.sinalUrgencia ? '<br><span class="etiqueta perigo">Sinal de urgência: contatar hoje</span>' : '') +
          (i.duplicidade ? '<br><span class="etiqueta alerta">CPF já cadastrado</span>' : '') + (i.semCpf ? '<br><span class="etiqueta rascunho">sem CPF</span>' : '') + '</td><td>' + esc(idade) +
          (idade < 18 ? ' <span class="etiqueta alerta">menor</span>' : '') + '</td><td>' + esc(i.resumo) + '</td><td>' + esc(i.periodo) + '</td><td>' +
          diasDesde(i.data) + ' dias</td><td><a class="botao pequeno" href="#/triagem/' + i.id + '">Triar</a></td></tr>';
      }).join('') + '</tbody></table></div>' + pagina.controles;
  };

  // Campos de identificação (usados na triagem e na edição do cadastro)
  function camposIdentificacao(prefixo, v) {
    var canais = PEP.ui.opcoes(PEP.lista('canaisLembrete'), v.canalLembrete || 'whatsapp');
    return '<div class="grade-2">' +
      '<div class="campo"><label for="' + prefixo + '-nome">Nome completo *</label><input id="' + prefixo + '-nome" type="text" maxlength="80" value="' + esc(v.nome) + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-social">Nome social</label><input id="' + prefixo + '-social" type="text" maxlength="80" value="' + esc(v.nomeSocial || '') + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-nasc">Data de nascimento *</label><input id="' + prefixo + '-nasc" type="date" value="' + esc(v.dataNascimento) + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-cpf">CPF</label><input id="' + prefixo + '-cpf" type="text" inputmode="numeric" data-mascara="cpf" maxlength="14" value="' + esc(V().formatarCpf(v.cpf || '')) + '">' +
      '<span class="dica">Obrigatório, a não ser que a pessoa não tenha CPF.</span></div>' +
      '<div class="campo"><label for="' + prefixo + '-tel">Telefone *</label><input id="' + prefixo + '-tel" type="tel" data-mascara="telefone" maxlength="15" value="' + esc(V().formatarTelefone(v.telefone)) + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-email">E-mail</label><input id="' + prefixo + '-email" type="email" maxlength="254" value="' + esc(v.email || '') + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-resp">Responsável legal (se menor)</label><input id="' + prefixo + '-resp" type="text" maxlength="80" value="' + esc(v.responsavelNome || '') + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-resptel">Telefone do responsável</label><input id="' + prefixo + '-resptel" type="tel" data-mascara="telefone" maxlength="15" value="' + esc(V().formatarTelefone(v.responsavelTelefone || '')) + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-canal">Lembretes de sessão</label><select id="' + prefixo + '-canal">' + canais + '</select></div>' +
      '</div><fieldset class="caixa-campos"><legend>Contato de emergência (opcional)</legend><p class="dica" style="margin-top:0">Quem avisar numa situação de risco. Combine com o paciente.</p><div class="grade-2">' +
      '<div class="campo"><label for="' + prefixo + '-emnome">Nome</label><input id="' + prefixo + '-emnome" type="text" maxlength="80" value="' + esc(v.emergenciaNome || '') + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-emvinc">Vínculo</label><input id="' + prefixo + '-emvinc" type="text" maxlength="40" placeholder="ex.: irmã, amigo" value="' + esc(v.emergenciaVinculo || '') + '"></div>' +
      '<div class="campo"><label for="' + prefixo + '-emtel">Telefone</label><input id="' + prefixo + '-emtel" type="tel" data-mascara="telefone" maxlength="15" value="' + esc(V().formatarTelefone(v.emergenciaTelefone || '')) + '"></div>' +
      '</div></fieldset>';
  }

  // ---------- Rascunho da triagem ----------
  // O que a técnica preenche fica guardado por inscrição: se ela sair da tela no meio (para consultar outra
  // coisa) e voltar, continua de onde parou. Fica só na memória da página (dado pessoal não vai para o
  // aparelho) e some ao sair da conta ou trocar de pessoa (o inicio.js limpa PEP.telas._* nessa hora).
  PEP.telas._rascunhosTriagem = null;
  function camposDoFormulario(f) { return Array.prototype.slice.call(f.querySelectorAll('input[id], select[id], textarea[id]')); }
  function guardarFormTriagem(f) {
    var r = PEP.telas._rascunhosTriagem || (PEP.telas._rascunhosTriagem = {}), dados = {};
    camposDoFormulario(f).forEach(function (c) { dados[c.id] = (c.type === 'checkbox' || c.type === 'radio') ? c.checked : c.value; });
    dados._etapa = Number(f.getAttribute('data-etapa')) || 1;   // em que etapa a técnica estava
    r[f.getAttribute('data-inscricao')] = dados;
  }
  function guardarRascunhoTriagem(ev) {
    var f = ev.target && ev.target.closest ? ev.target.closest('#form-triagem') : null;
    if (f) guardarFormTriagem(f);
  }
  document.addEventListener('input', guardarRascunhoTriagem, true);
  document.addEventListener('change', guardarRascunhoTriagem, true);
  function restaurarRascunhoTriagem(id) {
    var dados = PEP.telas._rascunhosTriagem && PEP.telas._rascunhosTriagem[id], f = document.getElementById('form-triagem');
    if (!dados || !f || f.getAttribute('data-inscricao') !== id) return;
    camposDoFormulario(f).forEach(function (c) {
      if (!(c.id in dados)) return;
      if (c.type === 'checkbox' || c.type === 'radio') c.checked = dados[c.id]; else c.value = dados[c.id];
    });
    // Risco e destino mostram ou escondem campos: avisa a troca, como se a técnica tivesse escolhido de novo
    ['tr-risco', 'tr-destino'].forEach(function (x) { var c = document.getElementById(x); if (c) c.dispatchEvent(new Event('change', { bubbles: true })); });
    if (dados._etapa > 1) PEP.form.mostrarEtapa(f, dados._etapa);   // volta para a etapa em que parou
    var aviso = document.getElementById('tr-rascunho');
    if (aviso) aviso.hidden = false;
  }
  PEP.telas.descartarRascunhoTriagem = function (id) { if (PEP.telas._rascunhosTriagem) delete PEP.telas._rascunhosTriagem[id]; };

  // ---------- Técnico: triagem e cadastro ----------
  PEP.telas.triagem = function (u, inscricaoId) {
    if (!PEP.regras.podeGerirFila(u)) return PEP.ui.semPermissao();
    // "novo": a técnica cadastra quem não está na fila; o formulário começa vazio e a inscrição nasce ao concluir (origem "equipe")
    var novo = inscricaoId === 'novo';
    var i = novo ? { id: 'novo', nome: '', dataNascimento: '', cpf: '', telefone: '', email: '', responsavelNome: '', resumo: '', status: 'aguardando' }
      : PEP.util.porId(PEP.db.inscricoes, inscricaoId);
    if (!i || i.status !== 'aguardando') return '<h1>Triagem</h1><p>Inscrição não encontrada ou já triada.</p><a href="#/fila">Voltar à fila</a>';
    var dup = novo ? null : (i.duplicidade || V().cpfJaCadastrado(i.cpf, { inscricaoId: i.id }));
    var grupos = PEP.db.grupos.map(function (g) { return '<option value="' + g.id + '">' + esc(g.nome) + ' · ' + esc(g.foco) + '</option>'; }).join('');
    var consent = PEP.lista('finalidadesConsentimento').map(function (f) {
      return '<label class="check"><input type="checkbox" id="tr-c-' + f.id + '"' + (f.obrigatoria ? ' checked' : '') + '> <span>' + esc(f.nome) + '</span></label>';
    }).join('');
    var ident = { nome: i.nome, dataNascimento: i.dataNascimento, cpf: i.cpf, telefone: i.telefone, email: i.email, responsavelNome: i.responsavelNome };
    var p = dup && dup.tipo === 'paciente' ? PEP.util.porId(PEP.db.pacientes, dup.id) : null;
    if (p) ident = p;
    // Sem inscrição: o período de preferência, quem não tem CPF e o aviso de privacidade (que no site a pessoa lê antes de se inscrever)
    var soNovo = novo ? '<h3 class="titulo-secao">Inscrição</h3><p class="suave pequeno">A pessoa não passou pela fila: o cadastro fica registrado como feito pela equipe.</p>' +
      '<div class="grade-2"><div class="campo"><label for="tr-periodo">Período de preferência *</label><select id="tr-periodo">' +
      ['Manhã', 'Tarde', 'Noite'].map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div></div>' +
      '<label class="check"><input type="checkbox" id="tr-semcpf"> <span>A pessoa não tem CPF</span></label>' +
      '<label class="check"><input type="checkbox" id="tr-aviso"> <span>Expliquei à pessoa o aviso de privacidade (versão ' + esc(PEP.config().termos.privacidade) + '): para que os dados servem e quem vê *</span></label>' : '';
    window.setTimeout(function () { restaurarRascunhoTriagem(i.id); }, 0);   // depois que a tela for desenhada
    // Triagem em 4 etapas (PEP.form, em validadores.js). Todas ficam no mesmo formulário (só a etapa atual aparece):
    // o "Concluir" e o rascunho continuam vendo todos os campos. "Continuar" confere a etapa antes de seguir
    // (acoes.js, "etapa-triagem").
    function botaoEtapa(para, texto, secundario) { return PEP.form.botaoEtapa('etapa-triagem', para, texto, secundario); }
    function etapa(n, conteudo, botoes) { return PEP.form.etapa('tr', n, ETAPAS_TRIAGEM, conteudo, botoes); }
    var indicador = PEP.form.faixaEtapas('etapa-triagem', ETAPAS_TRIAGEM, 'Etapas da triagem');
    return '<a href="#/fila" class="voltar">‹ Fila de espera</a><h1>' + (novo ? 'Cadastrar paciente' : 'Triagem e cadastro') + '</h1>' +
      (dup ? '<div class="aviso alerta" role="note"><strong>' + esc(descreverDuplicidade(dup)) + '.</strong> ' +
        (dup.tipo === 'paciente' ? 'Ao concluir, o novo caso fica ligado ao cadastro existente (não cria paciente duplicado). Os campos abaixo vêm do cadastro.' :
          'Confira se é a mesma pessoa. Se for, marque esta inscrição como duplicada.' +
          '<div class="linha"><button class="botao secundario" data-acao="marcar-duplicada" data-id="' + i.id + '">Marcar como duplicada</button></div>') + '</div>' : '') +
      '<div class="cartao em-etapas" id="form-triagem" data-inscricao="' + esc(i.id) + '" data-etapa="1">' +
      '<div class="aviso info pequeno" id="tr-rascunho" role="status" hidden>Continuando de onde você parou. O rascunho fica só nesta sessão e some ao sair. ' +
      '<button type="button" class="botao-texto" data-acao="descartar-rascunho-triagem" data-id="' + esc(i.id) + '">Descartar rascunho</button></div>' +
      indicador +
      // 1. Quem é a pessoa
      etapa(1, camposIdentificacao('tr', ident) + soNovo, botaoEtapa(2, 'Continuar')) +
      // 2. O que ela traz e se há risco agora
      etapa(2, '<div class="campo"><label for="tr-demanda">Demanda identificada no acolhimento *</label><textarea id="tr-demanda" style="min-height:80px">' + esc(i.resumo) + '</textarea></div>' +
        '<div class="campo"><label for="tr-risco">Avaliação de risco</label><select id="tr-risco">' +
        '<option value="sem">Sem risco aparente</option><option value="risco">Risco identificado: encaminhar agora</option></select></div>' +
        // Risco visto na triagem vira uma avaliação de risco no caso (a supervisão vê no painel)
        '<div id="tr-risco-detalhes" hidden><fieldset class="caixa-campos"><legend class="pequeno"><strong>Avaliação de risco da triagem</strong></legend>' +
        '<div class="grade-2"><div class="campo"><label for="tr-rk-tipo">Tipo de risco</label><select id="tr-rk-tipo">' +
        PEP.ui.opcoes(PEP.lista('tiposRisco').map(function (t) { return { valor: t.id, nome: t.nome }; })) + '</select></div>' +
        '<div class="campo"><label for="tr-rk-nivel">Nível</label><select id="tr-rk-nivel">' +
        PEP.ui.opcoes(PEP.lista('niveisRisco').map(function (n) { return { valor: n.id, nome: n.nome }; }), 'moderado') + '</select></div></div>' +
        '<div class="campo"><label for="tr-rk-desc">O que foi observado ou dito *</label><textarea id="tr-rk-desc" style="min-height:70px" maxlength="' + PEP.regra('riscoDescricaoMaxCaracteres') + '"></textarea></div>' +
        '</fieldset>' +
        '<div class="aviso alerta pequeno">Acione o supervisor, encaminhe à rede (CAPS, UPA, SAMU 192) e registre a notificação compulsória quando a lei exigir. ' +
        'Urgência: ' + PEP.telas.contatosUrgencia(true) + '.</div></div>',
        botaoEtapa(1, 'Voltar', true) + botaoEtapa(3, 'Continuar')) +
      // 3. O que a pessoa autoriza (um consentimento por finalidade)
      etapa(3, '<fieldset class="caixa-campos"><legend class="pequeno"><strong>Consentimentos informados na triagem (um por finalidade, termo ' + esc(PEP.config().termos.consentimento) + ')</strong></legend>' +
        consent + '</fieldset><p class="dica">O contrato terapêutico é necessário para alocar a pessoa a um grupo.</p>',
        botaoEtapa(2, 'Voltar', true) + botaoEtapa(4, 'Continuar')) +
      // 4. Para onde a pessoa vai, e a conferência de tudo antes de concluir
      etapa(4, '<div class="campo"><label for="tr-destino">Encaminhamento</label><select id="tr-destino">' +
        '<option value="clinica">Atendimento na clínica-escola</option><option value="externo">Encaminhamento externo (CAPS, UBS, CRAS)</option></select></div>' +
        '<div class="campo" id="tr-encaminhado-linha" hidden><label for="tr-encaminhado">Serviço para onde a pessoa foi encaminhada *</label>' +
        '<input id="tr-encaminhado" type="text" maxlength="120" list="tr-lista-servicos" autocomplete="off"><datalist id="tr-lista-servicos">' +
        PEP.lista('servicosRede').map(function (s) { return '<option value="' + esc(s) + '"></option>'; }).join('') + '</datalist></div>' +
        '<div class="campo" id="tr-grupo-linha"><label for="tr-grupo">Alocar ao grupo (o supervisor define a dupla ou trio)</label><select id="tr-grupo"><option value="">Alocar depois</option>' + grupos + '</select></div>' +
        '<h3 class="titulo-secao">Confira antes de concluir</h3><div id="tr-resumo"></div>',
        botaoEtapa(3, 'Voltar', true) + '<button class="botao" data-acao="concluir-triagem" data-id="' + i.id + '">Concluir triagem</button>') +
      '</div>';
  };

  // ---------- Etapas da triagem ----------
  var ETAPAS_TRIAGEM = ['Identificação', 'Acolhimento e risco', 'Consentimentos', 'Destino'];
  function campo(id) { return document.getElementById(id); }
  function valor(id) { var c = campo(id); return c ? String(c.value || '').trim() : ''; }
  function textoDaOpcao(id) { var c = campo(id); return c && c.selectedIndex >= 0 ? c.options[c.selectedIndex].text : ''; }
  // A cada troca de etapa (evento "etapa" do PEP.form): na última, monta o resumo; em todas, o rascunho lembra a etapa
  document.addEventListener('etapa', function (ev) {
    if (ev.target.id !== 'form-triagem') return;
    if (ev.detail === ETAPAS_TRIAGEM.length) campo('tr-resumo').innerHTML = resumoDaTriagem();
    guardarFormTriagem(ev.target);
  });
  // Conferência antes de concluir: o que foi preenchido nas etapas 1 a 3, com "Alterar" para voltar à etapa.
  // Tudo passa por esc() (é texto digitado).
  function resumoDaTriagem() {
    function linha(rotulo, texto) { return '<div><dt>' + rotulo + '</dt><dd>' + (texto ? esc(texto) : '<span class="suave">não informado</span>') + '</dd></div>'; }
    function bloco(etapaN, linhas) {
      return '<div class="resumo-etapa"><div class="resumo-etapa-topo"><strong>' + ETAPAS_TRIAGEM[etapaN - 1] + '</strong>' +
        '<button type="button" class="botao-texto" data-acao="etapa-triagem" data-para="' + etapaN + '">Alterar<span class="sr-only"> ' + ETAPAS_TRIAGEM[etapaN - 1] + '</span></button></div>' +
        '<dl class="ficha">' + linhas + '</dl></div>';
    }
    var nasc = valor('tr-nasc'), idade = nasc ? PEP.util.idade(nasc) : null;
    var semCpf = campo('tr-semcpf') && campo('tr-semcpf').checked;
    var nome = valor('tr-nome') + (valor('tr-social') ? ' (nome social: ' + valor('tr-social') + ')' : '');
    var ident = linha('Nome', nome) +
      linha('Nascimento', nasc ? PEP.util.formatarData(nasc) + (idade !== null && !isNaN(idade) ? ' · ' + idade + ' anos' : '') : '') +
      linha('CPF', semCpf ? 'A pessoa não tem CPF' : valor('tr-cpf')) + linha('Telefone', valor('tr-tel')) +
      (valor('tr-resp') ? linha('Responsável legal', valor('tr-resp')) : '') +
      (campo('tr-periodo') ? linha('Período', valor('tr-periodo')) : '');
    var demanda = valor('tr-demanda'), risco = valor('tr-risco') === 'risco';
    var acolhimento = '<div class="largo"><dt>Demanda</dt><dd>' + (demanda ? esc(demanda.length > 160 ? demanda.slice(0, 157) + '…' : demanda) : '<span class="suave">não informada</span>') + '</dd></div>' +
      '<div class="largo"><dt>Risco</dt><dd>' + (risco ? '<strong>Risco identificado: ' + esc(textoDaOpcao('tr-rk-tipo')) + ', nível ' + esc(textoDaOpcao('tr-rk-nivel').toLowerCase()) +
        '</strong>. Acione o supervisor e a rede agora.' : 'Sem risco aparente') + '</dd></div>';
    var sim = [], nao = [];
    // Nome curto da finalidade: sem a explicação entre parênteses (ela está na etapa 3)
    PEP.lista('finalidadesConsentimento').forEach(function (f) { (campo('tr-c-' + f.id) && campo('tr-c-' + f.id).checked ? sim : nao).push(f.nome.replace(/\s*\(.*\)\s*$/, '')); });
    var consent = '<div class="largo"><dt>Autorizou</dt><dd>' + (sim.length ? esc(sim.join(', ')) : '<span class="suave">nenhum</span>') + '</dd></div>' +
      (nao.length ? '<div class="largo"><dt>Não autorizou</dt><dd>' + esc(nao.join(', ')) + '</dd></div>' : '');
    return bloco(1, ident) + bloco(2, acolhimento) + bloco(3, consent);
  }

  // ---------- Técnico: edição do cadastro do paciente ----------
  PEP.telas.editarPaciente = function (u, pacienteId) {
    if (!PEP.regras.podeEditarCadastro(u)) return PEP.ui.semPermissao('Só a psicóloga técnica edita o cadastro.');
    var p = PEP.util.porId(PEP.db.pacientes, pacienteId);
    if (!p) return '<h1>Paciente não encontrado</h1>';
    var caso = PEP.db.casos.filter(function (c) { return c.pacienteId === p.id; }).pop();
    return (caso ? '<a href="#/caso/' + caso.id + '" class="voltar">‹ Voltar ao caso</a>' : '') +
      '<h1 style="margin-top:.5rem">Editar cadastro</h1>' +
      '<div class="cartao" id="form-paciente"><p class="suave pequeno">A alteração fica registrada na auditoria (quem e quando, sem os valores).</p>' +
      camposIdentificacao('pc', p) +
      '<button class="botao" data-acao="salvar-paciente" data-id="' + p.id + '">Salvar cadastro</button></div>';
  };

  // ---------- Alocação: direção, supervisor e técnico ----------
  // Montar dupla, trio ou quarteto (supervisor): todos os estudantes cadastrados, com a situação de cada um.
  // Quem está sem grupo pode ser incluído direto numa dupla deste grupo (o vínculo de estágio nasce aqui);
  // quem está no grupo sem dupla aparece acima, em "Sem dupla"; os outros aparecem só para consulta.
  // Nome legível da dupla (Bloco 8): "Dupla 1 · Bia e Caio" em vez de só "Dupla 1" (e as novas, antes, saíam
  // "Dupla/Trio/Quarteto 3"). Vale nas listas de escolha e na passagem do caso.
  function nomesJuntos(lista) { return lista.length > 1 ? lista.slice(0, -1).join(', ') + ' e ' + lista[lista.length - 1] : (lista[0] || ''); }
  PEP.telas.rotuloDupla = function (s) {
    var est = PEP.regras.estagiariosDoSubgrupo(s.id).map(function (id) { return PEP.ui.nomeUsuario(id); });
    return s.nome + ' · ' + (est.length ? nomesJuntos(est) : 'vazia');
  };
  function opcoesDupla(subs) {
    return subs.map(function (s) {
      var vagas = PEP.regras.vagasNaDupla(s.id);
      return '<option value="' + s.id + '">' + esc(PEP.telas.rotuloDupla(s)) + (vagas ? '' : ' (cheia)') + '</option>';
    }).join('');
  }

  function todosOsEstudantes(g, subs) {
    var comVaga = subs.filter(function (s) { return PEP.regras.vagasNaDupla(s.id) > 0; });
    var opcoes = opcoesDupla(comVaga);
    var estudantes = PEP.db.usuarios.filter(function (x) { return x.perfil === 'estagiario' && x.ativo; })
      .sort(function (a, b) { return a.nome.localeCompare(b.nome); });
    var linhas = estudantes.map(function (x) {
      var s = PEP.regras.situacaoEstudante(x.id), sit, acao = '';
      var grupo = s.grupoId ? PEP.util.porId(PEP.db.grupos, s.grupoId) : null, sub = s.subgrupoId ? PEP.util.porId(PEP.db.subgrupos, s.subgrupoId) : null;
      if (s.tipo === 'sem-grupo') {
        sit = '<span class="etiqueta alerta">sem grupo</span>';
        acao = opcoes ? '<div class="linha"><label class="sr-only" for="inc-' + x.id + '">Dupla, trio ou quarteto para ' + esc(x.nome) + '</label><select id="inc-' + x.id + '" style="width:auto">' + opcoes + '</select>' +
          '<button class="botao pequeno" data-acao="incluir-na-dupla" data-grupo="' + g.id + '" data-id="' + x.id + '">Incluir</button></div>' : '<span class="suave pequeno">crie uma dupla com vaga</span>';
      } else if (s.tipo === 'sem-dupla') {
        sit = grupo && grupo.id === g.id ? 'neste grupo, sem dupla <span class="suave pequeno">(defina acima)</span>' : esc(grupo ? grupo.nome : '') + ', sem dupla';
      } else {
        sit = esc((grupo ? grupo.nome + ' · ' : '') + (sub ? sub.nome : ''));
      }
      return '<tr><td>' + esc(x.nome) + (x.matricula ? '<br><span class="suave pequeno">matrícula ' + esc(x.matricula) + '</span>' : '') + '</td><td>' + sit + '</td><td>' + acao + '</td></tr>';
    }).join('');
    return '<details class="todos-estudantes" open><summary><strong>Todos os estudantes cadastrados (' + estudantes.length + ')</strong></summary>' +
      '<p class="suave pequeno">Para montar uma dupla, trio ou quarteto, inclua quem está sem grupo. Quem já está numa dupla ou em outro grupo muda pela direção. ' +
      'Estudante novo? <a href="#/estudantes">Cadastre ou importe a turma</a>.</p>' +
      '<div class="tabela-rolagem"><table><caption class="sr-only">Estudantes cadastrados e a situação de cada um</caption>' +
      '<thead><tr><th scope="col">Estudante</th><th scope="col">Situação</th><th scope="col">Incluir em</th></tr></thead><tbody>' + linhas + '</tbody></table></div></details>';
  }

  function listaGrupos(u) {
    return PEP.db.grupos.map(function (g) {
      var podeEditar = u && u.perfil === 'supervisor' && g.supervisorId === u.id;
      var ehDirecao = u && u.perfil === 'direcao';
      var todas = PEP.regras.subgruposDoGrupo(g.id);
      // Duplas de semestres anteriores: só uma linha no fim (o histórico delas continua nos casos)
      var subs = todas.filter(function (s) { return !PEP.regras.subgrupoEncerrado(s.id); });
      var antigas = todas.filter(function (s) { return PEP.regras.subgrupoEncerrado(s.id); });
      var opcoesSub = opcoesDupla(subs);
      // Quem está na dupla, um por linha: a inicial, o nome e, para a direção, "Encerrar estágio" discreto à direita
      // (antes, um botão grande colado em cada nome, no meio da frase)
      var membros = function (ids) {
        return '<ul class="membros">' + ids.map(function (id) {
          var nome = PEP.ui.nomeUsuario(id);
          return '<li><span class="inicial" aria-hidden="true">' + esc(nome.charAt(0).toUpperCase()) + '</span><span class="membro-nome">' + esc(nome) + '</span>' +
            (ehDirecao ? '<button type="button" class="botao-texto encerrar" data-acao="encerrar-estagio" data-id="' + id + '">Encerrar estágio<span class="sr-only"> de ' + esc(nome) + '</span></button>' : '') + '</li>';
        }).join('') + '</ul>';
      };
      var html = '<div class="cartao"><h2 class="grupo-titulo">' + esc(g.nome) + ' · ' + esc(g.foco) + '</h2><p class="suave pequeno grupo-supervisao">Supervisão: ' + esc(PEP.ui.nomeUsuario(g.supervisorId)) + '</p>';
      // Cada dupla numa linha: quem está nela e, embaixo, os casos que ela atende (a supervisão vê os dos seus grupos)
      html += '<ul class="lista-duplas">' + subs.map(function (s) {
        var est = PEP.regras.estagiariosDoSubgrupo(s.id);
        var casos = ehDirecao ? [] : PEP.db.casos.filter(function (c) { return c.subgrupoId === s.id && c.status === 'ativo'; });
        return '<li><div class="dupla-cabeca"><strong>' + esc(s.nome) + '</strong><span class="suave pequeno">' + est.length + ' de ' + PEP.regra('maxEstagiariosPorDupla') + '</span></div>' +
          (est.length ? membros(est) : '<p class="suave pequeno">Vazia.</p>') +
          (casos.length ? '<small>Atende: ' + casos.map(function (c) { return esc(PEP.ui.nomePacienteDoCaso(c)); }).join(', ') + '</small>' : '') + '</li>';
      }).join('') + '</ul>';
      var semDupla = PEP.regras.estagiariosSemDupla(g.id);
      if (semDupla.length) {
        html += '<div class="sem-dupla"><p class="dupla-cabeca"><strong>Sem dupla</strong><span class="suave pequeno">' + semDupla.length + '</span></p>' + membros(semDupla) + '</div>';
        if (podeEditar) {
          html += semDupla.map(function (id) {
            return '<div class="linha-alocar"><label for="dup-' + id + '">' + esc(PEP.ui.nomeUsuario(id)) + '<span class="sr-only">: dupla</span></label><select id="dup-' + id + '">' + opcoesSub + '</select>' +
              '<button class="botao pequeno" data-acao="definir-dupla" data-grupo="' + g.id + '" data-id="' + id + '">Definir</button></div>';
          }).join('');
        }
      }
      if (antigas.length) html += '<p class="suave pequeno duplas-antigas">Semestres anteriores: ' + antigas.map(function (s) { return esc(s.nome); }).join(', ') + ' (só histórico).</p>';
      var n = PEP.regras.estagiariosDoGrupo(g.id).length;
      if (n > PEP.regra('maxEstagiariosPorGrupo')) html += '<p class="aviso alerta pequeno">' + n + ' estagiários neste grupo (referência: até ' + PEP.regra('maxEstagiariosPorGrupo') + ').</p>';
      if (podeEditar) {
        html += '<button class="botao secundario pequeno" data-acao="nova-dupla" data-grupo="' + g.id + '">Criar nova dupla, trio ou quarteto</button>';
        html += todosOsEstudantes(g, subs);
        var casosSemDupla = PEP.db.casos.filter(function (c) { return c.grupoId === g.id && !c.subgrupoId && c.status === 'ativo'; });
        html += casosSemDupla.map(function (c) {
          return '<div class="linha-alocar"><label for="cs-' + c.id + '">Caso de ' + esc(PEP.ui.nomePacienteDoCaso(c)) + '<span class="sr-only">: dupla</span></label><select id="cs-' + c.id + '">' + opcoesSub + '</select>' +
            '<button class="botao pequeno" data-acao="atribuir-caso" data-id="' + c.id + '">Atribuir à dupla</button></div>';
        }).join('');
      }
      return html + '</div>';
    }).join('');
  }

  PEP.telas.alocacao = function (u) {
    var html;
    if (u.perfil === 'direcao') {
      html = '<h1>Grupos de estágio</h1><p class="suave">Defina o grupo de cada estagiário e encerre o estágio no fim do semestre: o acesso aos casos acaba na hora, e o histórico continua.</p>';
      var opcoes = PEP.db.grupos.map(function (g) { return '<option value="' + g.id + '">' + esc(g.nome) + '</option>'; }).join('');
      var sem = PEP.regras.estagiariosSemGrupo();
      html += '<div class="cartao"><h2>Estagiários sem grupo</h2>' + (sem.length ? sem.map(function (id) {
        // Uma linha por estudante: nome, grupo e "Alocar" alinhados em colunas (antes, a seta e o botão dançavam)
        return '<div class="linha-alocar"><label for="gr-' + id + '"><span class="inicial" aria-hidden="true">' + esc(PEP.ui.nomeUsuario(id).charAt(0).toUpperCase()) + '</span>' + esc(PEP.ui.nomeUsuario(id)) +
          '<span class="sr-only">: grupo</span></label><select id="gr-' + id + '">' + opcoes + '</select>' +
          '<button class="botao pequeno" data-acao="alocar-estagiario" data-id="' + id + '">Alocar</button></div>';
      }).join('') : '<p class="vazio">Todos alocados.</p>') + '<a class="pequeno" href="#/estudantes">Importar estudantes</a></div>';
      return html + listaGrupos(u);
    }
    if (u.perfil === 'supervisor') {
      return '<h1>Duplas, trios e quartetos</h1><p class="suave">Monte as duplas, trios ou quartetos (até ' + PEP.regra('maxEstagiariosPorDupla') + ' estagiários) com os estudantes cadastrados e atribua a cada um o paciente alocado ao seu grupo.</p>' + PEP.telas.alertaSemDupla(u) + listaGrupos(u);
    }
    if (u.perfil === 'tecnico') {
      var pendentes = PEP.db.casos.filter(function (c) { return c.status === 'aguardando-alocacao'; });
      var opcoesG = PEP.db.grupos.map(function (g) { return '<option value="' + g.id + '">' + esc(g.nome) + ' · ' + esc(g.foco) + '</option>'; }).join('');
      html = '<h1>Alocação de pacientes</h1><p class="suave">Você aloca o paciente triado a um grupo; o supervisor define a dupla ou trio.</p>' + PEP.telas.alertaSemDupla(u) +
        '<div class="cartao"><h2>Aguardando alocação</h2>' + (pendentes.length ? pendentes.map(function (c) {
          return '<div class="linha-alocar"><label for="ag-' + c.id + '">' + esc(PEP.ui.nomePacienteDoCaso(c)) + '<span class="sr-only">: grupo</span></label><select id="ag-' + c.id + '">' + opcoesG + '</select>' +
            '<button class="botao pequeno" data-acao="alocar-caso" data-id="' + c.id + '">Alocar</button></div>';
        }).join('') + '<p class="suave pequeno">Para alocar, o contrato terapêutico precisa estar registrado nos consentimentos do caso.</p>' : '<p class="vazio">Nenhum caso aguardando.</p>') + '</div>';
      return html + listaGrupos(null);
    }
    return PEP.ui.semPermissao();
  };

  // ---------- Contas: senha provisória mostrada uma vez e botões de gestão ----------
  PEP.telas._senhaGerada = null; // { nome, login, senha } — só na memória da página, até sair da tela
  PEP.telas.senhaGeradaAgora = function () {
    var g = PEP.telas._senhaGerada;
    if (!g) return '';
    return '<div class="cartao destaque-sucesso" role="status"><h2>Senha provisória de ' + esc(g.nome) + '</h2>' +
      '<p>Usuário <strong>' + esc(g.login) + '</strong> · senha provisória <span class="codigo" id="senha-gerada">' + esc(g.senha) + '</span></p>' +
      '<p class="suave pequeno">Aparece só agora: o sistema guarda só o hash. Entregue pessoalmente ou por canal institucional, nunca por mensagem pessoal. A pessoa troca no primeiro acesso.</p>' +
      '<button class="botao secundario pequeno" data-acao="fechar-senha-gerada">Fechar</button></div>';
  };
  // Uma ação à vista por conta, a mais usada (Bloco 8): conta ativa, "Gerar senha provisória" (esqueceu a senha);
  // desativada, "Reativar". As outras ficam no "Mais ações".
  PEP.telas.acoesConta = function (x) {
    var principal = x.ativo ? '<button class="botao secundario pequeno" data-acao="gerar-senha-provisoria" data-id="' + x.id + '">Gerar senha provisória</button>'
      : '<button class="botao secundario pequeno" data-acao="alternar-conta" data-id="' + x.id + '">Reativar</button>';
    var outras = (x.ativo ? '<button type="button" data-acao="alternar-conta" data-id="' + x.id + '">Desativar a conta</button>' : '') +
      (x.mfaAtivo ? '<button type="button" data-acao="desligar-mfa-conta" data-id="' + x.id + '">Desligar duas etapas<small>celular perdido</small></button>' : '');
    return principal + PEP.ui.menuSuspenso('Mais ações', 'para ' + x.nome, outras);
  };

  // ---------- Direção: estudantes (lista e importação) ----------
  PEP.telas._importacao = null; // { linhas: [...], resultado: [...] }

  // Busca nas contas por nome, usuário ou matrícula (o termo fica só na memória da tela)
  function contaCombina(x) {
    var t = String(PEP.telas._buscaContas || '').toLowerCase();
    if (!t) return true;
    return [x.nome, x.login, x.matricula, x.email].some(function (v) { return String(v || '').toLowerCase().indexOf(t) !== -1; });
  }
  function campoBuscaContas() {
    return '<form class="linha busca-contas" data-form="buscar-contas" role="search" novalidate><div class="campo"><label for="bc-termo">Buscar por nome, usuário ou matrícula</label>' +
      '<input id="bc-termo" name="termo" type="search" maxlength="80" autocomplete="off" value="' + esc(PEP.telas._buscaContas || '') + '"></div>' +
      '<button type="submit" class="botao secundario">Buscar</button></form>';
  }
  PEP.telas.estudantes = function (u) {
    if (!PEP.regras.podeCadastrarEstudantes(u)) return PEP.ui.semPermissao();
    var imp = PEP.telas._importacao, ehDirecao = PEP.regras.podeGerirEstudantes(u);
    var html = '<h1>' + (ehDirecao ? 'Estudantes e contas' : 'Estudantes') + '</h1><p class="suave">Importe a turma ou cadastre um por um. Cada estudante recebe uma senha provisória e troca no primeiro acesso.' +
      (ehDirecao ? '' : ' Depois, inclua cada um numa dupla, trio ou quarteto em <a href="#/alocacao">Duplas</a>.') + '</p>';

    if (imp && imp.resultado) {
      html += '<div class="cartao destaque-sucesso" role="status"><h2>' + imp.resultado.length + ' conta(s) criada(s)</h2>' +
        '<p class="suave pequeno">Entregue agora: as senhas provisórias aparecem só uma vez. Com o banco ligado, cada estudante recebe o convite no e-mail institucional.</p>' +
        '<div class="tabela-rolagem"><table><thead><tr><th scope="col">Nome</th><th scope="col">Usuário</th><th scope="col">Senha provisória</th></tr></thead><tbody>' +
        imp.resultado.map(function (r) { return '<tr><td>' + esc(r.nome) + '</td><td>' + esc(r.login) + '</td><td class="codigo">' + esc(r.senha) + '</td></tr>'; }).join('') +
        '</tbody></table></div><button class="botao secundario pequeno" data-acao="fechar-importacao">Fechar</button></div>';
    }

    // Importação recolhida (abre ao tocar; fica aberta enquanto a conferência está em andamento).
    // Simplificada em 02/12: copiar da planilha e colar (ou escolher o arquivo, que já confere sozinho),
    // ver o resumo (quantas prontas, quais com problema e por quê) e criar as contas com um toque.
    html += '<details class="cartao secao" id="form-importar"' + (imp && imp.linhas ? ' open' : '') + '><summary><h2>Importar a turma</h2></summary>' +
      '<p class="suave pequeno">Na planilha da universidade, copie as colunas <strong>nome, matrícula e e-mail</strong> (em qualquer ordem, com ou sem o cabeçalho) e cole aqui.</p>' +
      '<div class="campo"><label for="im-texto">Lista de estudantes</label><textarea id="im-texto" class="caixa-importar" rows="4" wrap="off" spellcheck="false" placeholder="Cole aqui as linhas copiadas da planilha">' +
      esc(imp && imp.texto ? imp.texto : '') + '</textarea></div>' +
      '<div class="linha importar-acoes"><button class="botao secundario" data-acao="conferir-importacao">Conferir lista</button>' +
      '<input id="im-arquivo" class="sr-only" type="file" accept=".csv,.txt,text/csv,text/plain"><label class="botao-texto arquivo-importar" for="im-arquivo">ou escolher arquivo CSV</label></div>';
    if (imp && imp.linhas) {
      var validas = imp.linhas.filter(function (l) { return !l.erro; }), comErro = imp.linhas.filter(function (l) { return l.erro; });
      html += '<div class="resultado-importacao" id="im-resultado" tabindex="-1" role="status">' +
        '<p class="resumo-importacao"><strong>' + validas.length + (validas.length === 1 ? ' pronta' : ' prontas') + ' para criar</strong>' +
        (comErro.length ? ' · <span class="texto-perigo">' + comErro.length + ' com problema</span>' : '') + '</p>' +
        (comErro.length ? '<ul class="problemas-importacao">' + comErro.map(function (l) {
          return '<li><span class="suave pequeno">Linha ' + l.n + '</span> ' + esc(l.nome || l.email || '(vazia)') + ' <span class="etiqueta perigo">' + esc(l.erro) + '</span></li>';
        }).join('') + '</ul><p class="suave pequeno">As linhas com problema ficam de fora. Corrija na lista e confira de novo, ou crie só as prontas.</p>' : '') +
        (validas.length ? '<details class="prontas-importacao"><summary>Ver quem será criado (' + validas.length + ')</summary><ul>' + validas.map(function (l) {
          return '<li>' + esc(l.nome) + ' <span class="suave pequeno">' + esc(l.matricula) + ' · ' + esc(l.email) + '</span></li>';
        }).join('') + '</ul></details>' +
        '<button class="botao largo" data-acao="importar-estudantes">Criar ' + validas.length + (validas.length === 1 ? ' conta' : ' contas') + '</button>' : '') +
        '</div>';
    }
    html += '</details>';

    // Supervisão: a lista dos estudantes cadastrados (a situação de cada um fica em "Duplas")
    if (!ehDirecao) {
      var lista = PEP.db.usuarios.filter(function (x) { return x.perfil === 'estagiario' && contaCombina(x); });
      var pagEst = PEP.ui.paginar('estudantes', lista);
      return html + '<div class="cartao"><h2>Estudantes cadastrados (' + lista.length + ')</h2>' + campoBuscaContas() + '<ul class="lista-busca">' + pagEst.itens.map(function (x) {
        return '<li>' + esc(x.nome) + ' <span class="suave pequeno">' + esc(x.login) + (x.matricula ? ' · matrícula ' + esc(x.matricula) : '') + '</span>' +
          (x.ativo ? '' : ' <span class="etiqueta perigo">desativada</span>') + '</li>';
      }).join('') + '</ul>' + (lista.length ? '' : '<p class="vazio">Nenhum estudante com esta busca.</p>') + pagEst.controles + '</div>';
    }
    // Contas da equipe (só a direção): senha provisória (esqueceu a senha) e desativar/reativar (nada é apagado)
    var todasContas = PEP.db.usuarios.filter(function (x) { return x.perfil !== 'paciente' && x.id !== u.id && contaCombina(x); });
    // Contas ativas à vista; as desativadas (ex.: estudantes de semestres anteriores) recolhidas no fim,
    // a não ser numa busca, que mostra tudo o que combinar
    var buscando = !!PEP.telas._buscaContas;
    var equipe = buscando ? todasContas : todasContas.filter(function (x) { return x.ativo; });
    var desativadas = buscando ? [] : todasContas.filter(function (x) { return !x.ativo; });
    var pagContas = PEP.ui.paginar('contas', equipe);
    html += PEP.telas.senhaGeradaAgora() +
      '<div class="cartao"><h2>Contas da equipe (' + equipe.length + (buscando ? '' : ' ativas') + ')</h2>' +
      '<p class="suave pequeno">Esqueceu a senha: gere uma senha provisória, entregue pessoalmente ou pelo e-mail institucional; a pessoa troca no primeiro acesso. ' +
      'Conta desativada não entra no sistema, mas o histórico dela continua.</p>' + campoBuscaContas() + '<ul class="lista-itens lista-contas">' +
      pagContas.itens.map(function (x) {
        var situacao = x.ativo ? (PEP.regras.descricaoUsuario(x).replace(x.cargo + ' · ', '').replace(x.cargo, '') || 'ativa') : '';
        return '<li><div class="resto"><strong>' + esc(x.nome) + '</strong>' + (x.ativo ? '' : ' <span class="etiqueta perigo">desativada</span>') +
          (x.senhaProvisoria ? ' <span class="etiqueta alerta">senha provisória</span>' : '') + (x.mfaAtivo ? ' <span class="etiqueta validada">duas etapas</span>' : '') +
          '<small>' + esc(PEP.regras.nomePerfil(x.perfil)) + ' · ' + esc(x.login) + (situacao ? ' · ' + esc(situacao) : '') + (x.matricula ? ' · matrícula ' + esc(x.matricula) : '') + '</small></div>' +
          '<div class="acoes-linha">' + PEP.telas.acoesConta(x) + '</div></li>';
      }).join('') + '</ul>' + (equipe.length ? '' : '<p class="vazio">Nenhuma conta com esta busca.</p>') + pagContas.controles +
      (desativadas.length ? '<details class="contas-desativadas"><summary>Contas desativadas (' + desativadas.length + ')</summary><ul class="lista-itens lista-contas-antigas">' +
        desativadas.map(function (x) {
          return '<li><div class="resto"><strong>' + esc(x.nome) + '</strong><small>' + esc(PEP.regras.nomePerfil(x.perfil)) + ' · ' + esc(x.login) +
            (x.matricula ? ' · matrícula ' + esc(x.matricula) : '') + '</small></div><div class="acoes-linha">' + PEP.telas.acoesConta(x) + '</div></li>';
        }).join('') + '</ul></details>' : '') + '</div>';
    return html;
  };
})();
