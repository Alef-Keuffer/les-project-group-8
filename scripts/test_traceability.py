import tempfile
import textwrap
import unittest
from pathlib import Path

from traceability import build, render_markdown

STORY = """\
---
id: US58
title: Confirm my email
epic: E1
issue: 472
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
        return build(self.root, {suite: self.write(f"junit-{suite}.xml", xml) for suite, xml in junit.items()})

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

    def test_a_junit_test_naming_an_unknown_ac_fails(self):
        xml = '<testsuite><testcase classname="x" name="t"><properties><property name="ac" value="7.7"/></properties></testcase></testsuite>'
        self.assertIn("x::t names unknown AC 7.7", self.build(backend=xml)["errors"])

    def test_a_story_missing_a_required_field_fails(self):
        self.write("docs/stories/US2.md", "---\nid: US2\nepic: E1\nissue: 9\n---\n")
        self.assertEqual(self.build()["errors"], ["docs/stories/US2.md: missing required field title"])

    def test_a_story_without_issue_or_legacy_status_fails(self):
        self.write("docs/stories/US3.md", "---\nid: US3\ntitle: t\nepic: E1\n---\n")
        self.assertEqual(self.build()["errors"], ["docs/stories/US3.md: missing required field issue"])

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


if __name__ == "__main__":
    unittest.main()
