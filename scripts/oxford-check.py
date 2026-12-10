#!/usr/bin/env python3
"""Check tracked UTF-8 text for potential missing serial commas.

With an optional base ref, check added lines only, preserving released text.
Allowlist rows are tab-separated: path, exact matched text, reason.
The heuristic needs human review; it cannot prove that prose is grammatical.
"""
import re
import subprocess
import sys
from pathlib import Path

PAT = re.compile(r"\b[\w'-]+, [\w' -]{1,40}? (and|or) [\w'-]+")
ROOT = Path(subprocess.check_output(
    ['git', 'rev-parse', '--show-toplevel'], text=True).strip())


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def main():
    allowed = set()
    for row in (ROOT / 'scripts/oxford-allow.txt').read_text().splitlines():
        if not row or row.startswith('#'):
            continue
        path, match, reason = row.split('\t', 2)
        if not reason.strip():
            raise ValueError('Allowlist entries need a reason')
        allowed.add((path, match))
    paths = git('ls-files', '-z').decode().split('\0')
    hits = 0
    for path in filter(None, paths):
        if path == 'scripts/oxford-allow.txt':
            continue
        try:
            data = (ROOT / path).read_bytes()
            if b'\0' in data:
                continue
            lines = data.decode('utf-8').splitlines()
        except (UnicodeDecodeError, OSError):
            continue
        added = None
        if len(sys.argv) > 1:
            diff = git('diff', '--unified=0', sys.argv[1], '--', path).decode()
            added = set()
            for start, count in re.findall(r'^@@ .*? \+(\d+)(?:,(\d+))? @@', diff, re.M):
                added.update(range(int(start), int(start) + int(count or '1')))
        for number, line in enumerate(lines, 1):
            if added is not None and number not in added:
                continue
            for match in PAT.finditer(line):
                text = match.group()
                if (path, text) not in allowed:
                    print(f'{path}:{number}: {text}')
                    hits += 1
    print(f'Oxford comma check: {hits} unreviewed hits')
    return bool(hits)


if __name__ == '__main__':
    sys.exit(main())
