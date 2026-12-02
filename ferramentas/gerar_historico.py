"""Gera o histórico de atendimentos dos dados de exemplo (dados/dados-iniciais.json).

Por quê: com só 7 casos, o gráfico do Início tinha meses zerados e as listas pareciam
de um sistema sem uso. Este script acrescenta casos JÁ ENCERRADOS, com sessões,
evoluções validadas (com as duas assinaturas), anamnese, consentimentos e o
encerramento (alta, abandono com tentativa de contato ou encaminhamento):

- 1º semestre de 2026: dupla e trio que já terminaram o estágio ("Dupla 2026.1" e
  "Trio 2026.1"), com estudantes de contas desativadas. O estagiário de agora não
  vê esses casos: o acesso nasce e morre com o vínculo.
- 2º semestre de 2026: casos breves das duplas atuais, já encerrados.

Os casos ativos (c01 a c07) não mudam: os cenários dos testes continuam iguais.
Tudo é fictício e sai igual toda vez (sorteio com semente fixa). Os registros gerados
têm id começando com "h" e são trocados a cada execução (rodar de novo não duplica).

Uso: python ferramentas/gerar_historico.py   (depois troque _meta.versao e rode os testes)
"""
import hashlib
import json
import random
from datetime import date, timedelta
from pathlib import Path

ARQ = Path(__file__).resolve().parent.parent / "dados" / "dados-iniciais.json"
db = json.loads(ARQ.read_text(encoding="utf-8"))
rnd = random.Random(2026)

# ---------- 1) Tira o histórico gerado antes (ids que começam com "h") ----------
def gerado(x):
    return str(x.get("id", "")).startswith("h")
for col, lista in db.items():
    if isinstance(lista, list):
        db[col] = [x for x in lista if not gerado(x)]
GERADOS = {"pacientes", "casos", "anamneses", "consentimentos", "sessoes", "evolucoes", "assinaturas",
           "encerramentos", "contatos", "usuarios", "subgrupos", "alocacoes"}

def novo(col, reg):
    db[col].append(reg)
    return reg

def iso(d):
    return d.isoformat()

# ---------- 2) Equipes do 1º semestre (já encerradas) ----------
HASH_DEMO = next(u["senhaHash"] for u in db["usuarios"] if u["id"] == "u-est9")
ANTIGOS = [("h-ex1", "Júlia", "julia"), ("h-ex2", "Kauã", "kaua"), ("h-ex3", "Luana", "luana"), ("h-ex4", "Mateus", "mateus"), ("h-ex5", "Nina", "nina")]
for i, (uid, nome, login) in enumerate(ANTIGOS):
    novo("usuarios", {"id": uid, "nome": nome, "login": login + ".2026-1", "email": login + ".2026-1@aluno.example.org", "perfil": "estagiario",
                      "cargo": "Estágio em Psicologia", "crp": None, "matricula": "2025%04d" % (101 + i), "pacienteId": None,
                      "senhaHash": HASH_DEMO, "senhaProvisoria": False, "ativo": False, "criadoEm": "2026-02-02"})
novo("subgrupos", {"id": "h-da0", "grupoId": "g-a", "nome": "Dupla 2026.1"})
novo("subgrupos", {"id": "h-tb0", "grupoId": "g-b", "nome": "Trio 2026.1"})
EQUIPES_1 = {"h-da0": ("g-a", ["h-ex1", "h-ex2"]), "h-tb0": ("g-b", ["h-ex3", "h-ex4", "h-ex5"])}
n_al = 0
for sub, (grupo, membros) in EQUIPES_1.items():
    for uid in membros:
        n_al += 1
        novo("alocacoes", {"id": "h-al%02d" % n_al, "estagiarioId": uid, "grupoId": grupo, "subgrupoId": sub, "inicio": "2026-02-02", "fim": "2026-07-31"})

# Equipes de agora (2º semestre): quem está em cada dupla hoje
def membros_atuais(sub):
    return [a["estagiarioId"] for a in db["alocacoes"] if a.get("subgrupoId") == sub and not a.get("fim")]
SUPERVISOR = {g["id"]: g["supervisorId"] for g in db["grupos"]}

