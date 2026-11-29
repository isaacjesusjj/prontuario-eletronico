"""Gera os ícones do Vinculum como aplicativo (tela inicial do celular e do computador).

O desenho é o mesmo ícone da aba do navegador (index.html): dois anéis brancos, entrelaçados,
sobre o verde da FCMSCSP. Muda só o fundo, conforme o uso:

- icone-192.png e icone-512.png: quadrado de cantos arredondados (Android, Windows e Chrome).
- icone-maskable-512.png: verde até a borda. O Android recorta no formato do aparelho (círculo,
  gota...); os anéis cabem na "zona segura" (círculo de 80% no centro), então nada é cortado.
- icone-180.png: verde até a borda, para o iPhone e o iPad (o próprio iOS arredonda os cantos).

Rodar (na pasta do projeto), só quando o desenho mudar:  python ferramentas/gerar_icones.py
Usa o Playwright (o mesmo dos testes) para desenhar o SVG no Chrome e salvar o PNG em img/.
"""
from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
VERDE = "#007931"

# Mesmo desenho do ícone da aba (viewBox 64 x 64). "raio" é o arredondamento dos cantos do fundo.
def svg(raio):
    return (f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>"
            f"<rect width='64' height='64' rx='{raio}' fill='{VERDE}'/>"
            "<circle cx='25' cy='32' r='12.5' fill='none' stroke='#fff' stroke-width='5'/>"
            "<circle cx='39' cy='32' r='12.5' fill='none' stroke='#fff' stroke-width='5'/></svg>")

ICONES = [
    ("icone-192.png", 192, 14),
    ("icone-512.png", 512, 14),
    ("icone-maskable-512.png", 512, 0),
    ("icone-180.png", 180, 0),
]

with sync_playwright() as p:
    nav = p.chromium.launch()
    for nome, lado, raio in ICONES:
        pagina = nav.new_page(viewport={"width": lado, "height": lado})
        # fundo transparente: os cantos arredondados ficam vazados no PNG
        pagina.set_content(f"<html><body style='margin:0;background:transparent'>"
                           f"<img src=\"data:image/svg+xml,{svg(raio).replace('#', '%23')}\" width='{lado}' height='{lado}' style='display:block'></body></html>")
        pagina.wait_for_function("document.images[0].complete")
        pagina.screenshot(path=str(RAIZ / "img" / nome), omit_background=True)
        pagina.close()
        print(f"img/{nome} ({lado} x {lado})")
    nav.close()
