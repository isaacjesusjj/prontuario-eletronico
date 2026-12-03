"""Testes automatizados do Vinculum (interface, regras, validadores e acessibilidade).

Abre o site num navegador de verdade (Playwright + Chrome), entra com cada perfil e confere
as regras do prontuário, os validadores, a segurança e a acessibilidade (axe-core, WCAG 2.2 AA).

Preparar (uma vez):  pip install playwright && python -m playwright install chromium
                     cd testes && npm install           (baixa o axe-core)
Rodar, na pasta do projeto:  python testes/testar_site.py
Resultado: na tela e em testes/resultado-testes.md
"""
import functools
import http.server
import json
import os
import random
import re
import shutil
import sys
import threading
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parent.parent
AXE = RAIZ / "testes" / "node_modules" / "axe-core" / "axe.min.js"
SENHA = "demonstracao2026"
DADOS = json.loads((RAIZ / "dados" / "dados-iniciais.json").read_text(encoding="utf-8"))
resultados, erros_console, axe_resumo = [], [], []
dialogos = []   # textos dos diálogos de confirmação do Vinculum, na ordem em que apareceram


def conferir(grupo, nome, ok, detalhe=""):
    resultados.append((grupo, nome, bool(ok), detalhe))
    print(f"{'✓' if ok else '✗'} [{grupo}] {nome}" + (f" — {detalhe}" if detalhe else ""))


class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def servidor():
    manipulador = functools.partial(Silencioso, directory=str(RAIZ))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), manipulador)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://localhost:{srv.server_address[1]}/"


def cpf_novo():
    usados = {p["cpf"] for p in DADOS["pacientes"]} | {i["cpf"] for i in DADOS["inscricoes"]}
    while True:
        n = [random.randint(0, 9) for _ in range(9)]
        for _ in range(2):
            d = (sum(v * (len(n) + 1 - i) for i, v in enumerate(n)) * 10) % 11
            n.append(0 if d == 10 else d)
        c = "".join(map(str, n))
        if c not in usados and len(set(c)) > 1:
            return c


class Sessao:
    def __init__(self, navegador, base, grupo, **kw):
        # bypass_csp: só para o teste poder injetar o axe-core; o site em si continua com a política de segurança
        opcoes = dict(viewport={"width": 1280, "height": 900}, locale="pt-BR", timezone_id="America/Sao_Paulo", bypass_csp=True)
        opcoes.update(kw)
        self.ctx = navegador.new_context(**opcoes)
        self.base, self.grupo = base, grupo
        # Links externos (WhatsApp) respondem com uma página vazia: o teste confere o endereço, sem sair para a internet
        self.ctx.route("https://wa.me/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>wa</title>"))
        self.p = self.ctx.new_page()
        self.p.on("console", lambda m: erros_console.append((grupo, m.text)) if m.type == "error" else None)
        self.p.on("pageerror", lambda e: erros_console.append((grupo, str(e))))
        self.p.on("dialog", lambda d: d.accept())

    def abrir(self, rota=""):
        self.p.goto(self.base + rota)
        self.p.wait_for_selector("#app h1")

    def ir(self, rota):
        self.p.evaluate("r => { location.hash = r; }", rota)
        self.p.wait_for_timeout(150)

    def h1(self):
        return self.p.locator("#app h1").first.inner_text()

    def toast(self):
        return self.p.locator("#toast").inner_text()

    def js(self, codigo, arg=None):
        return self.p.evaluate(codigo, arg)

    def mostrar(self, seletor):
        # Deixa o alvo à vista, como a pessoa faria antes de mexer nele:
        # - formulário em etapas (triagem, inscrição): vai até a etapa pela faixa de etapas. Para a frente, o site
        #   confere as etapas do caminho e para na primeira com erro: aí o alvo continua escondido (devolve False);
        # - seção recolhida ("Ver mais", "Mais ações", "Exportar": <details> fechado): abre tocando no título
        #   (se o alvo é o próprio título, abre só as seções de fora dele).
        alvo = self.p.locator(seletor).first
        if not alvo.count():
            return True
        n = alvo.evaluate("e => { const s = e.closest('.em-etapas section.etapa[hidden]'); return s ? [s.closest('.em-etapas').id, s.dataset.etapa] : null; }")
        if n:
            self.p.click('#%s .etapas [data-para="%s"]' % tuple(n))
            self.p.wait_for_timeout(100)
            if not alvo.is_visible():
                return False
        if not alvo.is_visible():
            alvo.evaluate("""e => { let d = (e.tagName === 'SUMMARY' ? e.parentElement.parentElement : e.parentElement);
                d = d && d.closest('details:not([open])');
                while (d) { d.querySelector(':scope > summary').click(); d = d.parentElement && d.parentElement.closest('details:not([open])'); } }""")
        return True

    def preencher(self, seletor, valor):
        if self.mostrar(seletor):
            self.p.locator(seletor).first.fill(valor)

    def escolher(self, seletor, valor):
        if self.mostrar(seletor):
            self.p.locator(seletor).first.select_option(valor)

    def marcar(self, seletor, sim=True):
        if self.mostrar(seletor):
            (self.p.locator(seletor).first.check if sim else self.p.locator(seletor).first.uncheck)()

    def etapa(self):
        return self.js("PEP.form.etapaAtual()")

    def continuar(self):
        # "Continuar" (ou "Concluir") da etapa que está à vista
        self.clicar('.em-etapas section.etapa:not([hidden]) .etapa-botoes > :last-child')

    def clicar(self, seletor, confirmar=True):
        alvo = self.p.locator(seletor).first
        # Preferências e "Sair" ficam no menu da conta (botão do topo): abre o menu antes, como a pessoa faria
        if alvo.count() and not alvo.is_visible() and alvo.evaluate("e => !!e.closest('#menu-conta')"):
            self.p.click("#botao-conta")
        if not self.mostrar(seletor):
            return   # a triagem parou numa etapa com erro antes de chegar ao botão (a pessoa veria o erro)
        alvo.click()
        self.p.wait_for_timeout(150)
        if confirmar is not None:
            self.responder_dialogo(confirmar)

    def responder_dialogo(self, confirmar=True):
        # Ações difíceis de desfazer abrem o diálogo do Vinculum (#dialogo): guarda o texto e confirma
        # (ou cancela), como a pessoa faria
        if self.p.locator("#dialogo[open] #id-segredo").count():
            # Ação sensível: confirma a identidade com a senha (ou o código do app, para quem tem MFA)
            dialogos.append(self.p.locator("#dialogo").inner_text())
            if not confirmar:
                self.p.click('#dialogo [data-resposta="nao"]')
                return
            segredo = self.js("""async (senha) => { const u = PEP.estado.usuarioAtual();
                return u.mfaAtivo ? await PEP.seguranca.codigoTotp(u.mfaSegredo, Date.now() + 30000) : senha; }""", SENHA)
            self.p.fill("#id-segredo", segredo)
            self.p.click('#dialogo [type="submit"]')
            self.p.wait_for_timeout(1200)
            return
        if self.p.locator("#dialogo[open]").count():
            dialogos.append(self.p.locator("#dialogo").inner_text())
            self.p.click('#dialogo [data-resposta="%s"]' % ("sim" if confirmar else "nao"))
            self.p.wait_for_timeout(150)

    def entrar(self, login, senha=SENHA, aceitar=True):
        self.abrir("#/entrar")
        self.p.fill("#lg-usuario", login)
        self.p.fill("#lg-senha", senha)
        self.p.click("#lg-entrar")
        self.p.wait_for_function("() => location.hash !== '#/entrar' || !document.getElementById('login-erro').hidden", timeout=15000)
        self.p.wait_for_timeout(150)
        if aceitar and self.p.evaluate("location.hash") == "#/termo":
            self.p.check("#tm-ok")
            self.clicar('[data-acao="aceitar-termo"]')
            self.p.wait_for_timeout(80)
        self.pular_abertura()

    def pular_abertura(self):
        # A abertura do login (marcas do Vinculum e da Faculdade, 1,5 s) é pulada com um toque, como a pessoa
        # faria; a etapa "abertura_do_login" confere a abertura inteira
        self.p.evaluate("() => { const a = document.getElementById('abertura'); if (a) a.click(); }")

    def sair(self):
        self.clicar('[data-acao="sair"]')

    def justificar(self, caso, motivo="responsabilidade-tecnica"):
        # Técnica: registra o motivo do acesso ao conteúdo clínico do caso (se ainda não tiver)
        self.ir(f"#/caso/{caso}")
        if self.p.locator("#form-justificativa").count():
            self.p.check(f"#jt-motivo-{motivo}")
            self.clicar('[data-acao="justificar-acesso"]')
            self.p.wait_for_timeout(150)

    def axe(self, nome, regras=None):
        if not AXE.exists():   # sem o axe-core instalado (cd testes && npm install), a checagem falha em vez de sumir
            conferir("Acessibilidade", f"{self.grupo} · {nome}: axe-core instalado em testes/node_modules", False, str(AXE))
            return
        if not self.p.evaluate("typeof window.axe !== 'undefined'"):
            self.p.add_script_tag(path=str(AXE))
        opcoes = {"runOnly": {"type": "rule", "values": regras}} if regras else {"runOnly": {"type": "tag", "values": ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]}}
        # Confere a tela parada e do começo: espera as animações (js/movimento.js) terminarem e volta ao topo.
        # No meio de uma animação o texto ainda está esmaecendo (contraste que ninguém lê), e com a página rolada
        # o axe-core acusa como "coberto" o que só passou por baixo do topo fixo naquele instante.
        self.esperar_animacoes()
        self.p.evaluate("() => window.scrollTo(0, 0)")
        violacoes = self.p.evaluate("async (o) => (await axe.run(document, o)).violations.map(v => v.id + ' (' + v.nodes.length + '): ' + v.nodes[0].target.join(' '))", opcoes)
        axe_resumo.append((self.grupo, nome, violacoes))
        conferir("Acessibilidade", f"{self.grupo} · {nome}: sem violações WCAG A/AA", not violacoes, "; ".join(violacoes)[:300])

    def esperar_animacoes(self):
        # Espera as animações em andamento terminarem (as sem fim, como um "carregando" girando, ficam de fora)
        self.p.evaluate("""() => Promise.all(document.getAnimations()
            .filter(a => a.effect && a.effect.getComputedTiming().endTime !== Infinity)
            .map(a => a.finished.catch(() => null)))""")

    def fechar(self):
        self.ctx.close()


def publico(nav, base):
    s = Sessao(nav, base, "Visitante")
    s.abrir()
    conferir("Público", "página inicial abre e o título da aba é neutro", "Entrar" in s.p.title() and "Paciente" not in s.p.title(), s.p.title())
    s.p.keyboard.press("Tab")
    conferir("Acessibilidade", "primeiro Tab vai para 'Pular para o conteúdo'", s.js("document.activeElement.className") == "pular")
    s.p.keyboard.press("Enter")
    s.p.wait_for_timeout(100)
    conferir("Acessibilidade", "o link de pular leva o foco ao conteúdo sem mudar o endereço (as rotas usam o #)",
             s.js("document.activeElement.id") == "app" and s.js("location.hash") in ("", "#/entrar") and "Vinculum" in s.h1(), s.js("location.hash"))
    for rota, nome in [("#/entrar", "Entrar"), ("#/inscricao", "Fila de espera"), ("#/sobre", "Sobre"), ("#/privacidade", "Aviso de privacidade"),
                       ("#/termos", "Termos de uso"), ("#/acessibilidade", "Acessibilidade"), ("#/regras", "Regras e leis"), ("#/acesso/token-falso", "Link inválido")]:
        s.ir(rota)
        s.axe(nome)
    conferir("Público", "link de leitura inexistente mostra 'Link indisponível'", s.h1() == "Link indisponível")
    # Texto de tela sem travessão no meio da frase (sinal de texto escrito por máquina); "—" sozinho
    # numa célula vazia é outro assunto (vira "sem registro")
    com_travessao = []
    for rota in ("#/entrar", "#/inscricao", "#/sobre", "#/privacidade", "#/termos", "#/acessibilidade", "#/regras"):
        s.ir(rota)
        if s.js("[...document.querySelectorAll('#app *')].some(e => [...e.childNodes].some(n => n.nodeType === 3 && /\\S\\s*—|—\\s*\\S/.test(n.textContent)))"):
            com_travessao.append(rota)
    conferir("Público", "telas públicas sem travessão no meio das frases", not com_travessao, ", ".join(com_travessao))
    com_parenteses = []
    for rota in ("#/entrar", "#/inscricao", "#/sobre", "#/privacidade", "#/termos", "#/acessibilidade", "#/regras"):
        s.ir(rota)
        if s.js("/[A-Za-zÀ-ú]\\((a|as|o|os)\\)/.test(document.getElementById('app').innerText)"):
            com_parenteses.append(rota)
    conferir("Público", "textos sem \"(a)\" para marcar gênero (\"Quer atendimento?\", \"Supervisão\")", not com_parenteses, ", ".join(com_parenteses))
    s.ir("#/regras")
    conferir("Público", "na matriz de regras, a coluna sem teste diz \"Não se aplica\" em vez de \"—\"",
             s.p.locator('#app td:text-is("—")').count() == 0 and s.p.locator('#app td:text-is("Não se aplica")').count() >= 1)
    # A matriz "Regras e leis" diz onde ver cada regra: o menu citado precisa existir com esse nome
    s.ir("#/regras")
    regras_txt = s.p.locator("#app").inner_text()
    antigos = [t for t in ("Pedidos LGPD", "Técnico →", "Acesso do paciente", "Estudantes e contas", "Grupos de estágio") if t in regras_txt]
    conferir("Público", "a tela \"Regras e leis\" só cita caminhos de menu que existem", not antigos, ", ".join(antigos))
    conferir("Público", "nenhum recurso de terceiros carregado na abertura", s.js("performance.getEntriesByType('resource').every(r => r.name.startsWith(location.origin))"),
             "fontes servidas pelo próprio site")

    # ---------- Fila de espera e validadores ----------
    s.ir("#/inscricao")
    topo = s.p.locator("#app > .aviso")
    conferir("Inscrição", "no topo da inscrição, só o aviso de urgência, em uma linha (CVV 188 e SAMU 192)",
             topo.count() == 1 and "188" in topo.inner_text() and "192" in topo.inner_text() and topo.bounding_box()["height"] < 60, str(round(topo.bounding_box()["height"])) + " px")
    conferir("Inscrição", "a inscrição tem 2 etapas (Seus dados, O atendimento) e começa na primeira",
             s.etapa() == 1 and s.p.locator("#form-inscricao .etapas button").count() == 2 and s.p.is_visible("#f-nome") and not s.p.is_visible("#f-resumo"))
    s.continuar()
    conferir("Validadores", "fila: continuar vazio marca os campos obrigatórios da etapa e não avança",
             s.p.locator('[aria-invalid="true"]').count() >= 4 and s.etapa() == 1, f"{s.p.locator('[aria-invalid=true]').count()} campos")
    conferir("Acessibilidade", "erro ligado ao campo por aria-describedby", "f-nome-erro" in (s.p.get_attribute("#f-nome", "aria-describedby") or ""))
    conferir("Acessibilidade", "o foco vai para o primeiro campo com erro", s.js("document.activeElement.id") == "f-nome")
    s.p.fill("#f-nome", "Maria Teste")
    s.p.fill("#f-nasc", "1990-05-10")
    conferir("Inscrição", "adulto: o campo do responsável legal não aparece", not s.p.is_visible("#f-resp"))
    s.p.fill("#f-cpf", "123.456.789-00")
    s.p.fill("#f-tel", "(11) 1234-5")
    s.p.press("#f-tel", "Enter")   # Enter na etapa 1 = "Continuar" (confere a etapa)
    conferir("Validadores", "CPF com dígito verificador errado é recusado", "CPF inválido" in s.p.locator("#f-cpf-erro").inner_text())
    conferir("Validadores", "telefone incompleto é recusado", s.p.locator("#f-tel-erro").count() == 1 and s.etapa() == 1)
    conferir("Validadores", "máscara de CPF aplicada na digitação", s.p.input_value("#f-cpf") == "123.456.789-00")
    p05 = next(p for p in DADOS["pacientes"] if p["id"] == "p05")
    s.p.fill("#f-cpf", p05["cpf"])
    s.p.fill("#f-tel", "11912345678")
    s.continuar()
    conferir("Inscrição", "com os dados certos, vai para a etapa 2 e o foco vai ao título dela", s.etapa() == 2 and s.js("document.activeElement.id") == "f-etapa-2")
    conferir("LGPD", "formulário público avisa que é protótipo (nenhuma clínica recebe a inscrição) e indica a rede, antes de enviar",
             "Nenhuma clínica recebe esta inscrição" in s.p.locator("#app").inner_text() and "CAPS" in s.p.locator("#app").inner_text())
    s.axe("Inscrição · etapa 2")
    s.p.fill("#f-resumo", "Ansiedade")
    s.clicar('#form-inscricao button[type="submit"]')
    conferir("Inscrição", "sem marcar o aviso de privacidade, a mensagem diz o que fazer", "marque esta caixa" in s.p.locator("#f-ciente-erro").inner_text())
    s.p.check("#f-ciente")
    antes = s.js("PEP.db.inscricoes.length")
    s.clicar('#form-inscricao button[type="submit"]')
    msg = s.p.locator("#app").inner_text()
    conferir("CPF", "CPF já cadastrado: o formulário público mostra a mesma mensagem de sucesso (não revela)", s.js("location.hash") == "#/inscricao-ok" and "já tiver cadastro" in msg)
    nova = s.js("PEP.db.inscricoes[PEP.db.inscricoes.length - 1]")
    conferir("CPF", "a duplicidade fica marcada só para a equipe", s.js("PEP.db.inscricoes.length") == antes + 1 and (nova.get("duplicidade") or {}).get("id") == "p05", json.dumps(nova.get("duplicidade")))
    s.ir("#/inscricao")
    s.p.fill("#f-nome", "Joao Menor")
    s.p.fill("#f-nasc", "2015-03-03")
    s.p.check("#f-semcpf")
    s.p.fill("#f-tel", "11912345678")
    conferir("LGPD", "menor de 18: o campo do responsável legal aparece", s.p.is_visible("#f-resp"))
    s.continuar()
    conferir("LGPD", "menor de 18: sem o responsável, a etapa 1 não avança", s.p.locator("#f-resp-erro").count() == 1 and s.etapa() == 1)
    conferir("Validadores", "'Não tenho CPF' desativa o campo de CPF", s.p.is_disabled("#f-cpf"))
    s.p.fill("#f-resp", "Ana Responsavel")
    s.continuar()
    s.p.fill("#f-resumo", "Adaptação na escola")
    s.p.check("#f-ciente")
    s.clicar('#form-inscricao button[type="submit"]')
    conferir("LGPD", "menor de 18: exige a autorização do responsável", s.p.locator("#f-respok-erro").count() == 1)
    s.p.check("#f-respok")
    s.clicar('#form-inscricao button[type="submit"]')
    conferir("LGPD", "menor com responsável autorizado entra na fila", s.js("location.hash") == "#/inscricao-ok")
    conferir("Auditoria", "inscrição registrada na auditoria sem nome (só o id)", s.js("PEP.db.auditoria[PEP.db.auditoria.length-1].alvo").startswith("ins-"))

    # ---------- Login ----------
    usuarios = s.js("PEP.db.usuarios")
    conferir("Senha", "nenhuma senha guardada em texto; todas como hash PBKDF2 com 600 mil iterações",
             all("senha" not in u and u["senhaHash"].startswith("pbkdf2-sha256$600000$") for u in usuarios))
    s.ir("#/entrar")
    for i in range(5):
        s.p.fill("#lg-usuario", "bia.estagiaria")
        s.p.fill("#lg-senha", "senha-errada-123456")
        s.p.click("#lg-entrar")
        s.p.wait_for_function("() => !document.getElementById('login-erro').hidden && document.getElementById('lg-entrar').textContent === 'Entrar'", timeout=15000)
        if i == 0:
            conferir("Senha", "senha errada: mensagem genérica (não diz se errou usuário ou senha)", s.p.locator("#login-erro").inner_text() == "Usuário ou senha incorretos.")
        s.p.evaluate("document.getElementById('login-erro').hidden = true")
    s.p.fill("#lg-usuario", "bia.estagiaria")
    s.p.fill("#lg-senha", SENHA)
    s.p.click("#lg-entrar")
    s.p.wait_for_function("() => !document.getElementById('login-erro').hidden", timeout=15000)
    conferir("Senha", "5 erros bloqueiam o login, mesmo com a senha certa depois", "Muitas tentativas" in s.p.locator("#login-erro").inner_text())
    conferir("Auditoria", "tentativas registradas sem gravar a senha digitada",
             s.js("PEP.db.auditoria.filter(a => a.acao === 'Tentativa de login sem sucesso').length") >= 5 and "senha-errada" not in json.dumps(s.js("PEP.db.auditoria")))
    s.fechar()


def estagiaria(nav, base):
    s = Sessao(nav, base, "Estagiária Bia")
    s.entrar("bia.estagiaria", aceitar=False)
    conferir("LGPD", "primeiro acesso: termo de sigilo antes de tudo (Res. CFP 05/2025, art. 10, III)", s.js("location.hash") == "#/termo" and s.js("document.getElementById('menu').innerHTML") == "")
    s.ir("#/casos")
    conferir("LGPD", "sem aceitar o termo, não navega", s.js("location.hash") == "#/termo")
    s.clicar('[data-acao="aceitar-termo"]')
    conferir("LGPD", "aceitar exige marcar a caixa", s.p.locator("#tm-ok-erro").count() == 1)
    s.p.check("#tm-ok")
    s.clicar('[data-acao="aceitar-termo"]')
    conferir("LGPD", "aceite registrado com versão e data", s.js("location.hash") == "#/painel" and s.js("PEP.db.aceites.some(a => a.usuarioId === 'u-est1' && a.termo === 'sigilo' && a.versao)"))
    conferir("Senha", "sessão fica no sessionStorage (acaba ao fechar a aba)", s.js("!!sessionStorage.getItem('vinculo-sessao-v2') && !localStorage.getItem('vinculo-sessao-v2')"))
    s.axe("Painel")
    s.ir("#/casos")
    conferir("Permissões", "estagiária vê só os casos da própria dupla", s.p.locator("a.cartao-link").count() == 2)
    conferir("Permissões", "os casos encerrados da dupla ficam recolhidos no fim (os do semestre anterior, de outra equipe, não aparecem)",
             s.p.locator(".casos-encerrados summary").inner_text() == "Casos encerrados (2)" and s.p.locator(".casos-encerrados").get_attribute("open") is None
             and s.js("[...document.querySelectorAll('.casos-encerrados a')].map(a => a.getAttribute('href'))") == ["#/caso/h-c09", "#/caso/h-c10"])
    s.ir("#/caso/c04")
    conferir("Permissões", "caso de outra dupla: acesso negado", s.h1() == "Acesso não permitido")
    conferir("Mensagens", "acesso negado diz o próximo passo (estagiária: falar com o supervisor)", "fale com o seu supervisor" in s.p.locator("#app .aviso.perigo").first.inner_text())
    conferir("Auditoria", "tentativa negada fica na auditoria", s.js("PEP.db.auditoria[PEP.db.auditoria.length-1].acao") == "Tentativa de acesso negada ao prontuário")
    for aba in ["resumo", "evolucoes", "sessoes", "documentos", "restrita", "supervisao", "encerramento"]:
        s.ir(f"#/caso/c01/{aba}")
        s.axe(f"Caso · {aba}")
    conferir("Acessibilidade", "título da aba no prontuário não leva nome do paciente", "Paciente" not in s.p.title(), s.p.title())

    # Evolução
    s.ir("#/caso/c01/evolucoes")
    s.clicar("details.cartao summary")
    s.p.fill("#nova-texto", "curto")
    conferir("Evolução", "contador mostra os caracteres usados e o limite", s.p.locator("#nova-texto-contador").inner_text() == "5 de 5000 caracteres")
    s.clicar('[data-acao="nova-evolucao"][data-modo="enviar"]')
    conferir("Validadores", "evolução muito curta é recusada", s.p.locator("#nova-texto-erro").count() == 1)
    s.js("() => { document.getElementById('nova-texto').value = 'x'.repeat(5001); }")  # passa por cima do maxlength
    s.clicar('[data-acao="nova-evolucao"][data-modo="rascunho"]')
    conferir("Validadores", "evolução acima do limite de caracteres é recusada", "no máximo 5000" in s.p.locator("#nova-texto-erro").inner_text())
    s.p.fill("#nova-texto", "Sessão de teste. Tema: rotina de sono. Intervenção: psicoeducação. Plano: registro diário.")
    s.clicar('[data-acao="nova-evolucao"][data-modo="enviar"]')
    nova = s.js("PEP.db.evolucoes[PEP.db.evolucoes.length-1]")
    conferir("Evolução", "estagiária assina e envia à supervisão", nova["status"] == "enviada" and s.js(f"PEP.regras.assinaturasVigentes(PEP.util.porId(PEP.db.evolucoes, '{nova['id']}')).length") == 1)
    conferir("Evolução", "a assinatura guarda o hash SHA-256 do texto assinado", s.js(f"PEP.db.assinaturas.filter(a => a.alvoId === '{nova['id']}')[0].hash") == s.js(f"PEP.seguranca.sha256(PEP.util.porId(PEP.db.evolucoes, '{nova['id']}').texto)"))

    # Anamnese versionada
    s.ir("#/caso/c01")
    s.clicar('summary:has-text("Atualizar anamnese")')
    s.p.fill("#an-objetivos", "")
    s.clicar('[data-acao="salvar-anamnese"]')
    conferir("Validadores", "anamnese sem objetivos é recusada", s.p.locator("#an-objetivos-erro").count() == 1)
    s.p.fill("#an-objetivos", "Objetivo atualizado no teste: consolidar a rotina de sono.")
    s.clicar('[data-acao="salvar-anamnese"]')
    conferir("Anamnese", "editar cria a versão 3 e guarda as anteriores", "Versão 3" in s.p.locator("#app").inner_text() and s.js("PEP.regras.anamnesesDoCaso(PEP.util.porId(PEP.db.casos,'c01')).length") == 3)

    # Presença, agenda e lembrete
    s.ir("#/caso/c01/sessoes")
    s.clicar('[data-acao="registrar-presenca"][data-id="s30"][data-valor="presente"]')
    conferir("Sessões", "presença registrada na sessão de hoje", s.js("PEP.util.porId(PEP.db.sessoes,'s30').presenca") == "presente")
    # Sessão futura: a tela só oferece a falta justificada (aviso antecipado); "Presente" nem aparece,
    # e chamar a ação direto (pelo console) continua recusado
    conferir("Sessões", "sessão futura oferece só a falta justificada (presença e falta só a partir do dia da sessão)",
             s.p.locator('[data-acao="registrar-presenca"][data-id="s31"]').count() == 1
             and s.p.locator('[data-acao="registrar-presenca"][data-id="s31"][data-valor="falta-justificada"]').count() == 1)
    r = s.js(BURLA_JS, ["registrar-presenca", {"id": "s31", "valor": "presente"}, {}])
    conferir("Sessões", "presença em sessão futura é recusada", "a partir do dia da sessão" in r and s.js("PEP.util.porId(PEP.db.sessoes,'s31').presenca") == "agendada", r)
    s31 = s.js("PEP.util.porId(PEP.db.sessoes,'s31')")
    s.p.fill("#ag-data", s31["data"])
    s.p.fill("#ag-hora", s31["hora"])
    s.clicar('[data-acao="agendar-sessao"]')
    conferir("Sala", "agendamento sem sala é recusado", s.p.locator("#ag-sala").get_attribute("aria-invalid") == "true")
    s.p.select_option("#ag-sala", "Sala 4")
    s.clicar('[data-acao="agendar-sessao"]')
    conferir("Sessões", "agendamento no mesmo horário da dupla é recusado", "já tem sessão" in s.p.locator("#ag-hora-erro").inner_text())
    h31 = int(s31["hora"][:2]) * 60 + int(s31["hora"][3:])
    s.p.fill("#ag-hora", f"{(h31 + 30) // 60:02d}:{(h31 + 30) % 60:02d}")
    s.clicar('[data-acao="agendar-sessao"]')
    conferir("Sessões", "sessão que se sobrepõe a outra da dupla (cada uma ocupa 50 min) é recusada", "já tem sessão" in s.p.locator("#ag-hora-erro").inner_text())
    s.p.fill("#ag-hora", "06:00")
    s.clicar('[data-acao="agendar-sessao"]')
    conferir("Validadores", "horário fora do funcionamento é recusado", s.p.locator("#ag-hora-erro").count() == 1)
    s.p.fill("#ag-hora", "16:30")   # c03 (outra dupla) está na Sala 1 às 16h nesse dia
    s.p.select_option("#ag-sala", "Sala 1")
    s.clicar('[data-acao="agendar-sessao"]')
    conferir("Sala", "a mesma sala não recebe duas sessões que se sobrepõem, mesmo de duplas diferentes", "já está ocupada" in s.p.locator("#ag-sala-erro").inner_text())
    s.p.fill("#ag-hora", "15:30")
    s.p.select_option("#ag-sala", "Sala 4")
    s.clicar('[data-acao="agendar-sessao"]')
    conferir("Sessões", "agendamento válido (com a sala)", "Sessão agendada" in s.toast() and s.js("PEP.db.sessoes[PEP.db.sessoes.length - 1].sala") == "Sala 4")
    with s.p.expect_popup() as aba:
        s.clicar('[data-acao="lembrete"][data-canal="whatsapp"][data-id="s31"]')
    url = aba.value.url
    texto = urllib.parse.unquote(url)
    conferir("Lembretes", "lembrete abre o WhatsApp com o número do paciente", url.startswith("https://wa.me/5511900000001"), url[:60])
    conferir("Lembretes", "a mensagem não tem nome do paciente, do serviço nem conteúdo clínico", "Paciente" not in texto and "Psicologia" not in texto and "ansiedade" not in texto.lower())
    aba.value.close()
    conferir("Lembretes", "lembrete registrado (quem, quando, canal)", s.js("PEP.db.lembretes.filter(l => l.sessaoId === 's31').length") == 1)

    # Encerramento: o prontuário precisa estar completo; abandono só pelo fluxo de faltas
    s.ir("#/caso/c01/encerramento")
    conferir("Encerramento", "com evolução aguardando a supervisão, encerrar fica bloqueado e a tela diz por quê",
             s.p.is_disabled('[data-acao="encerrar-caso"]') and "aguardando a validação" in s.p.locator("#app").inner_text())
    conferir("Encerramento", "abandono não aparece no encerramento manual (só pelo fluxo de faltas)", s.p.locator('#enc-tipo option[value="abandono"]').count() == 0)
    conferir("Encerramento", "a tela mostra até quando o prontuário fica guardado", "Guarda do prontuário até" in s.p.locator("#app").inner_text())
    s.ir("#/caso/c02/sessoes")
    s.clicar('[data-acao="encerrar-abandono"]')
    conferir("Abandono", "liberar a vaga sem tentativa de contato é recusado", "tentativa de contato" in s.toast())
    s.p.select_option("#ct-resultado", "Desistiu")
    s.p.select_option("#ct-motivo", "Transporte ou distância")
    s.clicar('[data-acao="registrar-contato"]')
    s.clicar('[data-acao="encerrar-abandono"]')
    enc = s.js("PEP.db.encerramentos.filter(e => e.casoId === 'c02')[0]") or {}
    conferir("Abandono", "com o contato registrado, o caso é encerrado por abandono com o motivo informado",
             enc.get("tipo") == "abandono" and enc.get("motivo") == "Transporte ou distância" and s.js("PEP.util.porId(PEP.db.casos,'c02').status") == "encerrado")

    # Upload real
    s.ir("#/caso/c01/documentos")
    s.p.set_input_files("#ax-arquivo", files=[{"name": "falso.pdf", "mimeType": "application/pdf", "buffer": b"isto nao e um pdf"}])
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(400)
    conferir("Anexos", "arquivo renomeado para .pdf é recusado (confere o conteúdo, não só a extensão)", "não corresponde" in s.p.locator("#app").inner_text())
    s.p.set_input_files("#ax-arquivo", files=[{"name": "laudo grande.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4\n" + b"0" * (11 * 1024 * 1024)}])
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(1200)
    conferir("Anexos", "arquivo acima de 10 MB é recusado", "passa de 10 MB" in s.p.locator("#app").inner_text())
    s.p.set_input_files("#ax-arquivo", files=[{"name": "encaminhamento CAPS.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"}])
    s.p.fill("#ax-desc", "Encaminhamento de teste")
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(600)
    ultimo = s.js("PEP.db.anexos[PEP.db.anexos.length-1]")
    conferir("Anexos", "PDF válido guardado com hash e nome seguro", ultimo["nome"] == "encaminhamento-CAPS.pdf" and len(ultimo.get("hash") or "") == 64)
    with s.p.expect_popup() as aba:
        s.clicar(f'[data-acao="abrir-anexo"][data-id="{ultimo["id"]}"]')
    try:   # a aba nasce em about:blank e só depois recebe o endereço blob: do arquivo
        aba.value.wait_for_url("blob:**", timeout=5000)
    except Exception:
        pass
    conferir("Anexos", "anexo abre do armazenamento do navegador", aba.value.url.startswith("blob:"), aba.value.url[:60])
    aba.value.close()

    # Agenda
    s.ir("#/agenda")
    conferir("Agenda", "visão de semana", "Semana de" in s.p.locator(".agenda-titulo").inner_text())
    s.axe("Agenda · semana")
    s.clicar('.seletor a:has-text("Mês")')
    conferir("Agenda", "visão de mês", "de 20" in s.p.locator(".agenda-titulo").inner_text() and s.p.locator("table.mes").count() == 1)
    s.axe("Agenda · mês")
    s.clicar('.seletor a:has-text("Dia")')
    conferir("Agenda", "visão de dia", s.p.locator(".agenda-titulo").count() == 1)
    s.axe("Agenda · dia")
    s.clicar('a:has-text("Próximo")')
    conferir("Agenda", "navegar para o próximo dia", s.js("location.hash").startswith("#/agenda/dia/"))

    # Troca de senha
    s.ir("#/conta")
    s.axe("Minha conta")
    s.p.fill("#ts-atual", SENHA)
    s.p.fill("#ts-nova", "senha123")
    s.p.fill("#ts-confirma", "senha123")
    s.clicar('#form-senha button[type="submit"]')
    s.p.wait_for_timeout(1500)
    conferir("Senha", "senha curta e comum é recusada", s.p.locator("#ts-nova-erro").count() == 1)
    s.p.fill("#ts-nova", "bia.estagiaria-2026-xyz")
    s.p.fill("#ts-confirma", "bia.estagiaria-2026-xyz")
    s.clicar('#form-senha button[type="submit"]')
    s.p.wait_for_timeout(1500)
    conferir("Senha", "senha com o próprio usuário é recusada", "seu nome, seu usuário" in s.p.locator("#ts-nova-erro").inner_text())
    nova_senha = "chuva fina na janela azul"
    s.p.fill("#ts-atual", SENHA)
    s.p.fill("#ts-nova", nova_senha)
    s.p.fill("#ts-confirma", nova_senha)
    conferir("Senha", "medidor mostra a força da senha enquanto digita", "Força: " in s.p.locator("#ts-forca").inner_text() and "atende" in s.p.locator("#ts-forca").inner_text())
    s.clicar('#form-senha button[type="submit"]')
    s.p.wait_for_function("() => document.getElementById('toast').textContent.indexOf('Senha alterada') !== -1", timeout=15000)
    s.sair()
    s.entrar("bia.estagiaria", nova_senha)
    conferir("Senha", "entra com a senha nova (frase, sem símbolo obrigatório)", s.js("location.hash") == "#/painel")
    s.fechar()