# ---------- 3) Os casos do histórico ----------
# (subgrupo, início, nº de sessões, encerramento, motivo/destino)
CASOS = [
    ("h-da0", "2026-03-04", 18, "alta", "Objetivos alcançados"),
    ("h-da0", "2026-03-11", 9, "abandono", "Trabalho ou questão financeira"),
    ("h-da0", "2026-03-18", 17, "alta", "Objetivos alcançados"),
    ("h-da0", "2026-04-08", 14, "encaminhamento", "CAPS de referência do território"),
    ("h-tb0", "2026-03-05", 18, "alta", "Objetivos alcançados"),
    ("h-tb0", "2026-03-12", 7, "abandono", "Transporte ou distância"),
    ("h-tb0", "2026-03-26", 16, "alta", "Objetivos alcançados"),
    ("h-tb0", "2026-04-16", 13, "encaminhamento", "Ambulatório de saúde mental da rede"),
    ("d-a1", "2026-08-05", 12, "alta", "Objetivos alcançados"),
    ("d-a1", "2026-08-12", 8, "abandono", "Horário incompatível"),
    ("d-a2", "2026-08-06", 13, "alta", "Objetivos alcançados"),
    ("d-a2", "2026-08-20", 10, "encaminhamento", "UBS de referência (acompanhamento médico)"),
    ("t-b1", "2026-08-07", 12, "alta", "Objetivos alcançados"),
    ("t-b1", "2026-08-14", 7, "abandono", "Não se adaptou ao atendimento"),
]
# Horário e sala próprios de cada caso, que nenhuma sessão de antes usa (não há sala sobreposta)
usados = {(s["hora"], s["sala"]) for s in db["sessoes"]}
LIVRES = [(h, s) for s in ("Sala 3", "Sala 4", "Sala 1", "Sala 2") for h in ("08:00", "13:00", "17:00", "18:00", "10:00", "14:00", "16:00") if (h, s) not in usados]

TEMAS = ["rotina de sono", "organização dos estudos", "relação com a família", "ansiedade antes de provas", "autoestima",
         "conflitos no trabalho", "comunicação assertiva", "adaptação à cidade nova", "luto pela perda de um familiar",
         "relações de amizade", "escolha profissional", "manejo do estresse", "limites e autocuidado"]
INTERVENCOES = ["psicoeducação", "escuta e acolhimento", "registro de pensamentos", "técnica de respiração", "treino de habilidades sociais",
                "resolução de problemas", "reestruturação de rotinas", "reflexão sobre valores e metas"]
PLANOS = ["registro diário até a próxima sessão", "retomar o tema na próxima sessão", "praticar a técnica em casa",
          "observar situações de desconforto na semana", "listar pequenas metas para a semana"]

def cpf_novo(usados_cpf):
    while True:
        n = [rnd.randint(0, 9) for _ in range(9)]
        for k in (10, 11):
            s = sum(v * (k - i) for i, v in enumerate(n)) % 11
            n.append(0 if s < 2 else 11 - s)
        c = "".join(map(str, n))
        if len(set(c)) > 1 and c not in usados_cpf:
            usados_cpf.add(c)
            return c
cpfs = {p["cpf"] for p in db["pacientes"] if p.get("cpf")} | {i["cpf"] for i in db["inscricoes"] if i.get("cpf")}

n_pac = max(int(p["id"][1:]) for p in db["pacientes"] if p["id"][1:].isdigit())
cont = {"s": 0, "e": 0, "as": 0, "cs": 0, "ct": 0}
def prox(chave):
    cont[chave] += 1
    return "h%s%03d" % (chave, cont[chave])

