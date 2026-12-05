#!/usr/bin/env python3
"""Cópia rastreável dos componentes de ../ultima-componentes para vendor/ultima-componentes/ (premissas P1, P2 e P19).

    tools/copiar_componentes.py            copia do commit atual da origem (recusa se houver arquivo sem commit)
    tools/copiar_componentes.py --check    falha se a cópia foi editada, ou se difere da origem (quando ela existe aqui)

Os componentes importam `../vendor/ultima/`, que daqui seria vendor/ultima-componentes/vendor/ultima/: o script gera lá
um repasse para o vendor/ultima da Ágora, porque duas cópias do UltimaJS não se reconhecem como componentes.
Nunca edite a cópia: a correção é feita na origem.
"""
import hashlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = RAIZ.parent / "ultima-componentes"
DESTINO = RAIZ / "vendor" / "ultima-componentes"
PASTAS = ["base", "spectrum-bars", "markdown-view", "data-table", "node-graph", "float-window", "window-bar", "drop-targets",
          "transcript-view", "chat-view", "video-tile", "audio-level", "self-view"]
GERADOS = {f"vendor/ultima/{n}.js": f"//Gerado por tools/copiar_componentes.py\nexport * from '../../../ultima/{n}.js';\n" for n in ("component_base", "reactive_component")}


def git(*args, binario=False):
    saida = subprocess.run(["git", "-C", str(ORIGEM), *args], capture_output=True, check=True).stdout
    return saida if binario else saida.decode().strip()


def do_commit(commit):
    nomes = git("ls-tree", "-r", "--name-only", commit, "--", *PASTAS, "LICENSE").splitlines()
    return {n: git("show", f"{commit}:{n}", binario=True) for n in nomes if not n.endswith("demo.html")}


def resumo(dados: bytes):
    return hashlib.sha256(dados).hexdigest()


def aqui():
    return {p.relative_to(DESTINO).as_posix(): p.read_bytes() for p in sorted(DESTINO.rglob("*")) if p.is_file()}


def conferir():
    leia = (DESTINO / "README.md").read_text(encoding="utf-8")
    registrado = dict(re.findall(r"^\| `([^`]+)` \| `([0-9a-f]{64})` \|$", leia, re.M))
    arquivos = {n: d for n, d in aqui().items() if n != "README.md" and n not in GERADOS}
    problemas = [f"vendor/ultima-componentes/{n} difere do registrado no README.md (não edite a cópia)"
                 for n in sorted(set(arquivos) | set(registrado)) if n not in arquivos or registrado.get(n) != resumo(arquivos[n])]
    problemas += [f"vendor/ultima-componentes/{n} não é o repasse gerado" for n, t in GERADOS.items() if aqui().get(n) != t.encode()]
    if ORIGEM.is_dir():
        la = do_commit("HEAD")
        problemas += [f"vendor/ultima-componentes/{n} está desatualizado em relação a ../ultima-componentes (rode tools/copiar_componentes.py)"
                      for n in sorted(set(arquivos) | set(la)) if arquivos.get(n) != la.get(n)]
    return problemas


def copiar():
    if not ORIGEM.is_dir():
        sys.exit(f"não achei {ORIGEM}")
    if git("status", "--porcelain"):
        sys.exit("a origem tem arquivos sem commit: copie de um commit")
    commit, branch = git("rev-parse", "--short", "HEAD"), git("branch", "--show-current")
    arquivos = do_commit(commit)
    shutil.rmtree(DESTINO, ignore_errors=True)
    for nome, dados in {**arquivos, **{n: t.encode() for n, t in GERADOS.items()}}.items():
        (DESTINO / nome).parent.mkdir(parents=True, exist_ok=True)
        (DESTINO / nome).write_bytes(dados)
    linhas = "\n".join(f"| `{n}` | `{resumo(d)}` |" for n, d in sorted(arquivos.items()))
    (DESTINO / "README.md").write_text(f"""# vendor/ultima-componentes

Cópia de `github.com/bonafe/ultima-componentes`, commit `{commit}` (branch `{branch}`), sem versão numerada.
Licença: MIT (`LICENSE`). **Não edite**: mude na origem e rode `tools/copiar_componentes.py`.
`vendor/ultima/` aqui dentro é um repasse gerado para o UltimaJS da Ágora (`../ultima/`).

| arquivo | sha256 |
|---|---|
{linhas}
""", encoding="utf-8")
    if branch != "main":
        print(f"aviso: a origem está no branch {branch}, não no main")
    print(f"copiados {len(arquivos)} arquivos do commit {commit}")


if __name__ == "__main__":
    if "--check" in sys.argv:
        achados = conferir()
        if achados:
            print("\n".join(achados), file=sys.stderr)
            sys.exit(1)
        print("componentes compartilhados em dia")
    else:
        copiar()