def supervisora(nav, base):
    s = Sessao(nav, base, "Supervisora Helena")
    s.entrar("helena.supervisora")
    s.ir("#/supervisao")
    s.axe("Validação")
    s.ir("#/caso/c01/evolucoes")
    s.clicar('[data-acao="devolver-evolucao"][data-id="e18"]')
    conferir("Evolução", "devolver exige comentário", s.p.locator("#com-e18-erro").count() == 1)
    s.clicar('[data-acao="validar-evolucao"][data-id="e18"]')
    conferir("Evolução", "supervisora valida e assina", s.js("PEP.util.porId(PEP.db.evolucoes,'e18').status") == "validada"
             and len(s.js("PEP.regras.assinaturasVigentes(PEP.util.porId(PEP.db.evolucoes,'e18'))")) == 2)
    conferir("Evolução", "evolução validada não tem mais campo de edição", s.p.locator("#ev-e18").count() == 0 and s.p.locator('[data-acao="validar-evolucao"][data-id="e18"]').count() == 0)
    texto_antes = s.js("PEP.util.porId(PEP.db.evolucoes,'e18').texto")
    s.js("PEP.acoes['salvar-evolucao'](Object.assign(document.createElement('button'), {}), null)") if False else None
    s.clicar('details:has(#adtxt-e18) summary')
    s.p.fill("#adtxt-e18", "Complemento: paciente trouxe o registro de pensamentos na sessão seguinte.")
    s.clicar('[data-acao="adicionar-adendo"][data-id="e18"]')
    conferir("Evolução", "correção depois de validada só por adendo; o texto original fica intacto",
             s.js("PEP.regras.adendosDe('e18').length") == 1 and s.js("PEP.util.porId(PEP.db.evolucoes,'e18').texto") == texto_antes)
    s.ir("#/caso/c04")
    conferir("Permissões", "supervisora não abre caso de outro grupo", s.h1() == "Acesso não permitido")
    s.ir("#/caso/c03/supervisao")
    conferir("Permissões", "supervisora vê o registro de supervisão do seu grupo", s.p.locator("text=Conversar com a Duda").count() == 1)
    # Encaminhamento à rede: exige o serviço de destino
    s.ir("#/caso/c02/encerramento")
    s.p.select_option("#enc-tipo", "encaminhamento")
    s.p.fill("#enc-motivo", "Demanda de acompanhamento psiquiátrico")
    s.p.fill("#enc-registro", "Paciente orientada sobre o encaminhamento; relatório só com o necessário.")
    s.clicar('[data-acao="encerrar-caso"]')
    conferir("Encerramento", "encaminhamento sem o serviço de destino é recusado", s.p.locator("#enc-destino-erro").count() == 1)
    s.p.fill("#enc-destino", "CAPS (adulto)")
    s.clicar('[data-acao="encerrar-caso"]')
    conferir("Encerramento", "encaminhamento com destino encerra o caso e mostra para onde o paciente foi",
             s.js("PEP.util.porId(PEP.db.casos,'c02').status") == "encerrado" and "Encaminhado para: CAPS (adulto)" in s.p.locator("#app").inner_text())
    for rota, nome in [("#/painel", "Painel"), ("#/alocacao", "Duplas"), ("#/indicadores", "Indicadores")]:
        s.ir(rota)
        s.axe(nome)
    s.fechar()


def tecnica(nav, base):
    s = Sessao(nav, base, "Técnica Ana")
    s.entrar("ana.tecnica")
    s.ir("#/fila")
    conferir("CPF", "fila sinaliza a inscrição com CPF já cadastrado", s.p.locator('tr:has-text("Pessoa Inscrita 05") >> text=CPF já cadastrado').count() == 1)
    s.axe("Fila de espera")
    s.ir("#/caso/c01/supervisao")
    conferir("Permissões", "técnica não vê o registro de supervisão (fica fora do prontuário)",
             s.p.locator('#app a[href="#/caso/c01/supervisao"]').count() == 0 and s.p.locator("#or-texto").count() == 0 and "Registro de supervisão" not in s.p.locator("#app").inner_text())
    s.ir("#/triagem/i05")
    conferir("CPF", "triagem avisa que o CPF já é de um paciente", "CPF já cadastrado: Paciente Exemplo 05" in s.p.locator("#app").inner_text())
    s.axe("Triagem")
    n_pac = s.js("PEP.db.pacientes.length")
    s.clicar('[data-acao="concluir-triagem"]')
    conferir("CPF", "paciente que volta: novo caso ligado ao cadastro existente, sem duplicar",
             s.js("PEP.db.pacientes.length") == n_pac and s.js("PEP.db.casos[PEP.db.casos.length-1].pacienteId") == "p05", s.toast())
    s.ir("#/triagem/i01")
    conferir("Triagem", "a triagem abre na etapa 1 de 4 (Identificação), com a faixa das quatro etapas",
             s.etapa() == 1 and s.p.locator("#form-triagem .etapas button").count() == 4 and s.p.is_visible("#tr-nome") and not s.p.is_visible("#tr-demanda")
             and s.p.locator('#form-triagem .etapas [aria-current="step"]').get_attribute("data-para") == "1")
    s.p.fill("#tr-cpf", "111.111.111-11")
    s.continuar()
    conferir("Validadores", "triagem: CPF com dígitos repetidos é recusado ao continuar (a etapa não avança)", s.p.locator("#tr-cpf-erro").count() == 1 and s.etapa() == 1)
    s.p.fill("#tr-cpf", cpf_novo())
    s.continuar()
    conferir("Triagem", "\"Continuar\" leva à etapa 2 e o foco vai ao título dela (o leitor de tela anuncia \"Etapa 2 de 4\")",
             s.etapa() == 2 and s.js("document.activeElement.id") == "tr-etapa-2" and s.p.is_visible("#tr-demanda") and not s.p.is_visible("#tr-nome"))
    s.escolher("#tr-grupo", "g-a")   # pela faixa, direto à etapa 4 (confere as etapas 2 e 3 no caminho)
    resumo = s.p.locator("#tr-resumo").inner_text()
    conferir("Triagem", "a etapa 4 mostra o resumo para conferir antes de concluir, com \"Alterar\" em cada etapa",
             s.etapa() == 4 and "Pessoa Inscrita 01" in resumo and "Sem risco aparente" in resumo and "Contrato terapêutico" in resumo
             and s.p.locator('#tr-resumo [data-acao="etapa-triagem"]').count() == 3, resumo[:200])
    s.axe("Triagem · etapa 4 com o resumo")
    s.marcar("#tr-c-contrato", False)   # volta à etapa 3
    s.clicar('[data-acao="concluir-triagem"]')
    conferir("LGPD", "triagem: alocar sem contrato terapêutico é recusado, e a triagem volta à etapa do erro com o foco no campo",
             s.p.locator("#tr-c-contrato-erro").count() == 1 and s.etapa() == 3 and s.js("document.activeElement.id") == "tr-c-contrato")
    s.marcar("#tr-c-contrato")
    s.marcar("#tr-c-lembretes")
    s.clicar('[data-acao="concluir-triagem"]')
    novo = s.js("PEP.db.casos[PEP.db.casos.length-1]")
    conferir("Triagem", "triagem cria paciente, caso ativo, anamnese v1 e um consentimento por finalidade",
             novo["status"] == "ativo" and s.js(f"PEP.db.consentimentos.filter(c => c.casoId === '{novo['id']}').length") == 5
             and s.js(f"PEP.db.anamneses.filter(a => a.casoId === '{novo['id']}').length") == 1)
    conferir("LGPD", "consentimento guarda data, responsável e versão do termo",
             s.js(f"PEP.db.consentimentos.filter(c => c.casoId === '{novo['id']}').every(c => c.em && c.registradoPor === 'u-tec' && c.termoVersao)"))

    # Edição do cadastro
    s.ir("#/paciente/p01/editar")
    s.axe("Editar cadastro")
    s.p.fill("#pc-tel", "123")
    p02 = next(p for p in DADOS["pacientes"] if p["id"] == "p02")
    s.p.fill("#pc-cpf", p02["cpf"])
    s.clicar('[data-acao="salvar-paciente"]')
    conferir("CPF", "edição: CPF de outro paciente é recusado", "já está cadastrado" in s.p.locator("#pc-cpf-erro").inner_text())
    conferir("Validadores", "edição: telefone inválido é recusado", s.p.locator("#pc-tel-erro").count() == 1)
    p01 = next(p for p in DADOS["pacientes"] if p["id"] == "p01")
    s.p.fill("#pc-cpf", p01["cpf"])
    s.p.fill("#pc-tel", "(11) 98888-7777")
    s.clicar('[data-acao="salvar-paciente"]')
    conferir("Cadastro", "edição válida salva e vai para a auditoria sem os valores",
             s.js("PEP.util.porId(PEP.db.pacientes,'p01').telefone") == "11988887777" and s.js("PEP.db.auditoria.some(a => a.acao === 'Editou cadastro do paciente' && a.alvo === 'p01')")
             and "98888" not in json.dumps(s.js("PEP.db.auditoria")))

    # Alocação exige contrato
    s.ir("#/alocacao")
    s.axe("Alocação")
    s.clicar('[data-acao="alocar-caso"][data-id="c07"]')
    conferir("LGPD", "caso sem contrato terapêutico não é alocado", "contrato terapêutico" in s.toast())
    s.ir("#/caso/c07")
    s.clicar('[data-acao="registrar-consentimento"][data-fin="contrato"]')
    s.ir("#/alocacao")
    s.clicar('[data-acao="alocar-caso"][data-id="c07"]')
    conferir("Alocação", "com o contrato registrado, o caso é alocado", s.js("PEP.util.porId(PEP.db.casos,'c07').status") == "ativo")

    # Auditoria
    s.ir("#/auditoria")
    s.clicar('[data-acao="verificar-auditoria"]')
    conferir("Auditoria", "verificação: cadeia íntegra", "Cadeia íntegra" in s.p.locator("#app").inner_text())
    s.axe("Auditoria")
    s.js("PEP.db.auditoria[1].acao = 'evento adulterado pelo console'")
    s.clicar('[data-acao="verificar-auditoria"]')
    conferir("Auditoria", "adulterar um evento pelo F12 é detectado", "Cadeia quebrada no evento 2" in s.p.locator("#app").inner_text())
    s.js("PEP.db.auditoria[1].acao = 'Assinou e enviou evolução'")

    # Pedidos LGPD
    s.ir("#/pedidos-lgpd")
    s.axe("Pedidos LGPD")
    s.p.fill("#resp-pt02", "Os dados são compartilhados só com a equipe do caso e com o provedor do banco de dados, sob contrato.")
    s.clicar('[data-acao="responder-titular"][data-id="pt02"]')
    conferir("LGPD", "técnica responde pedido do titular (art. 18)", s.js("PEP.util.porId(PEP.db.pedidosTitular,'pt02').status") == "respondido")
    for rota, nome in [("#/painel", "Painel"), ("#/indicadores", "Indicadores"), ("#/solicitacoes", "Acesso do paciente"), ("#/casos", "Casos")]:
        s.ir(rota)
        s.axe(nome)

    # Acesso do paciente com link temporário
    s.sair()
    s.entrar("paciente01")
    s.ir("#/meu-prontuario")
    s.clicar('[data-acao="solicitar-copia"]')
    s.sair()
    s.entrar("ana.tecnica")
    s.ir("#/solicitacoes")
    s.clicar('[data-acao="conferir-identidade"]')
    s.clicar('[data-acao="gerar-link"]')
    link = s.p.input_value("#link-gerado")
    conferir("Acesso do paciente", "link temporário gerado; o sistema guarda só o hash do token",
             "#/acesso/" in link and s.js("PEP.db.linksAcesso[0].tokenHash") == s.js("t => PEP.seguranca.sha256(t)", link.split("#/acesso/")[1]) and link.split("#/acesso/")[1] not in json.dumps(s.js("PEP.db")))
    s.clicar('[data-acao="marcar-entregue"]')
    leitor = s.ctx.new_page()
    leitor.on("dialog", lambda d: d.accept())
    leitor.goto(link)
    leitor.wait_for_selector("#lk-nasc")
    leitor.fill("#lk-nasc", "2000-01-01")
    leitor.click('#form-link button[type="submit"]')
    leitor.wait_for_timeout(200)
    conferir("Acesso do paciente", "data de nascimento errada não abre o prontuário", leitor.locator("#lk-nasc-erro").count() == 1)
    leitor.fill("#lk-nasc", p01["dataNascimento"])
    leitor.click('#form-link button[type="submit"]')
    leitor.wait_for_timeout(300)
    copia = leitor.locator("#app").inner_text()
    conferir("Acesso do paciente", "com a data certa, o paciente lê a cópia", "Cópia do prontuário psicológico" in copia)
    conferir("Acesso do paciente", "a cópia não traz supervisão, testes nem rascunho (Res. CFP 05/2025, arts. 14 e 17)",
             "Bom início" not in copia and "Instrumento" not in copia and "Rascunho:" not in copia)
    leitor.close()
    s.fechar()


def paciente(nav, base):
    s = Sessao(nav, base, "Paciente")
    s.entrar("paciente01")
    s.axe("Painel")
    s.clicar('[data-acao="confirmar-sessao"]')
    conferir("Paciente", "paciente confirma presença", "Presença confirmada" in s.toast())
    s.ir("#/meus-dados")
    s.axe("Meus dados")
    saiba = s.p.locator("details.ver-completa", has_text="o que diz a lei")
    fora = s.js("(() => { const c = document.getElementById('app').cloneNode(true); c.querySelectorAll('details').forEach(d => d.remove()); return c.innerText; })()")
    conferir("Paciente", "\"Meus dados\" em linguagem simples: os artigos de lei ficam só no \"Saiba mais\" (fechado)",
             saiba.count() == 1 and not saiba.evaluate("d => d.open") and "art. 18" in saiba.text_content() and "art." not in fora and "LGPD" not in fora)
    s.clicar('[data-acao="paciente-consentimento"][data-fin="lembretes"]')
    conferir("LGPD", "paciente revoga lembretes; vira novo registro (histórico preservado)",
             s.js("PEP.regras.consentiu(PEP.util.porId(PEP.db.casos,'c01'),'lembretes')") is False and s.js("PEP.regras.historicoConsentimento(PEP.util.porId(PEP.db.casos,'c01'),'lembretes').length") == 2)
    conferir("LGPD", "contrato terapêutico não tem botão de revogar para o paciente", s.p.locator('[data-acao="paciente-consentimento"][data-fin="contrato"]').count() == 0)
    conferir("Paciente", "\"Fazer um pedido\" fica recolhido e abre ao tocar no título", not s.p.is_visible("#pt-tipo"))
    s.p.click("#form-titular > summary")
    s.p.select_option("#pt-tipo", "acesso")
    s.p.fill("#pt-desc", "Quero uma cópia dos meus dados cadastrais.")
    s.clicar('[data-acao="pedido-titular"]')
    conferir("LGPD", "paciente faz pedido de titular com prazo", "15 dias" in s.toast())
    for rota, nome in [("#/agenda", "Minhas sessões"), ("#/meu-prontuario", "Meu prontuário"), ("#/conta", "Minha conta")]:
        s.ir(rota)
        s.axe(nome)
    s.ir("#/caso/c01")
    conferir("Permissões", "paciente não navega no prontuário (recebe cópia)", s.h1() == "Acesso não permitido")
    s.fechar()


def direcao(nav, base):
    s = Sessao(nav, base, "Direção Marta")
    s.entrar("marta.direcao")
    s.ir("#/indicadores")
    # 20 pacientes atendidos: 6 dos casos de agora com sessão e 14 do histórico (ferramentas/gerar_historico.py)
    conferir("Indicadores", "direção vê indicadores agregados", s.p.locator(".numeros strong").first.inner_text() == "20")
    s.axe("Indicadores")
    s.ir("#/casos")
    conferir("Permissões", "direção não navega em prontuários", s.h1() == "Acesso não permitido")
    for rota in ("#/caso/c01", "#/caso/c01/evolucoes", "#/imprimir/c01"):   # nem pelo endereço direto
        s.ir(rota)
        conferir("Permissões", f"direção não abre prontuário pelo endereço ({rota})",
                 "Paciente Exemplo 01" not in s.p.locator("#app").inner_text(), s.h1())
    s.ir("#/estudantes")
    s.axe("Estudantes")
    csv = ("nome;matricula;email\nJoana Exemplo;20240101;joana.exemplo@aluno.example.org\n"
           "Duplicado Exemplo;20230001;dup.exemplo@aluno.example.org\nEmail Ruim;20240103;email-ruim")
    conferir("Estudantes", "a importação fica recolhida até a pessoa abrir", not s.p.is_visible("#im-texto"))
    s.preencher("#im-texto", csv)
    s.clicar('[data-acao="conferir-importacao"]')
    s.p.wait_for_timeout(300)
    tabela = s.p.locator("#im-resultado").inner_text().lower()
    conferir("Importação", "conferência aponta matrícula repetida e e-mail inválido", "matrícula já cadastrada" in tabela and "e-mail inválido" in tabela and "1 pronta para criar" in tabela)
    conferir("Importação", "depois de conferir, o foco vai ao resultado (resumo, problemas e o botão de criar)", s.js("document.activeElement.id") == "im-resultado")
    s.clicar('[data-acao="importar-estudantes"]')
    s.p.wait_for_selector("td.codigo", timeout=20000)
    provisoria = s.p.locator("td.codigo").first.inner_text()
    conferir("Importação", "conta criada com senha provisória (mostrada uma vez)", len(provisoria) == 19 and s.js("PEP.db.usuarios.some(u => u.login === 'joana.exemplo' && u.senhaProvisoria)"))
    s.ir("#/alocacao")
    s.axe("Grupos de estágio")
    s.clicar('[data-acao="encerrar-estagio"][data-id="u-est2"]')
    conferir("Rodízio", "direção encerra o vínculo de estágio do Caio", "Vínculo encerrado" in s.toast())
    s.sair()
    s.entrar("joana.exemplo", provisoria, aceitar=False)
    conferir("Senha", "senha provisória obriga a trocar no primeiro acesso", s.js("location.hash") == "#/trocar-senha")
    s.ir("#/painel")
    conferir("Senha", "sem trocar a senha provisória, não navega", s.js("location.hash") == "#/trocar-senha")
    s.p.fill("#ts-atual", provisoria)
    s.p.fill("#ts-nova", "minha frase secreta de estudo")
    s.p.fill("#ts-confirma", "minha frase secreta de estudo")
    s.clicar('#form-senha button[type="submit"]')
    s.p.wait_for_function("() => location.hash === '#/termo'", timeout=15000)
    s.p.check("#tm-ok")
    s.clicar('[data-acao="aceitar-termo"]')
    conferir("Importação", "estudante importada chega ao painel sem grupo e sem casos", "ainda sem grupo" in s.p.locator("#app").inner_text())
    s.sair()
    s.entrar("caio.estagiario")
    s.ir("#/casos")
    conferir("Rodízio", "com o vínculo encerrado, Caio não vê mais nenhum caso", s.p.locator("a.cartao-link").count() == 0)
    s.ir("#/caso/c01")
    conferir("Rodízio", "e não abre o caso que atendia", s.h1() == "Acesso não permitido")
    s.fechar()


def vinculo_encerrado(nav, base):
    s = Sessao(nav, base, "Iara (semestre passado)")
    s.entrar("iara.estagiaria")
    conferir("Rodízio", "estagiária do semestre passado entra, mas sem acesso a casos", "vínculo de estágio encerrado" in s.p.locator("#app").inner_text() and s.js("PEP.regras.casosVisiveis(PEP.estado.usuarioAtual()).length") == 0)
    s.fechar()


def inatividade(nav, base):
    s = Sessao(nav, base, "Inatividade")
    s.p.clock.install(time=datetime(2026, 11, 6, 10, 0))
    s.entrar("ana.tecnica")
    s.p.clock.fast_forward("14:05")
    s.p.wait_for_timeout(300)
    conferir("Sessão", "aviso 1 minuto antes de encerrar por inatividade (WCAG 2.2.1)", s.p.is_visible("#aviso-sessao") and "segundos" in s.p.locator("#aviso-sessao-texto").inner_text())
    s.clicar('[data-acao="continuar-sessao"]')
    conferir("Sessão", "botão 'Continuar conectado' mantém a sessão", not s.p.is_visible("#aviso-sessao") and s.js("location.hash") == "#/painel")
    s.p.clock.fast_forward("15:30")
    s.p.wait_for_timeout(300)
    conferir("Sessão", "sem uso por 15 minutos, a sessão encerra e avisa o motivo", s.js("location.hash") == "#/entrar" and "15 minutos sem uso" in s.p.locator("#app").inner_text())
    s.fechar()


def datas_relativas(nav, base):
    s = Sessao(nav, base, "Dia da apresentação")
    s.p.clock.install(time=datetime(2026, 12, 3, 9, 0))
    s.entrar("bia.estagiaria")
    conferir("Demonstração", "em 03/12/2026 os dados andam 27 dias e a sessão 'de hoje' cai no dia", s.js("PEP.db._meta.deslocamentoDias") == 27
             and s.js("PEP.util.porId(PEP.db.sessoes,'s30').data") == "2026-12-03")
    conferir("Demonstração", "data de nascimento não é deslocada", s.js("PEP.util.porId(PEP.db.pacientes,'p01').dataNascimento") == "1997-03-14")
    s.fechar()


