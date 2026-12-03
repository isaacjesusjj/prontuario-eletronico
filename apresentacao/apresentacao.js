/* Visor da apresentação final (apresentacao/index.html).
   - Setas, Page Up/Down, espaço, Home/End ou toque nos lados da tela: troca de slide.
   - V ou Enter: toca o vídeo do slide (o celular mostra a primeira imagem até o toque).
   - N: notas do orador. F: tela cheia.
   - O endereço guarda o slide (#5 = quinto slide), para voltar ao mesmo ponto. O slide de reserva
     (comparativo, escondido) só abre por #comparativo.
   ES5, como o resto do site. */
(function () {
  'use strict';

  var palco = document.getElementById('palco');
  var todos = [].slice.call(palco.querySelectorAll(':scope > section'));
  var visiveis = todos.filter(function (s) { return !s.hasAttribute('hidden'); });
  var atual = null;
  var posicao = document.getElementById('posicao');
  var painelNotas = document.getElementById('painel-notas');
  var textoNotas = document.getElementById('texto-notas');
  var botaoNotas = document.getElementById('botao-notas');

  // Escala: o slide de 1920×1080 ocupa o máximo da janela sem cortar
  function ajustarEscala() {
    var escala = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    palco.style.setProperty('--escala', String(escala));
  }

  // Número de cada slide no rodapé (o de reserva não conta) e nomes para o leitor de tela
  visiveis.forEach(function (s, i) {
    var num = s.querySelector('.rodape .num');
    if (num) num.textContent = String(i + 1);
  });
  todos.forEach(function (s) {
    s.setAttribute('aria-roledescription', 'slide');
    var titulo = s.querySelector('h1, h2, .ganho');
    s.setAttribute('aria-label', titulo ? titulo.textContent : s.id);
  });

  // Celular com vídeo: um botão "Tocar" por cima da primeira imagem
  todos.forEach(function (s) {
    var img = s.querySelector('img.celvideo[data-video]');
    if (!img) return;
    var botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'tocar';
    botao.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l11 7-11 7z"/></svg>Vídeo';
    botao.setAttribute('aria-label', 'Tocar o vídeo: ' + img.alt);
    botao.addEventListener('click', function (ev) { ev.stopPropagation(); tocarVideo(s); });
    img.addEventListener('click', function (ev) { ev.stopPropagation(); tocarVideo(s); });
    s.appendChild(botao);
  });

  function tocarVideo(s) {
    var video = s.querySelector('video.celvideo');
    if (!video) {
      var img = s.querySelector('img.celvideo[data-video]');
      if (!img) return;
      video = document.createElement('video');
      video.className = img.className;
      video.setAttribute('style', img.getAttribute('style') || '');
      video.src = img.getAttribute('data-video');
      video.poster = img.getAttribute('src');
      video.muted = true;               // os vídeos não têm som; mudo deixa tocar sem pedir permissão
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-label', img.alt);
      video.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (video.paused) video.play(); else video.pause();
      });
      img.parentNode.replaceChild(video, img);
      var botao = s.querySelector('.tocar');
      if (botao) botao.parentNode.removeChild(botao);
    }
    video.currentTime = video.ended ? 0 : video.currentTime;
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
  }

  function pararVideos(s) {
    [].forEach.call(s.querySelectorAll('video'), function (v) { v.pause(); });
  }

  function indiceDoEndereco() {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    if (/^\d+$/.test(h)) return Math.min(Math.max(parseInt(h, 10), 1), visiveis.length) - 1;
    for (var i = 0; i < todos.length; i++) if (todos[i].id === h) return todos[i];
    return 0;
  }

  function mostrar(alvo, gravar) {
    var s = typeof alvo === 'number' ? visiveis[alvo] : alvo;
    if (!s || s === atual) return;
    if (atual) { atual.classList.remove('atual'); pararVideos(atual); }
    atual = s;
    s.classList.add('atual');
    var n = visiveis.indexOf(s);
    posicao.textContent = n >= 0 ? (n + 1) + ' de ' + visiveis.length : 'Reserva';
    document.title = s.id === 'capa' ? 'Apresentação final · Vinculum' : (s.getAttribute('aria-label') || '') + ' · Apresentação · Vinculum';
    var aside = s.querySelector('aside.notas');
    textoNotas.textContent = aside ? aside.textContent.trim() : '';
    if (gravar !== false) {
      var novo = '#' + (n >= 0 ? n + 1 : s.id);
      if (location.hash !== novo) history.replaceState(null, '', novo);
    }
  }

  function andar(passo) {
    var n = visiveis.indexOf(atual);
    if (n < 0) n = visiveis.length;   // saindo da reserva: volta ao fim
    mostrar(Math.min(Math.max(n + passo, 0), visiveis.length - 1));
  }

  function alternarNotas() {
    var abrir = painelNotas.hidden;
    painelNotas.hidden = !abrir;
    botaoNotas.setAttribute('aria-pressed', abrir ? 'true' : 'false');
  }

  function telaCheia() {
    var d = document;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    } else {
      var e = d.documentElement;
      var pedir = e.requestFullscreen || e.webkitRequestFullscreen;
      if (pedir) pedir.call(e);
    }
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var naBarra = ev.target.closest && ev.target.closest('#controles');
    var k = ev.key;
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !naBarra)) { andar(1); ev.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { andar(-1); ev.preventDefault(); }
    else if (k === 'Home') { mostrar(0); ev.preventDefault(); }
    else if (k === 'End') { mostrar(visiveis.length - 1); ev.preventDefault(); }
    else if ((k === 'v' || k === 'V' || (k === 'Enter' && !naBarra))) { tocarVideo(atual); ev.preventDefault(); }
    else if (k === 'n' || k === 'N') alternarNotas();
    else if (k === 'f' || k === 'F') telaCheia();
  });

  // Toque ou clique: lado direito avança, lado esquerdo volta; deslizar também troca
  var inicioX = null;
  document.addEventListener('touchstart', function (ev) { inicioX = ev.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (ev) {
    if (inicioX === null) return;
    var dx = ev.changedTouches[0].clientX - inicioX;
    inicioX = null;
    if (Math.abs(dx) > 50) andar(dx < 0 ? 1 : -1);
  }, { passive: true });
  palco.addEventListener('click', function (ev) {
    if (ev.target.closest('a, button, video')) return;
    andar(ev.clientX > window.innerWidth / 3 ? 1 : -1);
  });

  document.getElementById('anterior').addEventListener('click', function () { andar(-1); });
  document.getElementById('proximo').addEventListener('click', function () { andar(1); });
  botaoNotas.addEventListener('click', alternarNotas);
  document.getElementById('botao-tela-cheia').addEventListener('click', telaCheia);

  // A barra aparece quando o mouse mexe e some sozinha depois de 2,5 s
  var tempoBarra = null;
  function mostrarBarra() {
    document.body.classList.add('mostrar-controles');
    clearTimeout(tempoBarra);
    tempoBarra = setTimeout(function () { document.body.classList.remove('mostrar-controles'); }, 2500);
  }
  document.addEventListener('mousemove', mostrarBarra);
  document.addEventListener('touchstart', mostrarBarra, { passive: true });

  window.addEventListener('resize', ajustarEscala);
  window.addEventListener('hashchange', function () { mostrar(indiceDoEndereco(), false); });
  ajustarEscala();
  mostrar(indiceDoEndereco());
  mostrarBarra();
})();
