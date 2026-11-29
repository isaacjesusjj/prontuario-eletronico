"""Gera as capturas de tela que aparecem na janela de instalação do aplicativo (manifest.webmanifest).

No Android e no computador, o navegador mostra essas imagens quando a pessoa vai instalar o Vinculum
(como as fotos de uma loja de aplicativos). São feitas com as contas de demonstração (dados fictícios)
e com o modo discreto ligado, para nenhum nome de paciente aparecer, mesmo sendo fictício.

Rodar (na pasta do projeto), quando o visual mudar:  python ferramentas/gerar_capturas.py
Usa o Playwright (o mesmo dos testes). Saída: img/captura-entrada.jpg, captura-painel.jpg e captura-agenda.jpg.
"""
import functools
import http.server
import json
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
SENHA = json.loads((RAIZ / "dados" / "dados-iniciais.json").read_text(encoding="utf-8"))["_meta"]["senhaDemonstracao"]


class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def entrar(p, base, login):
    p.goto(base + "#/entrar")
    p.wait_for_selector("#lg-usuario")
    p.fill("#lg-usuario", login)
    p.fill("#lg-senha", SENHA)
    p.click("#lg-entrar")
    p.wait_for_function("() => location.hash !== '#/entrar'", timeout=15000)
    if p.evaluate("location.hash") == "#/termo":   # primeiro acesso: aceita o termo de sigilo
        p.check("#tm-ok")
        p.click('[data-acao="aceitar-termo"]')
        p.wait_for_function("() => location.hash !== '#/termo'")
    # modo discreto: só as iniciais dos pacientes
    p.click("#botao-conta")
    p.click('#menu-conta [data-acao="modo-discreto"]')
    p.keyboard.press("Escape")


def foto(p, nome):
    p.wait_for_timeout(400)   # fontes e desenho prontos (as animações ficam desligadas: reduced_motion)
    # sem o aviso flutuante ("Modo discreto ligado") e sem o contorno de foco do teclado na foto
    p.evaluate("() => { document.getElementById('toast').classList.remove('visivel'); if (document.activeElement) document.activeElement.blur(); }")
    p.screenshot(path=str(RAIZ / "img" / nome), type="jpeg", quality=82)
    print(f"img/{nome}")


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Silencioso, directory=str(RAIZ)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://localhost:{srv.server_address[1]}/"
with sync_playwright() as pw:
    nav = pw.chromium.launch()
    # Celular: 390 x 844 com densidade 2 = 780 x 1688 (o tamanho declarado no manifesto)
    cel = nav.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="pt-BR", reduced_motion="reduce")
    p = cel.new_page()
    p.goto(base + "#/entrar")
    p.wait_for_selector("#lg-usuario")
    foto(p, "captura-entrada.jpg")
    entrar(p, base, "bia.estagiaria")
    p.evaluate("location.hash = '#/painel'")
    foto(p, "captura-painel.jpg")
    cel.close()
    # Computador: 1280 x 800
    pc = nav.new_context(viewport={"width": 1280, "height": 800}, locale="pt-BR", reduced_motion="reduce")
    p = pc.new_page()
    entrar(p, base, "bia.estagiaria")
    p.evaluate("location.hash = '#/agenda'")
    foto(p, "captura-agenda.jpg")
    nav.close()
srv.shutdown()
