import contextlib
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from iteration_backlog import backlog_rows, main, render_markdown

REPO = "MESW-LES-2627/les-project-group-8"
ISSUES = f"https://github.com/{REPO}/issues"


def issue(number, title, labels, **fields):
    return {"number": number, "title": title, "url": f"{ISSUES}/{number}",
            "labels": {"nodes": [{"name": name} for name in labels]},
            "assignees": {"nodes": [{"login": login} for login in fields.get("assignees", [])]},
            "parent": fields.get("parent"),
            "blockedBy": {"nodes": fields.get("blocked_by", [])}}


# Board items as the `items` query in scripts/iteration_backlog.py returns them.
ITEMS = [
    {"estimate": {"number": 13.0}, "content": issue(
        408, "US46: Lock picks", ["user-story"], assignees=["alice", "bob"],
        parent={"number": 300, "title": "E9: Creator Pool management"},
        blocked_by=[{"number": 407, "title": "Change the deadline", "state": "OPEN"},
                    {"number": 406, "title": "Edit a Pool", "state": "CLOSED"}])},
    {"estimate": None, "content": issue(500, "Confirm my email", ["user-story"])},
    {"estimate": {"number": 3.0}, "content": issue(501, "Contract: lock time", [], parent={"number": 408, "title": "Lock picks"})},
    {"estimate": None, "content": issue(300, "E9: Creator Pool management", ["epic", "user-story"])},
    {"estimate": None, "content": {}},  # a draft item or a pull request
]

# The `stories` the traceability JSON holds, for the story file and outcome.
REPORT = {"stories": [
    {"id": "US46", "title": "Lock picks", "frontmatter": {"id": "US46", "issue": 408, "outcome": "O2", "epic": "E9"}},
    {"id": "US1", "title": "Create an account", "frontmatter": {"id": "US1", "outcome": "O1"}},
]}


class IterationBacklogTest(unittest.TestCase):
    def test_one_row_per_story_on_the_board(self):
        rows = backlog_rows(ITEMS, REPORT)
        self.assertEqual([row["issue"] for row in rows], [408, 500])
        self.assertEqual(rows[0], {
            "issue": 408, "title": "Lock picks", "url": f"{ISSUES}/408", "story": "US46",
            "epic": {"number": 300, "title": "E9: Creator Pool management"}, "estimate": 13,
            "assignees": ["alice", "bob"], "blocked_by": [{"number": 407, "title": "Change the deadline"}],
            "outcome": "O2",
        })

    def test_blocked_by_lists_only_open_blockers(self):
        self.assertEqual([b["number"] for b in backlog_rows(ITEMS, REPORT)[0]["blocked_by"]], [407])

    def test_the_story_file_title_replaces_the_issue_title(self):
        self.assertEqual(backlog_rows(ITEMS, REPORT)[0]["title"], "Lock picks")

    def test_a_story_with_no_story_file_or_estimate_leaves_those_empty(self):
        row = backlog_rows(ITEMS, REPORT)[1]
        self.assertEqual((row["story"], row["outcome"], row["estimate"], row["epic"]), (None, None, None, None))

    def test_markdown_links_the_story_file_issue_epic_and_blocker(self):
        text = render_markdown(backlog_rows(ITEMS, REPORT), "Group 8 — Iteration 4", REPO, "iter-4")
        self.assertIn("| Story | Epic | Estimate | Assignee | Blocked by | Outcome |", text)
        self.assertIn(f"| [US46: Lock picks](https://github.com/{REPO}/blob/iter-4/docs/stories/US46.md) "
                      f"([#408]({ISSUES}/408)) | [#300]({ISSUES}/300) E9: Creator Pool management | 13 | "
                      f"@alice, @bob | [#407]({ISSUES}/407) | O2 |", text)
        self.assertIn(f"| [#500]({ISSUES}/500) Confirm my email |  |  |  |  |  |", text)

    def test_main_writes_markdown_and_json(self):
        work = Path(tempfile.mkdtemp())
        (work / "traceability.json").write_text(json.dumps(REPORT))
        board = lambda owner, iteration: ("Group 8 — Iteration 4", ITEMS)
        self.assertEqual(main([str(work / "traceability.json"), str(work / "out"), "--repo", REPO, "--ref", "staging"],
                              fetch_board=board), 0)
        data = json.loads((work / "out" / "backlog.json").read_text())
        self.assertEqual((data["project"], len(data["stories"])), ("Group 8 — Iteration 4", 2))
        self.assertTrue((work / "out" / "backlog.md").read_text().startswith("## Iteration backlog"))

    def run_main(self, board):
        work = Path(tempfile.mkdtemp())
        (work / "traceability.json").write_text(json.dumps(REPORT))
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            code = main([str(work / "traceability.json"), str(work / "out"), "--repo", REPO, "--ref", "staging"],
                        fetch_board=board)
        return code, err.getvalue(), work / "out"

    def test_a_failed_github_read_warns_and_writes_no_backlog(self):
        def fail(error):
            def board(owner, iteration):
                raise error
            return board
        for error in (subprocess.CalledProcessError(1, ["gh"]), json.JSONDecodeError("x", "", 0), KeyError("data"),
                      TypeError("None")):
            with self.subTest(error=type(error).__name__):
                code, err, out = self.run_main(fail(error))
                self.assertEqual(code, 0)
                self.assertTrue(err.startswith("::warning::"), err)
                self.assertFalse(out.exists())

    def test_no_matching_board_warns_and_writes_no_backlog(self):
        code, err, out = self.run_main(lambda owner, iteration: None)
        self.assertEqual(code, 0)
        self.assertIn("::warning::", err)
        self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
