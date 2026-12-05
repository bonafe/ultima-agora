#!/usr/bin/env python3
"""Cópia rastreável dos componentes compartilhados (../ultima-componentes) para shared/ (premissa da Rede Papagaio).

    tools/copiar_componentes.py            copia e registra commit e hash em shared/ORIGEM.txt
    tools/copiar_componentes.py --check    falha se a cópia foi editada ou se está diferente da origem (quando ela existe aqui)

Os componentes importam `../vendor/ultima/`, que aqui é shared/vendor/ultima/: o script gera lá um repasse para o
UltimaJS da Ágora, porque duas cópias do UltimaJS não se reconhecem como componentes. Não edite shared/: mude na origem e copie de novo.
"""
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = RAIZ.parent / "ultima-componentes"
DESTINO = RAIZ / "shared"
PASTAS = ["base", "spectrum-bars", "markdown-view", "data-table", "node-graph",
          "float-window", "window-bar", "drop-targets"]


def arquivos(base: Path):
    return {p.relative_to(base).as_posix(): p for pasta in PASTAS for p in sorted((base / pasta).rglob("*")) if p.is_file() and p.name != "demo.html"}


REPASSE = {f"vendor/ultima/{n}.js": f"//Gerado por tools/copiar_componentes.py\nexport * from '../../../vendor/ultima/{n}.js';\n" for n in ("component_base", "reactive_component")}


def resumo(caminho: Path):
    return hashlib.sha256(caminho.read_bytes()).hexdigest()


def conferir():
    registro = json.loads((DESTINO / "ORIGEM.txt").read_text())
    aqui = {nome: resumo(p) for nome, p in arquivos(DESTINO).items()}
    problemas_repasse = [f"shared/{n} não é o repasse gerado" for n, texto in REPASSE.items() if not (DESTINO / n).is_file() or (DESTINO / n).read_text() != texto]
    problemas = problemas_repasse + [f"shared/{n} difere do registrado em ORIGEM.txt (não edite a cópia)" for n in sorted(set(aqui) | set(registro["arquivos"])) if aqui.get(n) != registro["arquivos"].get(n)]
    if ORIGEM.is_dir():
        la = {nome: resumo(p) for nome, p in arquivos(ORIGEM).items()}
        problemas += [f"shared/{n} está desatualizado em relação a ../ultima-componentes (rode tools/copiar_componentes.py)" for n in sorted(set(aqui) | set(la)) if aqui.get(n) != la.get(n)]
    return problemas


def copiar():
    if not ORIGEM.is_dir():
        sys.exit(f"não achei {ORIGEM}")
    shutil.rmtree(DESTINO, ignore_errors=True)
    for nome, p in arquivos(ORIGEM).items():
        alvo = DESTINO / nome
        alvo.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, alvo)
    for nome, texto in REPASSE.items():
        alvo = DESTINO / nome
        alvo.parent.mkdir(parents=True, exist_ok=True)
        alvo.write_text(texto)
    git = lambda *a: subprocess.run(["git", "-C", str(ORIGEM), *a], capture_output=True, text=True, check=True).stdout.strip()
    registro = {"origem": "github.com/bonafe/ultima-componentes", "commit": git("rev-parse", "--short", "HEAD"),
                "alteracoes_nao_commitadas": bool(git("status", "--porcelain")), "licenca": "MIT", "arquivos": {n: resumo(p) for n, p in arquivos(DESTINO).items()}}
    (DESTINO / "ORIGEM.txt").write_text(json.dumps(registro, indent=1) + "\n")
    shutil.copyfile(ORIGEM / "LICENSE", DESTINO / "LICENSE")
    print(f"copiados {len(registro['arquivos'])} arquivos do commit {registro['commit']}")


if __name__ == "__main__":
    if "--check" in sys.argv:
        achados = conferir()
        if achados:
            print("\n".join(achados), file=sys.stderr)
            sys.exit(1)
        print("componentes compartilhados em dia")
    else:
        copiar()