def celular_e_preferencias(nav, base):
    s = Sessao(nav, base, "Celular", viewport={"width": 390, "height": 844})
    s.entrar("ana.tecnica")
    for rota in ["#/painel", "#/agenda", "#/caso/c01/sessoes", "#/fila"]:
        s.ir(rota)
        conferir("Celular", f"sem rolagem lateral em {rota}", s.js("document.documentElement.scrollWidth <= window.innerWidth + 1"), str(s.js("document.documentElement.scrollWidth")))
    s.fechar()
    s = Sessao(nav, base, "Alto contraste")
    s.entrar("ana.tecnica")
    s.justificar("c01")   # o contraste é conferido no prontuário aberto, não só na tela do motivo
    s.clicar('[data-acao="alto-contraste"]')
    conferir("Acessibilidade", "botão de alto contraste liga o tema e informa o estado (aria-pressed)", s.js("document.documentElement.classList.contains('contraste')") and s.p.get_attribute('[data-acao="alto-contraste"]', "aria-pressed") == "true")
    for rota in ["#/painel", "#/caso/c01", "#/agenda"]:
        s.ir(rota)
        s.axe("contraste " + rota, regras=["color-contrast"])
    for _ in range(3):
        s.clicar('[data-acao="fonte-maior"]')
    conferir("Acessibilidade", "texto em 150% sem rolagem lateral", s.js("document.documentElement.style.fontSize") == "150%" and s.js("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    s.fechar()
    # Celular com o texto em 150%: o topo (botão "Acessibilidade" do visitante) e o e-mail longo em
    # "Minha conta" não empurram a tela para o lado
    for login, rota in ((None, "#/sobre"), ("bia.estagiaria", "#/conta")):
        s = Sessao(nav, base, "Celular", viewport={"width": 390, "height": 844})
        if login:
            s.entrar(login)
        else:
            s.abrir(rota)
        s.js("for (var i = 0; i < 3; i++) PEP.acessibilidade.mudarFonte(1)")
        s.ir(rota)
        s.p.evaluate("document.querySelectorAll('#app details').forEach(d => d.open = true)")
        conferir("Celular", f"texto em 150% no celular sem rolagem lateral em {rota} ({login or 'visitante'})",
                 s.js("document.documentElement.scrollWidth <= window.innerWidth + 1") and s.p.locator(".botao-conta").evaluate("b => b.getBoundingClientRect().right <= innerWidth"),
                 str(s.js("document.documentElement.scrollWidth")))
        s.fechar()


def navegacao_e_identidade(nav, base):
    """Redesenho (Vinculum): barra de navegação embaixo no celular, coluna no computador,
    menu da conta no topo, abas do caso enxutas, painel com pendências e logotipo da faculdade."""
    sem_rolagem = "document.documentElement.scrollWidth <= window.innerWidth + 1"
    s = Sessao(nav, base, "Navegação no celular", viewport={"width": 390, "height": 844})
    s.abrir("#/entrar")
    logo = s.p.locator("#app img.logo-inst")
    conferir("Identidade", "entrada mostra o logotipo da faculdade (servido pelo site, com texto alternativo) e o nome Vinculum",
             logo.count() == 1 and logo.evaluate("i => i.complete && i.naturalWidth > 0") and "Santa Casa" in (logo.get_attribute("alt") or "")
             and "Vinculum" in s.h1() and "Vinculum" in s.p.title())
    conferir("Identidade", "uma fonte só (Public Sans) em títulos e textos",
             s.js("[...document.querySelectorAll('h1, h2, p, button, input')].every(e => getComputedStyle(e).fontFamily.startsWith('\"Public Sans\"'))"))
    conferir("Celular", "entrada sem rolagem lateral e sem barra de navegação (ainda sem login)", s.js(sem_rolagem) and s.p.locator("#menu a").count() == 0)
    s.clicar("#botao-conta")
    conferir("Acessibilidade", "sem login, o botão do topo abre as opções de acessibilidade (aria-expanded)",
             s.p.get_attribute("#botao-conta", "aria-expanded") == "true" and s.p.is_visible('[data-acao="alto-contraste"]') and s.p.locator('#menu-conta [data-acao="sair"]').count() == 0)
    s.p.keyboard.press("Escape")
    s.p.keyboard.press("Escape")
    s.entrar("bia.estagiaria")
    s.esperar_animacoes()   # a barra chega subindo nas boas-vindas do login: mede depois que ela parou
    barra = s.p.locator("#menu")
    conferir("Celular", "barra de navegação fixa embaixo, com 4 itens e o atual marcado (aria-current)",
             barra.evaluate("m => getComputedStyle(m).position") == "fixed" and barra.evaluate("m => Math.round(m.getBoundingClientRect().bottom) === window.innerHeight")
             and s.p.locator("#menu a:visible").count() == 4 and s.p.locator('#menu a[aria-current="page"]').get_attribute("href") == "#/painel")
    alvos = s.js("[...document.querySelectorAll('#menu a, #botao-conta')].map(e => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))")
    conferir("Celular", "alvos de toque da navegação e do botão da conta com pelo menos 44 px", min(alvos) >= 44, str(alvos))
    conferir("Celular", "o conteúdo não fica escondido atrás da barra (espaço reservado embaixo)", s.js("parseFloat(getComputedStyle(document.body).paddingBottom) >= 64"))
    for rota in ["#/painel", "#/casos", "#/caso/c01/resumo", "#/caso/c01/evolucoes", "#/agenda", "#/busca", "#/conta"]:
        s.ir(rota)
        conferir("Celular", f"sem rolagem lateral em {rota} (estagiária)", s.js(sem_rolagem), str(s.js("document.documentElement.scrollWidth")))
    s.ir("#/painel")
    conferir("Painel", "números numa linha só e pendências numa lista (sem avisos empilhados no topo)",
             s.p.locator("#app .numeros > div").count() == 3 and s.p.locator("#app .lista-itens li").count() >= 1 and s.p.locator("#app > .aviso").count() == 0)
    s.axe("Celular · painel")
    s.ir("#/caso/c01/evolucoes")
    conferir("Caso", "a aba atual fica à vista na faixa de abas que rola para o lado",
             s.p.locator(".abas a.ativa").evaluate("a => { const n = a.parentElement.getBoundingClientRect(), r = a.getBoundingClientRect(); return r.left >= n.left - 1 && r.right <= n.right + 1; }"))
    # Menu da conta: abre, fecha com Esc (o foco volta ao botão) e fecha ao clicar fora
    s.clicar("#botao-conta")
    conferir("Menu da conta", "o botão da conta abre o menu com as preferências, Minha conta e Sair",
             s.p.get_attribute("#botao-conta", "aria-expanded") == "true" and s.p.is_visible('#menu-conta [data-acao="modo-discreto"]')
             and s.p.is_visible('#menu-conta a[href="#/conta"]') and s.p.is_visible('#menu-conta [data-acao="sair"]'))
    s.axe("Celular · menu da conta aberto")
    s.p.keyboard.press("Escape")
    conferir("Menu da conta", "Esc fecha o menu e o foco volta ao botão da conta",
             not s.p.is_visible("#menu-conta") and s.js("document.activeElement.id") == "botao-conta" and s.p.get_attribute("#botao-conta", "aria-expanded") == "false")
    s.clicar("#botao-conta")
    s.clicar('#menu-conta [data-acao="modo-discreto"]')
    conferir("Menu da conta", "ligar o modo discreto redesenha a tela e o menu continua aberto, com o estado à vista",
             s.p.is_visible("#menu-conta") and s.p.get_attribute('[data-acao="modo-discreto"]', "aria-pressed") == "true"
             and "ligado" in s.p.locator('[data-acao="modo-discreto"] .estado').inner_text())
    s.clicar('#menu-conta [data-acao="modo-discreto"]')
    s.p.mouse.click(8, 500)   # fora do menu (a margem esquerda da tela, longe do menu da conta)
    s.p.wait_for_timeout(150)
    conferir("Menu da conta", "clicar fora fecha o menu", not s.p.is_visible("#menu-conta"))
    s.clicar("#botao-conta")
    s.clicar('#menu-conta a[href="#/conta"]')
    conferir("Menu da conta", "\"Minha conta\" abre a tela da conta e fecha o menu", s.js("location.hash") == "#/conta" and not s.p.is_visible("#menu-conta"))
    s.sair()
    # Supervisora: 7 itens → 4 na barra + "Mais"
    s.entrar("helena.supervisora")
    visiveis = s.p.locator("#menu a:visible")
    conferir("Celular", "quem tem mais de 5 itens vê 4 na barra e o \"Mais\" com o resto",
             visiveis.count() == 5 and visiveis.nth(4).get_attribute("href") == "#/mais")
    s.ir("#/mais")
    conferir("Celular", "\"Mais\" lista Duplas, Indicadores e Buscar, além da conta e das páginas informativas",
             all(s.p.locator(f'#app .lista-mais a[href="{r}"]').count() == 1 for r in ["#/alocacao", "#/indicadores", "#/busca", "#/conta", "#/sobre", "#/regras"])
             and s.p.locator('#menu a[aria-current="page"]:visible').get_attribute("href") == "#/mais")
    s.axe("Celular · Mais")
    s.ir("#/indicadores")
    conferir("Celular", "item que mora no \"Mais\" deixa o \"Mais\" marcado na barra", s.p.locator('#menu a[aria-current="page"]:visible').get_attribute("href") == "#/mais")
    s.ir("#/caso/c01/resumo")
    abas = [a.strip() for a in s.p.locator(".abas a").all_inner_texts()]
    conferir("Caso", "seis abas: Resumo, Evoluções, Risco, Sessões, Documentos e Área restrita",
             abas == ["Resumo", "Evoluções", "Risco", "Sessões", "Documentos", "Área restrita"], ", ".join(abas))
    s.clicar('#app a[href="#/caso/c01/encerramento"]')
    conferir("Caso", "o encerramento abre pelo botão no fim do Resumo, com a aba Resumo marcada",
             s.js("location.hash") == "#/caso/c01/encerramento" and s.p.locator(".abas a.ativa").inner_text().strip() == "Resumo" and s.p.locator("#enc-tipo").count() == 1)
    s.ir("#/caso/c01/supervisao")
    conferir("Caso", "a Área restrita junta supervisão e avaliação psicológica, com um seletor entre as duas",
             s.p.locator(".abas a.ativa").inner_text().strip() == "Área restrita" and s.p.locator('.seletor a[href="#/caso/c01/restrita"]').count() == 1
             and "Registro de supervisão" in s.p.locator("#app").inner_text())
    s.sair()
    s.entrar("ana.tecnica")
    s.ir("#/pedidos-lgpd")
    conferir("Pedidos", "a técnica tem um item só, \"Pedidos\", com cópia do prontuário e direitos LGPD lado a lado",
             s.p.locator('#menu a[href="#/solicitacoes"]').count() == 1 and s.p.locator('#menu a[href="#/pedidos-lgpd"]').count() == 0
             and s.p.locator('.seletor a[href="#/solicitacoes"]').count() == 1 and s.p.locator('.seletor a[aria-current="page"]').get_attribute("href") == "#/pedidos-lgpd")
    s.fechar()
    # Computador: coluna à esquerda com todos os itens, sem "Mais"
    s = Sessao(nav, base, "Navegação no computador")
    s.entrar("helena.supervisora")
    # "Pular para o conteúdo" com login: antes trocava o endereço para #app e caía em "Página não encontrada"
    s.ir("#/caso/c01/evolucoes")
    s.p.evaluate("document.querySelector('a.pular').focus()")
    s.p.keyboard.press("Enter")
    s.p.wait_for_timeout(150)
    conferir("Acessibilidade", "com login, \"Pular para o conteúdo\" leva o foco ao conteúdo e a pessoa continua na mesma tela",
             s.js("location.hash") == "#/caso/c01/evolucoes" and s.js("document.activeElement.id") == "app" and "não encontrada" not in s.h1(), s.js("location.hash") + " · " + s.h1())
    s.ir("#/painel")
    # supervisão: 8 itens (Início, Validação, Casos, Agenda, Duplas, Estudantes, Indicadores, Buscar)
    conferir("Computador", "a navegação vira uma coluna à esquerda com os 8 itens, sem o \"Mais\"",
             s.p.locator("#menu a:visible").count() == 8 and not s.p.is_visible('#menu a[href="#/mais"]')
             and s.p.locator("#menu").evaluate("m => getComputedStyle(m).position") == "sticky")
    s.fechar()


def entrada_libras_e_clareza(nav, base):
    """Ajustes pedidos pelo grupo: menos branco (topo verde, faixa verde na entrada), logotipo da Faculdade
    embaixo do Vinculum, nomes do grupo à vista, "Esqueci minha senha" numa tela curta, explicação de cada
    aba e o Libras (VLibras 7) funcionando com a política de segurança do site."""
    s = Sessao(nav, base, "Entrada e clareza", viewport={"width": 390, "height": 844})
    s.abrir("#/entrar")
    conferir("Identidade", "topo verde (menos branco) e, na entrada, a marca grande fica na faixa verde (a do topo some para não repetir)",
             s.js("getComputedStyle(document.getElementById('topo')).backgroundColor") == "rgb(0, 121, 49)"
             and s.js("getComputedStyle(document.querySelector('.marca-topo')).visibility") == "hidden" and s.p.locator(".faixa-entrada h1").inner_text().strip() == "Vinculum")
    logo = s.p.locator(".faixa-entrada img.logo-inst")
    caixa_h1, caixa_logo = s.p.locator(".faixa-entrada h1").bounding_box(), logo.bounding_box()
    conferir("Identidade", "logotipo da Faculdade embaixo do Vinculum, menor (até 34 px de altura) e nítido em tela densa (o arquivo tem o dobro dos pixels mostrados)",
             caixa_logo["y"] >= caixa_h1["y"] + caixa_h1["height"] and caixa_logo["height"] <= 34
             and logo.evaluate("i => i.complete && i.naturalWidth >= 2 * i.getBoundingClientRect().width") and "branco" in (logo.get_attribute("src") or ""))
    conferir("Créditos", "app sem rodapé: a entrada deixa só os links de privacidade, termos e sobre (quem fez fica no \"Sobre\")",
             s.p.locator("#rodape, footer").count() == 0 and s.p.locator(".equipe-projeto").count() == 0
             and all(s.p.locator(f'.links-entrada a[href="{r}"]').count() == 1 for r in ("#/privacidade", "#/termos", "#/sobre")))
    s.axe("Celular · entrada")
    # Esqueci minha senha
    s.clicar('a.link-senha')
    texto = s.p.locator("#app").inner_text()
    conferir("Senha", "\"Esqueci minha senha\" abre uma tela curta que diz a quem pedir (equipe: coordenação; paciente: psicóloga técnica)",
             s.js("location.hash") == "#/esqueci-senha" and "Esqueci minha senha" in s.p.title() and "coordenação" in texto and "psicóloga técnica" in texto
             and s.p.locator('#app a[href="#/entrar"]').count() >= 1)
    s.axe("Esqueci minha senha")
    s.entrar("bia.estagiaria")
    s.ir("#/esqueci-senha")
    conferir("Senha", "quem já entrou não fica na tela de \"Esqueci minha senha\" (volta ao início)", s.js("location.hash") == "#/painel")
    conferir("Créditos", "depois de entrar, a marca volta ao topo, sem rodapé embaixo",
             s.js("getComputedStyle(document.querySelector('.marca-topo')).visibility") == "visible" and s.p.locator("#rodape, footer").count() == 0)
    s.sair()
    # Clareza: cada aba do prontuário e cada item do "Mais" dizem o que têm
    s.entrar("helena.supervisora")
    sem_descricao = []
    for aba in ["resumo", "evolucoes", "risco", "sessoes", "documentos", "supervisao", "restrita", "encerramento"]:
        s.ir(f"#/caso/c01/{aba}")
        if len(s.p.locator(".descricao-aba").inner_text().strip()) < 30:
            sem_descricao.append(aba)
    conferir("Clareza", "cada aba do prontuário tem uma frase dizendo o que há nela", not sem_descricao, ", ".join(sem_descricao))
    s.ir("#/mais")
    itens = s.p.locator("#app .lista-mais li").count()
    conferir("Clareza", "no \"Mais\", cada item tem uma explicação curta", itens >= 4 and s.p.locator("#app .lista-mais .descricao").count() >= itens - 5)
    faltam = []
    for rota in ["#/casos", "#/agenda", "#/conta", "#/supervisao", "#/indicadores"]:
        s.ir(rota)
        if not s.js("(() => { const h = document.querySelector('#app h1'), n = h && h.nextElementSibling; return !!n && (n.matches('.subtitulo, .suave, .aviso')); })()"):
            faltam.append(rota)
    conferir("Clareza", "as telas principais têm uma frase logo abaixo do título explicando para que servem", not faltam, ", ".join(faltam))
    s.fechar()
    # Com o banco ligado, "Esqueci minha senha" pede o link ao Supabase Auth, com a mesma resposta para todos
    s = Sessao(nav, base, "Esqueci a senha (banco simulado)")
    enviados, estado = supabase_simulado(s)
    s.abrir("#/esqueci-senha")
    s.p.fill("#es-email", "nao-e-email")
    s.clicar('form[data-form="recuperar-senha"] button[type=submit]')
    conferir("Senha", "banco ligado: e-mail inválido é recusado no campo, sem chamar o servidor",
             s.p.get_attribute("#es-email", "aria-invalid") == "true" and not estado.get("recuperar"))
    s.p.fill("#es-email", "bia.estagiaria@clinica.example.org")
    s.clicar('form[data-form="recuperar-senha"] button[type=submit]')
    s.p.wait_for_timeout(300)
    conferir("Senha", "banco ligado: o pedido vai ao Supabase Auth e a resposta não revela se a conta existe",
             (estado.get("recuperar") or [{}])[-1].get("email") == "bia.estagiaria@clinica.example.org" and "Se o e-mail estiver cadastrado" in s.p.locator("#es-resposta").inner_text())
    s.fechar()
    # Libras: a política de segurança libera só o VLibras (gov.br e o caminho dele no jsDelivr), sem o estatístico de uso
    csp = re.search(r'Content-Security-Policy" content="([^"]+)"', (RAIZ / "index.html").read_text(encoding="utf-8")).group(1)
    diretivas = {d.split()[0]: d.split()[1:] for d in csp.split("; ")}
    jsdelivr = [f for fontes in diretivas.values() for f in fontes if "jsdelivr" in f]
    conferir("Libras", "a política de segurança libera o VLibras (gov.br e só o caminho dele no jsDelivr) e não libera o estatístico de uso (PostHog)",
             "https://vlibras.gov.br" in diretivas["script-src"] and "https://vlibras.gov.br" in diretivas["frame-src"]
             and jsdelivr and all(f == "https://cdn.jsdelivr.net/gh/spbgovbr-vlibras/" for f in jsdelivr) and "posthog" not in csp, csp[:160])
    try:
        urllib.request.urlopen(urllib.request.Request("https://vlibras.gov.br/app/vlibras-plugin.js", method="HEAD"), timeout=8)
        com_rede = True
    except Exception:
        com_rede = False
    if not com_rede:
        print("  (Libras ao vivo: pulado, sem acesso ao vlibras.gov.br nesta máquina)")
        return
    # Ao vivo: abre o VLibras pelo menu e espera o avatar carregar (eventos que o próprio VLibras manda)
    ctx = nav.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR")
    p = ctx.new_page()
    pedidos = []
    p.on("request", lambda r: pedidos.append(r.url))
    p.goto(base + "#/entrar")
    p.wait_for_selector("#app h1")
    p.evaluate("window.__ev = []; addEventListener('message', e => { if (e.data && e.data.type === 'unity_event') __ev.push(e.data.event); })")
    p.click("#botao-conta")
    p.click('[data-acao="vlibras"]')
    menu_fechou = not p.is_visible("#menu-conta")
    try:
        p.wait_for_function("() => window.__ev.includes('on_load_player')", timeout=90000)
        carregou = True
    except Exception:
        carregou = False
    conferir("Libras", "o item Libras abre o VLibras na hora (fecha o menu) e o avatar carrega",
             carregou and menu_fechou and p.evaluate("!!document.getElementById('vlibras-access-wrapper')"), ", ".join(sorted(set(p.evaluate("__ev")))))
    conferir("Libras", "nenhum pedido vai para o estatístico de uso do VLibras (PostHog)", not any("posthog" in u for u in pedidos))
    # No celular (pedido do grupo, 03/12): no iPhone a janela aparecia grande e sem ícones (sem o X). Agora os ícones
    # viram arquivos locais (blob:), a janela abre sempre pequena e o botão "Fechar Libras" do site fecha o tradutor
    try:
        p.wait_for_selector("#fechar-libras:not([hidden])", timeout=20000)
        p.wait_for_timeout(1500)
        icones = p.evaluate("""() => [...document.getElementById('vlibras-app-root').shadowRoot.querySelectorAll('[style*="--icon"]')]
            .map(e => e.style.getPropertyValue('--icon'))""")
        conferir("Libras", "os ícones do VLibras viram arquivos locais (blob:), sem o redirecionamento do gov.br que o Safari do iPhone não mostrava",
                 icones and all("blob:" in i for i in icones), f"{len(icones)} ícones")
        p.click("#vlibras-app-root >> button[aria-label='Expandir']")
        p.wait_for_timeout(600)
        p.click("#fechar-libras")
        p.wait_for_timeout(800)
        fechou = p.evaluate("() => document.getElementById('fechar-libras').hidden && !document.getElementById('vlibras-app-root').getAttribute('data-expanded')")
        p.evaluate("PEP.acessibilidade.abrirVlibras()")
        p.wait_for_selector("#fechar-libras:not([hidden])", timeout=10000)
        p.wait_for_timeout(3500)
        pequeno = p.evaluate("() => document.getElementById('vlibras-app-root').getAttribute('data-expanded') !== 'true'")
        conferir("Libras", "o botão \"Fechar Libras\" fecha o tradutor (mesmo em tela cheia, apesar de o VLibras pegar os toques) e ele reabre pequeno",
                 fechou and pequeno, f"fechou={fechou} pequeno={pequeno}")
        p.keyboard.press("Escape")
        p.wait_for_timeout(600)
        conferir("Libras", "a tecla Esc também fecha o tradutor", p.evaluate("document.getElementById('fechar-libras').hidden"))
    except Exception as e:
        conferir("Libras", "o botão \"Fechar Libras\" aparece com o tradutor aberto", False, str(e).split("\n")[0][:160])
    ctx.close()


def risco_e_seguranca(nav, base):
    s = Sessao(nav, base, "Risco e segurança")
    # Estagiária: avaliação de risco e plano de segurança feito com o paciente
    s.entrar("bia.estagiaria")
    s.ir("#/caso/c01/risco")
    s.axe("Caso · risco e segurança")
    conferir("Risco", "a aba mostra os números de urgência (SAMU 192, CVV 188)", "192" in s.p.locator("#app").inner_text() and "188" in s.p.locator("#app").inner_text())
    s.clicar("#form-risco summary")
    s.clicar('[data-acao="registrar-risco"]')
    conferir("Risco", "avaliação sem descrição é recusada", s.p.locator("#rk-desc-erro").count() == 1)
    s.p.select_option("#rk-tipo", "ideacao-suicida")
    s.p.check("#rk-nivel-moderado")
    s.p.fill("#rk-desc", "Relata pensamentos de morte nas últimas semanas, sem plano. Rede de apoio presente.")
    s.p.check("#rk-c-plano-seguranca")
    s.clicar('[data-acao="registrar-risco"]')
    r = s.js("PEP.db.riscos[PEP.db.riscos.length-1]")
    selo = s.p.locator('a.etiqueta.perigo[href="#/caso/c01/risco"]')
    conferir("Risco", "avaliação registrada aguardando a ciência da supervisão, com selo no cabeçalho do caso",
             r["casoId"] == "c01" and not r.get("cienciaEm") and selo.count() == 1 and "aguardando ciência" in (selo.text_content() or ""))
    conferir("Risco", "estagiária não vê o registro de notificação compulsória (é do supervisor)", s.p.locator('[data-acao="registrar-notificacao"]').count() == 0)
    s.clicar("#plano summary")
    s.clicar('[data-acao="salvar-plano"]')
    conferir("Risco", "plano sem os campos essenciais e sem confirmar que foi feito com o paciente é recusado",
             s.p.locator("#pl-sinaisAlerta-erro").count() == 1 and s.p.locator("#pl-revisado-erro").count() == 1)
    s.p.fill("#pl-sinaisAlerta", "Insônia por duas noites seguidas; vontade de ficar sozinha.")
    s.p.fill("#pl-estrategiasProprias", "Respiração lenta; caminhar; escrever no caderno.")
    s.p.fill("#pl-pessoasAjuda", "A amiga de infância (o telefone fica com a paciente).")
    s.p.check("#pl-revisado")
    s.clicar('[data-acao="salvar-plano"]')
    conferir("Risco", "plano de segurança salvo como versão 1", s.js("PEP.regras.planoAtual(PEP.util.porId(PEP.db.casos,'c01')).versao") == 1)
    s.sair()
    # Supervisora: aviso no painel, ciência, notificação e assinatura do plano
    s.entrar("helena.supervisora")
    conferir("Risco", "o painel da supervisora avisa a avaliação aguardando a ciência dela", "aguardando a sua ciência" in s.p.locator("#app").inner_text())
    s.ir("#/caso/c01/risco")
    s.clicar(f'[data-acao="dar-ciencia-risco"][data-id="{r["id"]}"]')
    conferir("Risco", "supervisora dá ciência (quem e quando ficam registrados)", s.js(f"PEP.util.porId(PEP.db.riscos,'{r['id']}').cienciaPor") == "u-sup1")
    s.clicar(f'details:has([data-acao="registrar-notificacao"][data-id="{r["id"]}"]) summary')
    s.p.select_option(f"#nt-orgao-{r['id']}", "vigilancia")
    s.clicar(f'[data-acao="registrar-notificacao"][data-id="{r["id"]}"]')
    conferir("Risco", "supervisora registra a notificação compulsória, com o fundamento legal à vista",
             s.js("PEP.db.notificacoes.length") == len(DADOS["notificacoes"]) + 1 and "Lei 13.819/2019" in s.p.locator("#app").inner_text())
    s.clicar('[data-acao="assinar-plano"]')
    conferir("Risco", "supervisora assina o plano de segurança", "Assinado por" in s.p.locator("#plano").inner_text())
    s.sair()
    # Paciente: o plano no portal
    s.entrar("paciente01")
    s.ir("#/meu-plano")
    s.axe("Meu plano de segurança")
    texto = s.p.locator("#app").inner_text()
    conferir("Risco", "paciente lê o próprio plano de segurança no portal, com os números de urgência", "Insônia por duas noites" in texto and "188" in texto)
    s.sair()
    # Técnica: triagem com risco e cópia de adolescente
    s.entrar("ana.tecnica")
    s.ir("#/triagem/i02")
    s.escolher("#tr-risco", "risco")
    conferir("Risco", "na triagem, 'risco identificado' abre os campos da avaliação", s.p.is_visible("#tr-rk-desc"))
    s.clicar('[data-acao="concluir-triagem"]')
    conferir("Risco", "triagem com risco exige descrever o que foi observado (não passa da etapa 2 sem isso)", s.p.locator("#tr-rk-desc-erro").count() == 1 and s.etapa() == 2)
    s.p.fill("#tr-rk-desc", "Relata ideação suicida passiva desde o luto; nega plano. Orientada sobre o CVV.")
    s.clicar('[data-acao="concluir-triagem"]')
    novo = s.js("PEP.db.casos[PEP.db.casos.length-1]")
    conferir("Risco", "o caso já nasce com a avaliação de risco da triagem, aguardando a supervisão",
             s.js(f"PEP.db.riscos.some(r => r.casoId === '{novo['id']}' && r.registradoPor === 'u-tec' && !r.cienciaEm)"))
    s.ir("#/painel")
    conferir("Risco", "o painel da técnica destaca o caso com risco que ainda não tem grupo", "Risco visto na triagem" in s.p.locator("#app").inner_text())
    s.justificar("c04", "pedido-paciente")
    s.ir("#/imprimir/c04")
    tela = s.p.locator("#app").inner_text()
    copia = tela.split("Cópia do prontuário psicológico")[-1]
    conferir("Risco", "cópia de adolescente omite o relato de violência e a notificação (Código de Ética, art. 13); só a equipe é avisada",
             "Relata agressão física" not in copia and "Conselho Tutelar" not in copia and "omite 2 registro(s)" in tela)
    s.justificar("c03", "pedido-paciente")
    s.ir("#/imprimir/c03")
    copia3 = s.p.locator("#app").inner_text()
    conferir("Risco", "cópia de adulto traz a avaliação de risco e o plano de segurança", "Avaliações de risco" in copia3 and "Plano de segurança (versão 1" in copia3)
    s.fechar()


def revisor_de_escrita(nav, base):
    s = Sessao(nav, base, "Revisor de escrita")
    s.entrar("duda.estagiaria")
    # As regras, direto
    achados = s.js("PEP.revisor.analisar('O paciente alega que a mãe é manipuladora. Contato: (11) 91234-5678. Conversou com Joana.').map(a => a.tipo)")
    conferir("Revisor", "aponta 'alega', juízo de valor, telefone e nome de terceiro no texto",
             "duvida" in achados and "juizo" in achados and achados.count("identificacao") >= 2, ", ".join(achados))
    limpo = s.js("PEP.revisor.analisar('Sessão 5. Tema: rotina de sono. Intervenção: psicoeducação sobre higiene do sono. Plano: registro diário até a próxima sessão.')")
    conferir("Revisor", "registro técnico com tema, intervenção e plano não recebe apontamento", limpo == [])
    conferir("Revisor", "'alega' não é apontado dentro de outra palavra ('alegações')", s.js("PEP.revisor.analisar('Sem alegações novas nesta semana.').length") == 0)
    # A evolução devolvida da Duda: o revisor aponta o que a supervisão devolveu
    s.ir("#/caso/c03/evolucoes")
    conferir("Revisor", "na evolução devolvida, o revisor aponta falta de intervenção e de plano",
             "intervenção" in s.p.locator("#ev-e05-revisor").inner_text() and "plano" in s.p.locator("#ev-e05-revisor").inner_text())
    novo_texto = "Sessão 3. Paciente alega briga com a mãe. Trabalhada a expressão de sentimentos. Plano: retomar o tema na próxima sessão."
    s.p.fill("#ev-e05", novo_texto)
    s.p.wait_for_timeout(700)   # o revisor espera a pessoa parar de digitar
    conferir("Revisor", "enquanto a estagiária escreve, o revisor sugere 'relata' no lugar de 'alega'", "relata" in s.p.locator("#ev-e05-revisor").inner_text())
    s.clicar('[data-acao="ver-como-paciente"][data-alvo="ev-e05"]')
    conferir("Revisor", "'Ver como o paciente lê' mostra o texto do jeito que sai na cópia",
             "Paciente alega briga com a mãe" in s.p.locator("#ev-e05-previa").inner_text() and s.p.get_attribute('[data-alvo="ev-e05"]', "aria-expanded") == "true")
    s.axe("Evolução com revisor e prévia")
    s.clicar('[data-acao="salvar-evolucao"][data-id="e05"][data-modo="enviar"]')
    conferir("Revisor", "o revisor não bloqueia: a estagiária decide e envia", s.js("PEP.util.porId(PEP.db.evolucoes,'e05').status") == "enviada")
    s.sair()
    s.entrar("helena.supervisora")
    s.ir("#/supervisao")
    conferir("Revisor", "na fila de validação, a supervisora vê os apontamentos para orientar", "relata" in s.p.locator("#app").inner_text() and "Para orientar a supervisão" in s.p.locator("#app").inner_text())
    s.fechar()


def privacidade_na_tela(nav, base):
    s = Sessao(nav, base, "Privacidade na tela")
    s.entrar("ana.tecnica")
    # Motivo do acesso: o conteúdo clínico só abre com ele
    eventos_antes = s.js("PEP.db.auditoria.length")
    s.ir("#/caso/c01")
    conferir("Privacidade", "técnica fora da equipe vê a capa do caso e o pedido de motivo, não o conteúdo clínico",
             s.p.locator("#form-justificativa").count() == 1 and "Avaliação de demanda" not in s.p.locator("#app").inner_text())
    conferir("Privacidade", "só ver a capa do caso não gera o evento 'Abriu o prontuário'",
             not s.js(f"PEP.db.auditoria.slice({eventos_antes}).some(a => a.acao.indexOf('Abriu o prontuário') === 0)"))
    s.axe("Motivo do acesso")
    s.clicar('[data-acao="justificar-acesso"]')
    conferir("Privacidade", "sem escolher o motivo, não abre", s.p.locator("#form-justificativa").count() == 1 and s.p.locator('[id$="-erro"]').count() >= 1)
    s.p.check("#jt-motivo-outro")
    s.clicar('[data-acao="justificar-acesso"]')
    conferir("Privacidade", "motivo 'outro' exige a descrição", s.p.locator("#jt-detalhe-erro").count() == 1)
    s.p.check("#jt-motivo-pedido-paciente")
    s.clicar('[data-acao="justificar-acesso"]')
    s.p.wait_for_timeout(200)
    conferir("Privacidade", "com o motivo, o prontuário abre e a auditoria registra o motivo",
             "Avaliação de demanda" in s.p.locator("#app").inner_text()
             and s.js("PEP.db.auditoria.some(a => a.acao === 'Abriu o prontuário com motivo: Pedido do paciente (cópia do prontuário ou direito LGPD)' && a.alvo === 'c01')"))
    conferir("Privacidade", "a abertura com motivo é registrada uma vez só (sem evento duplicado)",
             s.js(f"PEP.db.auditoria.slice({eventos_antes}).filter(a => a.acao.indexOf('Abriu o prontuário') === 0 && a.alvo === 'c01').length") == 1)
    s.ir("#/caso/c07")
    conferir("Privacidade", "caso recém-triado, ainda sem grupo, abre sem pedir motivo", s.p.locator("#form-justificativa").count() == 0)
    s.ir("#/imprimir/c03")
    conferir("Privacidade", "a cópia em PDF também pede o motivo", s.p.locator("#form-justificativa").count() == 1)
    # Modo discreto
    s.ir("#/casos")
    s.clicar('[data-acao="modo-discreto"]')
    texto = s.p.locator("#app").inner_text()
    conferir("Privacidade", "modo discreto: pacientes aparecem pelas iniciais e pelo código do caso",
             "Paciente Exemplo 01" not in texto and "P. E. · c01" in texto and s.p.get_attribute('[data-acao="modo-discreto"]', "aria-pressed") == "true")
    s.ir("#/fila")
    conferir("Privacidade", "modo discreto continua ao navegar (fila sem nomes por extenso)", "Pessoa Inscrita 01" not in s.p.locator("#app").inner_text())
    s.ir("#/caso/c01")
    conferir("Privacidade", "modo discreto oculta telefone e e-mail na identificação", "oculto no modo discreto" in s.p.locator("#app").inner_text()
             and "paciente01@example.org" not in s.p.locator("#app").inner_text())
    s.clicar('[data-acao="modo-discreto"]')
    # Cobrir tela
    s.clicar('[data-acao="cobrir-tela"]')
    conferir("Privacidade", "'Cobrir tela' esconde tudo na hora e leva o foco para a cortina",
             s.p.is_visible("#cortina") and s.js("document.activeElement.id") == "cortina-voltar" and s.js("document.querySelector('.layout').inert") is True)
    s.axe("Tela coberta")
    s.clicar('[data-acao="descobrir-tela"]')
    conferir("Privacidade", "a tela volta como estava, sem sair do sistema", not s.p.is_visible("#cortina") and s.js("location.hash") == "#/caso/c01")
    # O paciente vê quem acessou o prontuário, com o motivo da técnica
    s.sair()
    s.entrar("paciente01")
    s.ir("#/meus-dados")
    s.axe("Meus dados com acessos")
    acessos = s.p.locator("#app").inner_text()
    conferir("Privacidade", "o paciente vê quem acessou o prontuário e o motivo registrado pela técnica",
             "Quem acessou o seu prontuário" in acessos and "Ana Lúcia" in acessos and "Motivo: Pedido do paciente" in acessos)
    conferir("Privacidade", "a lista mostra a categoria da ação, não o texto interno da auditoria",
             "Registrou informações no prontuário" in acessos and "Assinou e enviou evolução" not in acessos)
    s.fechar()


def faltas_e_urgencia(nav, base):
    s = Sessao(nav, base, "Faltas avisadas e urgência")
    # Visitante: relato com sinal de urgência mostra na hora os contatos de crise
    s.abrir("#/inscricao")
    s.p.fill("#f-nome", "Pessoa Urgente Teste")
    s.p.fill("#f-nasc", "1990-02-02")
    s.p.fill("#f-cpf", cpf_novo())
    s.p.fill("#f-tel", "11912345678")
    s.continuar()
    s.p.fill("#f-resumo", "Não aguento mais, preciso de ajuda")
    conferir("Urgência", "relato com sinal de urgência mostra na hora CVV 188 e SAMU 192 (sem bloquear a inscrição)",
             s.p.is_visible("#f-urgencia") and "188" in s.p.locator("#f-urgencia").inner_text())
    s.p.fill("#f-resumo", "Ansiedade no trabalho")
    conferir("Urgência", "relato sem sinal de urgência não mostra o alerta", not s.p.is_visible("#f-urgencia"))
    s.p.fill("#f-resumo", "Penso em me machucar, não sei o que fazer")
    s.p.check("#f-ciente")
    s.clicar('#form-inscricao button[type="submit"]')
    nova = s.js("PEP.db.inscricoes[PEP.db.inscricoes.length-1]")
    conferir("Urgência", "a inscrição guarda o sinal de urgência (calculado do relato)", nova.get("sinalUrgencia") is True)
    # Técnica: a inscrição urgente vem primeiro na fila e no painel
    s.entrar("ana.tecnica")
    conferir("Urgência", "o painel da técnica avisa a inscrição urgente", "sinal de urgência no relato" in s.p.locator("#app").inner_text())
    s.ir("#/fila")
    primeira = s.p.locator("tbody tr").first.inner_text()
    conferir("Urgência", "na fila, a inscrição com sinal de urgência aparece primeiro, marcada para contato no mesmo dia",
             "Pessoa Urgente Teste" in primeira and s.p.locator("tbody tr").first.locator(".etiqueta.perigo").count() == 1)
    s.ir("#/indicadores")
    conferir("Faltas", "indicadores mostram por que o paciente avisou que não iria", "Transporte ou distância" in s.p.locator("#app").inner_text())
    s.sair()
    # Paciente: "Não vou poder ir"
    s.entrar("paciente01")
    s.axe("Painel do paciente com aviso de falta")
    s.p.locator(".aviso-falta summary").nth(1).click()
    sid = s.p.locator('[data-acao="avisar-falta"]').nth(1).get_attribute("data-id")
    s.p.select_option(f"#mf-{sid}", "trabalho-estudo")
    s.clicar(f'[data-acao="avisar-falta"][data-id="{sid}"]')
    sessao = s.js(f"PEP.util.porId(PEP.db.sessoes, '{sid}')")
    conferir("Faltas", "o paciente avisa que não vai: vira falta justificada, com o motivo", sessao["presenca"] == "falta-justificada" and sessao["avisoPaciente"] and sessao["motivoFalta"] == "trabalho-estudo")
    conferir("Faltas", "o painel do paciente confirma o aviso", "Você avisou que não vai" in s.p.locator("#app").inner_text())
    s.sair()
    # Estagiária: vê o aviso no painel e na aba de sessões
    s.entrar("bia.estagiaria")
    conferir("Faltas", "o painel da estagiária mostra a falta avisada, para oferecer outro horário", "Falta avisada pelo paciente" in s.p.locator("#app").inner_text())
    s.ir("#/caso/c01/sessoes")
    conferir("Faltas", "na aba de sessões, a equipe vê que a falta foi avisada pelo paciente e o motivo", "avisada pelo paciente" in s.p.locator("#app").inner_text())
    s.sair()
    # Prazo de registro: a evolução atrasada aparece no painel (sessão s40 do caso c03, de propósito)
    s.entrar("duda.estagiaria")
    conferir("Prazo", "o painel da estagiária mostra a evolução atrasada (mais de 48 h)", "Evolução atrasada" in s.p.locator("#app").inner_text())
    s.fechar()


def contas(nav, base):
    s = Sessao(nav, base, "Contas")
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    s.axe("Estudantes e contas")
    s.clicar('[data-acao="gerar-senha-provisoria"][data-id="u-est8"]')
    s.p.wait_for_selector("#senha-gerada", timeout=20000)
    provisoria = s.p.locator("#senha-gerada").inner_text()
    conferir("Contas", "direção gera senha provisória (aparece uma vez; nos dados fica só o hash)", len(provisoria) == 19 and provisoria not in json.dumps(s.js("PEP.db")))
    s.clicar('[data-acao="alternar-conta"][data-id="u-est2"]')
    conferir("Contas", "direção desativa uma conta (o histórico continua)", s.js("PEP.util.porId(PEP.db.usuarios,'u-est2').ativo") is False)
    conferir("Contas", "a direção não tem botões para a própria conta", s.p.locator('[data-id="u-dir"]').count() == 0)
    s.sair()
    s.entrar("hugo.estagiario", provisoria, aceitar=False)
    conferir("Contas", "com a senha provisória, o primeiro acesso obriga a trocar", s.js("location.hash") == "#/trocar-senha")
    s.sair()
    s.abrir("#/entrar")
    s.p.fill("#lg-usuario", "caio.estagiario")
    s.p.fill("#lg-senha", SENHA)
    s.p.click("#lg-entrar")
    s.p.wait_for_function("() => !document.getElementById('login-erro').hidden", timeout=15000)
    conferir("Contas", "conta desativada não entra (mesma mensagem genérica de senha errada)", s.p.locator("#login-erro").inner_text() == "Usuário ou senha incorretos.")
    # Técnica: acesso do paciente 03 ao portal
    s.entrar("ana.tecnica")
    s.justificar("c03")
    s.ir("#/caso/c03")
    s.clicar('[data-acao="criar-acesso-portal"]')
    s.p.wait_for_selector("#senha-gerada", timeout=20000)
    senha3 = s.p.locator("#senha-gerada").inner_text()
    conta = s.js("PEP.db.usuarios.filter(u => u.pacienteId === 'p03')[0]") or {}
    conferir("Contas", "técnica cria o acesso do paciente ao portal (usuário a partir do e-mail, senha provisória)", conta.get("login") == "paciente03" and conta.get("senhaProvisoria") is True)
    s.sair()
    s.entrar("paciente03", senha3, aceitar=False)
    conferir("Contas", "o paciente entra com a senha provisória e precisa trocá-la", s.js("location.hash") == "#/trocar-senha")
    s.fechar()


def bloqueio_progressivo(nav, base):
    s = Sessao(nav, base, "Bloqueio progressivo")
    s.p.clock.install(time=datetime(2026, 11, 6, 10, 0))
    s.abrir("#/entrar")

    def errar(vezes):
        texto = ""
        for _ in range(vezes):
            s.p.fill("#lg-usuario", "rafael.supervisor")
            s.p.fill("#lg-senha", "senha-errada-123456")
            s.p.click("#lg-entrar")
            s.p.wait_for_function("() => !document.getElementById('login-erro').hidden && document.getElementById('lg-entrar').textContent === 'Entrar'", timeout=15000)
            texto = s.p.locator("#login-erro").inner_text()
            s.p.evaluate("document.getElementById('login-erro').hidden = true")
        return texto
    t1 = errar(5)
    s.p.clock.fast_forward("00:31")
    t2 = errar(5)
    conferir("Senha", "bloqueio progressivo: 30 s no 1º bloqueio e 60 s no 2º (quem tenta adivinhar fica cada vez mais lento)",
             "30 segundos" in t1 and "60 segundos" in t2, f"{t1} | {t2}")
    s.fechar()


def rascunho_automatico(nav, base):
    s = Sessao(nav, base, "Rascunho automático")
    s.p.clock.install(time=datetime(2026, 11, 6, 10, 0))
    s.entrar("bia.estagiaria")
    s.ir("#/caso/c01/evolucoes")
    s.clicar("details.cartao summary")
    texto = "Sessão de hoje. Tema: rotina de sono. Intervenção: psicoeducação. Plano: registro diário."
    s.p.fill("#nova-texto", texto)
    antes = s.js("PEP.db.evolucoes.length")
    s.p.clock.fast_forward("14:05")
    s.p.wait_for_timeout(300)
    nova = s.js("PEP.db.evolucoes[PEP.db.evolucoes.length-1]")
    conferir("Sessão", "o texto que estava sendo escrito vira rascunho antes de a sessão encerrar por inatividade",
             s.js("PEP.db.evolucoes.length") == antes + 1 and nova["status"] == "rascunho" and nova["texto"] == texto
             and "guardado como rascunho" in s.p.locator("#aviso-sessao-texto").inner_text())
    s.fechar()


def supabase_simulado(s, fatores=()):
    """Liga o adaptador do Supabase nesta sessão, contra um servidor simulado que responde como a API
    documentada (Auth, PostgREST e Storage). fatores = segundo fator (MFA) da conta, como o Auth devolve."""
    url = "https://vinculo-teste.supabase.co"
    enviados, estado = [], {"renovou": False, "storage": "", "verificacoes": [], "autorizacoes": []}

    def snake(k):
        return re.sub(r"(?<!^)(?=[A-Z])", "_", k).lower()
    tabelas = {snake(c): [{snake(k): v for k, v in r.items() if k != "senhaHash"} for r in regs] for c, regs in DADOS.items() if not c.startswith("_")}

    def responder(route):
        req = route.request
        partes = urllib.parse.urlparse(req.url)
        if partes.path == "/auth/v1/token":
            if "refresh_token" in partes.query:
                estado["renovou"] = True
                return route.fulfill(status=200, content_type="application/json", body=json.dumps({"access_token": "tok-renovado", "refresh_token": "ref-2", "expires_in": 3600}))
            if json.loads(req.post_data or "{}").get("password") == SENHA:
                # token que vence em 30 s: o próximo pedido já precisa renová-lo
                return route.fulfill(status=200, content_type="application/json", body=json.dumps({"access_token": "tok-1", "refresh_token": "ref-1", "expires_in": 30}))
            return route.fulfill(status=400, content_type="application/json", body='{"error":"invalid_grant"}')
        if partes.path == "/auth/v1/recover":   # "Esqueci minha senha": o Auth manda o link (aqui, só registra o pedido)
            estado.setdefault("recuperar", []).append(json.loads(req.post_data or "{}"))
            return route.fulfill(status=200, content_type="application/json", body="{}")
        if partes.path == "/auth/v1/user":
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"id": "auth-teste", "factors": list(fatores)}))
        fator = re.fullmatch(r"/auth/v1/factors/([^/]+)/(challenge|verify)", partes.path)
        if fator:   # MFA: desafio e verificação do código (o código certo deste servidor é 123456)
            if fator.group(2) == "challenge":
                return route.fulfill(status=200, content_type="application/json", body=json.dumps({"id": "desafio-" + fator.group(1), "type": "totp", "expires_at": 4102444800}))
            corpo = json.loads(req.post_data or "{}")
            estado["verificacoes"].append(corpo)
            if corpo == {"challenge_id": "desafio-" + fator.group(1), "code": "123456"}:
                return route.fulfill(status=200, content_type="application/json", body=json.dumps({"access_token": "tok-aal2", "refresh_token": "ref-aal2", "expires_in": 3600}))
            return route.fulfill(status=422, content_type="application/json", body='{"code":"mfa_verification_failed","msg":"Invalid TOTP code entered"}')
        if partes.path.startswith("/storage/v1/object/anexos/"):
            estado["storage"] = partes.path
            return route.fulfill(status=200, content_type="application/json", body='{"Key":"ok"}')
        if partes.path.startswith("/rest/v1/"):
            estado["autorizacoes"].append(req.headers.get("authorization"))
            tabela = partes.path.split("/")[-1]
            if req.method == "GET":
                return route.fulfill(status=200, content_type="application/json", body=json.dumps(tabelas.get(tabela, [])))
            enviados.append({"metodo": req.method, "tabela": tabela, "corpo": json.loads(req.post_data or "null"), "autorizacao": req.headers.get("authorization")})
            if tabela == "evolucoes":  # o banco recusa com um "detalhe" que traz dados da linha
                return route.fulfill(status=400, content_type="application/json",
                                     body=json.dumps({"code": "23514", "message": "new row violates check constraint", "details": "Failing row contains (Paciente Exemplo 01, conteúdo sigiloso)"}))
            return route.fulfill(status=201 if req.method == "POST" else 204, body="")   # Prefer: return=minimal → sem corpo
        return route.fulfill(status=404, body="")
    s.ctx.route(url + "/**", responder)
    # Liga o adaptador só neste teste: troca o js/config-banco.js servido
    s.ctx.route("**/js/config-banco.js", lambda r: r.fulfill(status=200, content_type="application/javascript",
                body="var PEP = window.PEP || {}; window.PEP = PEP; PEP.configBanco = { adaptador: 'supabase', supabaseUrl: '" + url + "', supabaseChaveAnon: 'chave-anon-teste' };"))
    return enviados, estado


