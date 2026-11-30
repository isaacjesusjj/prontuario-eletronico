# Desempenho da primeira visita (Bloco 9)

Medido em 29/11/2026 no site publicado (GitHub Pages) e numa cópia local com compressão gzip, igual à do GitHub Pages. Para medir de novo: `python ferramentas/medir_desempenho.py` (site publicado) ou `python ferramentas/medir_desempenho.py http://localhost:8000/`.

## Problema

Num celular médio com 4G lento, a primeira visita levava **6,7 s** até a tela aparecer pronta. O tamanho não explica esse tempo: são 278 KB, que nessa conexão descem em cerca de 1,4 s.

A causa estava na ordem de download. Os 30 scripts desciam **um de cada vez**: cada um só começava quando o anterior terminava, cerca de 200 ms cada. Normalmente o navegador lê a página adiante e pede todos os scripts juntos (a "busca antecipada"). Mas a política de segurança declarada no `<head>` (`<meta http-equiv="Content-Security-Policy">`) desliga essa busca no Chrome. Sem a busca, cada `<script>` parava a leitura da página até chegar.

## Valor

A primeira visita é a de quem chega à clínica pela primeira vez, muitas vezes pelo celular: a pessoa que procura atendimento e o estagiário no primeiro dia. A meta do Google para o maior elemento da tela (LCP) é **até 2,5 s**.

## Evidência

O site agora usa `defer` em todos os scripts. Com `defer`, o navegador baixa os 30 scripts juntos e roda todos na mesma ordem, depois de ler a página. O código não mudou: os scripts continuam clássicos e carregados em ordem, sem etapa de montagem ("sem build").

Celular médio, 4G lento (150 ms de latência, 1,6 Mbps, processador 4 vezes mais lento), mediana de 3 rodadas com o cache vazio:

| | 1ª imagem | Tela pronta | Maior elemento (LCP) | Scripts desceram em |
|---|---|---|---|---|
| Antes (site publicado) | 0,5 s | **6,7 s** | 7,3 s | 30 levas |
| Depois (cópia local com gzip) | 0,6 s | **1,9 s** | 2,6 s | 1 leva |

- **Volta ao site, com cache:** tela pronta em 0,3 s, antes e depois, graças ao service worker.
- **No computador:** a primeira visita foi de 2,1 s para 0,4 s.

O que foi testado e ficou de fora:

| Tentativa | Resultado |
|---|---|
| Juntar e comprimir os scripts num arquivo só | Não foi preciso. Era a ideia original do bloco, mas exigiria uma etapa de montagem, contra a regra do projeto. Com `defer` e HTTP/2, os 30 arquivos já descem juntos. |
| Avisar antes da fonte e do logotipo (`<link rel="preload">`) | Não melhorou a tela pronta e atrasou a primeira imagem em 0,2 s (disputa a conexão com a folha de estilo). |
| Tirar a política de segurança do `<head>` | Também resolvia, mas a política protege o site. O `defer` resolve sem abrir mão dela. |

O LCP fica cerca de 0,6 s depois da tela pronta por causa da animação de boas-vindas: o navegador só conta o elemento quando ele aparece por inteiro. Com "reduzir movimento" ligado, o LCP cai para perto da tela pronta.

O teste do site (`desempenho`) confere duas coisas: que todo script tem `defer`, e que, com a rede lenta, os scripts descem juntos (no máximo 2 levas; antes eram 30). Se alguém tirar o `defer`, o teste falha.

## Próximo passo

- Medir no site publicado depois desta mudança e atualizar a tabela, com `python ferramentas/medir_desempenho.py`.
- **Com o banco ligado (Supabase):** a primeira tela depende também da resposta do servidor em São Paulo. Medir de novo nessa hora.
- **Se as telas crescerem muito:** ainda dá para carregar só as telas do perfil de quem entrou, sem montagem.
