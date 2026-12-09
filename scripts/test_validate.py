"""Tests for validate.py: run with `python3 -m unittest discover -s scripts`."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


class ValidateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        for name in (".claude-plugin", "plugins"):
            shutil.copytree(REPO / name, self.root / name)
        self.skill = self.root / "plugins/cc/skills/dev-bugfix/SKILL.md"

    def tearDown(self):
        self.tmp.cleanup()

    def run_validate(self):
        script = REPO / "scripts/validate.py"
        return subprocess.run([sys.executable, str(script), str(self.root)], capture_output=True, text=True)

    def assert_fails(self, message):
        result = self.run_validate()
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn(message, result.stdout)

    def edit(self, old, new):
        self.skill.write_text(self.skill.read_text().replace(old, new, 1))

    def test_repository_is_valid(self):
        result = self.run_validate()
        self.assertEqual(result.returncode, 0, result.stdout)

    def test_name_mismatch(self):
        self.edit("name: dev-bugfix", "name: other")
        self.assert_fails("name must be 'dev-bugfix'")

    def test_missing_frontmatter(self):
        self.edit("---\n", "")
        self.assert_fails("missing frontmatter")

    def test_colon_in_description(self):
        self.edit("description: ", "description: Note: ")
        self.assert_fails("must not contain ': '")

    def test_description_too_long(self):
        self.edit("description: ", "description: " + "x" * 1100)
        self.assert_fails("max 1024")

    def test_skill_too_long(self):
        self.skill.write_text(self.skill.read_text() + "line\n" * 101)
        self.assert_fails("longer than 100 lines")

    def test_missing_next_step_pointer(self):
        self.edit("next/references/transitions.md", "elsewhere.md")
        self.assert_fails("must point to")

    def test_broken_reference(self):
        (self.root / "plugins/cc/skills/dev-deploy/references/verification.md").unlink()
        self.assert_fails("broken reference")

    def edit_table(self, old, new):
        table = self.root / "plugins/cc/skills/next/references/transitions.md"
        table.write_text(table.read_text().replace(old, new, 1))

    def test_unknown_command_in_main_table(self):
        self.edit_table("`/cc:dev-review` |", "`/cc:missing` |")
        self.assert_fails("'/cc:missing' has no skill")

    def test_planned_command_may_have_no_skill(self):
        table = self.root / "plugins/cc/skills/next/references/transitions.md"
        table.write_text(table.read_text() + "\n## Later\n\n| a | b |\n|---|---|\n| x | `/cc:not-yet` |\n")
        result = self.run_validate()
        self.assertEqual(result.returncode, 0, result.stdout)

    def test_main_table_heading_required(self):
        self.edit_table("## Transitions", "## Steps")
        self.assert_fails("no '## Transitions' section")

    def test_invalid_json(self):
        (self.root / "plugins/cc/.claude-plugin/plugin.json").write_text("{")
        self.assert_fails("invalid or missing JSON")

    def test_hook_script_missing(self):
        (self.root / "plugins/cc/hooks/scripts/guard.mjs").unlink()
        self.assert_fails("missing script 'hooks/scripts/guard.mjs'")

    def test_hook_unknown_event(self):
        path = self.root / "plugins/cc/hooks/hooks.json"
        path.write_text(path.read_text().replace("PreToolUse", "BeforeTool"))
        self.assert_fails("unknown hook event 'BeforeTool'")

    def test_hook_external_import_and_shebang(self):
        script = self.root / "plugins/cc/hooks/scripts/format.mjs"
        script.write_text("import yaml from 'yaml';\n")
        self.assert_fails("external import 'yaml'")
        self.assert_fails("missing node shebang")

    def test_plugin_name_differs(self):
        path = self.root / "plugins/cc/.claude-plugin/plugin.json"
        path.write_text(json.dumps({"name": "zz"}))
        self.assert_fails("differs from marketplace entry")


if __name__ == "__main__":
    unittest.main()