for k, (sub, inicio, n_sessoes, tipo, detalhe) in enumerate(CASOS, start=1):
    grupo = "g-a" if sub in ("h-da0", "d-a1", "d-a2") else "g-b"
    equipe = EQUIPES_1[sub][1] if sub in EQUIPES_1 else membros_atuais(sub)
    sup = SUPERVISOR[grupo]
    n_pac += 1
    pid, cid = "h-p%02d" % n_pac, "h-c%02d" % k
    adolescente = grupo == "g-b" and k % 2 == 1
    nasc = date(2010 + rnd.randint(0, 2), rnd.randint(1, 12), rnd.randint(1, 28)) if adolescente else date(1970 + rnd.randint(0, 35), rnd.randint(1, 12), rnd.randint(1, 28))
    novo("pacientes", {"id": pid, "nome": "Paciente Exemplo %02d" % n_pac, "nomeSocial": "", "dataNascimento": iso(nasc), "cpf": cpf_novo(cpfs),
                       "telefone": "119000%05d" % (n_pac * 7), "email": "paciente%02d@example.org" % n_pac,
                       "responsavelNome": "Responsável Exemplo %02d" % n_pac if adolescente else "", "responsavelTelefone": "119000%05d" % (n_pac * 7 + 1) if adolescente else "",
                       "emergenciaNome": "", "emergenciaVinculo": "", "emergenciaTelefone": "", "canalLembrete": "nenhum", "criadoEm": inicio})
    novo("casos", {"id": cid, "pacienteId": pid, "grupoId": grupo, "subgrupoId": sub, "status": "encerrado", "inicio": inicio})
    tema_caso = rnd.choice(TEMAS)
    novo("anamneses", {"id": "h-an%02d" % k, "casoId": cid, "versao": 1, "autorId": equipe[0], "em": inicio + "T13:00",
                       "demanda": "Procura ajuda com " + tema_caso + ".", "objetivos": "Compreender a demanda e construir estratégias para o dia a dia.",
                       "queixa": "Sofrimento ligado a " + tema_caso + ".", "sintomas": "-", "historicoFamiliar": "-", "medicacoes": "-", "historicoClinico": "-"})
    for f, ok in (("contrato", True), ("supervisaoGrupo", True), ("gravacao", False), ("ensinoAnonimo", False), ("lembretes", False)):
        novo("consentimentos", {"id": prox("cs"), "casoId": cid, "finalidade": f, "concedido": ok, "termoVersao": "2026.1", "registradoPor": "u-tec", "em": inicio + "T10:00"})
    hora, sala = LIVRES[k - 1]
    d0 = date.fromisoformat(inicio)
    ultima = None
    for n in range(1, n_sessoes + 1):
        dia = d0 + timedelta(weeks=n - 1)
        ultima = dia
        # Abandono: as duas últimas são faltas seguidas; no meio, de vez em quando, uma falta justificada
        if tipo == "abandono" and n > n_sessoes - 2:
            presenca = "falta"
        elif 1 < n < n_sessoes and rnd.random() < 0.1:
            presenca = "falta-justificada"
        else:
            presenca = "presente"
        sid = prox("s")
        novo("sessoes", {"id": sid, "casoId": cid, "data": iso(dia), "hora": hora, "presenca": presenca, "confirmada": False, "sala": sala,
                         "avisoPaciente": False, "motivoFalta": "", "avisadoEm": None})
        if presenca != "presente":
            continue
        if n == 1:
            texto = "Sessão 1. Acolhimento e contrato terapêutico. Demanda inicial: %s. Combinada frequência semanal às %s." % (tema_caso, hora[:2] + "h")
        elif n == n_sessoes and tipo == "alta":
            texto = "Sessão %d. Revisão dos objetivos com o paciente. Alta combinada; orientado a procurar o serviço se precisar." % n
        elif n == n_sessoes and tipo == "encaminhamento":
            texto = "Sessão %d. Fechamento do processo e orientação sobre o encaminhamento para %s." % (n, detalhe)
        else:
            texto = "Sessão %d. Tema: %s. Intervenção: %s. Plano: %s." % (n, rnd.choice(TEMAS), rnd.choice(INTERVENCOES), rnd.choice(PLANOS))
        autor = equipe[(n - 1) % len(equipe)]
        eid = prox("e")
        novo("evolucoes", {"id": eid, "casoId": cid, "sessaoId": sid, "autorId": autor, "data": iso(dia), "status": "validada",
                           "texto": texto, "comentarioSupervisor": "", "tipo": "sessao"})
        h = hashlib.sha256(texto.encode("utf-8")).hexdigest()
        novo("assinaturas", {"id": prox("as"), "alvoTipo": "evolucao", "alvoId": eid, "usuarioId": autor, "papel": "estagiario", "em": iso(dia) + "T18:00", "hash": h})
        novo("assinaturas", {"id": prox("as"), "alvoTipo": "evolucao", "alvoId": eid, "usuarioId": sup, "papel": "supervisor", "em": iso(dia + timedelta(days=2)) + "T10:00", "hash": h})
    fim = ultima + timedelta(days=3)
    if tipo == "abandono":
        novo("contatos", {"id": prox("ct"), "casoId": cid, "em": iso(ultima + timedelta(days=1)), "canal": "Telefone", "resultado": "Não atendeu", "motivo": "", "registradoPor": equipe[0]})
        novo("contatos", {"id": prox("ct"), "casoId": cid, "em": iso(fim), "canal": "Telefone", "resultado": "Desistiu", "motivo": detalhe, "registradoPor": equipe[0]})
        registro = "Duas faltas seguidas; contato por telefone confirmou a desistência. Vaga liberada e orientação sobre nova inscrição."
    elif tipo == "alta":
        registro = "Alta combinada com o paciente após a revisão dos objetivos."
    else:
        registro = "Encaminhado para continuidade do cuidado na rede, com relatório só com o necessário."
    novo("encerramentos", {"id": "h-enc%02d" % k, "casoId": cid, "data": iso(fim), "tipo": tipo,
                           "motivo": detalhe if tipo != "encaminhamento" else "Necessidade de acompanhamento na rede",
                           "destino": detalhe if tipo == "encaminhamento" else "", "registro": registro, "registradoPor": equipe[0]})

ARQ.write_text(json.dumps(db, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
total = {c: sum(1 for x in db[c] if gerado(x)) for c in sorted(GERADOS)}
print("Histórico gerado:", ", ".join(f"{c} {n}" for c, n in total.items()))
