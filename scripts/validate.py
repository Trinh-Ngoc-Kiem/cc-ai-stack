#!/usr/bin/env python3
"""Structural checks for the plugin marketplace. Usage: validate.py [repo-root]"""
import json
import re
import sys
from pathlib import Path

MAX_SKILL_LINES = 100
MAX_DESCRIPTION = 1024
NEXT_TABLE = "next/references/transitions.md"

root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent)
errors = []


def fail(path, message):
    errors.append(f"{path.relative_to(root)}: {message}")


def load_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        fail(path, f"invalid or missing JSON ({exc})")
        return None


def frontmatter(path):
    match = re.match(r"\A---\n(.*?)\n---\n", path.read_text(encoding="utf-8"), re.S)
    if not match:
        fail(path, "missing frontmatter")
        return {}
    pairs = (line.split(":", 1) for line in match.group(1).splitlines() if ":" in line)
    return {key.strip(): value.strip() for key, value in pairs}


def check_named(path, expected):
    meta = frontmatter(path)
    if meta.get("name") != expected:
        fail(path, f"name must be '{expected}'")
    description = meta.get("description", "")
    if not description:
        fail(path, "description is required")
    elif len(description) > MAX_DESCRIPTION:
        fail(path, f"description is {len(description)} chars (max {MAX_DESCRIPTION})")
    elif ": " in description:
        fail(path, "unquoted description must not contain ': ' (breaks YAML)")


HOOK_EVENTS = {"PreToolUse", "PostToolUse", "SessionStart", "UserPromptSubmit", "Stop", "SubagentStop"}


def check_hooks(plugin):
    config = plugin / "hooks" / "hooks.json"
    if not config.is_file():
        return
    data = load_json(config) or {}
    for event, groups in data.get("hooks", {}).items():
        if event not in HOOK_EVENTS:
            fail(config, f"unknown hook event '{event}'")
        for hook in (h for group in groups for h in group.get("hooks", [])):
            if hook.get("type") != "command":
                fail(config, "hook type must be 'command'")
            for ref in re.findall(r"\$\{CLAUDE_PLUGIN_ROOT\}/([\w./-]+)", hook.get("command", "")):
                if not (plugin / ref).is_file():
                    fail(config, f"missing script '{ref}'")
    # Hooks are installed without node_modules, so only built-in and relative imports can work.
    for script in sorted((plugin / "hooks" / "scripts").rglob("*.mjs")):
        text = script.read_text(encoding="utf-8")
        if script.parent.name == "scripts" and not text.startswith("#!/usr/bin/env node\n"):
            fail(script, "missing node shebang")
        for name in re.findall(r"^import\s[^'\n]*'([^']+)'", text, re.M):
            if not name.startswith(("node:", "./", "../")):
                fail(script, f"external import '{name}'")


market = load_json(root / ".claude-plugin" / "marketplace.json") or {}
for entry in market.get("plugins", []):
    plugin = root / entry.get("source", "")
    manifest = load_json(plugin / ".claude-plugin" / "plugin.json")
    if manifest and manifest.get("name") != entry.get("name"):
        fail(plugin / ".claude-plugin" / "plugin.json", "name differs from marketplace entry")

    for skill_dir in sorted(p for p in (plugin / "skills").glob("*") if p.is_dir()):
        skill = skill_dir / "SKILL.md"
        if not skill.is_file():
            fail(skill_dir, "SKILL.md is missing")
            continue
        check_named(skill, skill_dir.name)
        text = skill.read_text(encoding="utf-8")
        if len(text.splitlines()) > MAX_SKILL_LINES:
            fail(skill, f"longer than {MAX_SKILL_LINES} lines")
        if skill_dir.name != "next" and NEXT_TABLE not in text:
            fail(skill, f"must point to ../{NEXT_TABLE}")

    for agent in sorted((plugin / "agents").glob("*.md")):
        check_named(agent, agent.stem)

    check_hooks(plugin)

    # The main transition table may only suggest commands that exist; planned ones live in a later section.
    table = plugin / "skills" / NEXT_TABLE
    if table.is_file():
        section = re.search(r"^## Transitions\n(.*?)(?=^## |\Z)", table.read_text(encoding="utf-8"), re.M | re.S)
        if not section:
            fail(table, "no '## Transitions' section")
        else:
            for name in sorted(set(re.findall(rf"/{entry.get('name')}:([\w-]+)", section.group(1)))):
                if not (plugin / "skills" / name / "SKILL.md").is_file():
                    fail(table, f"'/{entry.get('name')}:{name}' has no skill")

    # Relative reference links must resolve from the skill that mentions them.
    for doc in sorted((plugin / "skills").rglob("*.md")):
        base = doc.parent.parent if doc.parent.name == "references" else doc.parent
        for ref in re.findall(r"`((?:\.\./[\w-]+/)?references/[\w-]+\.md)`", doc.read_text(encoding="utf-8")):
            if not (base / ref).is_file():
                fail(doc, f"broken reference '{ref}'")

if not market.get("plugins"):
    errors.append("marketplace declares no plugins")

for error in errors:
    print(f"ERROR {error}")
print(f"structure: {'FAILED, ' + str(len(errors)) + ' error(s)' if errors else 'OK'}")
sys.exit(1 if errors else 0)
