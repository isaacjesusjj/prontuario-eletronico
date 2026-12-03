"""Gera demo/index.html, a página do endereço de demonstração (…/prontuario-eletronico/demo/).

O site tem dois endereços com o mesmo código (js/ambiente.js):
- a raiz: o sistema da clínica (com o banco ligado, dados reais e sem contas de demonstração);
- /demo/: a demonstração, sempre com os dados fictícios do JSON no navegador e as contas à vista.

A página da demonstração é o index.html com três diferenças:
1. <html data-ambiente="demo">, que liga o modo de demonstração;
2. os arquivos (css, js, imagens) apontam uma pasta acima ("../js/...");
3. sem o manifesto: quem instala o aplicativo instala o sistema da clínica, não a demonstração.

Rodar depois de mudar o index.html:   python ferramentas/gerar_demo.py
Conferir sem gravar (o teste do site usa): python ferramentas/gerar_demo.py --conferir
"""
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DESTINO = RAIZ / "demo" / "index.html"


def gerar():
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    trocas = [
        ('<html lang="pt-BR">', '<html lang="pt-BR" data-ambiente="demo">'),
        ("<title>Vinculum · Prontuário da Clínica-Escola</title>", "<title>Vinculum · Demonstração</title>"),
    ]
    for velho, novo in trocas:
        assert html.count(velho) == 1, f"index.html mudou: não achei {velho!r}"
        html = html.replace(velho, novo)
    # Sem o manifesto (e o comentário dele): o aplicativo instalado é sempre o sistema da clínica
    html, n = re.subn(r'  <!-- Aplicativo:[^\n]*-->\n  <link rel="manifest" href="manifest.webmanifest">\n', "", html)
    assert n == 1, "index.html mudou: não achei o <link rel=\"manifest\">"
    # Arquivos do próprio site: uma pasta acima (endereços sem ":" e sem "#", como no sw.js)
    html = re.sub(r'\b(src|href)="(?![a-z]+:|#|/|\.\./)([^"]+)"', r'\1="../\2"', html)
    aviso = ("<!-- GERADO por ferramentas/gerar_demo.py a partir do index.html: não edite aqui.\n"
             "     Endereço de demonstração (dados fictícios, só no navegador; nunca usa o banco). Ver js/ambiente.js. -->\n")
    return html.replace("<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + aviso, 1)


if __name__ == "__main__":
    novo = gerar()
    if "--conferir" in sys.argv:
        atual = DESTINO.read_text(encoding="utf-8") if DESTINO.exists() else ""
        if atual != novo:
            print("demo/index.html está desatualizado: rode python ferramentas/gerar_demo.py")
            sys.exit(1)
        print("demo/index.html em dia")
    else:
        DESTINO.parent.mkdir(exist_ok=True)
        DESTINO.write_text(novo, encoding="utf-8")
        print("gerado:", DESTINO.relative_to(RAIZ))
