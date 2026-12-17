import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from subprocess import CompletedProcess
from unittest import mock

from product_increment import fetch_board, fetch_gallery, increment, main, render

REPO = "MESW-LES-2627/les-project-group-8"
GALLERY_SHA = "ea489a8e9dc57bd238ceefe08313a16365a5cfaa"


def story(story_id, title, status, outcome="O1", issue=None, route=None):
    frontmatter = {"id": story_id, "title": title, "epic": "E1", "outcome": outcome}
    if issue:
        frontmatter["issue"] = issue
    if route:
        frontmatter["route"] = route
    return {"id": story_id, "title": title, "frontmatter": frontmatter, "status": status, "stretch": False, "acs": []}


# The shape `scripts/traceability.py --json` writes (docs/pipeline.md#the-json-output).
REPORT = {
    "stories": [
        story("US1", "Create an account", "Done"),
        story("US46", "Lock picks", "Done", outcome="O2", issue="408", route="/pools/{id}"),
        story("US58", "Confirm my email", "In progress", issue="472"),
        story("US60", "A story on an older board", "Done", issue="500"),
    ],
    "progress": {
        "available": True,
        "overall": {"done": 3, "total": 4, "unknown": 0},
        "outcomes": {"O1": {"done": 2, "total": 3, "unknown": 0}, "O2": {"done": 1, "total": 1, "unknown": 0}},
    },
    "gaps": [], "errors": [], "junit": {},
}
# What fetch_board gives: the board read, the story issues on it, and each one's open `debt` sub-issues.
BOARD = {
    "board": "Group 8 — Iteration 4",
    "url": "https://github.com/orgs/MESW-LES-2627/projects/27",
    "issues": ["408", "472"],
    "debt": {"408": [{"number": 601, "title": "Locking races | a Pick save"}], "472": []},
}
GALLERY = {"sha": GALLERY_SHA, "ids": ["US1", "US46"]}


class IncrementTest(unittest.TestCase):
    def delivered(self, board=BOARD, gallery=GALLERY, ref="iter-4"):
        return increment(REPORT, board, gallery, ref, REPO)

    def test_delivered_lists_the_stories_on_the_iteration_board_with_their_derived_status(self):
        rows = self.delivered()["delivered"]
        self.assertEqual([(row["id"], row["status"]) for row in rows], [("US46", "Done"), ("US58", "In progress")])

    def test_a_story_dropped_from_the_iteration_leaves_the_increment(self):
        # US36 and US43 stayed on the Iteration 4 board after they went Obsolete (#649).
        report = {**REPORT, "stories": REPORT["stories"] + [story("US36", "Approval-only Pools", "Obsolete", issue="344")]}
        board = {**BOARD, "issues": BOARD["issues"] + ["344"]}
        rows = increment(report, board, GALLERY, "iter-4", REPO)["delivered"]
        self.assertEqual([row["id"] for row in rows], ["US46", "US58"])

    def test_a_row_takes_its_route_from_the_story_file_and_its_gif_from_the_gallery_by_id(self):
        us46, us58 = self.delivered()["delivered"]
        self.assertEqual(us46["route"], "/pools/{id}")
        self.assertEqual(us46["gif"], f"https://github.com/{REPO}/raw/{GALLERY_SHA}/stories/US46.gif")
        self.assertIsNone(us58["route"])
        self.assertIsNone(us58["gif"])

    def test_a_row_names_its_open_debt_sub_issues(self):
        us46, us58 = self.delivered()["delivered"]
        self.assertEqual(us46["debt"], [{"number": 601, "title": "Locking races | a Pick save"}])
        self.assertEqual(us58["debt"], [])

    def test_the_gallery_read_is_kept_for_the_site_even_without_a_board(self):
        self.assertEqual(self.delivered(board=None)["gifs"], GALLERY)
        self.assertIsNone(self.delivered(gallery=None)["gifs"])

    def test_with_no_board_read_the_table_is_not_available_but_progress_still_is(self):
        result = self.delivered(board=None, gallery=None)
        self.assertIsNone(result["delivered"])
        self.assertEqual(result["progress"], REPORT["progress"])