def endereco_de_demonstracao(nav, base):
    """Dois endereços, o mesmo código (js/ambiente.js): a raiz é o sistema da clínica e /demo/ é a demonstração
    (dados fictícios no navegador, contas à vista), que nunca usa o banco, mesmo com ele ligado."""
    import subprocess
    r = subprocess.run([sys.executable, str(RAIZ / "ferramentas" / "gerar_demo.py"), "--conferir"], capture_output=True, text=True)
    conferir("Demonstração", "demo/index.html em dia com o index.html (ferramentas/gerar_demo.py)", r.returncode == 0, r.stdout.strip())
    s = Sessao(nav, base + "demo/", "Demonstração", viewport={"width": 390, "height": 844})
    s.abrir("#/entrar")
    conferir("Demonstração", "abre em /demo/ com o título da aba e o aviso de dados fictícios",
             "Vinculum · Demonstração" in s.p.title() and "dados fictícios" in s.p.locator("#app").inner_text(), s.p.title())
    conferir("Demonstração", "as contas de demonstração já vêm abertas (quem chega pelo QR Code toca e entra)",
             s.js("!!document.querySelector('details.contas-demo-detalhes[open]')") and s.p.locator(".contas-demo .perfil-cartao").first.is_visible())
    conferir("Demonstração", "logotipo, dados e scripts vêm da raiz do site (nenhum arquivo faltando)",
             s.js("[...document.images].every(i => i.complete && i.naturalWidth > 0)")
             and s.js("performance.getEntriesByType('resource').every(r => !r.name.includes('/demo/js/') && !r.name.includes('/demo/dados/'))"))
    s.axe("Entrar (demonstração)")
    s.p.locator(".contas-demo .perfil-cartao").first.click()
    s.p.click("#lg-entrar")
    s.pular_abertura()
    s.p.wait_for_function("() => location.hash === '#/painel'", timeout=15000)
    conferir("Demonstração", "entra com uma conta de demonstração e continua no endereço /demo/",
             s.js("location.pathname").endswith("/demo/") and s.js("location.hash") == "#/painel")
    conferir("Demonstração", "dados e sessão guardados com chaves próprias (-demo): não se misturam com o sistema",
             s.js("!!localStorage.getItem('vinculo-dados-v2-demo') && !!sessionStorage.getItem('vinculo-sessao-v2-demo')")
             and s.js("!localStorage.getItem('vinculo-dados-v2') && !sessionStorage.getItem('vinculo-sessao-v2')"))
    s.fechar()
    # Com o banco ligado na configuração, a demonstração continua no navegador; a raiz vira o sistema da clínica
    d = Sessao(nav, base + "demo/", "Demonstração com o banco ligado")
    supabase_simulado(d)
    d.abrir("#/entrar")
    conferir("Demonstração", "com o banco ligado, /demo/ continua com os dados fictícios do navegador e as contas",
             d.js("PEP.configBanco.adaptador") == "supabase" and not d.js("!!PEP.repo.adaptador().remoto")
             and d.p.locator(".contas-demo .perfil-cartao").count() > 0)
    d.fechar()
    r = Sessao(nav, base, "Sistema com o banco ligado")
    supabase_simulado(r)
    r.abrir("#/entrar")
    conferir("Demonstração", "com o banco ligado, o sistema da clínica não mostra contas nem 'Restaurar dados de demonstração'",
             r.js("!!PEP.repo.adaptador().remoto") and r.p.locator(".contas-demo-detalhes").count() == 0
             and r.p.locator('[data-acao="restaurar"]').count() == 0, r.p.locator("#app").inner_text()[:120])
    r.fechar()


def adaptador_supabase(nav, base):
    """O adaptador do Supabase contra o servidor simulado: confere o que o site envia ao banco sem
    precisar de um projeto criado."""
    s = Sessao(nav, base, "Adaptador Supabase (simulado)")
    erros_antes = len(erros_console)
    enviados, estado = supabase_simulado(s)
    s.abrir("#/entrar")
    s.p.fill("#lg-usuario", "bia.estagiaria")
    s.p.fill("#lg-senha", "senha-errada-123456")
    s.p.click("#lg-entrar")
    s.p.wait_for_function("() => !document.getElementById('login-erro').hidden", timeout=15000)
    conferir("Banco (simulado)", "login errado: nada é gravado no banco 'em nome de visitante' (fica no registro do Supabase Auth)", not enviados)
    s.entrar("bia.estagiaria")
    conferir("Banco (simulado)", "login pelo Supabase Auth e dados carregados da API", s.js("location.hash") == "#/painel" and s.js("PEP.db.casos.length") == len(DADOS["casos"]))
    aceites = [e for e in enviados if e["tabela"] == "aceites"]
    auditoria = [e for e in enviados if e["tabela"] == "auditoria"]
    conferir("Banco (simulado)", "gravação aceita a resposta 201 sem corpo (Prefer: return=minimal)", aceites and s.js("location.hash") == "#/painel")
    conferir("Banco (simulado)", "data e hora vão com fuso (ISO em UTC), não como hora local solta", aceites and aceites[0]["corpo"]["em"].endswith("Z"), aceites[0]["corpo"]["em"] if aceites else "")
    conferir("Banco (simulado)", "evento de auditoria vai sem hora e sem hash (quem carimba e encadeia é o banco)",
             auditoria and all(not ({"em", "hash", "hash_anterior"} & set(e["corpo"])) for e in auditoria))
    conferir("Banco (simulado)", "token de acesso curto é renovado sozinho antes de vencer", estado["renovou"] and enviados[-1]["autorizacao"] == "Bearer tok-renovado")
    # Anexo: o caminho no Storage começa pelo caso (é o que a política confere)
    s.ir("#/caso/c01/documentos")
    s.p.set_input_files("#ax-arquivo", files=[{"name": "encaminhamento.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"}])
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(600)
    conferir("Banco (simulado)", "anexo vai para o Storage no caminho <caso>/<arquivo>", estado["storage"].startswith("/storage/v1/object/anexos/c01/arq-"), estado["storage"])
    # "Failed to load resource" é o aviso do navegador para o login errado (resposta 400), provocado acima
    inesperados = [m for _, m in erros_console[erros_antes:] if "Failed to load resource" not in m]
    conferir("Banco (simulado)", "nenhum erro de JavaScript até aqui (respostas 201 e 204 sem corpo são aceitas)", not inesperados, "; ".join(inesperados)[:200])
    # Erro do banco: o console não recebe o "detalhe" com dados da linha
    s.ir("#/caso/c01/evolucoes")
    s.clicar("details.cartao summary")
    s.p.fill("#nova-texto", "Sessão de teste. Tema, intervenção e plano para a próxima.")
    s.clicar('[data-acao="nova-evolucao"][data-modo="rascunho"]')
    s.p.wait_for_timeout(400)
    novos = erros_console[erros_antes:]
    conferir("Banco (simulado)", "erro do servidor não leva para o console o conteúdo da linha recusada",
             any("evolucoes" in m and "23514" in m for _, m in novos) and not any("sigiloso" in m or "Failing row" in m for _, m in novos), "; ".join(m for _, m in novos)[:200])
    del erros_console[erros_antes:]   # erro provocado de propósito: não conta para o teste do console
    s.fechar()


def transicao_de_semestre(nav, base):
    s = Sessao(nav, base, "Transição de semestre")
    mensagens = dialogos   # textos dos diálogos de confirmação, guardados pela Sessao
    # Estagiária: resumo de transferência, com o rascunho gerado do prontuário
    s.entrar("duda.estagiaria")
    s.ir("#/caso/c03/evolucoes")
    s.clicar("#resumo-transferencia summary")
    modelo = s.p.locator("#nova-transf").input_value()
    conferir("Transição", "o resumo de transferência já vem com período, sessões, demanda e objetivos tirados do prontuário",
             all(x in modelo for x in ("Período:", "sessões com presença", "Demanda:", "Objetivos:", "O que foi trabalhado:")), modelo[:120].replace("\n", " "))
    s.axe("Caso · resumo de transferência")
    s.clicar('#resumo-transferencia [data-acao="nova-evolucao"][data-modo="enviar"]')
    conferir("Transição", "sem completar as seções, o resumo não é enviado (o campo diz o que falta)",
             s.p.locator("#nova-transf").get_attribute("aria-invalid") == "true" and "O que foi trabalhado" in s.p.locator("#nova-transf-erro").inner_text())
    texto = (modelo.replace("O que foi trabalhado: ", "O que foi trabalhado: rotina de sono e estratégias para a ansiedade no trabalho.")
             .replace("Como o paciente está agora: ", "Como o paciente está agora: mais estável, dorme melhor e ainda evita conflitos.")
             .replace("Sugestões para a continuidade: ", "Sugestões para a continuidade: retomar o plano de segurança e treinar assertividade."))
    s.p.fill("#nova-transf", texto)
    s.clicar('#resumo-transferencia [data-acao="nova-evolucao"][data-modo="enviar"]')
    resumo = s.js("PEP.db.evolucoes.filter(e => e.casoId === 'c03' && e.tipo === 'transferencia')[0]") or {}
    conferir("Transição", "completo, o resumo é assinado e enviado à supervisão (sem sessão vinculada)",
             resumo.get("status") == "enviada" and resumo.get("sessaoId") is None)
    s.sair()
    # Supervisora: o que falta para a passagem; valida o resumo; passa outro caso com justificativa
    s.entrar("helena.supervisora")
    s.ir("#/caso/c03")
    conferir("Transição", "o quadro da passagem mostra o que falta; evolução esperando a validação impede (botão desligado)",
             "esperando a supervisão" in s.p.locator("#passagem .checklist").inner_text() and s.p.locator("#form-passagem button[type=submit]").is_disabled())
    lista = s.p.locator("#passagem .checklist")
    conferir("Transição", "a lista de verificação usa ícones desenhados (não ✓ ✗ !, que mudam de aparelho para aparelho) e diz o estado ao leitor de tela",
             lista.locator(".marca svg").count() == lista.locator("li").count() > 0 and not any(c in lista.inner_text() for c in "✓✗")
             and "Impede a passagem" in lista.inner_text())
    s.ir("#/caso/c03/evolucoes")
    s.clicar(f'[data-acao="validar-evolucao"][data-id="{resumo.get("id")}"]')
    conferir("Transição", "a supervisora valida o resumo de transferência como valida uma evolução",
             s.js(f"PEP.util.porId(PEP.db.evolucoes, '{resumo.get('id')}').status") == "validada")
    s.ir("#/caso/c02")
    s.clicar("#passagem details summary")
    s.p.select_option("#pc-destino", "d-a2")
    s.clicar("#form-passagem button[type=submit]")
    conferir("Transição", "sem resumo validado, a passagem pede justificativa e a confirmação de que o paciente foi avisado",
             s.p.locator("#pc-justificativa").get_attribute("aria-invalid") == "true" and s.p.locator("#pc-avisado").get_attribute("aria-invalid") == "true"
             and s.js("PEP.util.porId(PEP.db.casos, 'c02').subgrupoId") == "d-a1")
    s.p.fill("#pc-justificativa", "Reorganização das duplas do grupo A.")
    s.p.check("#pc-avisado")
    s.clicar("#form-passagem button[type=submit]")
    t2 = s.js("PEP.db.transferencias.filter(t => t.casoId === 'c02')[0]") or {}
    conferir("Transição", "com a justificativa, o caso passa para a outra dupla e a passagem fica registrada",
             s.js("PEP.util.porId(PEP.db.casos, 'c02').subgrupoId") == "d-a2" and t2.get("deSubgrupoId") == "d-a1" and t2.get("resumoId") is None)
    s.sair()
    # Direção encerra o estágio da dupla 2: o aviso diz quais casos ficam sem dupla
    s.entrar("marta.direcao")
    s.ir("#/alocacao")
    s.clicar('[data-acao="encerrar-estagio"][data-id="u-est3"]')
    s.clicar('[data-acao="encerrar-estagio"][data-id="u-est4"]')
    conferir("Transição", "ao encerrar o estágio, a direção é avisada de quantos casos ficam sem dupla ativa (só quando sai o último da dupla), sem nome de paciente",
             len(mensagens) >= 2 and "sem dupla ativa" not in mensagens[-2] and "caso(s) ficam sem dupla ativa" in mensagens[-1]
             and not any(pc["nome"] in mensagens[-1] for pc in s.js("PEP.db.pacientes.map(p => ({nome: p.nome}))")),
             (mensagens[-1] if mensagens else "").replace("\n", " ")[:160])
    s.sair()
    s.entrar("ana.tecnica")
    s.ir("#/alocacao")
    conferir("Transição", "a técnica vê os casos sem dupla ativa na alocação", "Caso sem dupla ativa" in s.p.locator("#app").inner_text()
             and s.p.locator('#app .aviso a[href="#/caso/c03"]').count() == 1)
    s.sair()
    # Supervisora: passa o caso com o resumo validado para a dupla 1
    s.entrar("helena.supervisora")
    conferir("Transição", "o painel da supervisão avisa o caso sem dupla ativa (nas pendências)",
             s.p.locator('#app .lista-itens li:has(a[href="#/caso/c03"]):has-text("sem dupla ativa")').count() == 1)
    s.ir("#/caso/c03")
    s.axe("Caso · passagem do caso")
    s.p.select_option("#pc-destino", "d-a1")
    s.p.check("#pc-avisado")
    s.clicar("#form-passagem button[type=submit]")
    t3 = s.js("PEP.db.transferencias.filter(t => t.casoId === 'c03')[0]") or {}
    conferir("Transição", "com o resumo validado, o caso passa para a nova dupla sem pedir justificativa",
             s.js("PEP.util.porId(PEP.db.casos, 'c03').subgrupoId") == "d-a1" and t3.get("resumoId") == resumo.get("id") and t3.get("pacienteAvisado") is True)
    s.ir("#/painel")
    conferir("Transição", "depois da passagem, o caso sai das pendências",
             s.p.locator('#app .lista-itens li:has(a[href="#/caso/c03"]):has-text("sem dupla ativa")').count() == 0)
    s.sair()
    # Nova dupla: vê o caso inteiro, com o resumo e a passagem
    s.entrar("bia.estagiaria")
    s.ir("#/caso/c03/evolucoes")
    conferir("Transição", "a nova dupla lê o resumo de transferência no prontuário", "Resumo de transferência" in s.p.locator("#app").inner_text()
             and "rotina de sono" in s.p.locator("#app").inner_text())
    s.ir("#/caso/c03")
    conferir("Transição", "e vê de onde o caso veio", "com resumo de transferência validado" in s.p.locator("#passagem").inner_text())
    conferir("Transição", "o resumo entra na cópia do prontuário, com o nome", s.js("PEP.telas.copiaProntuario(PEP.util.porId(PEP.db.casos, 'c03'), '').indexOf('Resumo de transferência') !== -1"))
    s.fechar()


def cadastro_busca_e_auditoria(nav, base):
    s = Sessao(nav, base, "Cadastro, busca e auditoria")
    # Último acesso: a 2ª entrada mostra quando foi a 1ª e as tentativas erradas no meio
    s.entrar("bia.estagiaria")
    conferir("Acesso", "no primeiro acesso não há aviso de último acesso", s.p.locator("#aviso-acesso").count() == 0)
    # Modelo de evolução: entra no texto, e um segundo modelo vai para o fim, sem apagar
    s.ir("#/caso/c01/evolucoes")
    s.clicar("details.cartao summary")
    s.clicar('[data-acao="inserir-modelo"][data-modelo="sessao"]')
    t1 = s.p.locator("#nova-texto").input_value()
    s.p.fill("#nova-texto", t1.replace("Tema trabalhado: ", "Tema trabalhado: rotina de sono"))
    s.clicar('[data-acao="inserir-modelo"][data-modelo="acolhimento"]')
    t2 = s.p.locator("#nova-texto").input_value()
    conferir("Evolução", "\"Inserir modelo\" põe os tópicos no texto; o segundo modelo vai para o fim, sem apagar o que foi escrito",
             t1.startswith("Tema trabalhado:") and "rotina de sono" in t2 and "Demanda trazida:" in t2 and str(len(t2)) in s.p.locator("#nova-texto-contador").inner_text())
    # Busca: só entre os casos da própria dupla, sem o nome no endereço
    s.ir("#/busca")
    s.p.fill("#busca-paciente", "exemplo 02")
    s.p.press("#busca-paciente", "Enter")
    s.p.wait_for_timeout(300)
    conferir("Busca", "a busca acha o paciente da própria dupla (sem acento e sem diferenciar maiúscula) e o nome não vai para o endereço",
             s.p.locator('#app a[href="#/caso/c02"]').count() == 1 and s.js("location.hash") == "#/busca")
    s.axe("Busca de paciente")
    s.p.fill("#busca-paciente", "Exemplo 04")
    s.p.press("#busca-paciente", "Enter")
    s.p.wait_for_timeout(300)
    conferir("Busca", "paciente de outra dupla não aparece na busca", s.p.locator('#app a[href="#/caso/c04"]').count() == 0 and "Nenhum paciente" in s.p.locator("#app").inner_text())
    s.sair()
    s.abrir("#/entrar")
    for _ in range(2):   # espera cada resposta (o erro some antes da próxima tentativa)
        s.p.fill("#lg-usuario", "bia.estagiaria")
        s.p.fill("#lg-senha", "senha-errada-123456")
        s.p.click("#lg-entrar")
        s.p.wait_for_function("() => !document.getElementById('login-erro').hidden && document.getElementById('lg-entrar').textContent === 'Entrar'", timeout=15000)
        s.p.evaluate("document.getElementById('login-erro').hidden = true")
    s.entrar("bia.estagiaria")
    aviso = s.p.locator("#aviso-acesso").inner_text() if s.p.locator("#aviso-acesso").count() else ""
    conferir("Acesso", "depois do login aparecem o último acesso e as 2 tentativas sem sucesso desde então", "último acesso" in aviso and "2 tentativa" in aviso, aviso[:120])
    s.clicar('[data-acao="fechar-aviso-acesso"]')
    conferir("Acesso", "o aviso de último acesso fecha", s.p.locator("#aviso-acesso").count() == 0)
    s.sair()
    # Técnica: contato de emergência no cadastro (nome e telefone juntos), na aba de risco e escondido no modo discreto
    s.entrar("ana.tecnica")
    s.justificar("c03")
    s.ir("#/paciente/p02/editar")
    s.axe("Editar cadastro com contato de emergência")
    s.p.fill("#pc-emnome", "Contato Exemplo 02")
    s.clicar('[data-acao="salvar-paciente"]')
    conferir("Cadastro", "contato de emergência sem telefone é recusado", s.p.locator("#pc-emtel").get_attribute("aria-invalid") == "true"
             and not s.js("PEP.util.porId(PEP.db.pacientes, 'p02').emergenciaNome"))
    s.p.fill("#pc-emvinc", "irmão")
    s.p.fill("#pc-emtel", "11987650202")
    s.clicar('[data-acao="salvar-paciente"]')
    p2 = s.js("PEP.util.porId(PEP.db.pacientes, 'p02')")
    conferir("Cadastro", "com nome e telefone, o contato de emergência é salvo", p2.get("emergenciaNome") == "Contato Exemplo 02" and p2.get("emergenciaTelefone") == "11987650202")
    s.ir("#/caso/c03/risco")
    conferir("Cadastro", "na aba de risco, o contato de emergência do paciente aparece com link de telefone",
             s.p.locator('#app a[href="tel:11987650303"]').count() == 1)
    s.clicar('[data-acao="modo-discreto"]')
    conferir("Cadastro", "no modo discreto, o contato de emergência some da tela", s.p.locator('#app a[href="tel:11987650303"]').count() == 0)
    s.clicar('[data-acao="modo-discreto"]')
    # Guarda: para quem era menor, contada a partir dos 18 anos
    guarda = s.js("""() => { const c = PEP.util.porId(PEP.db.casos, 'c04'), p = PEP.util.porId(PEP.db.pacientes, c.pacienteId);
      const n = p.dataNascimento.split('-'); return [PEP.regras.guardaAte(c), (Number(n[0]) + 38) + '-' + n[1] + '-' + n[2]]; }""")
    conferir("Cadastro", "a guarda do prontuário de quem era menor conta a partir dos 18 anos (regra configurável)", guarda[0] == guarda[1], " · ".join(guarda))
    # Auditoria: filtro e planilha, com fórmula neutralizada
    s.js("PEP.estado.registrarAuditoria('=HYPERLINK(1)', 'c01')")
    s.ir("#/auditoria")
    s.p.fill("#fa-texto", "HYPERLINK")
    s.clicar('form[data-form="filtrar-auditoria"] button[type=submit]')
    conferir("Auditoria", "o filtro da auditoria reduz a lista", "1 evento(s) com este filtro" in s.p.locator("#app").inner_text())
    s.axe("Auditoria com filtro")
    with s.p.expect_download() as baixa:
        s.clicar('[data-acao="exportar-auditoria"][data-formato="csv"]')
    conteudo = Path(baixa.value.path()).read_bytes().decode("utf-8")   # bytes crus: mantém o \r\n da planilha
    conferir("Auditoria", "a planilha (CSV) sai com o filtro, separador ponto e vírgula e a fórmula neutralizada (apóstrofo na frente)",
             conteudo.startswith("\ufeff") and '"Quando";"Usuário (id)"' in conteudo and "\"'=HYPERLINK" in conteudo and conteudo.count("\r\n") == 3, conteudo[:80])
    conferir("Auditoria", "a exportação também fica na auditoria", s.js("PEP.db.auditoria.some(a => a.acao.indexOf('Exportou a trilha de auditoria') === 0)"))
    s.fechar()


def documentos_e_comunicacoes(nav, base):
    s = Sessao(nav, base, "Documentos e comunicações")
    s.entrar("bia.estagiaria")
    s.ir("#/caso/c01/documentos")
    s.clicar("#emitir-documento summary")
    s.clicar('[data-acao="escolher-modalidade"][data-id="declaracao"]')
    for campo, valor in (("solicitante", "A própria paciente"), ("finalidade", "Justificar ausência no trabalho"), ("destinatario", "Empresa Exemplo")):
        s.p.fill(f"#dp-{campo}", valor)
    s.p.fill("#dp-s-informacao", "Declaro que a paciente está em acompanhamento por crise de ansiedade, às quartas-feiras.")
    s.clicar("#form-documento button[type=submit]")
    erro = s.p.locator("#dp-s-informacao-erro").inner_text() if s.p.locator("#dp-s-informacao-erro").count() else ""
    conferir("Documentos", "declaração com termo clínico é recusada e o campo diz qual termo revisar (Res. CFP 06/2019, art. 9º)",
             "crise" in erro and "ansiedade" in erro and len(s.js("PEP.db.documentos")) == len(DADOS["documentos"]), erro[:120])
    s.p.fill("#dp-s-informacao", "Declaro que a paciente está em acompanhamento psicológico neste serviço, às quartas-feiras, das 14h às 14h50.")
    s.clicar("#form-documento button[type=submit]")
    dec = s.js("PEP.db.documentos[PEP.db.documentos.length - 1]")
    conferir("Documentos", "declaração sem termo clínico é emitida e assinada pela estagiária (falta o supervisor)",
             dec["tipo"] == "declaracao" and "às quartas-feiras" in dec["conteudo"]["informacao"] and not s.js(f"PEP.regras.documentoValido(PEP.util.porId(PEP.db.documentos, '{dec['id']}'))"))
    s.clicar("#emitir-documento summary")
    s.clicar('[data-acao="escolher-modalidade"][data-id="laudo"]')
    conferir("Documentos", "laudo sem avaliação psicológica registrada no caso não pode ser emitido", s.p.locator("#form-documento").count() == 0
             and "não tem avaliação psicológica" in s.p.locator("#emitir-documento").inner_text())
    s.clicar('[data-acao="escolher-modalidade"][data-id="relatorio"]')
    s.axe("Documentos · emitir relatório")
    s.clicar("#form-documento button[type=submit]")
    conferir("Documentos", "relatório vazio: cada seção obrigatória e o prazo de validade são cobrados",
             all(s.p.locator(f"#dp-{c}").get_attribute("aria-invalid") == "true" for c in ("s-demanda", "s-procedimento", "s-analise", "s-conclusao", "validade", "solicitante")))
    for campo, valor in (("solicitante", "Escola Exemplo"), ("finalidade", "Acompanhamento escolar"), ("destinatario", "Coordenação da Escola Exemplo"), ("validade", "6 meses"),
                         ("s-demanda", "Encaminhada pela escola por dificuldade de concentração."), ("s-procedimento", "Doze sessões de psicoterapia e entrevista com a família."),
                         ("s-analise", "Melhora da organização da rotina e da participação nas aulas."), ("s-conclusao", "Recomenda-se manter o acompanhamento no semestre.")):
        s.p.fill(f"#dp-{campo}", valor)
    s.clicar("#form-documento button[type=submit]")
    rel = s.js("PEP.db.documentos[PEP.db.documentos.length - 1]")
    conferir("Documentos", "relatório completo é emitido com as seções da Res. CFP 06/2019", rel["tipo"] == "relatorio" and rel["validade"] == "6 meses" and len(rel["conteudo"]) == 4)
    s.ir(f"#/documento/{rel['id']}")
    conferir("Documentos", "sem a assinatura do supervisor, o documento não é impresso", s.p.locator('[data-acao="imprimir-documento"]').count() == 0
             and "Sem validade" in s.p.locator("#app").inner_text())
    s.sair()
    s.entrar("helena.supervisora")
    s.ir(f"#/documento/{rel['id']}")
    s.clicar(f'[data-acao="assinar-documento"][data-id="{rel["id"]}"]')
    texto = s.p.locator("#app").text_content()
    conferir("Documentos", "assinado pelo supervisor, o documento tem validade, cabeçalho, seções, validade no último parágrafo, local e data por extenso e protocolo de entrega",
             s.p.locator('[data-acao="imprimir-documento"]').count() == 1 and "Relatório psicológico" in texto and "Análise" in texto
             and "validade de 6 meses, a contar da data de emissão" in texto and "Protocolo de entrega" in texto and " de 20" in texto)
    s.axe("Documento psicológico (leitura e impressão)")
    pdf = s.p.pdf(format="A4")
    conferir("Documentos", "na impressão, o protocolo de entrega sai em página separada", pdf.count(b"/Type /Page") - pdf.count(b"/Type /Pages") >= 2)
    s.clicar(f'[data-acao="registrar-evento-documento"][data-tipo="entrega"][data-id="{rel["id"]}"]')
    conferir("Documentos", "entrega sem dizer a quem é recusada", s.p.locator("#ev-para").get_attribute("aria-invalid") == "true")
    s.p.fill("#ev-para", "Responsável pela paciente")
    s.clicar(f'[data-acao="registrar-evento-documento"][data-tipo="entrega"][data-id="{rel["id"]}"]')
    conferir("Documentos", "a entrega fica registrada (protocolo) e o relatório mostra a devolutiva pendente",
             s.js(f"!!PEP.regras.eventoDoDocumento(PEP.util.porId(PEP.db.documentos, '{rel['id']}'), 'entrega')") and "devolutiva pendente" in s.p.locator("#app").text_content())
    s.clicar(f'[data-acao="registrar-evento-documento"][data-tipo="devolutiva"][data-id="{rel["id"]}"]')
    conferir("Documentos", "devolutiva registrada; documento entregue não pode mais ser anulado",
             not s.js(f"PEP.regras.devolutivaPendente(PEP.util.porId(PEP.db.documentos, '{rel['id']}'))") and s.p.locator('[data-tipo="anulacao"]').count() == 0)
    # Comunicações: a supervisão pode registrar quebra de sigilo; a estagiária não
    s.ir("#/caso/c01/documentos")
    conferir("Comunicações", "a supervisão tem a opção de quebra de sigilo", s.p.locator('#cm-tipo option[value="quebra-sigilo"]').count() == 1)
    s.sair()
    s.entrar("bia.estagiaria")
    s.ir(f"#/documento/{dec['id']}")
    s.clicar("details:has(#ev-motivo-anul) summary")
    s.p.fill("#ev-motivo-anul", "Dia da semana errado na declaração.")
    s.clicar(f'[data-acao="registrar-evento-documento"][data-tipo="anulacao"][data-id="{dec["id"]}"]')
    conferir("Documentos", "a estagiária anula a própria declaração ainda não entregue, com motivo (continua no prontuário, sem validade)",
             "anulado" in s.p.locator("#app").text_content() and s.js(f"!!PEP.util.porId(PEP.db.documentos, '{dec['id']}')"))
    s.ir("#/caso/c01/documentos")
    s.clicar("#comunicacoes details summary")
    conferir("Comunicações", "a estagiária não tem a opção de quebra de sigilo", s.p.locator('#cm-tipo option[value="quebra-sigilo"]').count() == 0)
    s.p.select_option("#cm-tipo", "autorizada")
    s.p.fill("#cm-dest", "Escola Exemplo")
    s.p.fill("#cm-fin", "Combinar adaptações em sala de aula")
    s.p.fill("#cm-conteudo", "Informado que a paciente está em acompanhamento e precisa de pausas curtas.")
    s.clicar("#form-comunicacao button[type=submit]")
    conferir("Comunicações", "comunicação autorizada sem o fundamento é recusada", s.p.locator("#cm-fund").get_attribute("aria-invalid") == "true")
    s.p.fill("#cm-fund", "Autorização escrita da paciente")
    s.clicar("#form-comunicacao button[type=submit]")
    s.clicar("#comunicacoes details summary")
    s.p.select_option("#cm-tipo", "encaminhamento")
    s.p.fill("#cm-dest", "CAPS Exemplo")
    s.p.fill("#cm-fin", "Avaliação no CAPS")
    s.p.fill("#cm-conteudo", "Encaminhada para avaliação, com a concordância da paciente.")
    s.p.uncheck("#cm-visivel")
    s.clicar("#form-comunicacao button[type=submit]")
    conferir("Comunicações", "esconder do paciente exige o motivo", s.p.locator("#cm-motivo").get_attribute("aria-invalid") == "true")
    s.p.fill("#cm-motivo", "Combinado com a supervisão contar na próxima sessão.")
    s.clicar("#form-comunicacao button[type=submit]")
    conferir("Comunicações", "as duas comunicações ficam registradas no caso", len(s.js("PEP.db.comunicacoes.filter(x => x.casoId === 'c01')")) == 2)
    s.axe("Documentos · comunicações registradas")
    copia = s.js("PEP.telas.copiaProntuario(PEP.util.porId(PEP.db.casos, 'c01'), '')")
    conferir("Comunicações", "a cópia do prontuário leva as comunicações visíveis, e não a escondida", "Escola Exemplo" in copia and "CAPS Exemplo" not in copia)
    s.sair()
    s.entrar("paciente01")
    s.ir("#/meus-dados")
    texto = s.p.locator("#compartilhamentos").inner_text()
    conferir("Comunicações", "a paciente vê com quem os dados foram compartilhados (LGPD, art. 18, VII), menos o que a equipe escondeu com motivo",
             "Escola Exemplo" in texto and "CAPS Exemplo" not in texto)
    s.fechar()


def grafico_e_salas(nav, base):
    s = Sessao(nav, base, "Gráfico e salas")
    s.entrar("helena.supervisora")
    fig = s.p.locator("figure.grafico").first
    esperado = s.js("PEP.regras.indicadores(PEP.estado.usuarioAtual()).porMes")
    colunas = fig.locator(".grafico-coluna")
    rotulos = [colunas.nth(i).get_attribute("aria-label") for i in range(colunas.count())]
    conferir("Gráfico", "o painel da supervisão mostra os 6 meses, com a legenda das três séries e o total no topo das colunas",
             colunas.count() == 6 and fig.locator(".grafico-legenda li").count() == 3
             and fig.locator(".grafico-total").count() == sum(1 for m in esperado if m["presente"] + m["faltaJustificada"] + m["falta"]))
    i = max(range(6), key=lambda k: esperado[k]["presente"])
    m = esperado[i]
    conferir("Gráfico", "cada coluna diz, para quem usa leitor de tela, o mês e os três números", f"{m['presente']} presença" in rotulos[i] and f"{m['falta']} falta sem justificativa" in rotulos[i], rotulos[i])
    colunas.nth(i).focus()
    dica = fig.locator(".grafico-dica")
    conferir("Gráfico", "com o teclado (Tab), a coluna mostra o detalhe do mês", dica.is_visible() and str(m["presente"]) in dica.inner_text())
    s.p.keyboard.press("Escape")
    conferir("Gráfico", "Esc fecha o detalhe", not dica.is_visible())
    fig.locator(".grafico-tabela summary").click()
    linhas = fig.locator(".grafico-tabela tbody tr")
    conferir("Gráfico", "\"Ver os números\" abre a tabela com todos os valores", linhas.count() == 6 and str(m["presente"]) in linhas.nth(i).inner_text())
    s.axe("Painel com gráfico")
    s.clicar('[data-acao="alto-contraste"]')
    s.axe("Painel com gráfico no alto contraste")
    conferir("Acessibilidade", "no alto contraste, o aviso flutuante fica legível (antes era branco no branco)",
             s.js("getComputedStyle(document.getElementById('toast')).backgroundColor") != s.js("getComputedStyle(document.getElementById('toast')).color"))
    s.clicar('[data-acao="alto-contraste"]')
    s.sair()
    # Direção: o gráfico vem dos números agregados
    s.entrar("marta.direcao")
    conferir("Gráfico", "a direção vê o gráfico só com os totais (sem nomes)", s.p.locator("figure.grafico").count() == 1 and "Paciente" not in s.p.locator("figure.grafico").inner_text())
    s.ir("#/indicadores")
    conferir("Gráfico", "o gráfico também aparece em Indicadores", s.p.locator("figure.grafico").count() == 1)
    s.sair()
    # Técnica: ocupação de uma sala na agenda
    s.entrar("ana.tecnica")
    s.ir("#/agenda/lista/" + s.js("PEP.util.hoje()"))
    s.p.select_option("#ag-filtro-sala", "Sala 1")
    s.clicar('form[data-form="filtrar-sala"] button[type=submit]')
    salas = s.js("Array.from(document.querySelectorAll('.lista-sessoes .sessao-item')).map(li => li.textContent)")
    conferir("Sala", "o filtro da agenda mostra só a ocupação da sala escolhida", salas and all("Sala 1" in t for t in salas), f"{len(salas)} sessões")
    s.axe("Agenda filtrada por sala")
    s.fechar()


