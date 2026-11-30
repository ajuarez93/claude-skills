#!/usr/bin/env python3
"""cochinito, Orquestra mode: read-only measurements for the token audit.

Reads the files Claude Code loads every turn (CLAUDE.md, memory index), what is
configured (MCP servers, skills, plugins) and the session transcripts of one
working folder, and prints compact tables. It never writes anything.

Usage: orquestra-audit.py [folder] [--sessions N]
  folder      working folder Claude Code is opened from (default: cwd)
  --sessions  how many recent transcripts to analyze (default: 10)

Tokens are estimated as bytes / 4: good enough to rank, not to bill.
"""
import json
import os
import sys
from collections import defaultdict

HOME = os.path.expanduser("~")
CLAUDE = os.path.join(HOME, ".claude")


def tok(n):
    return f"~{n // 4 / 1000:.1f}k"


def size_lines(path):
    try:
        with open(path, "rb") as f:
            data = f.read()
        return len(data), data.count(b"\n")
    except OSError:
        return None


def load_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def result_size(content):
    # Las imágenes van en base64: medirlas por caracteres las infla; cuenta ~1.5k tokens
    # (6000 bytes) por imagen, un orden de magnitud realista para una captura.
    if isinstance(content, list):
        total = 0
        for b in content:
            if isinstance(b, dict) and b.get("type") == "image":
                total += 6000
            else:
                total += len(json.dumps(b, ensure_ascii=False))
        return total
    return len(json.dumps(content, ensure_ascii=False))


def section(title):
    print(f"\n## {title}")


def context_files(folder):
    section("Archivos que se cargan en cada turno")
    rows = [("global", os.path.join(CLAUDE, "CLAUDE.md"))]
    p = folder
    # CLAUDE.md del folder y de sus padres (Claude Code los sube todos).
    while True:
        rows.append(("folder" if p == folder else "padre", os.path.join(p, "CLAUDE.md")))
        parent = os.path.dirname(p)
        if parent == p or not parent.startswith(HOME) or parent == HOME:
            break
        p = parent
    slug = folder.replace("/", "-").replace(".", "-")
    mem = os.path.join(CLAUDE, "projects", slug, "memory")
    rows.append(("memoria", os.path.join(mem, "MEMORY.md")))
    print("| tipo | archivo | bytes | líneas | tokens |")
    print("|---|---|---|---|---|")
    for kind, path in rows:
        r = size_lines(path)
        if r:
            print(f"| {kind} | {path.replace(HOME, '~')} | {r[0]} | {r[1]} | {tok(r[0])} |")
    if os.path.isdir(mem):
        files = [f for f in os.listdir(mem) if f.endswith(".md") and f != "MEMORY.md"]
        total = sum(os.path.getsize(os.path.join(mem, f)) for f in files)
        print(f"\nMemoria: {len(files)} archivos aparte del índice ({tok(total)} si se leyeran todos; solo se leen bajo demanda).")
    section("CLAUDE.md de sub-repos (cargan solo al abrir desde ahí)")
    print("| archivo | bytes | líneas | tokens |")
    print("|---|---|---|---|")
    for name in sorted(os.listdir(folder)):
        if name.startswith("."):  # worktrees y carpetas ocultas repiten el CLAUDE.md del repo
            continue
        path = os.path.join(folder, name, "CLAUDE.md")
        r = size_lines(path)
        if r:
            print(f"| {name}/CLAUDE.md | {r[0]} | {r[1]} | {tok(r[0])} |")
    return slug


def configured(folder):
    section("Configurado")
    cfg = load_json(os.path.join(HOME, ".claude.json"))
    proj = cfg.get("projects", {}).get(folder, {})
    servers = {s: "global" for s in cfg.get("mcpServers", {})}
    servers.update({s: "proyecto" for s in proj.get("mcpServers", {})})
    servers.update({s: ".mcp.json" for s in load_json(os.path.join(folder, ".mcp.json")).get("mcpServers", {})})
    print("MCP locales: " + (", ".join(f"{s} ({w})" for s, w in sorted(servers.items())) or "ninguno"))
    print("Deshabilitados en el proyecto: " + (", ".join(proj.get("disabledMcpjsonServers", [])) or "ninguno"))
    print("(Los conectores de claude.ai no aparecen aquí: tómalos de la lista de tools de la sesión.)")
    skills = sorted(os.listdir(os.path.join(CLAUDE, "skills"))) if os.path.isdir(os.path.join(CLAUDE, "skills")) else []
    plugins = load_json(os.path.join(CLAUDE, "settings.json")).get("enabledPlugins", {})
    print("Skills en ~/.claude/skills: " + (", ".join(skills) or "ninguna"))
    installed = load_json(os.path.join(CLAUDE, "plugins", "installed_plugins.json")).get("plugins", {})
    print("Plugins habilitados (versión instalada):")
    seen = defaultdict(list)
    for s in skills:
        seen[s].append("~/.claude/skills")
    for key, on in plugins.items():
        if not on:
            continue
        inst = (installed.get(key) or [{}])[0]
        path = inst.get("installPath", "")
        names = sorted(os.listdir(os.path.join(path, "skills"))) if os.path.isdir(os.path.join(path, "skills")) else []
        for s in names:
            seen[s].append(key)
        print(f"- {key} {inst.get('version', '?')}: skills {', '.join(names) or 'ninguna'}")
    dup = {s: w for s, w in seen.items() if len(w) > 1}
    if dup:
        print("Skills duplicadas (su descripción se carga dos veces): " + "; ".join(f"{s} en {' y '.join(w)}" for s, w in dup.items()))
    return set(servers), skills


