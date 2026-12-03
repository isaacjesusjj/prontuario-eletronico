/* =========================================================
   sw.js — "service worker": deixa o Vinculum abrir sem internet.
   O navegador instala este arquivo na primeira visita ao site publicado (https)
   e, a partir daí, ele fica entre o site e a rede:
   - Com internet, tudo vem sempre da rede (a versão mais nova do site) e a
     resposta é guardada neste aparelho.
   - Sem internet, entrega a última cópia guardada.
   O que é guardado: só os arquivos do próprio site (HTML, CSS, JS, o JSON de
   demonstração, fontes e imagens). Nada de outro endereço passa por aqui: quando o
   banco (Supabase) for ligado, os dados dos pacientes vêm de lá e NUNCA ficam
   nesta cópia (LGPD: dado clínico não fica guardado fora do lugar dele).
   Quem registra este arquivo é o js/aplicativo.js.
   ========================================================= */
var CACHE = 'vinculum-2';   // trocar o número apaga as cópias antigas na próxima visita

// Guardados já na instalação, para abrir sem internet desde a primeira vez.
// Os scripts e o CSS são lidos do próprio index.html (ver arquivosDaPagina): não precisa manter a lista à mão.
var FIXOS = [
  './', 'demo/', 'manifest.webmanifest', 'dados/dados-iniciais.json',
  'fontes/public-sans-latin-wght-normal.woff2', 'fontes/public-sans-latin-ext-wght-normal.woff2',
  'img/logo-fcmsantacasa.png', 'img/logo-fcmsantacasa-branco.png', 'img/icone-192.png'
];

// Endereços dos <script src> e <link href> do index.html (só os do próprio site: sem ":" no endereço)
function arquivosDaPagina(html) {
  var lista = [];
  html.replace(/<(?:script|link)\b[^>]*\b(?:src|href)="([^":#]+)"/g, function (tudo, endereco) { lista.push(endereco); return tudo; });
  return lista;
}

// Só guarda resposta completa e do próprio site (nada de erro, redirecionamento ou outro endereço)
function guardavel(resp) { return resp && resp.ok && resp.type === 'basic' && !resp.redirected; }

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (cache) {
    return fetch('./', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .catch(function () { return ''; })
      .then(function (html) {
        var lista = FIXOS.concat(arquivosDaPagina(html));
        // um arquivo que falhar não impede a instalação (ele entra na cópia na próxima visita)
        return Promise.all(lista.map(function (endereco) {
          return fetch(endereco, { cache: 'no-store' })
            .then(function (r) { return guardavel(r) ? cache.put(endereco, r) : null; })
            .catch(function () { return null; });
        }));
      });
  }).then(function () { return self.skipWaiting(); }));   // a versão nova assume sem esperar fechar as abas
});

// Versão nova ativa: apaga as cópias de versões antigas
self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (nomes) {
    return Promise.all(nomes.filter(function (n) { return n.indexOf('vinculum-') === 0 && n !== CACHE; })
      .map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (ev) {
  var pedido = ev.request;
  if (pedido.method !== 'GET') return;                        // só leitura; gravações vão direto
  var url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;            // outro endereço (Supabase, VLibras): sem cópia
  if (url.pathname.slice(-6) === '/sw.js') return;            // o próprio service worker: o navegador cuida
  if (url.pathname.indexOf('/apresentacao/') !== -1) return;  // os slides da banca (vídeos grandes): sem cópia, e não trocam a página guardada do sistema
  var pagina = pedido.mode === 'navigate';                    // abrir o site (qualquer endereço da pasta)
  // Duas páginas: a do sistema ('./') e a da demonstração ('demo/', ver js/ambiente.js)
  var chave = pagina ? (/\/demo\/(index\.html)?$/.test(url.pathname) ? 'demo/' : './') : pedido;

  ev.respondWith(
    fetch(pedido)
      .then(function (resp) {
        if (guardavel(resp)) {
          var copia = resp.clone();
          caches.open(CACHE).then(function (cache) { cache.put(chave, copia); });
        }
        return resp;
      })
      .catch(function () {
        // sem internet: a última cópia guardada (ou o erro de rede, se nunca foi guardada)
        return caches.open(CACHE).then(function (cache) {
          return cache.match(chave, { ignoreSearch: true });
        }).then(function (guardada) { return guardada || Response.error(); });
      })
  );
});