def verificacao_duas_etapas(nav, base):
    s = Sessao(nav, base, "Duas etapas")
    t0 = datetime(2026, 11, 6, 10, 0, 0)
    s.p.clock.set_fixed_time(t0)   # relógio parado: o código de 6 dígitos só muda quando o teste quiser
    s.abrir("#/entrar")
    # O cálculo é o da norma: mesmo segredo e mesma hora dão o mesmo código que o aplicativo do celular
    rfc = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"   # "12345678901234567890" em base32: o segredo dos exemplos da RFC 6238
    vetores = {59: "287082", 1111111109: "081804", 1111111111: "050471", 1234567890: "005924", 2000000000: "279037", 20000000000: "353130"}
    calculados = s.js("([seg, ts]) => Promise.all(ts.map(t => PEP.seguranca.codigoTotp(seg, t * 1000)))", [rfc, list(vetores)])
    conferir("Duas etapas", "o código de 6 dígitos bate com os exemplos oficiais da RFC 6238 (é o mesmo que o celular calcula)",
             calculados == list(vetores.values()), ", ".join(calculados or []))

    def codigo(segredo, segundos=0):   # o que o aplicativo mostraria daqui a "segundos"
        return s.js("([seg, ms]) => PEP.seguranca.codigoTotp(seg, Date.now() + ms)", [segredo, segundos * 1000])

    def bia():
        return s.js("PEP.util.porId(PEP.db.usuarios, 'u-est1')")

    def senha(login="bia.estagiaria"):
        s.abrir("#/entrar")
        s.p.fill("#lg-usuario", login)
        s.p.fill("#lg-senha", SENHA)
        s.p.click("#lg-entrar")
        s.p.wait_for_selector("#lg-codigo", timeout=15000)

    def digitar(c):   # devolve a mensagem de erro ("" se entrou)
        s.p.fill("#lg-codigo", c)
        s.p.click("#lg-confirmar")
        s.p.wait_for_function("() => location.hash !== '#/entrar' || !document.getElementById('mfa-erro').hidden", timeout=15000)
        s.p.wait_for_timeout(150)
        if s.js("location.hash") != "#/entrar":
            return ""
        texto = s.p.locator("#mfa-erro").inner_text()
        s.p.evaluate("document.getElementById('mfa-erro').hidden = true")
        return texto

    # Ativação em "Minha conta"
    s.entrar("bia.estagiaria")
    s.ir("#/conta")
    s.clicar('[data-acao="mfa-iniciar"]')
    segredo = s.js("PEP.telas._mfaNovo ? PEP.telas._mfaNovo.segredo : ''")
    conferir("Duas etapas", "ativar mostra a chave para o aplicativo autenticador (160 bits em base32) e o endereço otpauth",
             len(segredo) == 32 and s.p.locator("#mfa-chave").count() == 1 and s.js("PEP.telas._mfaNovo.uri").startswith("otpauth://totp/"))
    s.axe("Minha conta · ativar duas etapas")
    validos = [codigo(segredo, d) for d in (-30, 0, 30)]
    s.p.fill("#mfa-codigo-novo", next(c for c in ("000000", "111111", "222222", "333333") if c not in validos))
    s.clicar("#form-mfa button[type=submit]")
    s.p.wait_for_timeout(200)
    conferir("Duas etapas", "código errado na ativação não liga a verificação (o campo avisa)",
             not bia().get("mfaAtivo") and s.p.locator("#mfa-codigo-novo").get_attribute("aria-invalid") == "true")
    s.p.fill("#mfa-codigo-novo", validos[1])
    s.clicar("#form-mfa button[type=submit]")
    s.p.wait_for_selector(".codigos-recuperacao li", timeout=10000)
    recuperacao = s.p.locator(".codigos-recuperacao li").all_inner_texts()
    dados = json.dumps(s.js("PEP.db"))
    conferir("Duas etapas", "com o código certo, liga e mostra 8 códigos de recuperação uma vez só (nos dados fica só o hash)",
             bia().get("mfaAtivo") is True and len(recuperacao) == 8 and all(re.fullmatch(r"[a-z0-9]{4}-[a-z0-9]{4}", c) for c in recuperacao)
             and not any(c in dados for c in recuperacao) and len(bia().get("mfaRecuperacao") or []) == 8)
    s.axe("Minha conta · códigos de recuperação")
    s.clicar('[data-acao="mfa-fechar-codigos"]')
    conferir("Duas etapas", "os códigos somem da tela depois de \"Já guardei\"", s.p.locator(".codigos-recuperacao").count() == 0)
    s.sair()

    # Login em duas etapas
    senha()
    conferir("Duas etapas", "com a verificação ligada, a senha certa não basta: o site pede o código e ainda não entra",
             s.js("PEP.estado.usuarioAtual()") is None and s.h1() == "Verificação em duas etapas")
    s.axe("Entrar · código do aplicativo")
    t1 = digitar(validos[1])
    conferir("Duas etapas", "o mesmo código não entra duas vezes: o da ativação já não vale (RFC 6238, seção 5.2)", "incorreto" in t1, t1)
    s.p.clock.set_fixed_time(t0 + timedelta(seconds=31))   # 30 s depois, o aplicativo mostra outro código
    t2 = digitar(codigo(segredo))
    conferir("Duas etapas", "com o código do momento, entra", t2 == "" and s.js("location.hash") == "#/painel" and (s.js("PEP.estado.usuarioAtual()") or {}).get("id") == "u-est1", t2)
    acoes = s.js("PEP.db.auditoria.map(a => a.acao + ' ' + a.alvo)")
    conferir("Duas etapas", "o código errado fica na auditoria, sem o código digitado",
             any("verificação em duas etapas incorreto" in a for a in acoes) and not any(validos[1] in a for a in acoes))
    s.sair()
    senha()
    t3 = digitar(recuperacao[0])
    conferir("Duas etapas", "celular perdido: entra com um código de recuperação, que deixa de valer", t3 == "" and len(bia().get("mfaRecuperacao") or []) == 7, t3)
    s.sair()
    senha()
    t4 = digitar(recuperacao[0])
    conferir("Duas etapas", "o mesmo código de recuperação não entra de novo", "incorreto" in t4, t4)
    proibidos = {codigo(segredo), codigo(segredo, 30)}
    errados = [c for c in ("000000", "111111", "222222", "333333", "444444", "555555") if c not in proibidos][:4]
    for c in errados[:-1]:
        digitar(c)
    t5 = digitar(errados[-1])
    conferir("Duas etapas", "errar o código também bloqueia por um tempo (5 erros → 30 s), como a senha", "30 segundos" in t5, t5)
    s.clicar('[data-acao="cancelar-mfa"]')
    conferir("Duas etapas", "\"Voltar\" desiste do código e volta para usuário e senha", s.p.locator("#lg-usuario").count() == 1)

    # Celular e códigos perdidos: a direção desliga
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    linha = s.p.locator(".lista-contas li", has=s.p.locator('[data-acao="desligar-mfa-conta"][data-id="u-est1"]'))
    conferir("Duas etapas", "a direção vê quem tem a verificação ligada", linha.count() == 1 and "duas etapas" in (linha.text_content() or ""))
    s.clicar('[data-acao="desligar-mfa-conta"][data-id="u-est1"]')
    conferir("Duas etapas", "celular e códigos perdidos: a direção desliga a verificação da conta (com auditoria) e a pessoa configura de novo",
             not bia().get("mfaAtivo") and not bia().get("mfaSegredo")
             and any("Desligou a verificação em duas etapas" in a for a in s.js("PEP.db.auditoria.map(a => a.acao)")))
    s.sair()
    s.p.clock.set_fixed_time(t0 + timedelta(seconds=65))   # passou o bloqueio de 30 s
    s.entrar("bia.estagiaria")
    conferir("Duas etapas", "com a verificação desligada, entra só com a senha", s.js("location.hash") == "#/painel")
    s.sair()

    # Obrigatória para a equipe (regras.mfaObrigatoria, como deve ficar em produção)
    def entrar_com_mfa_obrigatoria(login):
        s.abrir("#/entrar")
        s.js("PEP.config().regras.mfaObrigatoria = true")
        s.p.fill("#lg-usuario", login)
        s.p.fill("#lg-senha", SENHA)
        s.p.click("#lg-entrar")
        s.p.wait_for_function("() => location.hash !== '#/entrar'", timeout=15000)
        s.p.wait_for_timeout(150)
        return s.js("location.hash")
    primeiro = entrar_com_mfa_obrigatoria("hugo.estagiario")
    s.ir("#/painel")
    conferir("Duas etapas", "obrigatória para a equipe: no primeiro acesso, configura antes de tudo (sem menu e sem atalho para outra tela)",
             primeiro == "#/configurar-mfa" and s.js("location.hash") == "#/configurar-mfa" and s.p.locator("#menu a").count() == 0, primeiro)
    s.axe("Primeiro acesso · duas etapas obrigatórias")
    s.clicar('[data-acao="mfa-iniciar"]')
    s.p.fill("#mfa-codigo-novo", codigo(s.js("PEP.telas._mfaNovo.segredo")))
    s.clicar("#form-mfa button[type=submit]")
    s.p.wait_for_selector(".codigos-recuperacao li", timeout=10000)
    conferir("Duas etapas", "configurou: os códigos de recuperação aparecem antes de seguir, e não há botão de desativar (é obrigatória)",
             s.p.locator('[data-acao="mfa-desativar"]').count() == 0 and "Obrigatória para o seu perfil" in s.p.locator("#mfa").inner_text())
    s.clicar('[data-acao="mfa-fechar-codigos"]')
    conferir("Duas etapas", "... e só depois de \"Já guardei\" segue para o termo de sigilo", s.js("location.hash") == "#/termo", s.js("location.hash"))
    s.sair()
    conferir("Duas etapas", "para o paciente, não é obrigatória (o portal precisa ser simples)", entrar_com_mfa_obrigatoria("paciente01") != "#/configurar-mfa")
    s.fechar()


def adaptador_supabase_mfa(nav, base):
    """Login em duas etapas com o banco ligado: quem confere o código é o Supabase Auth (servidor simulado)."""
    s = Sessao(nav, base, "Adaptador Supabase: duas etapas (simulado)")
    erros_antes = len(erros_console)
    enviados, estado = supabase_simulado(s, fatores=[{"id": "fator-1", "factor_type": "totp", "status": "verified"}])
    s.abrir("#/entrar")
    s.p.fill("#lg-usuario", "bia.estagiaria")
    s.p.fill("#lg-senha", SENHA)
    s.p.click("#lg-entrar")
    s.p.wait_for_selector("#lg-codigo", timeout=15000)
    conferir("Banco (simulado)", "conta com segundo fator no Supabase: depois da senha, o site pede o código e ainda não entra",
             s.js("PEP.estado.usuarioAtual()") is None and s.js("location.hash") == "#/entrar")
    s.p.fill("#lg-codigo", "654321")
    s.p.click("#lg-confirmar")
    s.p.wait_for_function("() => !document.getElementById('mfa-erro').hidden", timeout=15000)
    s.p.fill("#lg-codigo", "123456")
    s.p.click("#lg-confirmar")
    s.p.wait_for_function("() => location.hash !== '#/entrar'", timeout=15000)
    s.p.wait_for_timeout(300)
    if s.js("location.hash") == "#/termo":
        s.p.check("#tm-ok")
        s.clicar('[data-acao="aceitar-termo"]')
        s.p.wait_for_timeout(300)
    v = estado["verificacoes"]
    conferir("Banco (simulado)", "código errado: o Supabase recusa e o site avisa; código certo: desafio + verificação com o challenge_id",
             len(v) == 2 and v[0].get("code") == "654321" and v[1] == {"challenge_id": "desafio-fator-1", "code": "123456"}, json.dumps(v))
    conferir("Banco (simulado)", "depois do código, todos os pedidos ao banco usam o token novo (nível aal2)",
             s.js("location.hash") == "#/painel" and estado["autorizacoes"][-1] == "Bearer tok-aal2"
             and s.js("JSON.parse(sessionStorage.getItem('vinculo-sessao-supabase')).acesso") == "tok-aal2")
    inesperados = [m for _, m in erros_console[erros_antes:] if "Failed to load resource" not in m]
    conferir("Banco (simulado)", "nenhum erro de JavaScript no login em duas etapas", not inesperados, "; ".join(inesperados)[:200])
    del erros_console[erros_antes:]   # a resposta 422 do código errado é provocada de propósito
    s.fechar()


# Chama uma ação "por fora", como alguém faria pelo console do navegador: botão falso com os data-*
# e campos montados no DOM. Serve para conferir que a AÇÃO repete as condições que a TELA usa para
# mostrar o botão (achados RS-01 a RS-19 da revisão técnica, docs/revisao-tecnica.md).
BURLA_JS = r"""([nome, dados, campos]) => {
  var b = document.createElement('button');
  Object.keys(dados || {}).forEach(function (k) { b.setAttribute('data-' + k, dados[k]); });
  var caixa = document.createElement('div'); caixa.style.display = 'none';
  Object.keys(campos || {}).forEach(function (id) {
    var v = campos[id], e;
    if (v && typeof v === 'object' && v.radio) { e = document.createElement('input'); e.type = 'radio'; e.name = v.radio; e.value = v.value; e.checked = true; }
    else if (v && typeof v === 'object') { e = document.createElement('input'); e.type = 'checkbox'; e.checked = !!v.check; }
    else { e = document.createElement('textarea'); e.value = v; }
    e.id = id; caixa.appendChild(e);
  });
  document.body.insertBefore(caixa, document.body.firstChild);
  document.getElementById('toast').textContent = '';
  var erro = '';
  try { PEP.acoes[nome](b); } catch (err) { erro = err.message; }
  caixa.remove();
  return erro ? 'ERRO: ' + erro : document.getElementById('toast').textContent;
}"""


def cargo_no_menu(nav, base):
    s = Sessao(nav, base, "Textos")
    s.entrar("bia.estagiaria")
    s.p.click("#botao-conta")
    quem = s.p.locator(".menu-conta-quem").inner_text()
    conferir("Textos", "o menu da conta mostra o cargo da pessoa (\"Estagiária\"), não \"Estagiário(a)\"", "Estagiária" in quem and "(a)" not in quem, quem.replace("\n", " "))
    s.p.keyboard.press("Escape")
    s.ir("#/caso/c01")
    ficha = s.p.locator("#app .cartao").first
    colunas = s.js("getComputedStyle(document.querySelector('#app .ficha')).gridTemplateColumns.split(' ').length")
    conferir("Visual", "ficha de identificação em lista de rótulo e valor, em duas colunas no computador, sem linha em branco no meio",
             ficha.locator(".ficha dt").count() >= 8 and ficha.locator(".ficha dt").count() == ficha.locator(".ficha dd").count()
             and colunas == 2 and ficha.locator("p:empty, br + br").count() == 0, f"colunas={colunas}")
    s.fechar()


def valores_vazios(nav, base):
    # Valor vazio aparece em palavras ("geral", "ainda sem dupla"), não como "—" sozinho
    s = Sessao(nav, base, "Textos")
    s.entrar("ana.tecnica")
    s.ir("#/auditoria")
    so_travessao = s.p.locator('#app td:text-is("—")').count()
    s.ir("#/caso/c07")
    cab = s.p.locator("#app").inner_text()
    conferir("Textos", "valor vazio vira palavra: auditoria e caso recém-triado sem \"—\" sozinho",
             so_travessao == 0 and "ainda sem dupla" in cab and "supervisão: a definir" in cab, f"{so_travessao} | " + cab[:300].replace("\n", " "))
    s.fechar()


def dialogo_de_confirmacao(nav, base):
    # As ações difíceis de desfazer pedem confirmação num diálogo do próprio Vinculum, não na janela
    # do navegador. As sensíveis (contas) pedem também a identidade: senha, ou o código do app para
    # quem tem a verificação em duas etapas. Esc cancela e nada muda sem confirmar.
    s = Sessao(nav, base, "Diálogo")
    nativos = []
    s.p.on("dialog", lambda d: nativos.append(d.message))
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    s.clicar('[data-acao="alternar-conta"][data-id="u-est2"]', confirmar=None)
    aberto = s.p.locator("#dialogo[open] #id-segredo").count() == 1
    foco = s.js("document.activeElement.id")
    rotulo = s.js("(document.getElementById(document.getElementById('dialogo').getAttribute('aria-labelledby')) || {}).textContent || ''")
    s.axe("Diálogo de confirmação com identidade aberto")
    conferir("Diálogo", "desativar conta pede a identidade: título ligado ao diálogo e foco no campo da senha",
             aberto and foco == "id-segredo" and "Desativar a conta de" in rotulo, f"{aberto} {foco} {rotulo}")
    s.p.fill("#id-segredo", "senha-errada-de-proposito")
    s.p.click('#dialogo [type="submit"]')
    s.p.wait_for_timeout(1200)
    conferir("Diálogo", "senha errada: o diálogo continua aberto com o erro no campo e a conta não muda",
             s.p.locator("#dialogo[open]").count() == 1 and "Senha incorreta" in s.p.locator("#dialogo").inner_text()
             and s.p.get_attribute("#id-segredo", "aria-invalid") == "true" and s.js("PEP.util.porId(PEP.db.usuarios, 'u-est2').ativo") is True)
    s.p.keyboard.press("Escape")
    s.p.wait_for_timeout(150)
    conferir("Diálogo", "Esc fecha o diálogo, nada muda e o foco volta ao botão que abriu",
             s.p.locator("#dialogo[open]").count() == 0 and s.js("PEP.util.porId(PEP.db.usuarios, 'u-est2').ativo") is True
             and s.js("document.activeElement.getAttribute('data-acao')") == "alternar-conta")
    s.clicar('[data-acao="alternar-conta"][data-id="u-est2"]')
    conferir("Diálogo", "com a senha certa, a conta é desativada; nenhuma janela do navegador foi usada",
             s.js("PEP.util.porId(PEP.db.usuarios, 'u-est2').ativo") is False and not nativos
             and s.js("PEP.db.auditoria.some(a => a.acao === 'Confirmou a identidade para uma ação sensível')"))
    # Logo em seguida, a mesma pessoa não precisa digitar de novo (vale regras.reautenticacaoMinutos)
    s.clicar('[data-acao="alternar-conta"][data-id="u-est2"]', confirmar=None)
    conferir("Diálogo", "logo depois de confirmar, a próxima ação sensível pede só a confirmação simples",
             s.p.locator("#dialogo[open]").count() == 1 and s.p.locator("#dialogo #id-segredo").count() == 0)
    s.responder_dialogo(False)
    s.sair()
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    s.clicar('[data-acao="alternar-conta"][data-id="u-est2"]', confirmar=None)
    conferir("Diálogo", "depois de sair e entrar de novo, a identidade é pedida outra vez", s.p.locator("#dialogo[open] #id-segredo").count() == 1)
    s.responder_dialogo(False)
    s.fechar()


def anexos_word_e_paciente(nav, base):
    # Anexos: Word (.docx) conferido por dentro (ZIP com a pasta word/); o paciente baixa só o que a equipe
    # liberou; antes de abrir, o hash do arquivo é calculado de novo e, se não bater, ele não abre
    DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    docx_ok = b"PK\x03\x04" + b"\x00" * 26 + b"[Content_Types].xml" + b"\x00" * 20 + b"word/document.xml" + b"\x00" * 40
    s = Sessao(nav, base, "Anexos")
    s.entrar("bia.estagiaria")
    s.ir("#/caso/c01/documentos")
    s.p.set_input_files("#ax-arquivo", files=[{"name": "planilha.docx", "mimeType": DOCX, "buffer": b"PK\x03\x04" + b"\x00" * 60 + b"xl/workbook.xml"}])
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(600)
    conferir("Anexos", "um ZIP qualquer renomeado para .docx é recusado (sem a pasta word/)", "não corresponde a um Word" in s.p.locator("#app").inner_text())
    n0 = s.js("PEP.db.anexos.length")
    s.p.set_input_files("#ax-arquivo", files=[{"name": "relatorio escola.docx", "mimeType": DOCX, "buffer": docx_ok}])
    s.p.fill("#ax-desc", "Relatório da escola")
    s.p.check("#ax-paciente")
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(800)
    novo = s.js("PEP.db.anexos[PEP.db.anexos.length - 1]")
    conferir("Anexos", "Word válido é guardado, e a equipe libera o download para o paciente",
             s.js("PEP.db.anexos.length") == n0 + 1 and novo["tipo"] == DOCX and novo["visivelPaciente"] is True)
    s.sair()
    s.entrar("paciente01")
    s.ir("#/meu-prontuario")
    texto = s.p.locator("#app").inner_text()
    conferir("Anexos", "o paciente vê em \"Arquivos para você\" só o que foi liberado",
             "Arquivos para você" in texto and "relatorio-escola.docx" in texto and s.p.locator('#app [data-acao="abrir-anexo"]').count() == 1)
    with s.p.expect_popup() as aba:
        s.clicar(f'[data-acao="abrir-anexo"][data-id="{novo["id"]}"]')
    conferir("Anexos", "o paciente baixa o arquivo liberado, e o download fica na auditoria",
             s.js("PEP.db.auditoria.some(a => a.acao === 'Paciente baixou anexo')"))
    aba.value.close()
    # Se o conteúdo guardado não bate com o hash registrado, o arquivo não abre
    s.js(f"PEP.util.porId(PEP.db.anexos, '{novo['id']}').hash = '0'.repeat(64)")
    s.clicar(f'[data-acao="abrir-anexo"][data-id="{novo["id"]}"]')
    s.p.wait_for_timeout(800)
    conferir("Anexos", "arquivo com conteúdo diferente do registrado não abre e o caso vai para a auditoria",
             "não confere" in s.toast() and s.js("PEP.db.auditoria.some(a => a.acao.indexOf('conteúdo diferente') !== -1)"), s.toast())
    s.fechar()


def copia_seguranca(nav, base):
    # Cópia de segurança cifrada: a técnica gera um arquivo com tudo (dados e anexos), protegido por uma
    # senha da cópia. A restauração confere senha, SHA-256, versão e a cadeia da auditoria antes de trocar.
    import json as _json
    s = Sessao(nav, base, "Cópia de segurança")
    s.entrar("ana.tecnica")
    s.justificar("c01")
    s.ir("#/caso/c01/documentos")
    s.p.set_input_files("#ax-arquivo", files=[{"name": "exame.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"}])
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(800)
    anexo = s.js("PEP.db.anexos[PEP.db.anexos.length - 1]")
    s.ir("#/auditoria")
    s.clicar('a[href="#/copia-seguranca"]')
    s.p.fill("#cs-senha", "curta")
    s.clicar('[data-acao="gerar-copia"]')
    conferir("Cópia", "senha da cópia curta é recusada", s.p.get_attribute("#cs-senha", "aria-invalid") == "true")
    senha = "cópia de segurança da clínica 2026"
    s.p.fill("#cs-senha", senha)
    s.p.fill("#cs-senha2", senha)
    with s.p.expect_download() as baixado:
        s.p.click('[data-acao="gerar-copia"]')
    bruto = open(baixado.value.path(), "rb").read()
    arquivo = _json.loads(bruto)
    conferir("Cópia", "a cópia baixada é cifrada (AES-GCM, chave por PBKDF2) e não mostra nenhum dado em claro",
             arquivo["cifra"] == "AES-GCM-256" and arquivo["iteracoes"] >= 600000 and b"Paciente Exemplo" not in bruto, baixado.value.suggested_filename)
    # Depois da cópia: um nome muda e os arquivos deste navegador somem
    nome_antes = s.js("PEP.util.porId(PEP.db.pacientes, 'p01').nome")
    s.js("PEP.util.porId(PEP.db.pacientes, 'p01').nome = 'Nome trocado depois da cópia'")
    s.js("PEP.arquivos.limparTudo()")
    s.ir("#/copia-seguranca")
    def tentar(conteudo, senha_r):
        s.p.set_input_files("#cs-arquivo", files=[{"name": "copia.vinculum", "mimeType": "application/octet-stream", "buffer": conteudo}])
        s.p.fill("#cs-senha-r", senha_r)
        s.clicar('[data-acao="conferir-copia"]')
        s.p.wait_for_timeout(2500)
    tentar(bruto, "senha errada de propósito 123")
    conferir("Cópia", "senha da cópia errada: a restauração recusa e nada muda",
             "Senha da cópia errada" in s.p.locator("#app").inner_text() and s.p.locator('[data-acao="restaurar-copia"]').count() == 0)
    adulterado = dict(arquivo); d = adulterado["dados"]; adulterado["dados"] = d[:40] + ("A" if d[40] != "A" else "B") + d[41:]
    tentar(_json.dumps(adulterado).encode(), senha)
    conferir("Cópia", "arquivo adulterado (um caractere trocado): a restauração recusa", s.p.locator('[data-acao="restaurar-copia"]').count() == 0)
    tentar(bruto, senha)
    conferir("Cópia", "com a senha certa, a cópia é conferida e mostra o que tem antes de restaurar",
             "Cópia conferida" in s.p.locator("#app").inner_text() and s.p.locator('[data-acao="restaurar-copia"]').count() == 1)
    s.clicar('[data-acao="restaurar-copia"]')
    s.p.wait_for_timeout(1500)
    volta = s.js(f"PEP.arquivos.obter('{anexo['arquivoId']}').then(b => !!b)")
    conferir("Cópia", "restaurar pede a identidade e devolve os dados e os anexos da cópia",
             s.js("PEP.util.porId(PEP.db.pacientes, 'p01').nome") == nome_antes and volta is True, str(volta))
    conferir("Cópia", "a restauração entra na auditoria e a cadeia continua íntegra",
             s.js("PEP.db.auditoria.some(a => a.acao.indexOf('Restaurou cópia de segurança') === 0)") and s.js("PEP.estado.verificarAuditoria().ok"))
    s.axe("Cópia de segurança")
    s.fechar()


def pedidos_agenda(nav, base):
    # Pedido de agendamento: o paciente pede pelo portal (sem texto livre); a técnica registra o que chega
    # por telefone; a dupla do caso ou a técnica responde; recusar exige motivo; atender um cancelamento
    # cancela a sessão. As mesmas regras estão no banco (app.pedido_agenda_regras).
    s = Sessao(nav, base, "Pedidos de agendamento", viewport={"width": 390, "height": 844})
    s.entrar("paciente01")
    futuras = s.js("""() => PEP.db.sessoes.filter(x => x.casoId === 'c01' && x.presenca === 'agendada' && x.data >= PEP.util.hoje()
        && !PEP.regras.pedidoAgendaAberto('c01', x.id)).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)).map(x => x.id)""")
    alvo = futuras[0]
    n0 = s.js("PEP.db.pedidosAgenda.length")
    s.ir("#/agenda/lista")
    s.p.locator(f'details:has([data-acao="pedir-agenda"][data-sessao="{alvo}"]) summary').first.click()
    s.p.select_option(f"#pa-pref-{alvo}", "Manhã")
    s.clicar(f'[data-acao="pedir-agenda"][data-sessao="{alvo}"]')
    novo = s.js("PEP.db.pedidosAgenda[PEP.db.pedidosAgenda.length - 1]")
    conferir("Agendamento", "o paciente pede outro horário pelo portal, só com o período (sem texto livre)",
             s.js("PEP.db.pedidosAgenda.length") == n0 + 1 and novo["canal"] == "portal" and novo["tipo"] == "remarcar" and novo["preferencia"] == "Manhã" and novo["observacao"] == "")
    s.ir("#/painel")
    conferir("Agendamento", "o painel do paciente mostra os pedidos e o prazo de resposta", "Seus pedidos de horário" in s.p.locator("#app").inner_text())
    r = s.js(BURLA_JS, ["pedir-agenda", {"caso": "c02"}, {}])
    conferir("Agendamento", "o paciente não pede pelo caso de outra pessoa", s.js("PEP.db.pedidosAgenda.length") == n0 + 1, r)
    s.sair()
    s.entrar("bia.estagiaria")
    conferir("Agendamento", "a dupla do caso vê o pedido nas pendências do Início, com o prazo", "Pedido de agendamento" in s.p.locator("#app").inner_text())
    s.ir("#/caso/c01/sessoes")
    s.clicar(f'[data-acao="responder-pedido-agenda"][data-id="{novo["id"]}"][data-resultado="recusado"]')
    conferir("Agendamento", "recusar sem escrever o motivo não vale", s.js(f"PEP.util.porId(PEP.db.pedidosAgenda, '{novo['id']}').status") == "aberto"
             and s.p.get_attribute(f"#rpa-{novo['id']}", "aria-invalid") == "true")
    s.p.fill(f"#rpa-{novo['id']}", "Não há horário de manhã nesta semana.")
    s.clicar(f'[data-acao="responder-pedido-agenda"][data-id="{novo["id"]}"][data-resultado="recusado"]')
    conferir("Agendamento", "com o motivo, a estagiária recusa e a resposta fica registrada",
             s.js(f"PEP.util.porId(PEP.db.pedidosAgenda, '{novo['id']}').status") == "recusado")
    s.sair()
    s.entrar("ana.tecnica")
    s.justificar("c01")
    s.ir("#/caso/c01/sessoes")
    s.p.locator("details:has(#rpa-tipo) summary").first.click()
    s.p.select_option("#rpa-tipo", "cancelar")
    s.p.select_option("#rpa-sessao", futuras[1])
    s.p.select_option("#rpa-canal", "telefone")
    s.clicar('[data-form="registrar-pedido-agenda"] button[type="submit"]')
    cancel = s.js("PEP.db.pedidosAgenda[PEP.db.pedidosAgenda.length - 1]")
    conferir("Agendamento", "a técnica registra o pedido que chegou por telefone", cancel["canal"] == "telefone" and cancel["tipo"] == "cancelar" and cancel["status"] == "aberto")
    s.ir("#/pedidos-agenda")
    s.axe("Pedidos de agendamento (técnica)")
    s.clicar(f'[data-acao="responder-pedido-agenda"][data-id="{cancel["id"]}"][data-resultado="atendido"]')
    conferir("Agendamento", "atender o pedido de cancelamento cancela a sessão", s.js(f"PEP.util.porId(PEP.db.sessoes, '{futuras[1]}').presenca") == "cancelada")
    s.sair()
    s.entrar("paciente01")
    conferir("Agendamento", "o paciente vê a resposta da clínica no pedido recusado", "Não há horário de manhã" in s.p.locator("#app").inner_text())
    s.fechar()


def paginacao(nav, base):
    # Listas longas mostram 20 por vez (regras.itensPorPagina), com "Anterior" e "Próxima"
    s = Sessao(nav, base, "Paginação")
    s.entrar("ana.tecnica")
    s.js("() => { for (let i = 0; i < 45; i++) PEP.estado.registrarAuditoria('Evento de teste da paginação ' + i, '—'); }")
    total = s.js("PEP.db.auditoria.length")
    s.ir("#/auditoria")
    linhas1 = s.p.locator("#app table tbody tr").count()
    primeira1 = s.p.locator("#app table tbody tr").first.inner_text()
    conferir("Paginação", "auditoria mostra 20 eventos por página e diz quantas páginas há",
             linhas1 == 20 and f"Página 1 de {-(-(total + 1) // 20)}" in s.p.locator(".paginacao").inner_text(), f"{linhas1} linhas, {total} eventos")
    s.clicar('.paginacao [data-acao="pagina"]:not([disabled]) >> text=Próxima')
    conferir("Paginação", "\"Próxima\" mostra a página 2 e leva o foco para \"Página 2 de N\" (o leitor de tela anuncia)",
             "Página 2 de" in s.p.locator(".paginacao").inner_text() and s.p.locator("#app table tbody tr").first.inner_text() != primeira1
             and s.js("document.activeElement.id") == "pag-auditoria")
    conferir("Paginação", "a auditoria não corta mais em 200: todos os eventos ficam acessíveis pelas páginas",
             s.js("PEP.telas._paginas.auditoria") == 2)
    s.js("() => { for (let i = 0; i < 25; i++) PEP.db.inscricoes.push({ id: 'pag' + i, data: PEP.util.hoje(), status: 'aguardando', nome: 'Pessoa Teste ' + i, dataNascimento: '1990-01-01', resumo: 'teste', periodo: 'Manhã' }); }")
    s.ir("#/fila")
    conferir("Paginação", "fila longa também é paginada", s.p.locator("#app table tbody tr").count() == 20 and s.p.locator(".paginacao").count() == 1)
    s.sair()
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    s.p.fill("#bc-termo", "caio")
    s.clicar('[data-form="buscar-contas"] button[type="submit"]')
    nomes = s.p.locator(".lista-contas li strong").all_inner_texts()
    conferir("Paginação", "busca nas contas por nome, sem o termo ir para o endereço da página",
             nomes and all("Caio" in n for n in nomes) and "caio" not in s.js("location.href").lower(), ", ".join(nomes))
    s.fechar()


def consulta_auditoria(nav, base):
    # Toda consulta à trilha de auditoria também fica registrada nela (quem olhou, quando);
    # o termo do filtro não é gravado, porque pode ser nome de paciente
    s = Sessao(nav, base, "Auditoria consultada")
    s.entrar("ana.tecnica")
    n0 = s.js("PEP.db.auditoria.length")
    s.ir("#/auditoria")
    ultimo = s.js("PEP.db.auditoria[PEP.db.auditoria.length - 1].acao")
    conferir("Auditoria", "abrir a trilha de auditoria fica registrado nela", s.js("PEP.db.auditoria.length") == n0 + 1 and ultimo == "Consultou a trilha de auditoria", ultimo)
    s.p.fill('[data-form="filtrar-auditoria"] [name="texto"]', "Paciente Exemplo 01")
    s.clicar('[data-form="filtrar-auditoria"] button[type="submit"]')
    eventos = s.js(f"PEP.db.auditoria.slice({n0}).map(a => a.acao + ' ' + a.alvo).join(' | ')")
    conferir("Auditoria", "filtrar fica registrado, sem o termo digitado (pode ser nome de paciente)",
             "Filtrou a trilha de auditoria" in eventos and "Paciente Exemplo 01" not in eventos, eventos[:200])
    s.sair()
    s.entrar("bia.estagiaria")
    n1 = s.js("PEP.db.auditoria.length")
    s.ir("#/auditoria")
    conferir("Auditoria", "quem não pode ver a auditoria não gera evento de consulta", s.js("PEP.db.auditoria.slice(%d).every(a => a.acao !== 'Consultou a trilha de auditoria')" % n1))
    s.fechar()