def sessions(slug, n):
    tdir = os.path.join(CLAUDE, "projects", slug)
    if not os.path.isdir(tdir):
        print(f"\nSin transcripciones en {tdir}")
        return
    files = sorted((os.path.join(tdir, f) for f in os.listdir(tdir) if f.endswith(".jsonl")),
                   key=os.path.getmtime, reverse=True)[:n]
    calls = defaultdict(int)          # tool -> llamadas
    out = defaultdict(int)            # tool -> caracteres de resultado
    biggest = defaultdict(int)        # tool -> resultado más grande
    skills = defaultdict(int)
    section(f"Sesiones (las {len(files)} más recientes)")
    print("| sesión | fechas | MB | turnos | contexto máx. | costo USD |")
    print("|---|---|---|---|---|---|")
    import datetime
    for path in files:
        names = {}
        turns = peak = 0
        cost = None
        start = None
        with open(path, errors="replace") as f:
            for line in f:
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                t = d.get("type")
                if start is None and isinstance(d.get("timestamp"), str):
                    try:  # el timestamp viene en UTC; la fecha se muestra en hora local
                        start = datetime.datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).astimezone().date().isoformat()
                    except ValueError:
                        start = d["timestamp"][:10]
                if t == "cost-state":
                    cost = d.get("totalCostUSD")
                m = d.get("message") if isinstance(d.get("message"), dict) else None
                if not m:
                    continue
                if isinstance(m.get("content"), str):
                    if t == "user" and not d.get("isMeta"):
                        turns += 1
                    continue
                if not isinstance(m.get("content"), list):
                    continue
                if t == "assistant":
                    u = m.get("usage") or {}
                    ctx = sum(u.get(k, 0) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
                    peak = max(peak, ctx)
                    for c in m["content"]:
                        if c.get("type") == "tool_use":
                            names[c.get("id")] = c.get("name", "?")
                            calls[c.get("name", "?")] += 1
                            if c.get("name") == "Skill":
                                skills[(c.get("input") or {}).get("skill", "?")] += 1
                elif t == "user":
                    if not d.get("isMeta") and not any(c.get("type") == "tool_result" for c in m["content"]):
                        turns += 1
                    for c in m["content"]:
                        if c.get("type") == "tool_result":
                            name = names.get(c.get("tool_use_id"), "?")
                            size = result_size(c.get("content"))
                            out[name] += size
                            biggest[name] = max(biggest[name], size)
        end = datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat()
        day = start if not start or start == end else f"{start}→{end[5:]}"
        mb = os.path.getsize(path) / 1e6
        c = f"{cost:.2f}" if isinstance(cost, (int, float)) else "-"
        print(f"| {os.path.basename(path)[:8]} | {day} | {mb:.1f} | {turns} | {peak // 1000}k | {c} |")

    section("Tools con más salida (suma de resultados en esas sesiones)")
    print("| tool | llamadas | salida total | promedio | máxima |")
    print("|---|---|---|---|---|")
    for name, total in sorted(out.items(), key=lambda x: -x[1])[:15]:
        print(f"| {name} | {calls[name]} | {tok(total)} | {tok(total // max(calls[name], 1))} | {tok(biggest[name])} |")

    section("Uso por servidor MCP (llamadas)")
    per = defaultdict(int)
    for name, k in calls.items():
        if name.startswith("mcp__"):
            per[name.split("__")[1]] += k
    print(", ".join(f"{s}: {k}" for s, k in sorted(per.items(), key=lambda x: -x[1])) or "ninguna")
    section("Skills invocadas")
    print(", ".join(f"{s}: {k}" for s, k in sorted(skills.items(), key=lambda x: -x[1])) or "ninguna")
    return per


def main():
    args = sys.argv[1:]
    n = 10
    if "--sessions" in args:
        i = args.index("--sessions")
        n = int(args[i + 1])
        del args[i:i + 2]
    folder = os.path.realpath(args[0] if args else os.getcwd())
    print(f"# cochinito · modo Orquestra · {folder.replace(HOME, '~')}")
    slug = context_files(folder)
    servers, _ = configured(folder)
    used = sessions(slug, n) or {}
    unused = sorted(s for s in servers if s not in used)
    if unused:
        print("\nMCP locales sin ninguna llamada en esas sesiones: " + ", ".join(unused))


if __name__ == "__main__":
    main()