class RenderTest(unittest.TestCase):
    def markdown(self, board=BOARD, gallery=GALLERY, report=REPORT, ref="iter-4"):
        return render(increment(report, board, gallery, ref, REPO))

    def test_the_block_comes_first_and_the_table_is_under_see_more(self):
        md = self.markdown()
        block, more = md.split("<details>", 1)
        self.assertTrue(block.startswith("## Product Increment"))
        self.assertIn("MVP progress: 3 of 4 stories Done.", block)
        self.assertIn(f"| [O2](https://github.com/{REPO}/blob/iter-4/docs/mvp.md#o2) | 1 of 1 stories |", block)
        self.assertIn("<summary>See more: Delivered in `iter-4`</summary>", more)
        self.assertNotIn("Delivered in", block)

    def test_a_row_shows_story_issue_outcome_status_route_gif_and_escaped_debt(self):
        md = self.markdown()
        self.assertIn(
            f"| [US46: Lock picks](https://github.com/{REPO}/blob/iter-4/docs/stories/US46.md), "
            f"[#408](https://github.com/{REPO}/issues/408) | O2 | Done | `/pools/{{id}}` | "
            f"[GIF](https://github.com/{REPO}/raw/{GALLERY_SHA}/stories/US46.gif) | "
            f"[#601](https://github.com/{REPO}/issues/601) Locking races \\| a Pick save |", md)
        self.assertIn("| O1 | In progress | none | none | None |", md)

    def test_the_table_names_the_board_and_the_gallery(self):
        md = self.markdown()
        self.assertIn(f"[Group 8 — Iteration 4]({BOARD['url']})", md)
        self.assertIn(f"https://github.com/{REPO}/blob/{GALLERY_SHA}/stories/README.md", md)

    def test_progress_not_available_shows_no_figure(self):
        unknown = {**REPORT, "progress": {"available": False, "overall": {"done": 1, "total": 4, "unknown": 2},
                                          "outcomes": {"O1": {"done": 1, "total": 3, "unknown": 2}}}}
        md = self.markdown(report=unknown)
        self.assertIn("MVP progress is not available", md)
        self.assertNotIn("1 of 4", md)

    def test_an_unread_board_says_so_instead_of_an_empty_table(self):
        md = self.markdown(board=None, gallery=None)
        self.assertIn("Not available: the iteration board could not be read", md)
        self.assertNotIn("| Story |", md)


def respond(*outputs):
    """A fake subprocess.run that answers each gh call in turn."""
    answers = iter(outputs)

    def run(args, **_):
        stdout, code = next(answers)
        return CompletedProcess(args, code, stdout, "")
    return run


def gh_issue(boards, subs=()):
    return {
        "projectItems": {"nodes": [{"project": {"number": n}} for n in boards]},
        "subIssues": {"nodes": [
            {"number": n, "title": t, "state": state, "labels": {"nodes": [{"name": name} for name in labels]}}
            for n, t, state, labels in subs
        ]},
    }


PROJECTS = [
    {"number": 26, "title": "Group 8 — Iteration 3", "closed": True, "url": "https://github.com/orgs/o/projects/26"},
    {"number": 27, "title": "Group 8 — Iteration 4", "closed": False, "url": "https://github.com/orgs/o/projects/27"},
    {"number": 8, "title": "Group 8 — Backlog", "closed": False, "url": "https://github.com/orgs/o/projects/8"},
]


