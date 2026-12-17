import json
import tempfile
import unittest
from pathlib import Path

import product_increment
from publish_views import main

REPO = "MESW-LES-2627/les-project-group-8"
SHA = "0123456789abcdef0123456789abcdef01234567"
RUN = "https://github.com/MESW-LES-2627/les-project-group-8/actions/runs/42"


def story(story_id, title, epic, status, outcome="O1", issue=None):
    frontmatter = {"id": story_id, "title": title, "epic": epic, "outcome": outcome}
    if issue:
        frontmatter["issue"] = issue
    return {"id": story_id, "title": title, "frontmatter": frontmatter, "status": status, "stretch": False, "acs": []}


# The shape `scripts/traceability.py --json` writes (docs/pipeline.md#the-json-output).
REPORT = {
    "stories": [
        story("US1", "Create an account", "E1", "Done"),
        story("US58", "Confirm my email", "E1", "In progress", issue="472"),
        story("US7", "Create a pool", "E2", "Done", outcome="O2"),
    ],
    "progress": {
        "available": True,
        "overall": {"done": 2, "total": 3, "unknown": 0},
        "outcomes": {"O1": {"done": 1, "total": 2, "unknown": 0}, "O2": {"done": 1, "total": 1, "unknown": 0}},
    },
    "gaps": [],
    "errors": [],
    "junit": {"backend": {"key": "k1", "run_id": "41", "head_sha": "fedcba"}},
}


class PublishViewsTest(unittest.TestCase):
    def publish(self, report=REPORT, ref="iter-4"):
        work = Path(tempfile.mkdtemp())
        (work / "traceability.json").write_text(json.dumps(report))
        out = work / "site"
        status = main([str(work / "traceability.json"), str(out), "--ref", ref, "--sha", SHA, "--run-url", RUN, "--repo", REPO])
        self.assertEqual(status, 0)
        return out

    def test_the_badge_shows_mvp_progress_as_stories(self):
        svg = (self.publish() / "badge.svg").read_text()
        self.assertIn("MVP progress", svg)
        self.assertIn("2 of 3 stories", svg)
        self.assertNotIn("%", svg)

    def test_the_badge_shows_no_figure_while_a_story_is_unknown(self):
        unknown = {**REPORT, "progress": {**REPORT["progress"], "available": False,
                                          "overall": {"done": 1, "total": 3, "unknown": 1}}}
        svg = (self.publish(unknown) / "badge.svg").read_text()
        self.assertIn("not available", svg)
        self.assertNotIn("1 of 3", svg)

    def test_the_release_body_names_the_ref_commit_and_run(self):
        body = (self.publish() / "views.md").read_text()
        first = body.splitlines()[0]
        self.assertIn("`iter-4`", first)
        self.assertIn(SHA, first)
        self.assertIn(RUN, first)
        self.assertIn("backend results: run 41 at fedcba (key k1).", body)

    def test_the_release_body_links_the_claim_and_the_changes_since_the_last_iteration(self):
        body = (self.publish() / "views.md").read_text()
        self.assertIn(f"https://github.com/{REPO}/blob/iter-4/docs/iterations/4/CLAIM.md", body)
        self.assertIn(f"https://github.com/{REPO}/compare/iter-3...iter-4", body)

    def test_the_first_iteration_and_staging_have_no_compare_link(self):
        self.assertNotIn("/compare/", (self.publish(ref="iter-0") / "views.md").read_text())
        staging = (self.publish(ref="staging") / "views.md").read_text()
        self.assertNotIn("/compare/", staging)
        self.assertNotIn("CLAIM.md", staging)

    def test_the_story_index_escapes_pipes_in_every_frontmatter_cell(self):
        piped = {**REPORT, "stories": [story("US1", "t", "E|1", "Done", outcome="O|1")]}
        body = (self.publish(piped) / "views.md").read_text()
        self.assertIn("| E\\|1 | O\\|1 | Done |", body)
        self.assertIn("| E\\|1 | 1 of 1 stories |", body)

    def test_the_release_body_has_progress_matrix_story_index_and_epic_map(self):
        body = (self.publish() / "views.md").read_text()
        for heading in ("## MVP progress", "## AC-to-test matrix", "## Story index", "## Epic map"):
            self.assertIn(heading, body)
        self.assertIn(f"[US58](https://github.com/{REPO}/blob/iter-4/docs/stories/US58.md)", body)
        self.assertIn("| US58 | Confirm my email | E1 | O1 | In progress | #472 |", body.replace(
            f"[US58](https://github.com/{REPO}/blob/iter-4/docs/stories/US58.md)", "US58"))
        epics = body.split("## Epic map", 1)[1]
        self.assertIn("| E1 | 1 of 2 stories | [US1]", epics)
        self.assertIn("| E2 | 1 of 1 stories | [US7]", epics)

    def test_the_product_increment_comes_before_the_matrix_and_the_index_links_it(self):
        work = Path(tempfile.mkdtemp())
        (work / "traceability.json").write_text(json.dumps(REPORT))
        out = work / "site"
        product_increment.main([str(work / "traceability.json"), str(out), "--ref", "iter-4", "--repo", REPO])
        main([str(work / "traceability.json"), str(out), "--ref", "iter-4", "--sha", SHA, "--run-url", RUN, "--repo", REPO])
        body = (out / "views.md").read_text()
        self.assertLess(body.index("## Product Increment"), body.index("## AC-to-test matrix"))
        self.assertEqual(body.count("MVP progress: 2 of 3 stories Done."), 1)
        self.assertEqual(body.count("| Outcome | Done |"), 1)
        self.assertNotIn("## MVP progress", body)
        self.assertLess(body.index("## Product Increment"), body.index("<summary>Story status</summary>"))
        page = (out / "index.html").read_text()
        self.assertIn('href="increment.md"', page)
        self.assertIn('href="increment.json"', page)

    def test_without_a_product_increment_the_views_are_unchanged(self):
        out = self.publish()
        self.assertNotIn("Product Increment", (out / "views.md").read_text())
        self.assertNotIn("increment", (out / "index.html").read_text())

    def test_the_pages_directory_links_every_file(self):
        out = self.publish()
        self.assertEqual(json.loads((out / "traceability.json").read_text()), REPORT)
        page = (out / "index.html").read_text()
        for name in ("views.md", "badge.svg", "traceability.json"):
            self.assertIn(f'href="{name}"', page)
        self.assertIn("iter-4", page)
        self.assertIn(RUN, page)

    def test_the_pages_directory_links_views_another_generator_wrote_there_first(self):
        work = Path(tempfile.mkdtemp())
        (work / "traceability.json").write_text(json.dumps(REPORT))
        (work / "site").mkdir()
        (work / "site" / "backlog.md").write_text("## Iteration backlog\n")
        main([str(work / "traceability.json"), str(work / "site"), "--ref", "staging", "--sha", SHA, "--run-url", RUN,
              "--repo", REPO])
        self.assertIn('href="backlog.md"', (work / "site" / "index.html").read_text())


if __name__ == "__main__":
    unittest.main()
