#!/usr/bin/env python3
"""Wraps English UI text in tr("...") so it can be translated.

Handles, conservatively:
  1. JSX text on one line:            <Text ...>Hello</Text>
  2. JSX text alone on a line between an opening <Text ...> line and </Text>
  3. String props shown to people:    placeholder="..", title="..", subtitle="..",
                                      label="..", accessibilityLabel=".."
  4. Alert.alert("Title", "Message") and Alert button { text: ".." }
Leaves anything with {expressions}, template literals or no letters alone.
Run from the repo root. Prints a per-file count. Idempotent.
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = [p for p in list((ROOT / "app").rglob("*.tsx")) + list((ROOT / "components").glob("*.tsx"))]
SKIP = {"+html.tsx", "+not-found.tsx", "_layout.tsx"}  # root layout handled by hand

def has_words(s):
    return re.search(r"[A-Za-z]{2,}", s) is not None

def q(s):
    return json.dumps(s, ensure_ascii=False)

def wrap_file(path):
    src = path.read_text()
    out = src
    n = 0

    # 1) one-line JSX text: <Tag ...>text</  (tag attrs may not contain < or >)
    def one(m):
        nonlocal n
        open_tag, text, close = m.group(1), m.group(2), m.group(3)
        core = text.strip()
        if not has_words(core) or "&&" in core or "=>" in core:
            return m.group(0)
        lead = text[: len(text) - len(text.lstrip())]
        trail = text[len(text.rstrip()):]
        n += 1
        return f"{open_tag}{lead}{{tr({q(core)})}}{trail}{close}"
    out = re.sub(r"(<(?:[A-Z][\w.]*|[a-z]+)(?:\s[^<>]*?)?>)([^<>{}\n]+?)(</)", one, out)

    # 2) text alone on its own line inside <Text ...> ... </Text>
    def multi(m):
        nonlocal n
        core = m.group(3).strip()
        if not has_words(core):
            return m.group(0)
        n += 1
        return f"{m.group(1)}\n{m.group(2)}{{tr({q(core)})}}\n{m.group(4)}"
    out = re.sub(r"(<Text\b[^<>]*>)\n([ \t]*)([^<>{}\n]*[A-Za-z][^<>{}\n]*)\n([ \t]*</Text>)", multi, out)

    # 3) string props people read
    def prop(m):
        nonlocal n
        if not has_words(m.group(2)):
            return m.group(0)
        n += 1
        return f"{m.group(1)}={{tr({q(m.group(2))})}}"
    out = re.sub(r"\b(placeholder|title|subtitle|label|accessibilityLabel|emptyTitle|emptyText)=\"([^\"]+)\"", prop, out)

    # 4) Alert.alert("Title"[, "Message"]) and button labels
    def alert(m):
        nonlocal n
        n += 1
        msg = m.group(2)
        second = f", tr({q(msg)})" if msg is not None else ""
        return f"Alert.alert(tr({q(m.group(1))}){second}"
    out = re.sub(r"Alert\.alert\(\s*\"([^\"]+)\"(?:\s*,\s*\"([^\"]+)\")?", alert, out)
    def btn(m):
        nonlocal n
        n += 1
        return f"{m.group(1)}text: tr({q(m.group(2))})"
    out = re.sub(r"(\{\s*)text: \"([^\"]+)\"", btn, out)

    if n and "tr(" in out and not re.search(r"import \{[^}]*\btr\b[^}]*\} from \"[./]*lib/i18n\"", out):
        rel = "../" * (len(path.relative_to(ROOT).parts) - 1)
        imp = f'import {{ tr, useLang }} from "{rel}lib/i18n";'
        lines = out.split("\n")
        last = max(i for i, l in enumerate(lines) if l.startswith("import ") or l.startswith("} from"))
        lines.insert(last + 1, imp)
        out = "\n".join(lines)

    # Screens re-render when the language changes: subscribe each route's
    # default export (children re-render with it).
    if "tr(" in out and str(path.relative_to(ROOT)).startswith("app/"):
        m = re.search(r"export default function \w+\([^)]*\)[^{]*\{\n", out)
        if m and "useLang();" not in out[m.end(): m.end() + 200]:
            out = out[: m.end()] + "  useLang();\n" + out[m.end():]
            if "useLang" not in out.split("export default")[0].split("lib/i18n")[0][-200:] and "useLang" not in re.findall(r"import \{([^}]*)\} from \"[./]*lib/i18n\"", out)[0] if re.findall(r"import \{([^}]*)\} from \"[./]*lib/i18n\"", out) else True:
                out = re.sub(r"import \{([^}]*)\} from \"([./]*lib/i18n)\";", lambda mm: f'import {{{mm.group(1).rstrip()}, useLang }} from "{mm.group(2)}";' if "useLang" not in mm.group(1) else mm.group(0), out, count=1)

    if out != src:
        path.write_text(out)
    return n

total = 0
for f in sorted(FILES):
    if f.name in SKIP or "/ui/" in str(f):
        continue
    c = wrap_file(f)
    if c:
        print(f"{c:4d}  {f.relative_to(ROOT)}")
    total += c
print(f"total {total}")
