import subprocess
import unittest

from github_snapshot import base_tag, in_window, item, pull, run, snapshot

SINCE, UNTIL = "2026-12-04T10:00:00Z", "2026-12-17T20:00:00Z"


def pr_node(number, created, merged=None, author="ana", approvers=(), state="MERGED"):
    """A pull request as the GraphQL query returns it."""
    return {
        "number": number, "title": f"PR {number}", "url": f"https://github.com/o/r/pull/{number}", "state": state,
        "isDraft": False, "createdAt": created, "mergedAt": merged, "closedAt": merged, "baseRefName": "staging",
        "author": {"login": author}, "reviews": {"nodes": [{"author": {"login": a}} for a in approvers]},
    }


class Pull(unittest.TestCase):
    def test_approvers_are_distinct_and_never_the_author(self):
        p = pull(pr_node(5, SINCE, UNTIL, author="ana", approvers=("bea", "ana", "bea", "rui")))
        self.assertEqual(p["approvers"], ["bea", "rui"])
        self.assertEqual(p["author"], "ana")
        self.assertEqual(p["merged"], UNTIL)

    def test_a_deleted_account_is_ghost(self):
        node = pr_node(5, SINCE, approvers=()) | {"author": None}
        self.assertEqual(pull(node)["author"], "ghost")


class InWindow(unittest.TestCase):
    def test_created_or_closed_in_the_window_counts_but_only_up_to_its_end(self):
        self.assertTrue(in_window({"created": "2026-12-05T00:00:00Z", "closed": None}, SINCE, UNTIL))
        self.assertTrue(in_window({"created": "2026-11-01T00:00:00Z", "closed": "2026-12-06T00:00:00Z"}, SINCE, UNTIL))
        self.assertFalse(in_window({"created": "2026-11-01T00:00:00Z", "closed": "2026-11-02T00:00:00Z"}, SINCE, UNTIL))
        self.assertFalse(in_window({"created": "2026-12-18T00:00:00Z", "closed": None}, SINCE, UNTIL))


class BaseTag(unittest.TestCase):
    def test_a_tag_compares_with_the_previous_iteration_and_staging_with_the_last(self):
        tags = ["iter-0", "iter-1", "iter-10", "iter-2", "iter-3"]
        self.assertEqual(base_tag("iter-3", tags), "iter-2")
        self.assertEqual(base_tag("staging", tags), "iter-10")
        self.assertIsNone(base_tag("iter-0", tags))


class Item(unittest.TestCase):
    def test_a_board_item_keeps_its_status_estimate_and_assignees(self):
        node = {"status": {"name": "Done"}, "estimate": {"number": 3.0}, "content": {
            "number": 7, "title": "t", "url": "u", "state": "CLOSED", "issueType": {"name": "Task"},
            "assignees": {"nodes": [{"login": "ana"}]}}}
        self.assertEqual(item(node), {"number": 7, "title": "t", "url": "u", "type": "Task", "state": "CLOSED",
                                      "status": "Done", "estimate": 3, "assignees": ["ana"]})

    def test_a_draft_item_has_no_issue_and_is_left_out(self):
        self.assertIsNone(item({"status": None, "estimate": None, "content": {}}))


class Run(unittest.TestCase):
    def test_a_run_keeps_what_the_ci_page_shows(self):
        r = run({"id": 1, "name": "Frontend CI", "head_branch": "staging", "event": "push", "status": "completed",
                 "conclusion": "success", "head_sha": "abc", "created_at": SINCE, "html_url": "u", "other": 1})
        self.assertEqual(r, {"id": 1, "workflow": "Frontend CI", "branch": "staging", "event": "push",
                             "status": "completed", "conclusion": "success", "sha": "abc", "created": SINCE,
                             "url": "u"})


class Snapshot(unittest.TestCase):
    def test_a_part_that_fails_is_null_with_its_reason_and_the_rest_is_kept(self):
        def broken():
            raise subprocess.CalledProcessError(1, "gh", stderr="HTTP 403")

        s = snapshot({"pulls": lambda: [pull(pr_node(1, "2026-12-05T00:00:00Z"))], "board": broken},
                     ref="iter-4", repo="o/r", base="iter-3", since=SINCE, until=UNTIL)
        self.assertEqual(s["version"], 1)
        self.assertEqual([p["number"] for p in s["pulls"]], [1])
        self.assertIsNone(s["board"])
        self.assertIn("HTTP 403", s["errors"]["board"])
        self.assertNotIn("pulls", s["errors"])

    def test_pulls_and_issues_outside_the_window_are_dropped(self):
        s = snapshot({"pulls": lambda: [pull(pr_node(1, "2026-12-05T00:00:00Z")),
                                        pull(pr_node(2, "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"))]},
                     ref="staging", repo="o/r", base="iter-3", since=SINCE, until=UNTIL)
        self.assertEqual([p["number"] for p in s["pulls"]], [1])


if __name__ == "__main__":
    unittest.main()
