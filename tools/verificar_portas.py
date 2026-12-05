#!/usr/bin/env python3
"""R-SEG-8: in docker compose, only https is open to the network; any other published port stays on loopback.

Reads the committed compose files as text (no YAML library: the project has no dependencies). It understands the
one-line form `ports: ["...", "..."]` used here and refuses any other form, so nothing gets past unread.
"""
import re
import sys
from pathlib import Path

FILES = ['docker-compose.yml', 'docker-compose.gpu.yml']
HTTPS = '8443:443'


def problems(text):
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        code = line.split('#')[0].strip()
        if code.startswith('network_mode:') and 'host' in code:
            found.append(f'line {number}: host network opens every port')
        if not code.startswith('ports:'):
            continue
        if not re.fullmatch(r'ports:\s*\[.*\]', code):
            found.append(f'line {number}: write ports on one line, as ["..."]')
            continue
        for port in re.findall(r'[^\[\],\s"\']+', code[len('ports:'):]):
            if port != HTTPS and not port.startswith('127.0.0.1:'):
                found.append(f'line {number}: "{port}" is open to the network; use 127.0.0.1:... or do not publish it')
    return found


def main():
    root = Path(__file__).resolve().parent.parent
    found = [f'{name} {problem}' for name in FILES for problem in problems((root / name).read_text())]
    for problem in found:
        print(f'ports: {problem}', file=sys.stderr)
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main())