def regras_nas_acoes(nav, base):
    def burla(s, nome, dados=None, campos=None):
        r = s.js(BURLA_JS, [nome, dados or {}, campos or {}])
        s.p.wait_for_timeout(120)
        return r

    def conta(s, colecao):
        return s.js(f"PEP.db.{colecao}.length")

    def caso(s, cid, campo):
        return s.js(f"(PEP.util.porId(PEP.db.casos, '{cid}') || {{}}).{campo}")

    # Primeiro acesso: antes de aceitar o termo, nenhuma ação clínica grava
    s = Sessao(nav, base, "Regras nas ações")
    s.entrar("bia.estagiaria", aceitar=False)
    if s.js("location.hash") == "#/termo":
        ev0 = conta(s, "evolucoes")
        r = burla(s, "nova-evolucao", {"caso": "c01", "modo": "enviar"}, {"nova-texto": "Evolução enviada antes de aceitar o termo de sigilo.", "nova-sessao": ""})
        conferir("Regras nas ações", "antes de aceitar o termo de sigilo, as ações clínicas são negadas (RS-12)", conta(s, "evolucoes") == ev0, r)
    else:
        conferir("Regras nas ações", "antes de aceitar o termo de sigilo, as ações clínicas são negadas (RS-12)", False, "a conta não pediu o termo")
    s.fechar()

    s = Sessao(nav, base, "Regras nas ações")
    # Estagiária do caso c01 (sem nenhuma falta)
    s.entrar("bia.estagiaria")
    enc0, cont0 = conta(s, "encerramentos"), conta(s, "contatos")
    burla(s, "registrar-contato", {"caso": "c01"}, {"ct-canal": "canal inventado", "ct-resultado": "resultado inventado", "ct-motivo": "MOTIVO LIVRE"})
    burla(s, "encerrar-abandono", {"caso": "c01"})
    conferir("Regras nas ações", "abandono: sem as faltas seguidas, contato e encerramento por abandono são negados (RS-01)",
             conta(s, "encerramentos") == enc0 and conta(s, "contatos") == cont0 and caso(s, "c01", "status") == "ativo")
    ev0 = conta(s, "evolucoes")
    for sid in ("s13", "s31", "s01", "nao-existe"):
        burla(s, "nova-evolucao", {"caso": "c01", "modo": "enviar"}, {"nova-texto": "Evolução de teste ligada a uma sessão que não serve.", "nova-sessao": sid})
    conferir("Regras nas ações", "evolução só se liga a sessão do próprio caso, com presença e ainda sem evolução (RS-17)",
             conta(s, "evolucoes") == ev0)
    ad0 = conta(s, "adendos")
    burla(s, "adicionar-adendo", {"id": "e01"}, {"adtxt-e01": "adendo sem motivo"})
    burla(s, "adicionar-adendo", {"id": "e01"}, {"adtxt-e01": "adendo com motivo inventado", "admot-e01": "<b>qualquer</b>"})
    conferir("Regras nas ações", "adendo sem motivo da lista é negado (RS-18)", conta(s, "adendos") == ad0)
    # Validar é do supervisor do caso: a estagiária da dupla não vê o botão e a ação é negada
    s.ir("#/caso/c01/evolucoes")
    sem_botao = s.p.locator('[data-acao="validar-evolucao"]').count() == 0
    burla(s, "validar-evolucao", {"id": "e18"})
    conferir("Regras nas ações", "estagiária não valida evolução da colega de dupla (nem pela tela, nem pela ação)",
             sem_botao and s.js("PEP.util.porId(PEP.db.evolucoes, 'e18').status") == "enviada")
    burla(s, "registrar-evento-documento", {"id": "doc01", "tipo": "entrega"}, {"ev-para": "a paciente"})
    ed0 = conta(s, "eventosDocumento")
    burla(s, "registrar-evento-documento", {"id": "doc01", "tipo": "entrega"}, {"ev-para": "outra pessoa"})
    burla(s, "registrar-evento-documento", {"id": "doc01", "tipo": "xyz"})
    conferir("Regras nas ações", "documento: a entrega não é registrada duas vezes e tipo fora da lista não é gravado (RS-21)",
             conta(s, "eventosDocumento") == ed0 and s.js("PEP.db.eventosDocumento.filter(e => e.documentoId === 'doc01' && e.tipo === 'entrega').length") == 1)
    s.sair()

    # Supervisora: troca de dupla só pela passagem
    s.entrar("helena.supervisora")
    # Fronteira do abandono (regras.faltasSeguidasLimite = 2): c02 tem 2 faltas seguidas; em c03, a última
    # sessão realizada vira falta, para o caso ficar com exatamente 1
    s.js("""() => { var ss = PEP.db.sessoes.filter(x => x.casoId === 'c03' && x.presenca === 'presente')
                       .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)); ss[ss.length - 1].presenca = 'falta'; }""")
    s.ir("#/caso/c02/sessoes")
    com_duas = s.p.locator('[data-acao="registrar-contato"]').count() == 1
    s.ir("#/caso/c03/sessoes")
    com_uma = s.p.locator('[data-acao="registrar-contato"]').count()
    conferir("Regras nas ações", "o fluxo de abandono abre com 2 faltas seguidas e não com 1 (faltasSeguidasLimite)",
             com_duas and com_uma == 0 and s.js("PEP.regras.faltasSeguidas(PEP.util.porId(PEP.db.casos, 'c03'))") == 1)
    tr0 = conta(s, "transferencias")
    r = burla(s, "atribuir-caso", {"id": "c01"}, {"cs-c01": "d-a2"})
    conferir("Regras nas ações", "supervisora não troca a dupla de um caso que já tem dupla sem a passagem (RS-02)",
             caso(s, "c01", "subgrupoId") == "d-a1" and conta(s, "transferencias") == tr0, r)
    r = burla(s, "definir-dupla", {"grupo": "g-a", "id": "u-est1"}, {"dup-u-est1": "d-a2"})
    conferir("Regras nas ações", "supervisora não troca a dupla de quem já tem uma regravando o vínculo (RS-25)",
             s.js("PEP.regras.alocacaoDoEstagiario('u-est1').subgrupoId") == "d-a1", r)
    s.sair()

    # Técnica: alocação só de caso aguardando; pedidos em ordem; triagem uma vez só
    s.entrar("ana.tecnica")
    burla(s, "alocar-caso", {"id": "c05"}, {"ag-c05": "g-a"})
    burla(s, "alocar-caso", {"id": "c01"}, {"ag-c01": "g-b"})
    conferir("Regras nas ações", "técnica não reabre caso encerrado nem realoca caso em andamento (RS-03)",
             caso(s, "c05", "status") == "encerrado" and caso(s, "c01", "grupoId") == "g-a" and caso(s, "c01", "subgrupoId") == "d-a1")
    r = burla(s, "abrir-anexo", {"id": s.js("(PEP.db.anexos.filter(a => a.casoId === 'c01')[0] || {}).id")})
    conferir("Regras nas ações", "técnica sem o motivo do acesso não abre anexo (conteúdo clínico), e a mensagem diz o próximo passo (RS-06)",
             "Sem permissão" in r and "registre o motivo do acesso" in r, r)
    resp = s.js("PEP.util.porId(PEP.db.pedidosTitular, 'pt01').resposta")
    burla(s, "responder-titular", {"id": "pt01"}, {"resp-pt01": "RESPOSTA SOBRESCRITA"})
    conferir("Regras nas ações", "resposta a pedido do titular já respondido não é sobrescrita (RS-15)",
             s.js("PEP.util.porId(PEP.db.pedidosTitular, 'pt01').resposta") == resp)
    campos = {"tr-nome": "Pessoa Inscrita 03", "tr-social": "", "tr-nasc": "2014-03-02", "tr-cpf": "", "tr-tel": "11900001003", "tr-email": "",
              "tr-resp": "Responsavel Exemplo", "tr-resptel": "", "tr-canal": "whatsapp", "tr-emnome": "", "tr-emvinc": "", "tr-emtel": "",
              "tr-demanda": "Demanda da triagem", "tr-risco": "sem", "tr-destino": "clinica", "tr-grupo": "", "tr-c-contrato": {"check": False}}
    p0 = conta(s, "pacientes")
    burla(s, "concluir-triagem", {"id": "i03"}, campos)
    p1, c1 = conta(s, "pacientes"), conta(s, "casos")
    burla(s, "concluir-triagem", {"id": "i03"}, campos)
    burla(s, "marcar-duplicada", {"id": "i03"})
    conferir("Regras nas ações", "inscrição já triada não cria paciente e caso de novo nem vira duplicada (RS-16)",
             p1 == p0 + 1 and conta(s, "pacientes") == p1 and conta(s, "casos") == c1 and s.js("PEP.util.porId(PEP.db.inscricoes, 'i03').status") != "duplicada")
    s.sair()

    # Paciente: pedido de cópia sem duplicar; aviso de falta só antes do horário
    s.entrar("paciente01")
    burla(s, "solicitar-copia")
    n = conta(s, "solicitacoes")
    burla(s, "solicitar-copia")
    conferir("Regras nas ações", "paciente com pedido de cópia em aberto não abre outro (RS-14)", conta(s, "solicitacoes") == n)
    # Sessão de hoje cujo horário já passou (00:00): o aviso de falta é negado
    sid = s.js("""() => { var s = PEP.db.sessoes.filter(x => x.casoId === 'c01' && x.presenca === 'agendada')[0];
                          s.data = PEP.util.hoje(); s.hora = '00:00'; return s.id; }""")
    burla(s, "avisar-falta", {"id": sid}, {f"mf-{sid}": "saude"})
    conferir("Regras nas ações", "paciente não avisa falta de sessão de hoje cujo horário já passou (RS-08)",
             s.js(f"PEP.util.porId(PEP.db.sessoes, '{sid}').presenca") == "agendada")
    s.sair()

    # Estagiária de fora: imprimir não grava evento falso na auditoria do caso
    s.entrar("enzo.estagiario")
    au0 = conta(s, "auditoria")
    burla(s, "imprimir", {"caso": "c01"})
    conferir("Regras nas ações", "quem não vê o caso não grava \"Gerou cópia do prontuário\" na auditoria dele (RS-13)",
             s.js(f"PEP.db.auditoria.slice({au0}).filter(a => a.alvo === 'c01').length") == 0)
    s.sair()

    # Id que não existe: toda ação nega sem estourar erro (RS-31). Ficam de fora as que abrem
    # diálogo do sistema, saem da conta ou apagam os dados de demonstração.
    fora = ["sair", "restaurar", "imprimir", "imprimir-documento", "imprimir-plano", "exportar-auditoria", "anexar", "copiar-link",
            "vlibras", "cobrir-tela", "descobrir-tela", "modo-discreto", "menu-conta", "alto-contraste", "reduzir-movimento", "fonte-menor", "fonte-maior"]
    for login in ("ana.tecnica", "helena.supervisora", "bia.estagiaria", "paciente01"):
        s.entrar(login)
        erros = s.js("""(fora) => Object.keys(PEP.acoes).filter(n => fora.indexOf(n) === -1).map(n => {
            var b = document.createElement('button');
            ['id', 'caso', 'grupo', 'alvo', 'fin', 'tipo'].forEach(k => b.setAttribute('data-' + k, 'nao-existe'));
            try { PEP.acoes[n](b); return ''; } catch (e) { return n + ': ' + e.message; }
        }).filter(Boolean)""", fora)
        conferir("Regras nas ações", f"{login}: nenhuma ação estoura erro com id que não existe (RS-31)", not erros, "; ".join(erros)[:250])
        s.abrir("#/")
        s.sair()
    s.fechar()

    # Direção encerra o estágio da Bia: a autora do documento perde o direito de anulá-lo
    s = Sessao(nav, base, "Regras nas ações")
    s.entrar("marta.direcao")
    burla(s, "encerrar-estagio", {"id": "u-est1"})
    s.responder_dialogo()
    s.sair()
    s.entrar("bia.estagiaria")
    r = burla(s, "registrar-evento-documento", {"id": "doc01", "tipo": "anulacao"}, {"ev-motivo-anul": "anulado por quem já saiu do caso"})
    conferir("Regras nas ações", "autora sem vínculo com o caso não anula o documento (RS-04)",
             not s.js("PEP.db.eventosDocumento.some(e => e.documentoId === 'doc01' && e.tipo === 'anulacao')"), r)
    s.fechar()


def telas_no_celular(nav, base):
    # Metas da auditoria de 29/11: as telas de uso diário cabem em até 2,5 alturas de celular
    # (antes: Sessões 6,3; Evoluções 5,4; Resumo 4,9). Celular de 390 x 844.
    ALTURA = "() => +(document.documentElement.scrollHeight / innerHeight).toFixed(1)"
    s = Sessao(nav, base, "Celular (metas)", viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    s.entrar("bia.estagiaria")

    # ---------- Bloco 1: aba Sessões ----------
    s.ir("#/caso/c01/sessoes")
    altura = s.js(ALTURA)
    conferir("Celular (metas)", "aba Sessões cabe em até 2,5 telas no celular (antes 6,3)", altura <= 2.5, f"{altura} telas")
    historico = s.p.locator("details.historico-sessoes")
    conferir("Celular (metas)", "Sessões: as próximas ficam à vista e o histórico já registrado fica recolhido, com a contagem",
             s.p.locator(".lista-sessoes").first.locator(".sessao-item").count() >= 1 and historico.count() == 1
             and not historico.evaluate("d => d.open") and "Histórico (" in historico.locator("summary").inner_text())
    conferir("Celular (metas)", "Sessões: as opções de presença ficam juntas num controle só (grupo com nome para o leitor de tela)",
             s.p.locator('.segmentado[role="group"][aria-label^="Registrar presença"]').count() >= 1)
    s.axe("Celular · Sessões do caso")

    # ---------- Bloco 2: Evoluções e abas do caso ----------
    s.ir("#/caso/c01/evolucoes")
    altura = s.js(ALTURA)
    # (a estagiária tem um rascunho aberto para edição, uns 600 px: é o próprio trabalho dela, por isso o limite é 2,6)
    conferir("Celular (metas)", "Evoluções da estagiária com o rascunho aberto: até 2,6 telas (antes 5,4)", altura <= 2.6, f"{altura} telas")
    titulos = s.p.locator("#app .titulo-secao").all_inner_texts()
    anteriores = s.p.locator("details.evolucoes-anteriores")
    conferir("Celular (metas)", "Evoluções: \"Em andamento\" vem antes de \"Validadas\", só a última validada fica aberta e as anteriores ficam recolhidas",
             len(titulos) == 2 and titulos[0].startswith("Em andamento") and titulos[1].startswith("Validadas")
             and anteriores.count() == 1 and not anteriores.evaluate("d => d.open") and "Ver anteriores (" in anteriores.locator(":scope > summary").inner_text())
    conferir("Celular (metas)", "o lembrete de como escrever fica dentro de \"Nova evolução\" (não no topo da aba)",
             s.p.locator("#app > .aviso.info").count() == 0 and s.p.locator("details.cartao .aviso.info").count() == 1)
    s.axe("Celular · Evoluções do caso")
    s.ir("#/caso/c01/documentos")
    pontas = s.js("""(() => { const n = document.querySelector('#app nav.abas'), a = n.querySelector('.ativa'); const rn = n.getBoundingClientRect(), ra = a.getBoundingClientRect();
        return { visivel: ra.left >= rn.left - 1 && ra.right <= rn.right + 1, esq: n.classList.contains('tem-mais-esq') }; })()""")
    conferir("Celular (metas)", "abas do caso: a faixa rola até a aba atual (ex.: Documentos) e esmaece a ponta com abas escondidas", pontas == {"visivel": True, "esq": True}, str(pontas))

    # ---------- Bloco 3: Resumo e cabeçalho do caso ----------
    s.ir("#/caso/c01/resumo")
    altura = s.js(ALTURA)
    conferir("Celular (metas)", "Resumo do caso: até 2,5 telas no celular (antes 4,9)", altura <= 2.5, f"{altura} telas")
    conferir("Celular (metas)", "Resumo: demanda e objetivos à vista; o resto da anamnese, consentimentos e passagem recolhidos quando não há pendência",
             s.p.locator("details.ver-completa").count() == 1 and not s.p.locator("details.ver-completa").evaluate("d => d.open")
             and not s.p.locator("#consentimentos").evaluate("d => d.open") and "concedidos" in s.p.locator("#consentimentos > summary").inner_text())
    conferir("Celular (metas)", "cabeçalho do caso enxuto: quem atende na mesma linha da idade e do grupo (antes, cinco linhas)",
             s.p.locator(".cabecalho-caso").bounding_box()["height"] <= 125 and "(Bia, Caio)" in s.p.locator(".cabecalho-caso .resumo-caso").inner_text(),
             str(round(s.p.locator(".cabecalho-caso").bounding_box()["height"])) + " px")
    s.axe("Celular · Resumo do caso")

    # ---------- Tabelas que viram lista no celular ----------
    s.ir("#/caso/c01/resumo")
    s.p.click("#consentimentos > summary")   # a tabela dos consentimentos fica na seção recolhida
    celula = s.p.locator("table.empilhavel td[data-rotulo]").first
    conferir("Celular (metas)", "tabela no celular: rótulo e valor na mesma linha, e a tabela continua tabela para o leitor de tela (role)",
             celula.evaluate("td => parseFloat(getComputedStyle(td).paddingLeft) > 60 && td.getAttribute('role') === 'cell' && td.closest('table').getAttribute('role') === 'table'"))
    s.sair()
    s.entrar("helena.supervisora")
    s.ir("#/caso/c01/evolucoes")
    altura = s.js(ALTURA)
    conferir("Celular (metas)", "Evoluções da supervisora (ler e validar): até 2,5 telas (antes 5,4)", altura <= 2.5, f"{altura} telas")
    s.sair()

    # ---------- Bloco 5: triagem em etapas ----------
    s.entrar("ana.tecnica")
    s.ir("#/triagem/i01")
    alturas = []
    for n in range(1, 5):
        if n > 1:
            s.continuar()
        alturas.append(s.js(ALTURA) if s.etapa() == n else 99)
    conferir("Celular (metas)", "triagem em 4 etapas: cada etapa cabe em até 2,5 telas no celular (antes, a página única tinha 3,6)",
             max(alturas) <= 2.5, " · ".join(str(a) for a in alturas) + " telas")
    conferir("Celular (metas)", "triagem no celular: a faixa mostra só os números, sem rolar para o lado (o nome da etapa está no título)",
             s.js("(() => { const o = document.querySelector('#form-triagem .etapas'); return o.scrollWidth <= o.clientWidth; })()")
             and s.p.locator("#form-triagem .etapas .etapa-nome").first.evaluate("e => e.getBoundingClientRect().width <= 1"))
    s.axe("Celular · Triagem (etapa 4, resumo)")
    s.sair()

    # ---------- Bloco 6: inscrição em 2 etapas ----------
    s.ir("#/inscricao")
    a1 = s.js(ALTURA)
    s.p.fill("#f-nome", "Pessoa Exemplo Celular")
    s.p.fill("#f-nasc", "1990-02-02")
    s.p.fill("#f-cpf", cpf_novo())
    s.p.fill("#f-tel", "11912345678")
    s.continuar()
    a2 = s.js(ALTURA) if s.etapa() == 2 else 99
    conferir("Celular (metas)", "inscrição em 2 etapas: cada uma cabe em até 2,5 telas no celular", max(a1, a2) <= 2.5, f"{a1} · {a2} telas")
    s.axe("Celular · Inscrição (etapa 2)")
    s.fechar()


def desempenho(nav, base):
    # Bloco 9 da auditoria: os scripts descem todos juntos (defer). Sem o defer, a meta CSP desliga a busca
    # antecipada do Chrome e os 30 arquivos desciam um de cada vez (6,2 s até a tela no celular em 4G lento).
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    tags = re.findall(r"<script[^>]*>", html)
    conferir("Desempenho", "todos os scripts do index.html têm defer (baixam juntos e rodam na mesma ordem)",
             tags and all(" defer" in t and "src=" in t for t in tags) and 'type="module"' not in html, f"{len(tags)} scripts")
    s = Sessao(nav, base, "Desempenho")
    cdp = s.ctx.new_cdp_session(s.p)
    cdp.send("Network.enable")
    cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 60, "downloadThroughput": 2e6 / 8, "uploadThroughput": 1e6 / 8})
    s.abrir("#/entrar")
    levas = s.js("""() => { const l = performance.getEntriesByType('resource').filter(r => r.initiatorType === 'script').sort((a, b) => a.startTime - b.startTime);
        let n = l.length ? 1 : 0; for (let i = 1; i < l.length; i++) if (l[i].startTime >= l[i - 1].responseEnd - 1) n++; return [n, l.length]; }""")
    conferir("Desempenho", "com a rede lenta, os scripts descem juntos (no máximo 2 levas, antes eram 30)", levas[1] >= 30 and levas[0] <= 2, f"{levas[0]} levas para {levas[1]} scripts")
    ordem = s.js("Object.keys(PEP).length > 10 && typeof PEP.app === 'object' && typeof PEP.acoes === 'object'")
    conferir("Desempenho", "com defer, os scripts continuam rodando na ordem (a entrada abre e o PEP tem tudo)", ordem and s.h1() != "" and not erros_console)
    s.fechar()


