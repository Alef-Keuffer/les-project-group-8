import contextlib
import io
import json
import tempfile
import textwrap
import unittest
from pathlib import Path

from traceability import build, main, render_markdown

STORY = """\
---
id: US58
title: Confirm my email
epic: E1
outcome: O1
issue: 472
route: /signup
amends: [1.1]
manual:
  58.3: needs a real mailbox on another device
---

# US58: Confirm my email

## Acceptance criteria

| AC   | Given | When | Then |
| ---- | ----- | ---- | ---- |
| 58.1 | a | b | c |
| 58.2 | a | b | c |
| 58.3 | a | b | c |
"""

LEGACY = """\
---
id: US1
title: Sign up
epic: E1
status: Done
---

# US1: Sign up

## Acceptance criteria

| AC | Given | When | Then |
| -- | ----- | ---- | ---- |
| ~~1.1~~ | a | b | c Superseded by 58.1 ([US58](US58.md)). |
| 1.2 | a | b | c |
"""

BACKEND_TEST = """\
import pytest


@pytest.mark.ac("58.1", "1.2")
def test_sign_up_sends_mail(client):
    pass


@pytest.mark.no_ac("helper check")
def test_other():
    pass
"""

E2E_SPEC = """\
test('58.2 a known email sees the same page', { tag: '@ac:58.2' }, async ({ page }) => {});
test('no ac here', { annotation: { type: 'no-ac', description: 'x' } }, async () => {});
"""

JUNIT_BACKEND = """\
<testsuites><testsuite name="pytest">
  <testcase classname="tests.acceptance.test_us58" name="test_sign_up_sends_mail">
    <properties><property name="ac" value="58.1"/><property name="ac" value="1.2"/></properties>
  </testcase>
  <testcase classname="tests.acceptance.test_us58" name="test_other"/>
</testsuite></testsuites>
"""

JUNIT_E2E_FAILED = """\
<testsuites><testsuite name="signup.spec.ts">
  <testcase classname="signup.spec.ts" name="58.2 a known email sees the same page">
    <properties><property name="ac" value="58.2"/></properties>
    <failure message="boom"/>
  </testcase>
</testsuite></testsuites>
"""


class TraceabilityTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.write("docs/stories/US58.md", STORY)
        self.write("docs/stories/US1.md", LEGACY)
        self.write("docs/stories/README.md", "# not a story\n")
        self.write("backend/tests/acceptance/test_us58.py", BACKEND_TEST)
        self.write("frontend/e2e/signup.spec.ts", E2E_SPEC)

    def write(self, path, text):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(textwrap.dedent(text))
        return file

    def build(self, **junit):
        return build(self.root, {suite: {"path": self.write(f"junit-{suite}.xml", xml)} for suite, xml in junit.items()})

    def ac(self, report, ac_id):
        return next(ac for story in report["stories"] for ac in story["acs"] if ac["id"] == ac_id)

    def test_consistent_stories_and_tests_have_no_errors(self):
        self.assertEqual(self.build()["errors"], [])

    def test_a_test_naming_an_unknown_ac_fails(self):
        self.write("frontend/e2e/bad.spec.ts", "test('99.1 x', { tag: '@ac:99.1' }, async () => {});\n")
        self.assertEqual(self.build()["errors"], ["frontend/e2e/bad.spec.ts › 99.1 x names unknown AC 99.1"])

    def test_a_test_naming_a_superseded_ac_fails(self):
        self.write("backend/tests/acceptance/test_old.py", '@pytest.mark.ac("1.1")\ndef test_old():\n    pass\n')
        self.assertEqual(
            self.build()["errors"],
            ["backend/tests/acceptance/test_old.py::test_old names superseded AC 1.1"],
        )

    def e2e_tests(self, spec):
        """{ac_id: [e2e test names]} once the fixture spec is replaced by spec."""
        self.write("frontend/e2e/signup.spec.ts", spec)
        report = self.build()
        found = {
            ac["id"]: [test["name"] for test in ac["tests"] if test["suite"] == "e2e"]
            for story in report["stories"] for ac in story["acs"]
        }
        return {ac_id: names for ac_id, names in found.items() if names}

    def test_commented_out_playwright_tests_are_ignored(self):
        spec = (
            "// test('58.1 line comment', { tag: '@ac:58.1' }, async () => {});\n"
            "/* test('58.2 block comment', { tag: '@ac:58.2' }, async () => {}); */\n"
            "test('58.3 kept // not a comment', { tag: '@ac:58.3' }, async () => {});\n"
        )
        self.assertEqual(self.e2e_tests(spec), {"58.3": ["frontend/e2e/signup.spec.ts › 58.3 kept // not a comment"]})

    def test_a_playwright_test_call_wrapped_over_lines_is_read(self):
        spec = "test(\n  '58.2 wrapped',\n  {\n    tag: ['@ac:58.2', '@ac:58.3'],\n  },\n  async ({ page }) => {},\n);\n"
        wrapped = ["frontend/e2e/signup.spec.ts › 58.2 wrapped"]
        self.assertEqual(self.e2e_tests(spec), {"58.2": wrapped, "58.3": wrapped})

    def test_a_describe_tag_applies_to_the_tests_inside(self):
        spec = (
            "test.describe('sign up', { tag: '@ac:58.1' }, () => {\n"
            "  test('one', async () => {});\n"
            "  test('two', { tag: '@ac:58.2' }, async () => {});\n"
            "});\n"
            "test('outside', async () => {});\n"
        )
        one, two = "frontend/e2e/signup.spec.ts › sign up › one", "frontend/e2e/signup.spec.ts › sign up › two"
        self.assertEqual(self.e2e_tests(spec), {"58.1": [one, two], "58.2": [two]})

    def backend_tests(self, source):
        """{ac_id: [backend test names]} once the fixture test module is replaced by source."""
        self.write("backend/tests/acceptance/test_us58.py", source)
        found = {
            ac["id"]: [test["name"] for test in ac["tests"] if test["suite"] == "backend"]
            for story in self.build()["stories"] for ac in story["acs"]
        }
        return {ac_id: names for ac_id, names in found.items() if names}

    def test_a_pytestmark_list_marks_every_test_in_the_module(self):
        source = 'import pytest\npytestmark = [pytest.mark.usefixtures("db"), pytest.mark.ac("58.1")]\ndef test_a():\n    pass\n'
        self.assertEqual(self.backend_tests(source), {"58.1": ["backend/tests/acceptance/test_us58.py::test_a"]})

    def test_pytest_param_marks_name_acs_of_their_test(self):
        source = (
            "import pytest\n"
            "@pytest.mark.parametrize('x', [\n"
            "    pytest.param(1, marks=pytest.mark.ac('58.1')),\n"
            "    pytest.param(2, marks=[pytest.mark.ac('58.2')]),\n"
            "])\n"
            "def test_p(x):\n"
            "    pass\n"
        )
        name = "backend/tests/acceptance/test_us58.py::test_p"
        self.assertEqual(self.backend_tests(source), {"58.1": [name], "58.2": [name]})

    def test_a_junit_test_naming_an_unknown_ac_fails(self):
        xml = '<testsuite><testcase classname="x" name="t"><properties><property name="ac" value="7.7"/></properties></testcase></testsuite>'
        self.assertIn("x::t names unknown AC 7.7", self.build(backend=xml)["errors"])

    def test_a_story_missing_a_required_field_fails(self):
        self.write("docs/stories/US2.md", "---\nid: US2\nepic: E1\nissue: 9\n---\n")
        self.assertEqual(self.build()["errors"], ["docs/stories/US2.md: missing required field title"])

    def test_a_new_story_without_an_issue_yet_is_valid(self):
        self.write("docs/stories/US3.md", "---\nid: US3\ntitle: t\nepic: E1\n---\n")
        self.assertEqual(self.build()["errors"], [])

    def test_an_ac_id_cell_that_is_not_a_valid_id_fails(self):
        self.write("docs/stories/US1.md", LEGACY + "| ~~ 1.3 ~~ | a | b | c |\n| **1.4** | a | b | c |\n")
        self.assertEqual(
            self.build()["errors"],
            [
                "docs/stories/US1.md: AC id cell '~~ 1.3 ~~' is not an id like 1.4 or ~~1.4~~",
                "docs/stories/US1.md: AC id cell '**1.4**' is not an id like 1.4 or ~~1.4~~",
            ],
        )

    def test_an_ac_id_of_another_story_fails(self):
        self.write("docs/stories/US1.md", LEGACY + "| 59.1 | a | b | c |\n")
        self.assertEqual(self.build()["errors"], ["docs/stories/US1.md: AC 59.1 does not belong to US1"])

    def test_an_ac_id_in_two_stories_fails(self):
        self.write("docs/stories/US1.md", LEGACY + "| 1.2 | a | b | c |\n")
        self.write("docs/stories/US2.md", "---\nid: US2\ntitle: t\nepic: E1\n---\n## Acceptance criteria\n| 58.1 | a |\n")
        self.assertEqual(
            self.build()["errors"],
            [
                "docs/stories/US1.md: AC 1.2 is listed twice",
                "docs/stories/US2.md: AC 58.1 does not belong to US2",
                "docs/stories/US58.md: AC 58.1 is also in docs/stories/US2.md",
            ],
        )

    def test_an_untested_ac_is_a_gap_not_an_error(self):
        report = self.build()
        self.assertEqual(report["errors"], [])
        self.assertEqual(self.ac(report, "58.3")["tests"], [])
        self.assertIn("58.3", [gap["ac"] for gap in report["gaps"]])

    def test_a_manual_reason_shows_on_the_gap(self):
        report = self.build()
        self.assertEqual(self.ac(report, "58.3")["manual"], "needs a real mailbox on another device")
        self.assertIn("needs a real mailbox on another device", render_markdown(report))

    def test_a_superseded_ac_is_not_a_gap(self):
        self.assertNotIn("1.1", [gap["ac"] for gap in self.build()["gaps"]])

    def test_an_obsolete_legacy_story_has_no_gaps(self):
        self.write("docs/stories/US4.md", LEGACY.replace("US1", "US4").replace("Done", "Obsolete").replace("1.", "4."))
        self.assertNotIn("4.2", [gap["ac"] for gap in self.build()["gaps"]])

    def test_tests_without_junit_have_no_result_yet(self):
        report = self.build()
        self.assertEqual(
            self.ac(report, "58.1")["tests"],
            [{"suite": "backend", "name": "backend/tests/acceptance/test_us58.py::test_sign_up_sends_mail", "result": "no result yet"}],
        )

    def test_junit_results_replace_the_scanned_tests_of_their_suite(self):
        report = self.build(backend=JUNIT_BACKEND, e2e=JUNIT_E2E_FAILED)
        self.assertEqual(
            self.ac(report, "1.2")["tests"],
            [{"suite": "backend", "name": "tests.acceptance.test_us58::test_sign_up_sends_mail", "result": "passed"}],
        )
        self.assertEqual(self.ac(report, "58.2")["tests"][0]["result"], "failed")

    def test_the_markdown_matrix_lists_story_ac_test_and_result(self):
        markdown = render_markdown(self.build(backend=JUNIT_BACKEND))
        self.assertIn("| US58 | 58.1 | `tests.acceptance.test_us58::test_sign_up_sends_mail` | passed |", markdown)
        self.assertIn("| US58 | 58.2 | `frontend/e2e/signup.spec.ts › 58.2 a known email sees the same page` | no result yet |", markdown)

    def test_json_carries_story_frontmatter_and_where_each_suite_came_from(self):
        out = self.root / "matrix.json"
        self.write("junit-backend.xml", JUNIT_BACKEND)
        argv = [
            "--json", str(out), "--key", "abc123",
            "--junit", f"backend={self.root / 'junit-backend.xml'}", "--run", "backend=987:f00d",
        ]
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(main(argv, root=self.root), 0)
        report = json.loads(out.read_text())
        us58 = next(story for story in report["stories"] if story["id"] == "US58")
        self.assertEqual(
            {k: us58["frontmatter"].get(k) for k in ("outcome", "epic", "status", "route", "amends", "issue")},
            {"outcome": "O1", "epic": "E1", "status": None, "route": "/signup", "amends": "[1.1]", "issue": "472"},
        )
        self.assertEqual(report["junit"], {"backend": {"key": "abc123", "run_id": "987", "head_sha": "f00d"}})

    def test_the_markdown_names_the_run_and_commit_each_suite_came_from(self):
        junit = {"backend": {"path": self.write("j.xml", JUNIT_BACKEND), "key": "k", "run_id": "987", "head_sha": "f00d"}}
        self.assertIn("backend results: run 987 at f00d (key k).", render_markdown(build(self.root, junit)))