class FetchTest(unittest.TestCase):
    def fetch_board(self, iteration, outputs):
        warnings = io.StringIO()
        with mock.patch("product_increment.subprocess.run", side_effect=respond(*outputs)), \
                contextlib.redirect_stderr(warnings):
            return fetch_board(["1", "2"], "o/r", iteration), warnings.getvalue()

    def answer(self, issues):
        """One stdout that answers both calls: the story issues, then the board lookup."""
        projects = {"pageInfo": {"hasNextPage": False}, "nodes": PROJECTS}
        return json.dumps({"data": {"organization": {"projectsV2": projects}, "repository": issues}}), 0

    def test_a_tag_reads_its_own_iterations_board_even_when_closed(self):
        issues = {"i1": gh_issue([26], [(9, "debt", "OPEN", ["debt"]), (10, "done debt", "CLOSED", ["debt"]),
                                        (11, "a task", "OPEN", [])]),
                  "i2": gh_issue([27])}
        board, _ = self.fetch_board(3, [self.answer(issues)] * 2)
        self.assertEqual(board["board"], "Group 8 — Iteration 3")
        self.assertEqual(board["issues"], ["1"])
        self.assertEqual(board["debt"]["1"], [{"number": 9, "title": "debt"}])

    def test_staging_reads_the_open_iteration_board(self):
        board, _ = self.fetch_board(None, [self.answer({"i1": gh_issue([26]), "i2": gh_issue([27, 8])})] * 2)
        self.assertEqual((board["board"], board["issues"]), ("Group 8 — Iteration 4", ["2"]))

    def test_an_unreadable_github_gives_no_board_and_a_warning(self):
        board, warnings = self.fetch_board(4, [('{"message":"Bad credentials"}', 1)])
        self.assertIsNone(board)
        self.assertIn("::warning::", warnings)
        self.assertIn("Bad credentials", warnings)

    def test_a_missing_issue_drops_its_row_and_keeps_the_others(self):
        body = json.loads(self.answer({"i1": None, "i2": gh_issue([27])})[0])
        body["errors"] = [{"type": "NOT_FOUND", "message": "Could not resolve to an Issue with the number of 1."}]
        board, warnings = self.fetch_board(4, [(json.dumps(body), 1), self.answer({})])
        self.assertEqual((board["issues"], list(board["debt"])), (["2"], ["2"]))
        self.assertEqual(warnings.count("::warning::"), 1)
        self.assertIn("Could not resolve to an Issue with the number of 1.", warnings)

    def test_no_story_issues_still_reads_the_board(self):
        calls = []

        def run(args, **_):
            calls.append(args[-1])
            return CompletedProcess(args, 0, self.answer({"id": "R_1"})[0], "")
        with mock.patch("product_increment.subprocess.run", side_effect=run):
            board = fetch_board([], "o/r", 4)
        self.assertIn('repository(owner: "o", name: "r") { id }', calls[0])
        self.assertEqual((board["board"], board["issues"], board["debt"]), ("Group 8 — Iteration 4", [], {}))

    def test_the_gallery_is_pinned_to_the_screenshots_commit(self):
        names = json.dumps([{"name": n} for n in ("README.md", "US1.gif", "US1.png", "US46.gif")])
        with mock.patch("product_increment.subprocess.run", side_effect=respond((GALLERY_SHA + "\n", 0), (names, 0))):
            self.assertEqual(fetch_gallery("o/r"), {"sha": GALLERY_SHA, "ids": ["US1", "US46"], "stills": ["US1"]})

    def test_no_gallery_gives_none_and_a_warning(self):
        warnings = io.StringIO()
        with mock.patch("product_increment.subprocess.run", side_effect=respond(('{"message":"Branch not found"}', 1))), \
                contextlib.redirect_stderr(warnings):
            self.assertIsNone(fetch_gallery("o/r"))
        self.assertIn("::warning::", warnings.getvalue())


class MainTest(unittest.TestCase):
    def test_writes_markdown_and_json_without_github(self):
        work = Path(tempfile.mkdtemp())
        (work / "traceability.json").write_text(json.dumps(REPORT))
        self.assertEqual(main([str(work / "traceability.json"), str(work / "out"), "--ref", "staging", "--repo", REPO]), 0)
        self.assertIn("## Product Increment", (work / "out/increment.md").read_text())
        data = json.loads((work / "out/increment.json").read_text())
        self.assertEqual((data["ref"], data["delivered"]), ("staging", None))


if __name__ == "__main__":
    unittest.main()
