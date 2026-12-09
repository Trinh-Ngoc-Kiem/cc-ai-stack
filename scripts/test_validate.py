"""Tests for validate.py: run with `python3 -m unittest discover -s scripts`."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


class ValidateBase(unittest.TestCase):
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
        env = {**os.environ, "VALIDATE_SKIP_EVAL_SETUP": "1"}
        return subprocess.run([sys.executable, str(script), str(self.root)], capture_output=True, text=True, env=env)

    def assert_fails(self, message):
        result = self.run_validate()
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn(message, result.stdout)


class ValidateTest(ValidateBase):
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


class EvalStructureTest(ValidateBase):
    """The structure of eval cases is checked on every pull request; the behaviour is run by hand."""

    def case(self, name="dev-bugfix-failing-test-first", plugin="cc"):
        return self.root / "plugins" / plugin / "evals" / name

    def edit_case(self, mutate, name="dev-bugfix-failing-test-first"):
        file = self.case(name) / "case.yaml"
        data = json.loads(file.read_text())
        mutate(data)
        file.write_text(json.dumps(data))

    def test_case_name_must_match_its_folder(self):
        self.edit_case(lambda d: d.update(name="other"))
        self.assert_fails("name must be 'dev-bugfix-failing-test-first'")

    def test_prompt_is_required(self):
        self.edit_case(lambda d: d["execution"].update(prompt=" "))
        self.assert_fails("execution.prompt is required")

    def test_unknown_grader_type(self):
        self.edit_case(lambda d: d["graders"][0].update(type="vibes"))
        self.assert_fails("unknown grader type 'vibes'")

    def test_grader_missing_a_field(self):
        self.edit_case(lambda d: d["graders"].append({"type": "llm", "name": "extra"}))
        self.assert_fails("grader 'extra' (llm) needs 'criteria'")

    def test_grader_names_must_be_unique(self):
        self.edit_case(lambda d: d["graders"].append(dict(d["graders"][0])))
        self.assert_fails("missing or repeated")

    def test_invalid_regex(self):
        self.edit_case(lambda d: d["graders"].append({"type": "regex", "name": "bad", "target": {"source": "file", "path": "x"}, "pattern": "("}))
        self.assert_fails("grader 'bad' pattern is not a valid regex")

    def test_invalid_tool_match_regex(self):
        self.edit_case(lambda d: d["graders"].append({"type": "tool_used", "name": "bad", "tool": "Bash", "min": 0, "input_match": "["}))
        self.assert_fails("grader 'bad' input_match is not a valid regex")

    def check_setup_of(self, name="dev-bugfix-failing-test-first"):
        (self.case(name) / ".check-setup").write_text("")

    def test_missing_setup_script(self):
        self.check_setup_of()
        (self.case() / "setup.sh").unlink()
        self.assert_fails("scaffold_script 'setup.sh' is missing")

    def test_setup_script_must_succeed(self):
        self.check_setup_of()
        (self.case() / "setup.sh").write_text("exit 3\n")
        self.assert_fails("exits 3")

    def test_unknown_skill_prefix(self):
        shutil.copytree(self.case(), self.root / "plugins/cc/evals/mystery-case")
        self.edit_case(lambda d: d.update(name="mystery-case"), "mystery-case")
        self.assert_fails("name must start with a skill name")

    def test_each_skill_needs_three_cases(self):
        shutil.rmtree(self.case("dev-bugfix-unclear-cause"))
        self.assert_fails("skill 'dev-bugfix' has 2 eval case(s)")

    def test_each_skill_needs_a_case_that_fires_it(self):
        for name in ("dev-bugfix-failing-test-first", "dev-bugfix-unclear-cause"):
            self.edit_case(lambda d: d.update(graders=[g for g in d["graders"] if g["type"] != "tool_used"]), name)
        self.assert_fails("skill 'dev-bugfix' has no case that expects it to fire")

    def test_each_skill_needs_a_case_that_keeps_it_silent(self):
        self.edit_case(lambda d: d.update(graders=[g for g in d["graders"] if g.get("max") != 0]), "dev-bugfix-not-for-feature")
        self.assert_fails("skill 'dev-bugfix' has no case that expects it to stay silent")

    def test_second_plugin_is_checked_too(self):
        shutil.rmtree(self.case("web-quality-no-frontend", "cc-quality"))
        self.assert_fails("skill 'web-quality' has 2 eval case(s)")

    def test_results_folder_is_ignored(self):
        (self.root / "plugins/cc/evals/results/run-1").mkdir(parents=True)
        result = self.run_validate()
        self.assertEqual(result.returncode, 0, result.stdout)


if __name__ == "__main__":
    unittest.main()
