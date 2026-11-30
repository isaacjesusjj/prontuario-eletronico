"""Mede a primeira visita e a volta ao Vinculum, como um celular médio no 4G lento.

Uso:
  python ferramentas/medir_desempenho.py                      (site publicado no GitHub Pages)
  python ferramentas/medir_desempenho.py http://localhost:8000/

Perfis (os mesmos números do Lighthouse para "mobile"):
  - celular: 150 ms de latência, 1,6 Mbps de download, processador 4 vezes mais lento
  - computador: 40 ms, 10 Mbps, processador normal

Cada situação roda 3 vezes com o cache vazio (1ª visita) e 3 vezes com o cache cheio (volta);
o resultado é a mediana. "Tela pronta" é quando o título da primeira tela aparece (#app h1).
Também conta em quantas "levas" os scripts desceram: 1 leva = todos juntos (o certo, com defer);
30 levas = um depois do outro (o problema que o Bloco 9 corrigiu).

Usa o Playwright, o mesmo dos testes (pip install playwright && python -m playwright install chromium).
"""
import statistics
import sys

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "https://isaacjesusjj.github.io/prontuario-eletronico/"
PERFIS = {
    "celular (4G lento)": dict(latencia=150, download=1.6e6 / 8, upload=750e3 / 8, cpu=4, tela={"width": 390, "height": 844}),
    "computador": dict(latencia=40, download=10e6 / 8, upload=5e6 / 8, cpu=1, tela={"width": 1280, "height": 900}),
}
# Antes da página: guarda o maior elemento pintado (LCP) e a hora em que a primeira tela fica pronta
OBSERVAR = """
window.__lcp = 0;
new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
new MutationObserver(() => { if (!window.__pronto && document.querySelector('#app h1')) window.__pronto = performance.now(); })
  .observe(document, { childList: true, subtree: true });
"""
LER = """() => {
  const fcp = performance.getEntriesByName('first-contentful-paint')[0];
  const scripts = performance.getEntriesByType('resource').filter(r => r.initiatorType === 'script').sort((a, b) => a.startTime - b.startTime);
  // Uma "leva" nova começa quando um script só começa depois que o anterior terminou
  let levas = scripts.length ? 1 : 0;
  for (let i = 1; i < scripts.length; i++) if (scripts[i].startTime >= scripts[i - 1].responseEnd - 1) levas++;
  return { fcp: fcp ? fcp.startTime : 0, lcp: window.__lcp, pronto: window.__pronto || 0, levas: levas,
           kb: performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).reduce((t, r) => t + (r.transferSize || 0), 0) / 1024,
           pedidos: performance.getEntriesByType('resource').length + 1 };
}"""


def medir(nav, perfil, volta):
    cfg = PERFIS[perfil]
    ctx = nav.new_context(viewport=cfg["tela"], locale="pt-BR")
    pagina = ctx.new_page()
    pagina.add_init_script(OBSERVAR)
    cdp = ctx.new_cdp_session(pagina)
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": cfg["latencia"], "downloadThroughput": cfg["download"], "uploadThroughput": cfg["upload"]})
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": cfg["cpu"]})
    if volta:   # primeira visita só para encher o cache e registrar o service worker
        pagina.goto(URL, wait_until="load")
        pagina.wait_for_selector("#app h1", timeout=60000)
        pagina.wait_for_timeout(1500)
    pagina.goto(URL, wait_until="load")
    pagina.wait_for_selector("#app h1", timeout=60000)
    pagina.wait_for_timeout(800)
    resultado = pagina.evaluate(LER)
    ctx.close()
    return resultado


def main():
    print(f"Medindo {URL}\n")
    print(f"{'Situação':<34}{'1ª imagem':>11}{'Tela pronta':>13}{'LCP':>9}{'Levas':>7}{'Baixado':>10}")
    with sync_playwright() as pw:
        nav = pw.chromium.launch()
        for perfil in PERFIS:
            for volta in (False, True):
                rodadas = [medir(nav, perfil, volta) for _ in range(3)]
                med = {k: statistics.median(r[k] for r in rodadas) for k in ("fcp", "lcp", "pronto", "kb")}
                nome = f"{perfil}, {'volta (com cache)' if volta else '1ª visita'}"
                levas = rodadas[0]["levas"] if not volta else "-"
                print(f"{nome:<38}{med['fcp'] / 1000:>10.1f}s{med['pronto'] / 1000:>12.1f}s{med['lcp'] / 1000:>8.1f}s{levas:>7}{med['kb']:>8.0f}KB")
        nav.close()
    print("\nLevas: em quantas vezes os scripts desceram (1 = todos juntos). Referência do Google para LCP: até 2,5 s é bom.")


if __name__ == "__main__":
    main()