def entrada_e_atalhos(nav, base):
    # Bloco 7 da auditoria: entrada com dois caminhos, menu da técnica mais curto e o atalho "Registrar evolução"
    s = Sessao(nav, base, "Entrada e atalhos", viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    s.abrir("#/entrar")
    contas = s.p.locator("details.contas-demo-detalhes")
    conferir("Entrada", "a entrada separa \"Entrar\" (equipe e pacientes) de \"Quero atendimento\", e no celular os dois aparecem na primeira tela",
             s.p.locator("#titulo-entrar").count() == 1 and s.p.locator("#titulo-atendimento").inner_text() == "Quero atendimento"
             and s.js("document.getElementById('titulo-atendimento').getBoundingClientRect().bottom < innerHeight")
             and s.p.locator('.caminho-atendimento a[href="#/inscricao"]').count() == 1)
    conferir("Entrada", "as contas de demonstração ficam recolhidas (abrem ao tocar)",
             contas.count() == 1 and not contas.evaluate("d => d.open") and not s.p.is_visible('[data-acao="preencher-login"]'))
    s.axe("Celular · Entrada")
    s.clicar('[data-acao="preencher-login"][data-login="bia.estagiaria"]')   # abre o "Contas de demonstração", como a pessoa faria
    conferir("Entrada", "tocar numa conta de demonstração preenche o login e leva o foco ao \"Entrar\"",
             s.p.input_value("#lg-usuario") == "bia.estagiaria" and s.js("document.activeElement.id") == "lg-entrar")
    s.p.click("#lg-entrar")
    s.p.wait_for_function("() => location.hash !== '#/entrar'", timeout=15000)
    if s.js("location.hash") == "#/termo":
        s.p.check("#tm-ok")
        s.clicar('[data-acao="aceitar-termo"]')

    # Atalho: sessão de hoje → presença → "Registrar evolução" abre a Nova evolução com a sessão escolhida
    s.ir("#/painel")
    hoje = s.js("PEP.util.hoje()")
    sessao = s.js(f"(PEP.db.sessoes.find(x => x.casoId === 'c01' && x.data === '{hoje}' && x.presenca === 'agendada') || {{}}).id")
    presenca = s.p.locator('#app a.botao-texto', has_text="Registrar presença")
    conferir("Atalhos", "no painel, a sessão de hoje tem o atalho \"Registrar presença\" (abre a aba Sessões do caso)",
             bool(sessao) and presenca.count() >= 1 and presenca.first.get_attribute("href") == "#/caso/c01/sessoes", str(sessao))
    presenca.first.click()
    s.p.wait_for_timeout(150)
    s.clicar(f'[data-acao="registrar-presenca"][data-id="{sessao}"][data-valor="presente"]')
    conferir("Atalhos", "com a presença registrada, a sessão ganha o atalho \"Registrar evolução\" na aba Sessões",
             s.p.locator(f'#sessao-{sessao} [data-acao="escrever-evolucao"]').count() == 1)
    s.ir("#/painel")
    pend = s.p.locator(".lista-itens li", has_text="falta a evolução")
    conferir("Atalhos", "no painel, a sessão sem evolução vira pendência com o atalho \"Registrar evolução\"",
             pend.count() == 1 and pend.locator('[data-acao="escrever-evolucao"]').count() == 1)
    s.axe("Celular · Painel com atalhos")
    pend.locator('[data-acao="escrever-evolucao"]').click()
    s.p.wait_for_timeout(200)
    conferir("Atalhos", "o atalho abre a aba Evoluções com a \"Nova evolução\" aberta, a sessão escolhida e o foco no texto",
             s.js("location.hash") == "#/caso/c01/evolucoes" and s.js("document.getElementById('nova-evolucao').open")
             and s.p.input_value("#nova-sessao") == sessao and s.js("document.activeElement.id") == "nova-texto")
    s.p.fill("#nova-texto", "Tema: ansiedade antes das provas. Intervenção: respiração diafragmática. Plano: retomar na próxima sessão.")
    s.clicar('[data-acao="nova-evolucao"][data-modo="rascunho"]')
    conferir("Atalhos", "a evolução salva pelo atalho fica ligada à sessão (e a pendência some do painel)",
             s.js(f"PEP.db.evolucoes.some(e => e.sessaoId === '{sessao}')"))
    s.ir("#/painel")
    conferir("Atalhos", "depois de escrever, o painel não pede mais a evolução daquela sessão", s.p.locator(".lista-itens li", has_text="falta a evolução").count() == 0)
    # Quem não escreve evolução não usa o atalho, nem pelo console
    s.sair()
    s.entrar("helena.supervisora")
    ev0 = s.js("PEP.db.evolucoes.length")
    s.js("(() => { const b = document.createElement('button'); b.dataset.caso = 'c01'; b.dataset.sessao = 'x'; PEP.acoes['escrever-evolucao'](b); })()")
    s.p.wait_for_timeout(150)
    conferir("Atalhos", "a supervisora não usa o atalho de escrever evolução (nem pelo console)", "Sem permissão" in s.toast() and s.js("location.hash") != "#/caso/c01/evolucoes")
    s.sair()

    # Menus: a técnica sem "Buscar" (a busca fica no Início e em Casos); supervisão com "Duplas"
    s.entrar("ana.tecnica")
    s.ir("#/mais")
    conferir("Menus", "menu da técnica mais curto: sem \"Buscar\" (o campo de busca fica no Início e em Casos)",
             s.p.locator('#menu a[href="#/busca"], #app .lista-mais a[href="#/busca"]').count() == 0
             and s.p.locator("#app .lista-mais a").count() >= 4)
    s.ir("#/painel")
    conferir("Menus", "a técnica busca pelo campo do Início", s.p.locator("#busca-rapida").count() == 1)
    s.ir("#/busca")
    conferir("Menus", "na tela de resultados da busca, \"Casos\" fica marcado no menu da técnica",
             s.p.locator('#menu a[aria-current="page"]:visible').get_attribute("href") == "#/casos")
    s.sair()
    s.entrar("helena.supervisora")
    s.ir("#/mais")
    conferir("Menus", "a supervisão vê \"Duplas\" (antes \"Duplas e trios\")", s.p.locator('#app .lista-mais a[href="#/alocacao"]').inner_text().strip().startswith("Duplas")
             and "Duplas e trios" not in s.p.locator("#app").inner_text())
    s.fechar()


def telas_de_gestao(nav, base):
    # Bloco 8 da auditoria: indicadores com filtro e exportação em vários formatos, contas com uma ação por
    # linha, duplas com nomes legíveis e o prazo legal dos pedidos LGPD
    s = Sessao(nav, base, "Telas de gestão", accept_downloads=True)
    s.entrar("marta.direcao")
    s.ir("#/indicadores")
    menu = s.p.locator("details.exportar")
    formatos = [b.get_attribute("data-formato") for b in s.p.locator('details.exportar [data-acao="exportar-indicadores"]').all()]
    conferir("Indicadores", "um botão só, \"Exportar\", com a escolha do formato recolhida: Excel, CSV, JSON e PDF",
             menu.count() == 1 and not menu.evaluate("d => d.open") and formatos == ["xlsx", "csv", "json", "pdf"], str(formatos))
    tudo = s.js("PEP.regras.indicadores(PEP.estado.usuarioAtual())")
    s.p.select_option("#ind-periodo", "3")
    s.p.select_option("#ind-grupo", "g-a")
    s.p.wait_for_timeout(150)
    filtrado = s.js("PEP.regras.indicadores(PEP.estado.usuarioAtual(), { meses: '3', grupo: 'g-a' })")
    inicio = s.js("(() => { const h = PEP.util.hoje().split('-').map(Number); let a = h[0], m = h[1] - 2; while (m < 1) { m += 12; a--; } return a + '-' + String(m).padStart(2, '0') + '-01'; })()")
    esperado = s.js(f"""PEP.db.sessoes.filter(x => {{ const c = PEP.util.porId(PEP.db.casos, x.casoId); return c && c.grupoId === 'g-a' && x.data >= '{inicio}' && x.presenca === 'presente'; }}).length""")
    conferir("Indicadores", "filtro de período e grupo: 3 meses do Grupo A contam só as sessões desse grupo desde o 1º dia do mês, e o gráfico mostra 3 meses",
             filtrado["presencas"]["presente"] == esperado and len(filtrado["porMes"]) == 3 and s.p.locator(".grafico-pilha").count() == 3
             and filtrado["presencas"]["presente"] < tudo["presencas"]["presente"] and s.js("document.activeElement.id") == "ind-grupo",
             f"{filtrado['presencas']['presente']} presenças (esperado {esperado}); sem filtro {tudo['presencas']['presente']}")
    s.axe("Indicadores com filtro")
    downloads = {}
    for f in ("xlsx", "csv", "json"):
        with s.p.expect_download() as baixa:
            s.clicar(f'[data-acao="exportar-indicadores"][data-formato="{f}"]')
        downloads[f] = (baixa.value.suggested_filename, Path(baixa.value.path()).read_bytes())
    conferir("Exportação", "depois de escolher o formato, o menu fecha sozinho", menu.count() == 1 and not menu.evaluate("d => d.open"))
    nome, dados = downloads["xlsx"]
    try:
        z = zipfile.ZipFile(__import__("io").BytesIO(dados))
        livro = z.read("xl/workbook.xml").decode("utf-8")
        abas = re.findall(r'<sheet name="([^"]+)"', livro)
        resumo = z.read("xl/worksheets/sheet2.xml").decode("utf-8")
        ok_xlsx = z.testzip() is None and abas[:3] == ["Sobre", "Resumo", "Por mês"] and "Pacientes atendidos" in resumo and "<f>" not in resumo
    except Exception as e:   # arquivo que não abre como ZIP já é falha
        ok_xlsx, abas = False, [str(e)]
    conferir("Exportação", "planilha do Excel (.xlsx) válida: abas Sobre, Resumo, Por mês..., cabeçalho em negrito e nenhuma fórmula",
             nome.endswith(".xlsx") and ok_xlsx, ", ".join(abas))
    try:   # conferência extra com um leitor de planilhas de verdade, quando instalado (openpyxl)
        import openpyxl
        livro = openpyxl.load_workbook(__import__("io").BytesIO(dados))
        conferir("Exportação", "a planilha abre num leitor de planilhas (openpyxl), com os números como números",
                 livro["Resumo"]["B2"].value == filtrado["atendidos"] and livro["Resumo"]["A1"].font.b)
    except ImportError:
        pass
    nome, dados = downloads["csv"]
    texto = dados.decode("utf-8")
    conferir("Exportação", "CSV para qualquer planilha: acentos (BOM), separador ponto e vírgula, filtro no título e uma seção por tabela",
             nome.endswith(".csv") and texto.startswith("\ufeff") and '"Indicador";"Valor"' in texto and "últimos 3 meses · Grupo A" in texto and '"Motivos de abandono"' in texto)
    nome, dados = downloads["json"]
    obj = json.loads(dados.decode("utf-8"))
    conferir("Exportação", "JSON no mesmo formato que o banco devolve (app.indicadores), com o filtro e a data",
             nome.endswith(".json") and obj["filtro"] == {"meses": 3, "grupo": "g-a"} and obj["indicadores"]["atendidos"] == filtrado["atendidos"]
             and obj["indicadores"]["porMes"] == filtrado["porMes"] and "geradoEm" in obj)
    s.js("() => { window.__impressoes = 0; window.print = function () { window.__impressoes++; }; }")
    s.clicar('[data-acao="exportar-indicadores"][data-formato="pdf"]')
    conferir("Exportação", "PDF: abre a impressão da tela (\"Salvar como PDF\"), sem os filtros e com a descrição do filtro",
             s.js("window.__impressoes") == 1 and "últimos 3 meses" in s.p.locator(".so-imprimir").text_content())
    conferir("Exportação", "cada exportação fica na auditoria, com o formato",
             s.js("PEP.db.auditoria.filter(a => a.acao.indexOf('Exportou indicadores agregados') === 0).map(a => a.acao.replace(/^.*\\((\\w+)\\)$/, '$1'))") == ["XLSX", "CSV", "JSON", "PDF"])
    conferir("Exportação", "o arquivo só tem números agregados: nenhum nome de paciente",
             all("Paciente Exemplo" not in downloads[f][1].decode("utf-8", "ignore") for f in ("csv", "json")))

    # Contas: uma ação à vista por linha; as outras no "Mais ações"
    s.ir("#/estudantes")
    linhas = s.p.locator(".lista-contas > li")
    visiveis = s.js("[...document.querySelectorAll('.lista-contas > li')].map(li => [...li.querySelectorAll('.acoes-linha > button')].filter(b => b.offsetParent).length)")
    conferir("Contas", "contas da equipe em lista: uma ação à vista por conta e o resto em \"Mais ações\"",
             linhas.count() >= 10 and set(visiveis) == {1} and s.p.locator(".lista-contas details.suspenso").count() == linhas.count(), str(set(visiveis)))
    conferir("Contas", "contas desativadas (estudantes de semestres anteriores) ficam recolhidas no fim, com \"Reativar\"",
             s.p.locator(".contas-desativadas summary").inner_text() == "Contas desativadas (5)" and s.p.locator(".contas-desativadas [data-acao='alternar-conta']").count() == 5
             and s.p.locator(".lista-contas > li:has-text('desativada')").count() == 0)
    mais = s.p.locator('.lista-contas li:has([data-id="u-est3"]) details.suspenso')
    mais.locator("summary").click()
    conferir("Contas", "\"Mais ações\" abre a lista com \"Desativar a conta\"", mais.evaluate("d => d.open") and s.p.is_visible('[data-acao="alternar-conta"][data-id="u-est3"]'))
    s.p.keyboard.press("Escape")
    conferir("Contas", "Esc fecha o \"Mais ações\" e o foco volta ao botão", not mais.evaluate("d => d.open") and s.js("document.activeElement.tagName") == "SUMMARY")
    mais.locator("summary").click()
    s.p.click("h1")
    conferir("Contas", "tocar fora fecha o \"Mais ações\"", not mais.evaluate("d => d.open"))
    s.axe("Estudantes e contas (lista)")
    s.sair()

    # Duplas: nome com quem está nela; nova dupla com nome de verdade
    s.entrar("helena.supervisora")
    s.ir("#/alocacao")
    opcao = s.p.locator('#inc-u-est8 option[value="d-a1"]')
    conferir("Duplas", "as listas de escolha mostram quem está em cada dupla (\"Dupla 1 · Bia e Caio\")",
             opcao.count() == 1 and opcao.inner_text() == "Dupla 1 · Bia e Caio", opcao.inner_text() if opcao.count() else "")
    conferir("Duplas", "cada dupla mostra os casos que atende", "Atende: Paciente Exemplo 01" in s.p.locator(".lista-duplas").first.inner_text())
    s.clicar('[data-acao="nova-dupla"][data-grupo="g-a"]')
    conferir("Duplas", "a dupla criada recebe o próximo número (\"Dupla 3\"), não \"Dupla/Trio/Quarteto 3\"",
             s.js("PEP.db.subgrupos.filter(x => x.grupoId === 'g-a' && !PEP.regras.subgrupoEncerrado(x.id)).map(x => x.nome)") == ["Dupla 1", "Dupla 2", "Dupla 3"])
    conferir("Duplas", "a dupla do semestre anterior fica só no histórico: uma linha no fim, sem aparecer como dupla vazia nem nas listas de escolha",
             "Semestres anteriores: Dupla 2026.1" in s.p.locator("#app").inner_text() and s.p.locator('option[value="h-da0"]').count() == 0
             and "Dupla 2026.1" not in s.p.locator(".lista-duplas").first.inner_text())
    s.sair()

    # Pedidos LGPD: prazo legal em cada pedido e no painel, quando está perto de vencer
    s.entrar("ana.tecnica")
    em = s.js("PEP.util.somarDias(PEP.util.hoje(), -(PEP.regra('prazoRespostaTitularDias') - 2)) + 'T10:00'")
    s.js(f"PEP.repo.inserir('pedidosTitular', {{ titularTipo: 'paciente', titularId: 'p02', tipo: 'acesso', descricao: 'Pedido de teste perto do prazo.', em: '{em}', status: 'aberto', resposta: '', respondidoPor: null, respondidoEm: null }})")
    s.ir("#/pedidos-lgpd")
    etiquetas = s.p.locator("#app .cartao .etiqueta").all_inner_texts()
    menor = s.js("PEP.regras.textoPrazo(Math.min(...PEP.db.pedidosTitular.filter(p => p.status === 'aberto').map(p => PEP.regras.prazoPedidoTitular(p).restam)))")
    conferir("Pedidos LGPD", "cada pedido em aberto mostra o prazo legal (até quando e quantos dias faltam), o mais urgente primeiro",
             bool(etiquetas) and menor in etiquetas[0] and any("faltam 2 dias" in e and "responder até" in e for e in etiquetas)
             and "respondido" in etiquetas[-1], " | ".join(etiquetas))
    s.axe("Pedidos LGPD com prazo")
    s.ir("#/painel")
    conferir("Pedidos LGPD", "pedido a 3 dias ou menos do prazo vira pendência no painel da técnica",
             "Prazo de resposta: faltam 2 dias" in s.p.locator("#app").inner_text())
    s.fechar()

    # Supervisão: o filtro de grupo só oferece os grupos dela; o celular cabe em menos telas
    s = Sessao(nav, base, "Telas de gestão", viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    s.entrar("helena.supervisora")
    s.ir("#/indicadores")
    grupos = [o.get_attribute("value") for o in s.p.locator("#ind-grupo option").all()]
    conferir("Indicadores", "a supervisão só filtra pelos grupos dela", grupos == ["", "g-a"], str(grupos))
    s.axe("Celular · Indicadores")
    s.sair()
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    altura = s.js("+(document.documentElement.scrollHeight / innerHeight).toFixed(1)")
    conferir("Celular (metas)", "Estudantes e contas no celular: de 4,9 para até 3,1 telas (lista e importação recolhida)", altura <= 3.1, f"{altura} telas")
    s.fechar()


def protecao_de_dados(nav, base):
    # Bloco 4 da auditoria: nada se perde calado (duas abas, cópia que não abre, triagem interrompida)
    GRAVAR = "(id) => { PEP.db.lembretes.push({ id: id, casoId: 'c01' }); return PEP.estado.salvar(); }"
    TEM = "(id) => PEP.db.lembretes.some(l => l.id === id)"

    # ---------- Duas abas abertas ----------
    s = Sessao(nav, base, "Proteção de dados")
    s.entrar("bia.estagiaria")
    b = s.ctx.new_page()   # segunda aba, no mesmo navegador
    b.goto(base + "#/entrar")
    b.wait_for_selector("#lg-usuario")
    b.fill("#lg-usuario", "bia.estagiaria"); b.fill("#lg-senha", SENHA); b.click("#lg-entrar")
    b.wait_for_function("() => location.hash !== '#/entrar'", timeout=15000)
    b.evaluate(GRAVAR, "feito-na-aba-b")
    s.p.wait_for_timeout(600)
    conferir("Proteção de dados", "o que a outra aba grava chega a esta aba na hora, com aviso", s.js(TEM, "feito-na-aba-b") and "outra aba" in s.toast(), s.toast())
    s.js(GRAVAR, "feito-na-aba-a")
    s.p.wait_for_timeout(600)
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    conferir("Proteção de dados", "gravar nesta aba não apaga o que a outra aba fez (antes, a última aba a gravar vencia)",
             s.js(TEM, "feito-na-aba-b") and s.js(TEM, "feito-na-aba-a") and b.evaluate(TEM, "feito-na-aba-a"))
    # Digitando: a tela não é redesenhada (o texto continua), mas os dados por trás já estão em dia
    s.ir("#/caso/c01/evolucoes")
    s.p.click('summary:has-text("Nova evolução")')
    s.p.fill("#nova-texto", "Texto que a estagiária está digitando agora.")
    b.evaluate(GRAVAR, "feito-enquanto-digita")
    s.p.wait_for_timeout(600)
    conferir("Proteção de dados", "enquanto se digita, a gravação da outra aba atualiza os dados sem apagar o texto da tela",
             s.p.input_value("#nova-texto") == "Texto que a estagiária está digitando agora." and s.js(TEM, "feito-enquanto-digita") and "próxima ação" in s.toast(), s.toast())
    b.close()

    # ---------- Cópia guardada que não pôde ser usada: a pessoa fica sabendo ----------
    s.js("""() => { const p = JSON.parse(localStorage.getItem('vinculo-dados-v2'));
        p.dados = p.dados.slice(0, 10) + (p.dados[10] === 'A' ? 'B' : 'A') + p.dados.slice(11); localStorage.setItem('vinculo-dados-v2', JSON.stringify(p)); }""")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    conferir("Proteção de dados", "cópia que não abre (alterada fora do site): o site avisa que recomeçou com os dados de demonstração", "não pôde ser aberta" in s.toast(), s.toast())
    s.js("""() => { const d = JSON.parse(JSON.stringify(PEP.db)); d._meta.versao = 'versao-antiga';
        return PEP.cofre.cifrarTexto(JSON.stringify(d)).then(c => localStorage.setItem('vinculo-dados-v2', c)); }""")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    conferir("Proteção de dados", "cópia de uma versão antiga dos dados: o site avisa que ela foi substituída", "foram atualizados para a versão" in s.toast(), s.toast())
    s.fechar()

    # ---------- Rascunho da triagem ----------
    s = Sessao(nav, base, "Proteção de dados")
    s.entrar("ana.tecnica")
    s.ir("#/triagem/i01")
    s.preencher("#tr-demanda", "Rascunho da triagem: ansiedade no trabalho, procura atendimento à noite.")
    s.escolher("#tr-risco", "risco")
    s.ir("#/fila")
    s.ir("#/triagem/i01")
    s.p.wait_for_timeout(100)
    conferir("Proteção de dados", "triagem interrompida: ao voltar, o que foi preenchido continua, na mesma etapa (e os campos que dependem da escolha também)",
             s.p.input_value("#tr-demanda").startswith("Rascunho da triagem") and s.p.input_value("#tr-risco") == "risco"
             and s.p.is_visible("#tr-risco-detalhes") and s.p.is_visible("#tr-rascunho") and s.etapa() == 2)
    s.axe("Triagem com rascunho")
    s.clicar('[data-acao="descartar-rascunho-triagem"]')
    conferir("Proteção de dados", "\"Descartar rascunho\" volta a triagem ao começo", not s.p.input_value("#tr-demanda").startswith("Rascunho da triagem") and not s.p.is_visible("#tr-rascunho") and s.etapa() == 1)
    s.preencher("#tr-demanda", "Rascunho da triagem: segundo preenchimento.")
    s.sair()
    s.entrar("ana.tecnica")
    s.ir("#/triagem/i01")
    s.p.wait_for_timeout(100)
    conferir("Proteção de dados", "o rascunho fica só na memória da sessão: ao sair da conta, some (dado pessoal não fica no aparelho)",
             not s.p.input_value("#tr-demanda").startswith("Rascunho da triagem")
             and "Rascunho da triagem" not in (s.js("JSON.stringify(Object.assign({}, localStorage, sessionStorage))") or ""))
    s.fechar()


def seguranca_e_criptografia(nav, base):
    # Revisão de segurança de 29/11: dados do navegador cifrados (AES-GCM), proteção contra moldura
    # (clickjacking) e varredura de XSS em todas as telas, com dados maliciosos em todos os campos de texto
    s = Sessao(nav, base, "Segurança")
    s.entrar("bia.estagiaria")
    s.p.wait_for_timeout(300)
    bruto = s.js("localStorage.getItem('vinculo-dados-v2')") or ""
    evolucao = next(e["texto"] for e in DADOS["evolucoes"] if len(e.get("texto", "")) > 40)
    conferir("Criptografia", "a cópia de trabalho no navegador fica cifrada (AES-GCM 256): nenhum nome nem texto de evolução em aberto",
             bruto.startswith('{"cofre":1,"alg":"AES-GCM-256"') and "Paciente Exemplo" not in bruto and evolucao[:30] not in bruto, bruto[:60])
    chave = s.js("() => PEP.cofre.chave().then(k => ({ extraivel: k.extractable, alg: k.algorithm.name, bits: k.algorithm.length }))")
    exportar = s.js("() => PEP.cofre.chave().then(k => crypto.subtle.exportKey('raw', k)).then(() => 'exportou', e => 'recusado')")
    conferir("Criptografia", "a chave é AES-GCM de 256 bits e não exportável (nem o próprio site consegue ler a chave)",
             chave == {"extraivel": False, "alg": "AES-GCM", "bits": 256} and exportar == "recusado", f"{chave} {exportar}")
    s.js("() => { PEP.db.lembretes.push({ id: 'lembrete-teste-cofre', casoId: 'c01' }); return PEP.estado.salvar(); }")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    conferir("Criptografia", "o que foi gravado volta igual depois de recarregar (decifra certo)", s.js("PEP.db.lembretes.some(l => l.id === 'lembrete-teste-cofre')"))
    iv1 = s.js("JSON.parse(localStorage.getItem('vinculo-dados-v2')).iv")
    s.js("() => PEP.estado.salvar()")
    conferir("Criptografia", "cada gravação usa um vetor de inicialização (IV) novo", s.js("JSON.parse(localStorage.getItem('vinculo-dados-v2')).iv") != iv1)
    # Cópia antiga em texto aberto (de antes da criptografia): é lida e regravada cifrada
    s.js("() => localStorage.setItem('vinculo-dados-v2', JSON.stringify(PEP.db))")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    s.p.wait_for_timeout(300)
    conferir("Criptografia", "cópia antiga em texto aberto é aproveitada e regravada cifrada",
             s.js("PEP.db.lembretes.some(l => l.id === 'lembrete-teste-cofre')") and (s.js("localStorage.getItem('vinculo-dados-v2')") or "").startswith('{"cofre":1'))
    # Anexo cifrado no IndexedDB, devolvido igual
    s.ir("#/caso/c01/documentos")
    conteudo = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF segredo-do-anexo"
    s.p.set_input_files("#ax-arquivo", files=[{"name": "teste cofre.pdf", "mimeType": "application/pdf", "buffer": conteudo}])
    s.p.fill("#ax-desc", "Anexo de teste da criptografia")
    s.clicar('[data-acao="anexar"]')
    s.p.wait_for_timeout(600)
    anexo = s.js("PEP.db.anexos[PEP.db.anexos.length - 1]")
    guardado = s.js("""(id) => new Promise(ok => { const r = indexedDB.open('vinculo-arquivos', 1); r.onsuccess = () => {
        const g = r.result.transaction('arquivos').objectStore('arquivos').get(id);
        g.onsuccess = () => { const v = g.result; ok({ cofre: v && v.cofre, aberto: v && v.dados ? new TextDecoder('latin1').decode(v.dados).includes('segredo-do-anexo') : true }); }; }; })""", anexo["arquivoId"])
    devolvido = s.js("(id) => PEP.arquivos.obter(id).then(b => b.arrayBuffer()).then(a => PEP.seguranca.sha256Bytes(new Uint8Array(a)))", anexo["arquivoId"])
    conferir("Criptografia", "anexo guardado cifrado no navegador e devolvido igual (mesmo hash SHA-256)",
             guardado == {"cofre": 1, "aberto": False} and devolvido == anexo["hash"], f"{guardado} {devolvido == anexo['hash']}")
    # Adulteração: AES-GCM confere a integridade; o site descarta a cópia e recomeça, sem quebrar
    s.js("""() => { const p = JSON.parse(localStorage.getItem('vinculo-dados-v2'));
        p.dados = p.dados.slice(0, 10) + (p.dados[10] === 'A' ? 'B' : 'A') + p.dados.slice(11); localStorage.setItem('vinculo-dados-v2', JSON.stringify(p)); }""")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    conferir("Criptografia", "cópia adulterada fora do site não decifra: o site recomeça com os dados de demonstração",
             not s.js("PEP.db.lembretes.some(l => l.id === 'lembrete-teste-cofre')") and s.js("PEP.db.usuarios.length") == len(DADOS["usuarios"]))
    s.fechar()

    # ---------- Clickjacking: o Vinculum não abre dentro da moldura de outro site ----------
    s = Sessao(nav, base, "Segurança")
    s.p.goto(base + "#/entrar")
    s.p.set_content(f'<iframe id="m" src="{base}#/entrar" style="width:400px;height:500px"></iframe>')
    s.p.wait_for_timeout(1500)
    moldura = s.p.frame_locator("#m")
    conferir("Segurança", "dentro de uma moldura (iframe), o site esconde tudo e só oferece abrir direto (contra clickjacking)",
             moldura.locator(".aviso-moldura a").count() == 1 and not moldura.locator("#lg-usuario").is_visible() and moldura.locator(".aviso-moldura a").get_attribute("target") == "_top")
    s.fechar()

    # ---------- XSS: texto malicioso em todos os campos de texto, em todas as telas ----------
    # (a CSP já bloqueia script embutido; aqui se confere a outra camada: todo texto passa por PEP.util.esc)
    VENENO = """() => {
      const P = ' <img src=x data-xss="1">"><svg data-xss="1"></svg>';
      const campos = ['nome', 'nomeSocial', 'resumo', 'texto', 'comentarioSupervisor', 'demanda', 'objetivos', 'queixa', 'sintomas',
                      'descricao', 'titulo', 'conteudo', 'destinatario', 'responsavelNome', 'emergenciaNome', 'encerramentoNota', 'registro'];
      Object.keys(PEP.db).forEach(c => Array.isArray(PEP.db[c]) && c !== 'usuarios' && c !== 'auditoria' && PEP.db[c].forEach(o =>
        campos.forEach(k => { if (typeof o[k] === 'string') o[k] += P; })));
      PEP.app.renderizar();
    }"""
    rotas = {
        "ana.tecnica": ["#/painel", "#/fila", "#/triagem/i01", "#/casos", "#/caso/c01", "#/caso/c01/evolucoes", "#/caso/c01/risco", "#/caso/c01/documentos", "#/paciente/p01", "#/auditoria", "#/solicitacoes"],
        "bia.estagiaria": ["#/painel", "#/casos", "#/caso/c01/resumo", "#/caso/c01/evolucoes", "#/caso/c01/sessoes", "#/caso/c01/supervisao", "#/agenda"],
        "helena.supervisora": ["#/painel", "#/supervisao", "#/caso/c01/evolucoes", "#/alocacao"],
        "paciente01": ["#/painel", "#/meu-prontuario", "#/meus-dados", "#/agenda"],
    }
    injetados, telas, viu_texto = [], 0, False
    for login, lista in rotas.items():
        s = Sessao(nav, base, "Segurança")
        s.entrar(login)
        if login == "ana.tecnica":
            s.justificar("c01")
        s.js(VENENO)
        for rota in lista:
            s.ir(rota)
            telas += 1
            n = s.js("document.querySelectorAll('[data-xss]').length")
            if n:
                injetados.append(f"{login} {rota}: {n}")
            viu_texto = viu_texto or 'data-xss="1"' in s.p.locator("#app").inner_text()
        s.fechar()
    conferir("Segurança", f"nenhum texto malicioso vira HTML em {telas} telas de 4 perfis (todo texto é escapado)", not injetados, "; ".join(injetados)[:250])
    conferir("Segurança", "o texto malicioso aparece como texto comum na tela (escapado, não apagado)", viu_texto)


def jeito_de_app(nav, base):
    # Melhorias de 29/11: JSON baixado mais cedo, "Carregando", animação por tipo de navegação,
    # atalhos e capturas no manifesto, toque sem atraso e selo no ícone
    ANIMADOS = "() => document.getAnimations().filter(a => a.constructor.name === 'Animation').map(a => a.effect.target)"

    # ---------- Carregando e JSON baixado uma vez só ----------
    s = Sessao(nav, base, "Jeito de app", reduced_motion="no-preference")
    pedidos = []
    s.p.on("request", lambda r: pedidos.append(r.url) if "dados-iniciais.json" in r.url else None)
    def devagar(rota):
        s.p.wait_for_timeout(700)
        rota.continue_()
    s.ctx.route("**/dados/dados-iniciais.json", devagar)
    s.p.goto(base + "#/entrar", wait_until="domcontentloaded")
    s.p.wait_for_timeout(200)
    conferir("Jeito de app", "enquanto os dados chegam, aparece \"Carregando o Vinculum\" com os anéis (antes a tela ficava em branco)",
             s.p.is_visible("#app .carregando") and "Carregando" in s.p.inner_text("#app") and s.p.get_attribute("#app .carregando", "role") == "status")
    s.p.wait_for_selector("#app h1")
    conferir("Jeito de app", "quando a tela chega, o \"Carregando\" some", s.p.locator("#app .carregando").count() == 0)
    conferir("Movimento", "ao abrir o site, os anéis do Vinculum giram e se encaixam e o cartão da entrada sobe",
             s.js("() => document.getAnimations().some(a => a.effect.target.closest && a.effect.target.closest('.marca-grande'))")
             and s.js("() => document.getAnimations().some(a => a.effect.target.closest && a.effect.target.closest('.entrada'))"))
    conferir("Jeito de app", "o JSON é baixado uma vez só ao abrir o site (o download começa junto com os scripts)", len(pedidos) == 1, str(len(pedidos)))
    s.ctx.unroute("**/dados/dados-iniciais.json")
    conferir("Jeito de app", "botões e links sem o atraso do toque duplo (touch-action: manipulation)",
             s.js("getComputedStyle(document.querySelector('#lg-entrar')).touchAction") == "manipulation")

    # ---------- Animação conforme a navegação ----------
    s.entrar("bia.estagiaria")
    alvos = s.js("""() => document.getAnimations().filter(a => a.constructor.name === 'Animation').map(a => {
        const e = a.effect.target; return e.id || (e.closest('.marca-topo') ? 'aneis-do-topo' : '') || (e.closest('.numeros') ? 'numero' : ''); })""")
    conferir("Movimento", "ao entrar (login), as boas-vindas: o topo e a barra chegam, os anéis giram e os números do painel dão um pulinho",
             all(x in alvos for x in ["topo", "menu", "aneis-do-topo", "numero"]), str(sorted(set(alvos)))[:200])
    s.ir("#/caso/c01/resumo")
    s.p.wait_for_timeout(600)
    s.js("() => { location.hash = '#/caso/c01/sessoes'; }")
    s.p.wait_for_timeout(40)
    alvos = s.js(f"() => ({ANIMADOS})().map(e => e.className || e.tagName)")
    conferir("Movimento", "outra aba do mesmo caso: o cabeçalho e as abas ficam parados, só o conteúdo e a aba escolhida animam",
             alvos and not any("cabecalho-caso" in str(a) or str(a) == "abas" for a in alvos)
             and s.js(f"() => ({ANIMADOS})().some(e => e.closest && e.closest('nav.abas'))"), str(alvos)[:200])
    s.p.wait_for_timeout(500)
    s.js("() => { location.hash = '#/caso/c02/resumo'; }")
    s.p.wait_for_timeout(40)
    conferir("Movimento", "outro paciente: a tela entra inteira (o cabeçalho do caso também)",
             s.js(f"() => ({ANIMADOS})().some(e => e.classList && e.classList.contains('cabecalho-caso'))"))
    s.p.wait_for_timeout(500)
    s.ir("#/agenda/semana/" + s.js("PEP.util.hoje()"))
    s.p.wait_for_timeout(600)
    s.p.click('.agenda-topo a:has-text("Próximo")')
    s.p.wait_for_timeout(40)
    frente = s.js("() => document.getAnimations().filter(a => a.constructor.name === 'Animation').map(a => a.effect.getKeyframes()[0].transform)")
    s.p.wait_for_timeout(600)
    s.p.click('.agenda-topo a:has-text("Anterior")')
    s.p.wait_for_timeout(40)
    tras = s.js("() => document.getAnimations().filter(a => a.constructor.name === 'Animation').map(a => a.effect.getKeyframes()[0].transform)")
    conferir("Movimento", "semana seguinte na agenda: o conteúdo vem da direita; a anterior, da esquerda (o título e os botões ficam parados)",
             frente and all(t == "translateX(24px)" for t in frente) and tras and all(t == "translateX(-24px)" for t in tras), f"{frente[:2]} / {tras[:2]}")
    s.fechar()

    # ---------- Manifesto: atalhos no ícone, capturas da instalação e janela já aberta ----------
    s = Sessao(nav, base, "Jeito de app")
    s.abrir("#/entrar")
    m = s.js("() => fetch('manifest.webmanifest').then(r => r.json())")
    conferir("Jeito de app", "atalhos no ícone (Agenda e Minha conta) e abrir na janela que já está aberta",
             [x["url"] for x in m.get("shortcuts", [])] == ["./#/agenda", "./#/conta"] and "navigate-existing" in m.get("launch_handler", {}).get("client_mode", []))
    medidas = s.js("""(lista) => Promise.all(lista.map(c => new Promise(ok => {
        const i = new Image(); i.onload = () => ok(i.naturalWidth + 'x' + i.naturalHeight === c.sizes); i.onerror = () => ok(false); i.src = c.src; })))""", m.get("screenshots", []))
    conferir("Jeito de app", "as capturas da janela de instalação (celular e computador) abrem e têm o tamanho declarado",
             len(medidas) == 3 and all(medidas) and {c["form_factor"] for c in m["screenshots"]} == {"narrow", "wide"}, str(medidas))
    s.fechar()

    # ---------- Selo no ícone: só o número, e só para a equipe ----------
    SELO = """window.__selo = []; navigator.setAppBadge = n => { window.__selo.push(n); return Promise.resolve(); };
              navigator.clearAppBadge = () => { window.__selo.push(0); return Promise.resolve(); };"""
    s = Sessao(nav, base, "Jeito de app")
    s.p.add_init_script(SELO)   # finge um navegador com selo e anota cada número pedido
    s.entrar("helena.supervisora")
    esperado = s.js("""(() => { const ids = PEP.regras.casosVisiveis(PEP.estado.usuarioAtual()).map(c => c.id);
                       return PEP.db.evolucoes.filter(e => ids.includes(e.casoId) && e.status === 'enviada').length; })()""")
    conferir("Jeito de app", "supervisora: o ícone mostra quantas evoluções esperam validação (só o número)",
             esperado > 0 and s.js("window.__selo[window.__selo.length - 1]") == esperado, f"{s.js('window.__selo')} (esperado {esperado})")
    s.sair()
    conferir("Jeito de app", "ao sair, o selo do ícone é apagado", s.js("window.__selo[window.__selo.length - 1]") == 0, str(s.js("window.__selo")))
    s.js("() => { window.__selo = []; }")   # a entrada seguinte acontece na mesma página: zera a anotação
    s.entrar("paciente01")
    conferir("Jeito de app", "paciente nunca tem selo no ícone", all(n == 0 for n in s.js("window.__selo")), str(s.js("window.__selo")))
    s.fechar()


def sugestoes_do_grupo(nav, base):
    # Sugestões do grupo (Dilson, 11/11/2026): busca mais fácil, supervisor cadastra estudantes e monta
    # duplas com a lista de todos, técnica cadastra quem não está na fila, quarteto (até 4 por dupla)
    def burla(s, nome, dados=None, campos=None):
        r = s.js(BURLA_JS, [nome, dados or {}, campos or {}])
        s.p.wait_for_timeout(120)
        return r

    # ---------- 1. Técnica localiza o paciente direto do painel e da lista de casos ----------
    s = Sessao(nav, base, "Sugestões do grupo")
    s.entrar("ana.tecnica")
    conferir("Busca", "o painel da técnica tem o campo \"Localizar paciente\"", s.p.locator("#busca-rapida").count() == 1)
    nome = DADOS["pacientes"][0]["nome"].split()[0]
    s.p.fill("#busca-rapida", nome)
    s.p.press("#busca-rapida", "Enter")
    s.p.wait_for_timeout(150)
    conferir("Busca", "buscar pelo painel abre a busca com o resultado, e o nome não vai para o endereço da página",
             s.js("location.hash") == "#/busca" and "resultado" in s.p.locator("#app").inner_text() and nome not in s.js("location.href"))
    s.ir("#/casos")
    conferir("Busca", "a lista \"Todos os casos\" também tem o campo de busca", s.p.locator("#busca-rapida").count() == 1)
    s.axe("Técnica · Casos com busca")

    # ---------- 4. Técnica cadastra quem não está na fila ----------
    s.ir("#/fila")
    conferir("Cadastro fora da fila", "a fila tem o botão para cadastrar quem não está nela", s.p.locator('a[href="#/triagem/novo"]').count() == 1)
    s.clicar('a[href="#/triagem/novo"]')
    conferir("Cadastro fora da fila", "o cadastro direto abre a triagem vazia, com período, \"não tem CPF\" e o aviso de privacidade",
             s.h1() == "Cadastrar paciente" and s.p.input_value("#tr-nome") == "" and s.p.locator("#tr-periodo").count() == 1 and s.p.locator("#tr-aviso").count() == 1)
    s.axe("Técnica · Cadastrar paciente fora da fila")
    insc0, pac0, cas0 = s.js("PEP.db.inscricoes.length"), s.js("PEP.db.pacientes.length"), s.js("PEP.db.casos.length")
    cpf = cpf_novo()
    s.p.fill("#tr-nome", "Paciente Exemplo Presencial")
    s.p.fill("#tr-nasc", "1995-03-12")
    s.p.fill("#tr-cpf", cpf)
    s.p.fill("#tr-tel", "11912340000")
    s.continuar()
    conferir("Cadastro fora da fila", "sem explicar o aviso de privacidade, a etapa 1 não avança e nada é gravado (nem aparece na fila)",
             s.p.locator("#tr-aviso-erro").count() == 1 and s.etapa() == 1 and s.js("PEP.db.inscricoes.length") == insc0 and s.js("PEP.db.pacientes.length") == pac0)
    # Pelo console, o "Concluir" chamado direto também confere tudo (não depende das etapas)
    burla(s, "concluir-triagem", {"id": "novo"})
    conferir("Cadastro fora da fila", "o \"Concluir\" chamado direto, sem passar pelas etapas, também recusa e não grava nada",
             s.p.locator("#tr-aviso-erro").count() == 1 and s.js("PEP.db.inscricoes.length") == insc0 and s.js("PEP.db.pacientes.length") == pac0)
    na_fila = next(i for i in DADOS["inscricoes"] if i["status"] == "aguardando" and i["cpf"])
    s.p.fill("#tr-cpf", na_fila["cpf"])
    s.p.check("#tr-aviso")
    s.continuar()
    conferir("Cadastro fora da fila", "quem já está na fila não é cadastrado de novo: o aviso manda abrir a inscrição dela",
             "já está na fila" in s.p.locator("#tr-cpf-erro").inner_text() and s.etapa() == 1 and s.js("PEP.db.inscricoes.length") == insc0)
    s.p.fill("#tr-cpf", cpf)
    s.continuar()
    s.preencher("#tr-demanda", "<img src=x onerror=\"window.__xss=1\"> Procurou a clínica pessoalmente: crises de ansiedade no trabalho.")
    s.continuar()
    s.continuar()
    conferir("Cadastro fora da fila", "o resumo da etapa 4 mostra o texto digitado como texto (sem virar HTML)",
             s.etapa() == 4 and s.p.locator("#tr-resumo img").count() == 0 and "<img" in s.p.locator("#tr-resumo").inner_text() and not s.js("window.__xss"))
    s.clicar('#tr-resumo [data-acao="etapa-triagem"][data-para="2"]')   # "Alterar" no resumo volta à etapa
    conferir("Cadastro fora da fila", "\"Alterar\" no resumo volta à etapa, com o que foi preenchido", s.etapa() == 2 and s.p.input_value("#tr-demanda").endswith("no trabalho."))
    s.p.fill("#tr-demanda", "Procurou a clínica pessoalmente: crises de ansiedade no trabalho.")
    s.clicar('[data-acao="concluir-triagem"][data-id="novo"]')
    nova = s.js("PEP.db.inscricoes[PEP.db.inscricoes.length - 1]")
    conferir("Cadastro fora da fila", "concluir cria a inscrição (origem \"equipe\", já triada), o paciente e o caso",
             s.js("PEP.db.inscricoes.length") == insc0 + 1 and nova["origem"] == "equipe" and nova["status"] == "triada" and nova["casoId"]
             and s.js("PEP.db.pacientes.length") == pac0 + 1 and s.js("PEP.db.casos.length") == cas0 + 1, json.dumps({k: nova.get(k) for k in ("origem", "status", "casoId")}))
    conferir("Cadastro fora da fila", "o cadastro direto não entra na fila de espera e fica na auditoria",
             s.p.locator("#app").inner_text().count("Paciente Exemplo Presencial") == 0
             and s.js(f"PEP.db.auditoria.some(a => a.acao === 'Cadastrou pessoa que não estava na fila' && a.alvo === '{nova['id']}')"))
    s.sair()
    # O formulário público continua marcando a origem "formulario"
    s.ir("#/inscricao")
    s.p.fill("#f-nome", "Pessoa Exemplo Site")
    s.p.fill("#f-nasc", "1992-08-20")
    s.p.fill("#f-cpf", cpf_novo())
    s.p.fill("#f-tel", "11912349999")
    s.continuar()
    s.p.fill("#f-resumo", "Tristeza frequente")
    s.p.check("#f-ciente")
    s.clicar('#form-inscricao button[type="submit"]')
    conferir("Cadastro fora da fila", "a inscrição pelo site fica com origem \"formulario\"", s.js("PEP.db.inscricoes[PEP.db.inscricoes.length - 1].origem") == "formulario")
    # Visitante não usa o cadastro direto
    r = burla(s, "concluir-triagem", {"id": "novo"})
    conferir("Cadastro fora da fila", "visitante não cadastra pela triagem direta", s.js("PEP.db.inscricoes.length") == insc0 + 2, r)
    s.fechar()

    # ---------- 2 e 3. Supervisão cadastra estudantes e monta as duplas com a lista de todos ----------
    s = Sessao(nav, base, "Sugestões do grupo")
    s.entrar("helena.supervisora")
    s.ir("#/estudantes")
    conferir("Estudantes", "a supervisão abre a tela de estudantes (importar a turma), sem as contas da equipe",
             s.p.locator("#form-importar").count() == 1 and "Contas da equipe" not in s.p.locator("#app").inner_text())
    s.axe("Supervisora · Estudantes")
    s.preencher("#im-texto", "nome;matricula;email\nJoana Exemplo;20240101;joana.exemplo@aluno.example.org\nPedro Exemplo;20240102;pedro.exemplo@aluno.example.org")
    s.clicar('[data-acao="conferir-importacao"]')
    s.p.wait_for_timeout(300)
    s.clicar('[data-acao="importar-estudantes"]')
    s.p.wait_for_timeout(1500)
    novos = s.js("PEP.db.usuarios.filter(u => u.perfil === 'estagiario' && u.login && u.login.indexOf('exemplo') !== -1).map(u => u.id)")
    conferir("Estudantes", "a supervisão importa estudantes (as contas nascem com senha provisória)",
             len(novos) == 2 and s.js(f"PEP.util.porId(PEP.db.usuarios, '{novos[0]}').senhaProvisoria") is True, str(novos))
    s.ir("#/alocacao")
    linhas = s.p.locator(".todos-estudantes tbody tr")
    total = s.js("PEP.db.usuarios.filter(u => u.perfil === 'estagiario' && u.ativo).length")
    conferir("Duplas", "ao montar duplas, a supervisão vê todos os estudantes cadastrados, com a situação de cada um",
             linhas.count() == total and "Grupo B · Trio 1" in s.p.locator(".todos-estudantes").inner_text(), f"{linhas.count()} de {total}")
    conferir("Duplas", "quem está em outro grupo aparece só para consulta (sem botão de incluir)",
             s.p.locator('.todos-estudantes [data-acao="incluir-na-dupla"][data-id="u-est5"]').count() == 0)
    s.axe("Supervisora · Duplas com todos os estudantes")
    s.p.select_option("#inc-u-est8", "d-a1")
    s.clicar('[data-acao="incluir-na-dupla"][data-id="u-est8"]')
    al = s.js("PEP.regras.alocacaoDoEstagiario('u-est8')")
    conferir("Duplas", "incluir quem está sem grupo cria o vínculo no grupo da supervisora, já na dupla escolhida (trio)",
             al and al["grupoId"] == "g-a" and al["subgrupoId"] == "d-a1" and len(s.js("PEP.regras.estagiariosDoSubgrupo('d-a1')")) == 3)
    s.p.select_option(f"#inc-{novos[0]}", "d-a1")
    s.clicar(f'[data-acao="incluir-na-dupla"][data-id="{novos[0]}"]')
    conferir("Duplas", "com o quarto estagiário, a dupla vira quarteto", len(s.js("PEP.regras.estagiariosDoSubgrupo('d-a1')")) == 4)
    conferir("Duplas", "quarteto completo sai das opções para incluir", s.p.locator(f"#inc-{novos[1]} option[value='d-a1']").count() == 0)
    r = burla(s, "incluir-na-dupla", {"grupo": "g-a", "id": novos[1]}, {f"inc-{novos[1]}": "d-a1"})
    conferir("Duplas", "pelo console, o quinto estagiário não entra no quarteto", len(s.js("PEP.regras.estagiariosDoSubgrupo('d-a1')")) == 4 and "completa" in r, r)
    r = burla(s, "incluir-na-dupla", {"grupo": "g-b", "id": novos[1]}, {f"inc-{novos[1]}": "t-b1"})
    conferir("Duplas", "a supervisora não inclui ninguém em dupla de outro grupo", s.js(f"PEP.regras.alocacaoDoEstagiario('{novos[1]}')") is None, r)
    r = burla(s, "incluir-na-dupla", {"grupo": "g-a", "id": "u-est5"}, {"inc-u-est5": "d-a2"})
    conferir("Duplas", "quem já está numa dupla de outro grupo não é puxado", s.js("PEP.regras.alocacaoDoEstagiario('u-est5').grupoId") == "g-b", r)
    r = burla(s, "encerrar-estagio", {"id": "u-est8"})
    conferir("Duplas", "encerrar o estágio continua sendo só da direção", s.js("PEP.regras.alocacaoDoEstagiario('u-est8')") is not None, r)
    s.sair()

    # A direção continua cadastrando, colocando no grupo e cuidando das contas da equipe
    s.entrar("marta.direcao")
    s.ir("#/estudantes")
    conferir("Estudantes", "a direção continua com a importação e as contas da equipe",
             s.p.locator("#form-importar").count() == 1 and "Contas da equipe" in s.p.locator("#app").inner_text())
    s.ir("#/alocacao")
    conferir("Duplas", "a direção continua colocando estagiários sem grupo num grupo", s.p.locator(f'[data-acao="alocar-estagiario"][data-id="{novos[1]}"]').count() == 1)
    s.sair()
    # Estagiário não cadastra estudante
    s.entrar("bia.estagiaria")
    u0 = s.js("PEP.db.usuarios.length")
    s.js("() => { PEP.telas._importacao = { linhas: [{ n: 1, nome: 'Burla Exemplo', matricula: '20990001', email: 'burla@exemplo.edu.br', login: 'burla.exemplo' }] }; }")
    burla(s, "importar-estudantes")
    s.p.wait_for_timeout(500)
    conferir("Estudantes", "estagiária não cria conta de estudante (nem pelo console)", s.js("PEP.db.usuarios.length") == u0)
    s.fechar()


def aplicativo_e_movimento(nav, base):
    # Animações criadas pelo js/movimento.js (as transições de CSS, como o botão que afunda, ficam de fora)
    ANIMACOES = "() => document.getAnimations().filter(a => a.constructor.name === 'Animation').length"

    # ---------- Instalar como aplicativo: manifesto e ícones ----------
    s = Sessao(nav, base, "Aplicativo")
    s.abrir("#/entrar")
    m = s.js("() => fetch(document.querySelector('link[rel=manifest]').href).then(r => r.json())")
    icones = {(i["sizes"], i.get("purpose", "any")): i["src"] for i in m.get("icons", [])}
    conferir("Aplicativo", "manifesto com nome, abertura em tela cheia (standalone) e início/escopo na pasta do site",
             m.get("short_name") == "Vinculum" and m.get("display") == "standalone" and m.get("start_url") == "./" and m.get("scope") == "./" and m.get("lang") == "pt-BR")
    conferir("Aplicativo", "manifesto traz ícones de 192 e 512 px e um ícone \"maskable\" (Android recorta sem cortar a marca)",
             ("192x192", "any") in icones and ("512x512", "any") in icones and ("512x512", "maskable") in icones, str(sorted(icones)))
    tamanhos = s.js("""(lista) => Promise.all(lista.map(src => new Promise(ok => {
        const i = new Image(); i.onload = () => ok(src + '=' + i.naturalWidth + 'x' + i.naturalHeight); i.onerror = () => ok(src + '=erro'); i.src = src; })))""",
                    list(icones.values()) + [s.js("document.querySelector('link[rel=apple-touch-icon]').getAttribute('href')")])
    conferir("Aplicativo", "todos os ícones abrem e têm o tamanho declarado (inclusive o do iPhone, 180 px)",
             all(t.split("=")[1] == n for t, n in zip(tamanhos, ["192x192", "512x512", "512x512", "180x180"])), "; ".join(tamanhos))
    conferir("Aplicativo", "em http (testes, servidor local) o site não registra service worker: roda sempre da pasta",
             s.js("() => navigator.serviceWorker.getRegistrations().then(r => r.length)") == 0)

    # ---------- Aviso de conexão ----------
    s.ctx.set_offline(True)
    s.p.wait_for_timeout(150)
    conferir("Aplicativo", "sem internet, a faixa avisa que o protótipo continua funcionando neste aparelho",
             s.p.is_visible("#aviso-conexao") and "Sem internet" in s.p.inner_text("#aviso-conexao") and s.p.get_attribute("#aviso-conexao", "role") == "status")
    s.ctx.set_offline(False)
    s.p.wait_for_timeout(150)
    conferir("Aplicativo", "a conexão voltou: a faixa some e um aviso rápido confirma", not s.p.is_visible("#aviso-conexao") and s.toast() == "Conexão de volta.")

    # ---------- Instalar: o botão só aparece quando o navegador oferece ----------
    s.p.click("#botao-conta")
    conferir("Aplicativo", "sem oferta do navegador, o menu não mostra \"Instalar o Vinculum\"", s.p.locator('[data-acao="instalar-app"]').count() == 0)
    s.p.click("#botao-conta")
    s.js("""() => { const ev = new Event('beforeinstallprompt', { cancelable: true });
        ev.prompt = () => { window.__pediuInstalar = true; }; ev.userChoice = Promise.resolve({ outcome: 'dismissed' });
        window.dispatchEvent(ev); }""")
    s.clicar('[data-acao="instalar-app"]')
    s.p.wait_for_timeout(150)
    conferir("Aplicativo", "com a oferta do navegador, \"Instalar o Vinculum\" aparece no menu da conta e abre o pedido de instalação; depois o botão sai",
             s.js("window.__pediuInstalar === true") and s.p.locator('[data-acao="instalar-app"]').count() == 0)
    s.fechar()

    # ---------- Abrir sem internet (service worker) ----------
    # Em http o site não registra o sw.js; o teste registra na mão (localhost conta como endereço seguro)
    s = Sessao(nav, base, "Sem internet")
    s.abrir("#/entrar")
    s.js("() => navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)")
    s.p.reload()
    s.p.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=10000)
    s.p.wait_for_timeout(300)
    chaves = s.js("() => caches.open('vinculum-2').then(c => c.keys()).then(ks => ks.map(k => k.url))")
    conferir("Sem internet", "a cópia guardada tem a página, o CSS, os scripts e o JSON de demonstração",
             any(u.endswith("/css/estilo.css") for u in chaves) and any(u.endswith("/js/inicio.js") for u in chaves) and any(u.endswith("/dados/dados-iniciais.json") for u in chaves), f"{len(chaves)} arquivos")
    conferir("Sem internet", "a cópia guardada só tem arquivos do próprio site (nada de outro endereço)", chaves and all(u.startswith(base) for u in chaves))
    s.ctx.set_offline(True)
    s.p.reload()
    s.p.wait_for_selector("#app h1", timeout=10000)
    conferir("Sem internet", "sem internet, o site abre pela cópia guardada (tela de entrada)", s.h1() != "" and s.js("location.hash") == "#/entrar")
    s.entrar("bia.estagiaria")
    conferir("Sem internet", "sem internet, dá para entrar e usar o protótipo (adaptador local)", s.js("location.hash") == "#/painel" and s.p.is_visible("#aviso-conexao"))
    # A demonstração (/demo/) também abre sem internet, com a página dela (e não a do sistema)
    s.p.goto(base + "demo/#/entrar")
    s.p.wait_for_selector("#app h1", timeout=10000)
    conferir("Sem internet", "sem internet, o endereço /demo/ abre a página da demonstração guardada", s.js("PEP.ambiente.demo") is True and "Demonstração" in s.p.title(), s.p.title())
    s.ctx.set_offline(False)
    s.js("() => navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister())))")
    s.fechar()

    # ---------- Animações ----------
    s = Sessao(nav, base, "Movimento", reduced_motion="no-preference")
    s.entrar("bia.estagiaria")
    s.p.wait_for_timeout(600)
    s.js("() => { location.hash = '#/agenda'; }")
    s.p.wait_for_timeout(40)
    conferir("Movimento", "trocar de tela anima a entrada dos blocos", s.js(ANIMACOES) > 0)
    s.p.wait_for_timeout(700)
    s.p.click("#botao-conta")
    s.p.wait_for_timeout(20)
    conferir("Movimento", "o menu da conta desce do botão ao abrir", "menu-conta" in s.js("() => document.getAnimations().map(a => a.effect.target.id)"))
    s.p.wait_for_timeout(300)
    s.p.click('#menu-conta [data-acao="modo-discreto"]')
    s.p.wait_for_timeout(40)
    conferir("Movimento", "redesenhar a tela depois de uma ação (sem trocar de tela) não anima nada", s.js(ANIMACOES) == 0)
    s.p.click('#menu-conta [data-acao="modo-discreto"]')
    s.p.keyboard.press("Escape")
    s.ir("#/caso/c01")
    s.p.wait_for_timeout(600)
    s.p.click('summary:has-text("Atualizar anamnese")')
    s.p.wait_for_timeout(40)
    conferir("Movimento", "abrir um \"Ver mais\" (details) faz o conteúdo aparecer deslizando", s.js(ANIMACOES) > 0)
    s.p.wait_for_timeout(300)
    altura = s.js("document.getElementById('an-objetivos').offsetHeight")
    s.p.fill("#an-objetivos", "\n".join(f"Linha {n} do objetivo, escrita no teste para passar do tamanho da caixa." for n in range(14)))
    conferir("Aplicativo", "a caixa de texto cresce com o texto (sem rolagem dentro dela)",
             s.js("document.getElementById('an-objetivos').offsetHeight") > altura and s.js("(e => e.scrollHeight <= e.clientHeight + 1)(document.getElementById('an-objetivos'))"))
    s.p.fill("#an-objetivos", "")
    # (a anamnese já vem com texto, então a caixa abriu um pouco maior: apagando, volta ao tamanho desenhado no código)
    conferir("Aplicativo", "apagando o texto, a caixa volta ao tamanho desenhado (nunca fica menor que ele)",
             s.js("(e => e.offsetHeight === Number(e.getAttribute('data-altura-minima')))(document.getElementById('an-objetivos'))")
             and s.js("document.getElementById('an-objetivos').offsetHeight") <= altura)
    # Alto contraste: a cor da barra do celular acompanha
    s.clicar('[data-acao="alto-contraste"]')
    conferir("Aplicativo", "no alto contraste, a barra do celular fica preta (theme-color)", s.js("document.querySelector('meta[name=theme-color]').content") == "#000000")
    s.clicar('[data-acao="alto-contraste"]')
    conferir("Aplicativo", "sem o alto contraste, a barra do celular volta ao verde da FCMSCSP", s.js("document.querySelector('meta[name=theme-color]').content") == "#007931")
    # Reduzir movimento pelo menu da conta: desliga tudo e fica guardado
    s.clicar('[data-acao="reduzir-movimento"]')
    conferir("Movimento", "\"Reduzir movimento\" no menu da conta desliga as animações e informa o estado (aria-pressed)",
             s.js("document.documentElement.classList.contains('sem-movimento')") and s.p.get_attribute('[data-acao="reduzir-movimento"]', "aria-pressed") == "true")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    s.js("() => { location.hash = '#/agenda'; }")
    s.p.wait_for_timeout(40)
    conferir("Movimento", "a preferência fica guardada: depois de recarregar, trocar de tela não anima", s.js(ANIMACOES) == 0 and s.js("document.documentElement.classList.contains('sem-movimento')"))
    s.clicar('[data-acao="reduzir-movimento"]')
    conferir("Movimento", "desligar \"Reduzir movimento\" traz as animações de volta",
             not s.js("document.documentElement.classList.contains('sem-movimento')") and s.p.get_attribute('[data-acao="reduzir-movimento"]', "aria-pressed") == "false")
    s.fechar()

    # Gráfico: as colunas crescem a partir do eixo ao chegar na tela
    s = Sessao(nav, base, "Movimento", reduced_motion="no-preference")
    s.entrar("helena.supervisora")
    s.ir("#/agenda")
    s.p.wait_for_timeout(600)
    s.js("() => { location.hash = '#/indicadores'; }")
    s.p.wait_for_timeout(40)
    conferir("Movimento", "ao chegar nos indicadores, as colunas do gráfico crescem a partir do eixo",
             s.js("() => document.getAnimations().some(a => a.effect.target.classList && a.effect.target.classList.contains('grafico-pilha'))"))
    s.fechar()

    # "Reduzir movimento" ligado no aparelho: nada anima, e o menu mostra o estado certo
    s = Sessao(nav, base, "Movimento", reduced_motion="reduce")
    s.entrar("bia.estagiaria")
    conferir("Movimento", "com \"reduzir movimento\" ligado no aparelho, entrar (login) não anima", s.js(ANIMACOES) == 0)
    s.js("() => { location.hash = '#/agenda'; }")
    s.p.wait_for_timeout(40)
    conferir("Movimento", "com \"reduzir movimento\" ligado no aparelho, trocar de tela não anima", s.js(ANIMACOES) == 0)
    s.p.click("#botao-conta")
    conferir("Movimento", "com \"reduzir movimento\" ligado no aparelho, o menu mostra \"Reduzir movimento: ligado\"",
             s.p.get_attribute('[data-acao="reduzir-movimento"]', "aria-pressed") == "true")
    s.p.click('[data-acao="reduzir-movimento"]')
    s.p.wait_for_timeout(150)
    conferir("Movimento", "tentar religar avisa que é a configuração do aparelho (e as animações continuam desligadas)",
             "configuração do aparelho" in s.toast() and s.p.get_attribute('[data-acao="reduzir-movimento"]', "aria-pressed") == "true")
    s.axe("Menu da conta com reduzir movimento")
    s.fechar()



def ajustes_do_celular(nav, base):
    """Ajustes pedidos pelo grupo em 02/12, com as capturas do celular: sem avisos de protótipo, "Sobre" curto,
    tabelas sem rótulo sobreposto, Grupos sem botões grandes colados nos nomes, filtro da agenda numa linha,
    importação simples (colar da planilha), abertura com as duas marcas no login e sem zoom de pinça."""
    CEL = {"width": 390, "height": 844}

    # ---------- Sem avisos de protótipo; "Sobre" curto ----------
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="reduce")
    s.abrir("#/entrar")
    s.p.wait_for_selector("#app h1")
    texto = s.p.locator("body").inner_text()
    conferir("Ajustes do celular", "sem a faixa \"Protótipo acadêmico\" no topo nem no rodapé",
             s.p.locator(".faixa-aviso").count() == 0 and "Protótipo" not in texto and "protótipo" not in texto)
    conferir("Ajustes do celular", "a descrição do site (meta) e o manifesto do aplicativo não falam em protótipo",
             "Protótipo" not in s.js("document.querySelector('meta[name=description]').content")
             and "Protótipo" not in s.js("() => fetch('manifest.webmanifest').then(r => r.text())"))
    s.ir("#/sobre")
    sobre = s.p.locator("#app").inner_text()
    conferir("Ajustes do celular", "\"Sobre\" curto: o que é, em poucas palavras e quem fez, sem as versões antigas nem a tabela técnica",
             all(n in sobre for n in ("Daniel Dantas", "Dilson Rodrigues", "Isaac de Jesus Lima", "Em poucas palavras"))
             and not any(n in sobre for n in ("Versões anteriores", "Adônis", "Gustavo", "Ryan", "Felipe", "Giovane", "Hoje (protótipo)", "simulado")))
    conferir("Ajustes do celular", "\"Sobre\" cabe em até 2,5 telas do celular", s.js("document.documentElement.scrollHeight") <= 844 * 2.5,
             str(s.js("document.documentElement.scrollHeight")))
    s.axe("Sobre (curto)")
    s.fechar()

    # ---------- Tabelas no celular: o rótulo nunca invade a linha de baixo ----------
    # Para cada dado com rótulo (data-rotulo), mede o rótulo numa cópia com o mesmo estilo e confere se a célula
    # é pelo menos tão alta quanto ele (antes, "Falta sem justificativa" em duas linhas cobria o "Total").
    MEDIR = """() => {
      const cels = [...document.querySelectorAll('table.empilhavel td[data-rotulo]')].filter(td => td.offsetParent && td.getAttribute('data-rotulo'));
      const ruins = cels.filter(td => {
        const est = getComputedStyle(td, '::before'), m = document.createElement('div');
        m.textContent = td.getAttribute('data-rotulo');
        Object.assign(m.style, { position: 'absolute', visibility: 'hidden', width: est.width, fontSize: est.fontSize, fontWeight: est.fontWeight,
          lineHeight: est.lineHeight, fontFamily: est.fontFamily, overflowWrap: 'anywhere', paddingTop: est.paddingTop, boxSizing: 'border-box' });
        document.body.appendChild(m);
        const alto = m.getBoundingClientRect().height; m.remove();
        return td.getBoundingClientRect().height + 0.5 < alto;
      });
      return [cels.length, ruins.length, ruins.slice(0, 3).map(td => td.getAttribute('data-rotulo'))];
    }"""
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="reduce")
    s.entrar("ana.tecnica")
    total, ruins, exemplos = 0, 0, []
    for rota in ("#/fila", "#/auditoria", "#/pedidos"):
        s.ir(rota)
        s.p.evaluate("document.querySelectorAll('#app details').forEach(d => d.open = true)")
        n, r, ex = s.js(MEDIR)
        total, ruins, exemplos = total + n, ruins + r, exemplos + ex
    conferir("Ajustes do celular", "tabelas que viram lista: nenhum rótulo de coluna invade a linha de baixo (mesmo em duas linhas)",
             total > 0 and ruins == 0, f"{total} dados, {ruins} sobrepostos: {exemplos}")
    s.fechar()
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="reduce")
    s.entrar("helena.supervisora")
    s.p.evaluate("document.querySelectorAll('.grafico-tabela').forEach(d => d.open = true)")
    conferir("Ajustes do celular", "\"Ver os números\" do gráfico: tabela compacta, uma linha por mês (não vira quatro linhas por mês)",
             s.p.locator("table.tabela-numeros").count() > 0 and s.p.locator("table.tabela-numeros.empilhavel").count() == 0
             and s.js("[...document.querySelectorAll('table.tabela-numeros')].every(t => t.scrollWidth <= t.parentElement.clientWidth + 1)")
             and s.js("(() => { const r = document.querySelector('table.tabela-numeros tbody tr'); return r.getBoundingClientRect().height < 60; })()"))
    conferir("Ajustes do celular", "na tabela de números, o mês aparece curto na tela e por extenso para o leitor de tela",
             s.js("document.querySelector('table.tabela-numeros tbody th .sr-only').textContent").find(" de 20") > 0)
    # Agenda: "Sala [lista] Mostrar" numa linha só
    s.ir("#/agenda")
    topos = s.js("['#ag-filtro-sala', '.filtro-sala button'].map(x => document.querySelector(x).getBoundingClientRect()).map(r => Math.round(r.top + r.height / 2))")
    conferir("Ajustes do celular", "agenda: \"Sala\", a lista e \"Mostrar\" ficam na mesma linha no celular", abs(topos[0] - topos[1]) <= 4, str(topos))
    s.fechar()

    # ---------- Grupos: cada pessoa numa linha, "Encerrar estágio" discreto ----------
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="reduce")
    s.entrar("marta.direcao")
    s.ir("#/alocacao")
    botoes = s.p.locator('[data-acao="encerrar-estagio"]')
    conferir("Ajustes do celular", "grupos: \"Encerrar estágio\" é um texto discreto ao lado de cada nome (não um botão grande no meio da frase)",
             botoes.count() > 0 and all(b.evaluate("e => e.classList.contains('botao-texto') && !!e.closest('.membros li')") for b in botoes.all()))
    conferir("Ajustes do celular", "grupos: cada pessoa ocupa uma linha só, com a inicial, o nome e a ação alinhados",
             s.js("[...document.querySelectorAll('.membros li')].every(li => li.getBoundingClientRect().height < 56)")
             and s.js("[...document.querySelectorAll('.membros li')].every(li => { const n = li.querySelector('.membro-nome').getBoundingClientRect(), b = li.querySelector('button'); return !b || Math.abs((n.top + n.height / 2) - (b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2)) < 6; })"))
    conferir("Ajustes do celular", "grupos: o leitor de tela ouve de quem é o estágio a encerrar (\"Encerrar estágio de Bia\")",
             "Encerrar estágio de Bia" in botoes.first.evaluate("e => e.textContent"))
    conferir("Ajustes do celular", "grupos: nome, grupo e \"Alocar\" na mesma linha, sem quebrar o nome no meio",
             s.js("[...document.querySelectorAll('.linha-alocar')].every(l => { const [a, b, c] = [...l.children].map(x => x.getBoundingClientRect()); return Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < 6 && Math.abs(b.top - c.top) < 8 && l.querySelector('label').getBoundingClientRect().height < 48; })"))
    s.axe("Grupos (celular)")

    # ---------- Importar a turma: colar da planilha, em qualquer ordem ----------
    s.ir("#/estudantes")
    s.preencher("#im-texto", "E-mail\tNome\tMatrícula\nlara.exemplo@aluno.example.org\tLara Exemplo\t20249001\nmaria.exemplo@aluno.example.org\tMaria Exemplo\t20249002")
    s.clicar('[data-acao="conferir-importacao"]')
    s.p.wait_for_timeout(300)
    res = s.p.locator("#im-resultado").inner_text()
    conferir("Ajustes do celular", "importar: lista colada da planilha (tabulação, colunas em outra ordem e cabeçalho) é entendida",
             "2 prontas para criar" in res and "com problema" not in res and s.p.locator('[data-acao="importar-estudantes"]').inner_text() == "Criar 2 contas", res[:120])
    s.p.locator('#im-resultado details summary').click()
    conferir("Ajustes do celular", "importar: \"Ver quem será criado\" mostra nome, matrícula e e-mail de cada um",
             "Lara Exemplo" in s.p.locator("#im-resultado").inner_text() and "20249002" in s.p.locator("#im-resultado").inner_text())
    s.preencher("#im-texto", "Só Um Nome")
    s.clicar('[data-acao="conferir-importacao"]')
    s.p.wait_for_timeout(300)
    conferir("Ajustes do celular", "importar: linha sem as três colunas diz o que falta e não oferece criar",
             "faltam colunas" in s.p.locator("#im-resultado").inner_text() and s.p.locator('[data-acao="importar-estudantes"]').count() == 0)
    s.preencher("#im-texto", "")
    s.p.locator("#im-arquivo").set_input_files(files=[{"name": "turma.csv", "mimeType": "text/csv",
        "buffer": "nome;matricula;email\nOtto Exemplo;20249003;otto.exemplo@aluno.example.org\n".encode()}])
    s.p.wait_for_timeout(400)
    conferir("Ajustes do celular", "importar: escolher o arquivo já confere a lista (sem outro botão)",
             "1 pronta para criar" in s.p.locator("#im-resultado").inner_text())
    s.axe("Importar a turma (celular)")
    s.fechar()

    # ---------- Abertura do login: marcas do Vinculum e da Faculdade ----------
    def logar(sessao, login):
        sessao.abrir("#/entrar")
        sessao.p.fill("#lg-usuario", login)
        sessao.p.fill("#lg-senha", SENHA)
        sessao.p.click("#lg-entrar")
        sessao.p.wait_for_function("() => location.hash !== '#/entrar'", timeout=15000)
        sessao.p.wait_for_timeout(120)
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="no-preference")
    logar(s, "helena.supervisora")
    capa = s.p.locator("#abertura")
    conferir("Ajustes do celular", "ao entrar (login), a abertura mostra os anéis e o nome do Vinculum e a logo da Santa Casa",
             capa.count() == 1 and capa.locator(".aneis").count() == 1 and "Vinculum" in capa.inner_text()
             and capa.locator('img[src*="logo-fcmsantacasa-branco"]').count() == 1)
    conferir("Ajustes do celular", "a abertura é enfeite: escondida do leitor de tela e sem foco",
             capa.get_attribute("aria-hidden") == "true" and s.js("!document.getElementById('abertura').contains(document.activeElement)"))
    s.p.wait_for_function("() => !document.getElementById('abertura')", timeout=4000)
    conferir("Ajustes do celular", "em até 2 s a abertura some sozinha e o Início já está na tela", s.js("location.hash") == "#/painel" and "Olá" in s.h1())
    s.sair()
    logar(s, "helena.supervisora")
    s.p.locator("#abertura").click()
    s.p.wait_for_function("() => !document.getElementById('abertura')", timeout=1000)
    conferir("Ajustes do celular", "um toque na abertura pula direto para o Início", s.js("location.hash") == "#/painel")
    s.p.reload()
    s.p.wait_for_selector("#app h1")
    s.p.wait_for_timeout(150)
    conferir("Ajustes do celular", "reabrir o site com a sessão aberta não repete a abertura", s.p.locator("#abertura").count() == 0)
    s.fechar()
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="reduce")
    logar(s, "bia.estagiaria")
    conferir("Ajustes do celular", "com \"reduzir movimento\", não há abertura: entra direto no Início", s.p.locator("#abertura").count() == 0)
    s.fechar()
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, reduced_motion="no-preference")
    s.abrir("#/entrar")
    s.p.wait_for_selector("#app h1")
    vistas = []
    for rota in ("#/inscricao", "#/sobre"):
        s.js(f"() => {{ location.hash = '{rota}'; }}")
        s.p.wait_for_timeout(120)
        vistas.append(s.p.locator("#abertura").count())
    conferir("Ajustes do celular", "visitante (sem login) indo para a fila de espera ou o \"Sobre\" não vê a abertura", vistas == [0, 0], str(vistas))
    s.fechar()

    # ---------- Sem zoom de pinça na tela de toque; texto até 200% pelo "A+" ----------
    s = Sessao(nav, base, "Ajustes do celular", viewport=CEL, has_touch=True, is_mobile=True, reduced_motion="reduce")
    s.entrar("bia.estagiaria")
    conferir("Ajustes do celular", "tela de toque: a pinça não dá zoom (touch-action pan-x pan-y e o gesto do iPhone cancelado)",
             s.js("document.documentElement.classList.contains('sem-pinca')") and s.js("getComputedStyle(document.documentElement).touchAction") == "pan-x pan-y"
             and s.js("(() => { const e = new Event('gesturestart', { cancelable: true }); document.dispatchEvent(e); return e.defaultPrevented; })()"))
    conferir("Ajustes do celular", "o viewport não usa user-scalable=no nem maximum-scale (o axe-core e o zoom do computador continuam)",
             all(x not in s.js("document.querySelector('meta[name=viewport]').content") for x in ("user-scalable", "maximum-scale")))
    s.js("for (var i = 0; i < 6; i++) PEP.acessibilidade.mudarFonte(1)")
    largos = []
    for rota in ("#/painel", "#/agenda", "#/caso/c01/sessoes", "#/conta"):
        s.ir(rota)
        if s.js("document.documentElement.scrollWidth") > 391:
            largos.append(rota)
    conferir("Ajustes do celular", "\"A+\" vai até 200% (no lugar do zoom de pinça) e a tela continua sem rolagem lateral",
             s.js("document.documentElement.style.fontSize") == "200%" and not largos, str(largos))
    s.fechar()
    s = Sessao(nav, base, "Ajustes do celular", reduced_motion="reduce")
    s.abrir("#/entrar")
    s.p.wait_for_selector("#app h1")
    conferir("Ajustes do celular", "no computador (mouse), nada muda: o zoom do navegador continua", not s.js("document.documentElement.classList.contains('sem-pinca')"))
    s.fechar()

