"""Migração JSON → banco: lê dados/dados-iniciais.json e gera banco/dados-demo.sql.

Cada coleção vira uma tabela e cada campo vira uma coluna (casoId → caso_id).
Ficam de fora só o que o banco faz sozinho: senhas (Supabase Auth guarda o hash)
e os hashes da auditoria (o trigger recalcula a cadeia).

As datas andam como no site (js/dados.js): o JSON foi escrito como se hoje fosse
_meta.dataBase, e todas as datas andam o mesmo número de dias para dataBase virar
o dia de hoje. Por isso o dados-demo.sql muda de um dia para o outro: gere no dia
em que for carregar.

Uso, na pasta do projeto:  python banco/migrar_json.py
Depois, no SQL Editor do Supabase: rodar banco/schema.sql e em seguida banco/dados-demo.sql.
"""
import json
import re
import sys
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ / "dados" / "dados-iniciais.json"
DESTINO = RAIZ / "banco" / "dados-demo.sql"

# Ordem respeita as chaves estrangeiras
ORDEM = ["pacientes", "usuarios", "grupos", "subgrupos", "alocacoes", "casos", "inscricoes", "anamneses", "consentimentos",
         "encerramentos", "sessoes", "evolucoes", "assinaturas", "adendos", "orientacoes", "documentos", "eventosDocumento", "anexos", "avaliacoes",
         "riscos", "notificacoes", "comunicacoes", "planosSeguranca", "contatos", "lembretes", "solicitacoes", "linksAcesso", "pedidosTitular", "pedidosAgenda", "aceites", "acessosJustificados", "transferencias", "auditoria"]
FORA = {"usuarios": {"senhaHash", "mfaAtivo", "mfaSegredo", "mfaRecuperacao", "mfaDesde", "mfaUltimoPasso"}, "auditoria": {"hash", "hashAnterior"}}
NAMESPACE = uuid.UUID("6f1c2b1e-0d3a-4b5c-9e7f-2a1b3c4d5e6f")

# ---------- Datas relativas: a mesma regra de aplicarDatasRelativas() em js/dados.js ----------
# Campo que é só data ("2026-11-18") ou data e hora ("2026-11-18T14:00"), igual à expressão do site.
RE_DATA = re.compile(r"\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?", re.ASCII)
# A data de nascimento não anda (a idade da pessoa não muda com o dia da demonstração).
NAO_DESLOCAR = {"dataNascimento"}
# "Hoje" no fuso do banco (schema.sql usa America/Sao_Paulo). O Brasil não tem horário de verão
# desde 2019, então o fuso é UTC−3 fixo; assim o script não depende do pacote tzdata (no Windows).
# Sem isso, no GitHub (relógio em UTC), depois das 21h de São Paulo o "hoje" já seria amanhã.
FUSO_BANCO = timezone(timedelta(hours=-3))


def hoje_no_banco():
    return datetime.now(FUSO_BANCO).date()


def deslocar(texto, dias):
    """Anda só a data e mantém a hora: deslocar("2026-11-18T14:00", 23) → "2026-12-11T14:00"."""
    return (date.fromisoformat(texto[:10]) + timedelta(days=dias)).isoformat() + texto[10:]


def aplicar_datas_relativas(db, hoje):
    """Anda todas as datas para _meta.dataBase virar `hoje`. Devolve quantos dias andou (None = opção desligada)."""
    demo = db.get("_config", {}).get("demo", {})
    base = db["_meta"].get("dataBase")
    if not demo.get("datasRelativas") or not base:
        return None  # opção desligada no JSON: as datas ficam como estão, igual ao site
    dias = (hoje - date.fromisoformat(base)).days
    for colecao, registros in db.items():
        if colecao.startswith("_") or not isinstance(registros, list):
            continue  # _meta e _config não são tabelas
        for r in registros:
            for campo, valor in r.items():
                if isinstance(valor, str) and campo not in NAO_DESLOCAR and RE_DATA.fullmatch(valor):
                    r[campo] = deslocar(valor, dias)
    return dias


def snake(nome):
    return re.sub(r"(?<!^)(?=[A-Z])", "_", nome).lower()


def literal(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, (dict, list)):
        return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'::jsonb"
    return "'" + str(v).replace("'", "''") + "'"


def main():
    db = json.loads(ORIGEM.read_text(encoding="utf-8"))
    faltando = [c for c in db if not c.startswith("_") and c not in ORDEM]
    if faltando:
        sys.exit(f"Coleções sem tabela no banco: {faltando}")
    hoje = hoje_no_banco()
    dias = aplicar_datas_relativas(db, hoje)
    if dias is None:
        sobre_datas = "Datas como estão no JSON (_config.demo.datasRelativas desligado)."
    else:
        sobre_datas = f"Datas andaram {dias} dias, como no site: {db['_meta']['dataBase']} do JSON = {hoje.isoformat()}, dia em que este arquivo foi gerado."
    linhas = ["-- Gerado por banco/migrar_json.py a partir de " + ORIGEM.name + " (versão " + db["_meta"]["versao"] + ")",
              "-- " + sobre_datas,
              "-- Dados 100% fictícios. Rodar depois de banco/schema.sql.",
              "set timezone to 'America/Sao_Paulo';",
              "set app.migracao = 'on';",
              "begin;"]
    total = 0
    for colecao in ORDEM:
        registros = db[colecao]
        if not registros:
            continue
        tabela = snake(colecao)
        for r in registros:
            campos = {k: v for k, v in r.items() if k not in FORA.get(colecao, set())}
            if colecao == "usuarios":
                # id previsível para a conta do Supabase Auth (troca no convite por e-mail)
                campos["authId"] = str(uuid.uuid5(NAMESPACE, r["id"]))
            colunas = ", ".join(snake(k) for k in campos)
            valores = ", ".join(literal(v) for v in campos.values())
            linhas.append(f"insert into {tabela} ({colunas}) values ({valores});")
            total += 1
        linhas.append("")
    linhas += ["commit;", "reset app.migracao;"]
    DESTINO.write_text("\n".join(linhas) + "\n", encoding="utf-8")
    print(f"{total} registros de {len([c for c in ORDEM if db[c]])} tabelas → {DESTINO.relative_to(RAIZ)}\n{sobre_datas}")


if __name__ == "__main__":
    main()
