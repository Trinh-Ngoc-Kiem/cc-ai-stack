#!/usr/bin/env python3
"""Structural checks for the plugin marketplace. Usage: validate.py [repo-root]"""
import json
import os
import re
import subprocess
import sys
import tempfile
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
            command = hook.get("command", "")
            refs = re.findall(r"\$\{CLAUDE_PLUGIN_ROOT\}/([\w./-]+)", command)
            # The launcher takes the script name as its argument.
            refs += [f"hooks/scripts/{name}" for name in re.findall(r'run\.sh"? ([\w.-]+\.mjs)', command)]
            for ref in refs:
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


GRADER_FIELDS = {
    "file_exists": ("path",),  # "exists" defaults to true
    "llm": ("criteria",),
    "regex": ("target", "pattern"),
    "tool_used": ("tool", "min"),
}
MIN_CASES_PER_SKILL = 3
SETUP_TIMEOUT = 30
# input_match of a Skill grader looks like: \"skill\": ?\"(cc:)?architecture\"
SKILL_IN_MATCH = re.compile(r"\(\w[\w-]*:\)\?([\w-]+)")


def regex_ok(path, label, pattern):
    try:
        re.compile(pattern)
    except (re.error, TypeError) as exc:
        fail(path, f"{label} is not a valid regex ({exc})")


def check_setup(case_dir, case):
    # The unit tests of this script skip the slow part; CI never sets this.
    if os.environ.get("VALIDATE_SKIP_EVAL_SETUP") == "1" and not (case_dir / ".check-setup").exists():
        return
    script = (case.get("context") or {}).get("scaffold_script")
    if not script:
        return
    setup = case_dir / script
    if not setup.is_file():
        fail(case_dir / "case.yaml", f"scaffold_script '{script}' is missing")
        return
    # A fixture must build offline, quickly, in an empty directory.
    with tempfile.TemporaryDirectory() as tmp:
        try:
            result = subprocess.run(["bash", str(setup)], cwd=tmp, capture_output=True, text=True, timeout=SETUP_TIMEOUT)
        except subprocess.TimeoutExpired:
            fail(setup, f"takes more than {SETUP_TIMEOUT}s")
            return
        if result.returncode != 0:
            fail(setup, f"exits {result.returncode}: {result.stderr.strip()[:200]}")


def check_case(case_dir):
    """Checks one eval case; returns the skills it expects to fire and the ones it expects to stay silent."""
    fires, silent = set(), set()
    file = case_dir / "case.yaml"
    case = load_json(file)
    if not isinstance(case, dict):
        return fires, silent
    if case.get("name") != case_dir.name:
        fail(file, f"name must be '{case_dir.name}'")
    execution = case.get("execution") or {}
    if not str(execution.get("prompt", "")).strip():
        fail(file, "execution.prompt is required")
    if not isinstance(execution.get("allowed_tools"), list) or not execution["allowed_tools"]:
        fail(file, "execution.allowed_tools must be a non-empty list")
    graders = case.get("graders")
    if not isinstance(graders, list) or not graders:
        fail(file, "graders must be a non-empty list")
        graders = []
    names = set()
    for grader in graders:
        kind = grader.get("type")
        if kind not in GRADER_FIELDS:
            fail(file, f"unknown grader type '{kind}'")
            continue
        name = grader.get("name")
        if not name or name in names:
            fail(file, f"grader name '{name}' is missing or repeated")
        names.add(name)
        for field in GRADER_FIELDS[kind]:
            if field not in grader:
                fail(file, f"grader '{name}' ({kind}) needs '{field}'")
        if kind == "regex":
            regex_ok(file, f"grader '{name}' pattern", grader.get("pattern", ""))
        if kind == "tool_used":
            match = grader.get("input_match", "")
            regex_ok(file, f"grader '{name}' input_match", match)
            skill = SKILL_IN_MATCH.search(match) if grader.get("tool") == "Skill" else None
            if skill:
                (silent if grader.get("max") == 0 else fires).add(skill.group(1))
    check_setup(case_dir, case)
    return fires, silent


def check_evals(plugin, skill_names):
    evals = plugin / "evals"
    if not evals.is_dir():
        return
    count, fired, silenced = {}, {}, {}
    for case_dir in sorted(p for p in evals.iterdir() if p.is_dir() and p.name != "results"):
        fires, silent = check_case(case_dir)
        # The longest skill name that prefixes the case name owns it.
        owner = max((s for s in skill_names if case_dir.name.startswith(s + "-")), key=len, default=None)
        if owner is None:
            fail(case_dir, "name must start with a skill name and a dash")
            continue
        count[owner] = count.get(owner, 0) + 1
        if owner in fires:
            fired[owner] = fired.get(owner, 0) + 1
        if owner in silent:
            silenced[owner] = silenced.get(owner, 0) + 1
    for skill in sorted(skill_names):
        if count.get(skill, 0) < MIN_CASES_PER_SKILL:
            fail(evals, f"skill '{skill}' has {count.get(skill, 0)} eval case(s), needs at least {MIN_CASES_PER_SKILL}")
        elif not fired.get(skill):
            fail(evals, f"skill '{skill}' has no case that expects it to fire")
        elif not silenced.get(skill):
            fail(evals, f"skill '{skill}' has no case that expects it to stay silent")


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
    check_evals(plugin, {p.name for p in (plugin / "skills").glob("*") if p.is_dir()})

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