def app_limpo(nav, base):
    """Pedido de 03/12: "tire o rodapé, tudo que é inútil num app; hora e data bem minimalistas, notificações com um ícone".
    Sem rodapé; no topo, data e hora curtas, o sino com o número de avisos (as pendências do Início) e só o avatar."""
    CEL = {"width": 390, "height": 844}
    s = Sessao(nav, base, "App limpo", viewport=CEL, reduced_motion="reduce")
    s.abrir("#/entrar")
    s.p.wait_for_selector("#app h1")
    hora, dia = s.p.locator("#relogio .hora").inner_text(), s.p.locator("#relogio .dia").inner_text()
    conferir("App limpo", "data e hora curtas no topo (\"14:32\" e \"qua, 3 dez\"), iguais às do aparelho",
             re.fullmatch(r"\d\d:\d\d", hora) is not None and re.fullmatch(r"(dom|seg|ter|qua|qui|sex|sáb), \d{1,2} (jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)", dia) is not None
             and s.js("(() => { const t = PEP.ui.textoRelogio(); return t.hora + '|' + t.dia; })()") == hora + "|" + dia, f"{hora} · {dia}")
    conferir("App limpo", "o relógio se atualiza sozinho (a hora muda sem redesenhar a tela)",
             s.js("""(() => { const r = document.getElementById('relogio'); r.setAttribute('datetime', 'x'); r.querySelector('.hora').textContent = '--';
                     document.dispatchEvent(new Event('visibilitychange')); return r.querySelector('.hora').textContent === PEP.ui.textoRelogio().hora; })()"""))
    conferir("App limpo", "visitante: sem sino; acessibilidade só com o ícone (o nome fica para o leitor de tela)",
             s.p.locator("#botao-avisos").count() == 0 and s.p.locator("#botao-conta").inner_text().strip() == "Acessibilidade"
             and s.js("getComputedStyle(document.querySelector('#botao-conta .sr-only')).position") == "absolute")
    s.fechar()

    for conta in ("ana.tecnica", "bia.estagiaria", "helena.supervisora"):
        s = Sessao(nav, base, "App limpo", viewport=CEL, reduced_motion="reduce")
        s.entrar(conta)
        n = s.js("PEP.telas.avisos(PEP.estado.usuarioAtual()).length")
        selo = s.p.locator("#botao-avisos .selo-sino")
        esperado = ("9+" if n > 9 else str(n)) if n else ""
        conferir("App limpo", f"{conta}: o sino mostra o número de avisos ({n}) e o leitor de tela ouve \"Avisos: …\"",
                 n > 0 and selo.inner_text().strip() == esperado and f"Avisos: {n} aviso" in s.p.locator("#botao-avisos .sr-only").inner_text(), selo.inner_text())
        if conta == "bia.estagiaria":
            # As pendências do Início são as do sino
            conferir("App limpo", "estagiária: o sino lista as mesmas pendências do Início", n == s.p.locator("#titulo-pendencias").locator("xpath=../..").locator(".lista-itens li").count())
            nome = s.js("PEP.estado.usuarioAtual().nome")
            conferir("App limpo", "conta só com o avatar (a inicial): o nome aparece dentro do menu",
                     s.p.locator("#botao-conta .nome-conta").count() == 0 and s.p.locator("#botao-conta .avatar").inner_text().strip() == nome[0].upper())
            s.p.click("#botao-avisos")
            conferir("App limpo", "o sino abre o painel de avisos (aria-expanded) com os itens", s.p.locator("#painel-avisos").is_visible()
                     and s.p.get_attribute("#botao-avisos", "aria-expanded") == "true" and s.p.locator("#painel-avisos .lista-avisos li").count() == min(n, 8))
            tipos = s.js("[...document.querySelectorAll('#painel-avisos .lista-avisos li')].map(l => l.className)")
            ordem = {"perigo": 0, "alerta": 1, "info": 2}
            conferir("App limpo", "no painel, o urgente vem primeiro", tipos == sorted(tipos, key=lambda t: ordem[t]), ", ".join(tipos))
            s.p.click("#botao-conta")
            conferir("App limpo", "abrir a conta fecha os avisos (um painel de cada vez)", s.p.locator("#menu-conta").is_visible() and not s.p.locator("#painel-avisos").is_visible()
                     and s.p.get_attribute("#botao-avisos", "aria-expanded") == "false")
            s.p.click("#botao-avisos")
            s.p.keyboard.press("Escape")
            conferir("App limpo", "Esc fecha os avisos e o foco volta ao sino", not s.p.locator("#painel-avisos").is_visible() and s.js("document.activeElement.id") == "botao-avisos")
            s.p.click("#botao-avisos")
            s.p.locator("#painel-avisos .lista-avisos a").first.click()
            s.p.wait_for_timeout(200)
            conferir("App limpo", "tocar num aviso leva ao caso e fecha o painel", s.js("location.hash").startswith("#/caso/") and not s.p.locator("#painel-avisos").is_visible())
            s.ir("#/painel")
            s.p.click("#botao-avisos")
            s.axe("Painel de avisos aberto")
            s.p.keyboard.press("Escape")
        s.fechar()

    # Paciente: sessão dos próximos 7 dias sem confirmação vira aviso; confirmando, o aviso some
    s = Sessao(nav, base, "App limpo", viewport=CEL, reduced_motion="reduce")
    s.entrar("paciente01")
    antes = s.js("PEP.telas.avisos(PEP.estado.usuarioAtual()).length")
    botao = s.p.locator('[data-acao="confirmar-sessao"]').first
    if antes and botao.count():
        botao.click()
        s.p.wait_for_timeout(200)
    depois = s.js("PEP.telas.avisos(PEP.estado.usuarioAtual()).length")
    conferir("App limpo", "paciente: sessão da semana sem confirmação aparece no sino e sai ao confirmar",
             antes >= 1 and depois == antes - 1 and s.p.locator("#botao-avisos .sr-only").inner_text().startswith("Avisos:"), f"{antes} → {depois}")
    s.fechar()

    # Direção: sino sem número, painel diz que está tudo em dia
    s = Sessao(nav, base, "App limpo", viewport=CEL, reduced_motion="reduce")
    s.entrar("marta.direcao")
    s.p.click("#botao-avisos")
    conferir("App limpo", "sem avisos: sino sem número e \"Nada pendente\" no painel",
             s.p.locator("#botao-avisos .selo-sino").count() == 0 and "Nada pendente" in s.p.locator("#painel-avisos").inner_text())
    s.fechar()

    # Texto em 200% no celular: topo inteiro, sem rolagem lateral (o dia sai, fica a hora)
    s = Sessao(nav, base, "App limpo", viewport={"width": 360, "height": 740}, reduced_motion="reduce")
    s.entrar("ana.tecnica")
    s.js("for (var i = 0; i < 6; i++) PEP.acessibilidade.mudarFonte(1)")
    s.ir("#/painel")
    conferir("App limpo", "com o texto em 200% num celular de 360 px, o topo cabe (sem rolagem lateral) e fica só a hora",
             s.js("document.documentElement.scrollWidth") <= 360 and not s.p.locator("#relogio .dia").is_visible() and s.p.locator("#relogio .hora").is_visible()
             and s.p.locator("#botao-avisos").is_visible() and s.p.locator("#botao-conta").is_visible())
    s.fechar()


def apresentacao(nav, base):
    """Pedido de 03/12: "coloque a apresentação no GitHub também". A apresentação final fica em /apresentacao/,
    com os vídeos, as imagens e as notas do orador no próprio repositório (nada de servidor de terceiros)."""
    s = Sessao(nav, base, "Apresentação", viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
    s.p.goto(base + "apresentacao/")
    s.p.wait_for_selector("#palco section.atual")
    conferir("Apresentação", "abre na capa: 19 slides à vista e o comparativo de reserva escondido",
             s.p.locator("#posicao").inner_text() == "1 de 19" and s.js("document.querySelectorAll('#palco > section').length") == 20
             and s.js("document.getElementById('comparativo').hidden") and s.js("document.querySelector('section.atual').id") == "capa",
             s.p.locator("#posicao").inner_text())
    arquivos = sorted(set(s.js("""[...document.querySelectorAll('#palco img')].flatMap(i => [i.getAttribute('src'), i.dataset.video].filter(Boolean))""")))
    faltando = [a for a in arquivos if s.ctx.request.get(base + "apresentacao/" + a).status != 200]
    sobrando = sorted({"midia/" + f.name for f in (RAIZ / "apresentacao/midia").iterdir()} - set(arquivos))
    conferir("Apresentação", f"todas as imagens e vídeos estão no repositório ({len(arquivos)} arquivos em apresentacao/midia, nenhum sobrando)",
             len(arquivos) == 28 and not faltando and not sobrando, ", ".join(faltando + sobrando))
    conferir("Apresentação", "sem fonte nem script de outro endereço (a Public Sans vem de fontes/)",
             s.js("[...document.querySelectorAll('script[src], link[href]')].every(e => !/^https?:/.test(e.getAttribute('src') || e.getAttribute('href')))")
             and s.js("document.fonts.check('800 72px \"Public Sans\"')"))
    s.p.keyboard.press("ArrowRight")
    conferir("Apresentação", "a seta avança e o endereço guarda o slide (#2)", s.p.locator("#posicao").inner_text() == "2 de 19" and s.p.url.endswith("#2"))
    s.p.keyboard.press("End")
    conferir("Apresentação", "End vai ao fechamento; o número no rodapé não conta a reserva",
             s.js("document.querySelector('section.atual').id") == "fim" and s.js("document.querySelector('#bancos .rodape .num').textContent") == "18")
    s.ir("#5")
    conferir("Apresentação", "slide com vídeo: o celular mostra a primeira imagem e o botão \"Vídeo\"",
             s.js("document.querySelector('section.atual').id") == "entrada" and s.p.locator("section.atual .tocar").is_visible()
             and s.p.locator("section.atual img.celvideo").count() == 1)
    s.p.keyboard.press("v")
    s.p.wait_for_function("(() => { const v = document.querySelector('section.atual video'); return v && v.currentTime > 0.3; })()", timeout=8000)
    conferir("Apresentação", "V toca o vídeo no lugar do celular (mudo, sem sair da tela)",
             s.js("(() => { const v = document.querySelector('section.atual video'); return !v.paused && v.muted && v.classList.contains('celvideo'); })()"))
    s.p.keyboard.press("ArrowRight")
    conferir("Apresentação", "trocar de slide pausa o vídeo", s.js("document.querySelector('#entrada video').paused"))
    s.p.keyboard.press("n")
    conferir("Apresentação", "N mostra as notas do orador do slide atual", s.p.locator("#painel-notas").is_visible()
             and s.p.locator("#texto-notas").inner_text().startswith("[SLIDE 06 - DANIEL]") and s.p.get_attribute("#botao-notas", "aria-pressed") == "true")
    s.p.keyboard.press("n")
    s.ir("#comparativo")
    conferir("Apresentação", "o slide de reserva só abre pelo endereço #comparativo", s.js("document.querySelector('section.atual').id") == "comparativo"
             and s.p.locator("#posicao").inner_text() == "Reserva")
    s.ir("#1")
    s.axe("apresentação (capa e controles)")
    sw = (RAIZ / "sw.js").read_text(encoding="utf-8")
    conferir("Apresentação", "o service worker não guarda a apresentação (vídeos grandes e a página do sistema intacta)",
             "url.pathname.indexOf('/apresentacao/') !== -1) return;" in sw)
    s.fechar()


def main():
    srv, base = servidor()
    with sync_playwright() as p:
        chrome = shutil.which("google-chrome") or shutil.which("chrome")
        nav = p.chromium.launch(executable_path=chrome, args=["--no-sandbox"]) if chrome else p.chromium.launch()
        for etapa in (publico, estagiaria, supervisora, tecnica, paciente, direcao, vinculo_encerrado, inatividade, datas_relativas, celular_e_preferencias, navegacao_e_identidade, entrada_libras_e_clareza,
                      risco_e_seguranca, revisor_de_escrita, privacidade_na_tela, faltas_e_urgencia, contas, bloqueio_progressivo, rascunho_automatico,
                      verificacao_duas_etapas, transicao_de_semestre, cadastro_busca_e_auditoria, documentos_e_comunicacoes, grafico_e_salas, consulta_auditoria, paginacao, pedidos_agenda, anexos_word_e_paciente, copia_seguranca, ajustes_do_celular, regras_nas_acoes, cargo_no_menu, valores_vazios, dialogo_de_confirmacao, adaptador_supabase, adaptador_supabase_mfa, endereco_de_demonstracao, aplicativo_e_movimento, sugestoes_do_grupo, jeito_de_app, seguranca_e_criptografia, telas_no_celular, protecao_de_dados, entrada_e_atalhos, telas_de_gestao, app_limpo, apresentacao, desempenho):
            try:
                etapa(nav, base)
            except Exception as e:  # uma etapa quebrada não esconde as outras
                conferir("Execução", f"etapa {etapa.__name__} terminou sem erro", False, str(e).split("\n")[0][:200])
        nav.close()
    srv.shutdown()
    conferir("Console", "nenhum erro de JavaScript no console em todas as telas", not erros_console, "; ".join(f"{g}: {m}" for g, m in erros_console)[:300])

    ok = sum(1 for r in resultados if r[2])
    telas_axe = len(axe_resumo)
    print(f"\n{ok} de {len(resultados)} verificações passaram ({telas_axe} telas checadas com axe-core).")
    grupos = {}
    for g, n, k, d in resultados:
        grupos.setdefault(g, [0, 0])
        grupos[g][0 if k else 1] += 1
    linhas = ["# Resultado dos testes do site", "",
              f"Gerado por `testes/testar_site.py` em {datetime.now().strftime('%d/%m/%Y %H:%M')}, no Chrome (Playwright), com axe-core {json.loads((RAIZ / 'testes/node_modules/axe-core/package.json').read_text())['version'] if AXE.exists() else '—'}.", "",
              f"**{ok} de {len(resultados)} verificações passaram.** Acessibilidade: {telas_axe} telas conferidas (WCAG 2.0/2.1/2.2, níveis A e AA).", "",
              "| Área | Passaram | Falharam |", "|---|---|---|"] + [f"| {g} | {v[0]} | {v[1]} |" for g, v in grupos.items()] + ["", "## Todas as verificações", "", "| | Área | Verificação | Detalhe |", "|---|---|---|---|"]
    linhas += [f"| {'✓' if k else '✗'} | {g} | {n} | {d.replace('|', '/').replace(chr(10), ' ')[:160]} |" for g, n, k, d in resultados]
    (RAIZ / "testes" / "resultado-testes.md").write_text("\n".join(linhas) + "\n", encoding="utf-8")
    sys.exit(0 if ok == len(resultados) else 1)


if __name__ == "__main__":
    main()