def story(n, outcome="O1", issue=None, status=None):
    """A minimal story file for USn, with no ACs."""
    lines = ["---", f"id: US{n}", "title: t", "epic: E1"]
    lines += [f"outcome: {outcome}"] if outcome else []
    lines += [f"issue: {issue}"] if issue else []
    lines += [f"status: {status}"] if status else []
    return "\n".join(lines + ["---", ""])


def issue(state="OPEN", reason=None, labels=(), board=None):
    """An issue as fetch_issues returns it; board is its Status on the current iteration's project, or None."""
    return {"state": state, "state_reason": reason, "labels": list(labels), "board_status": board}


class StatusTest(unittest.TestCase):
    """Derived story status (grilling Q15, Q26) and MVP progress (Q2, Q25)."""

    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        (self.root / "docs/stories").mkdir(parents=True)

    def statuses(self, files, issues):
        for n, text in files.items():
            (self.root / f"docs/stories/US{n}.md").write_text(text)
        self.report = build(self.root, {}, issues)
        return {s["id"]: s["status"] for s in self.report["stories"]}

    def status(self, found):
        return self.statuses({1: story(1, issue=10)}, {10: found})["US1"]

    def test_closed_as_completed_is_done(self):
        self.assertEqual(self.status(issue("CLOSED", "COMPLETED")), "Done")

    def test_closed_as_not_planned_is_obsolete(self):
        self.assertEqual(self.status(issue("CLOSED", "NOT_PLANNED")), "Obsolete")

    def test_open_on_the_current_board_takes_its_status(self):
        self.assertEqual(self.status(issue(board="To do")), "Next")
        self.assertEqual(self.status(issue(board="In progress")), "In progress")
        self.assertEqual(self.status(issue(board="In review")), "In progress")

    def test_open_on_no_iteration_board_is_later(self):
        self.assertEqual(self.status(issue(board=None)), "Later")

    def test_stretch_is_later_even_on_the_current_board(self):
        self.assertEqual(self.status(issue(labels=["user-story", "stretch"], board="In progress")), "Later")

    def test_a_legacy_story_keeps_its_frozen_status(self):
        self.assertEqual(self.statuses({1: story(1, status="Done")}, {})["US1"], "Done")

    def test_the_issue_wins_over_a_frozen_status(self):
        self.assertEqual(self.statuses({1: story(1, issue=10, status="Done")}, {10: issue(board="To do")})["US1"], "Next")

    def test_a_story_whose_issue_was_not_read_is_unknown(self):
        self.assertEqual(self.statuses({1: story(1, issue=10)}, {})["US1"], "Unknown")

    def test_an_issue_closed_as_not_planned_leaves_no_gaps(self):
        (self.root / "docs/stories/US1.md").write_text(story(1, issue=10) + "## Acceptance criteria\n| 1.1 | a |\n")
        self.assertEqual(build(self.root, {}, {10: issue("CLOSED", "NOT_PLANNED")})["gaps"], [])

    def test_progress_counts_done_over_in_scope_stories_per_outcome(self):
        files = {
            1: story(1, "O1", status="Done"),
            2: story(2, "O1", issue=2),  # Next: in scope, not done
            3: story(3, "O1", status="Obsolete"),  # out: Obsolete
            4: story(4, "O2", status="Later"),  # out: Later
            5: story(5, "O2", issue=5),  # out: stretch, even when closed
            6: story(6, None, status="Done"),  # out: no outcome
            7: story(7, "O2", issue=7),  # Done
        }
        self.statuses(files, {
            2: issue(board="To do"),
            5: issue("CLOSED", "COMPLETED", labels=["stretch"]),
            7: issue("CLOSED", "COMPLETED"),
        })
        self.assertEqual(self.report["progress"], {
            "overall": {"done": 2, "total": 3},
            "outcomes": {"O1": {"done": 1, "total": 2}, "O2": {"done": 1, "total": 1}},
        })

    def test_the_markdown_shows_progress_as_stories_and_each_status(self):
        self.statuses({1: story(1, status="Done"), 2: story(2, "O2", issue=2)}, {2: issue(board="In progress")})
        markdown = render_markdown(self.report)
        self.assertIn("MVP progress: 1 of 2 stories Done.", markdown)
        self.assertIn("| O1 | 1 of 1 stories |", markdown)
        self.assertIn("| O2 | 0 of 1 stories |", markdown)
        self.assertIn("| US2 | t | O2 | In progress |", markdown)


if __name__ == "__main__":
    unittest.main()
