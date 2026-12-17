import unittest

from iteration_panel import panel

# A board as the GraphQL query returns it, trimmed to the fields panel() reads.
BOARD = {"number": 27, "title": "Group 8 — Iteration 4", "url": "https://github.com/orgs/o/projects/27",
         "createdAt": "2026-12-04T14:51:49Z", "closedAt": None}


def item(number, created, points, kind="Task", labels=(), parent_labels=None, closed=None, reason=None, title="t"):
    return {
        "createdAt": created,
        "estimate": None if points is None else {"number": points},
        "content": {
            "number": number, "title": title, "url": f"https://github.com/o/r/issues/{number}",
            "issueType": {"name": kind}, "labels": {"nodes": [{"name": l} for l in labels]},
            "parent": None if parent_labels is None else {"labels": {"nodes": [{"name": l} for l in parent_labels]}},
            "closedAt": closed, "stateReason": reason,
        },
    }


class Panel(unittest.TestCase):
    def test_items_on_the_board_by_the_end_of_its_creation_day_are_planned_later_ones_added(self):
        p = panel(BOARD, [
            item(1, "2026-12-04T14:53:00Z", 5, "Feature", ["user-story"]),
            item(2, "2026-12-04T23:59:59Z", 3),
            item(3, "2026-12-05T00:00:00Z", 2),
        ], "2026-12-17")
        self.assertEqual(p["start"], "2026-12-05")
        self.assertEqual(p["planned"]["value"]["points"], 5)
        self.assertEqual(p["planned"]["enabling"]["points"], 3)
        self.assertEqual(p["added"]["enabling"]["points"], 2)

    def test_stories_count_tasks_outside_a_story_and_bugs_count_a_task_under_a_story_never(self):
        p = panel(BOARD, [
            item(1, "2026-12-04T15:00:00Z", 8, "Feature", ["user-story"]),
            item(2, "2026-12-04T15:00:00Z", 5, parent_labels=["user-story"]),  # a story's Task
            item(3, "2026-12-04T15:00:00Z", 3, parent_labels=["epic"]),  # technical work under an epic
            item(4, "2026-12-04T15:00:00Z", 2, "Bug", parent_labels=["user-story"]),
            item(5, "2026-12-04T15:00:00Z", None, "Feature", ["epic"]),
        ], "2026-12-17")
        self.assertEqual(p["planned"], {
            "value": {"points": 8, "done": 0, "items": 1, "unestimated": 0},
            "enabling": {"points": 3, "done": 0, "items": 1, "unestimated": 0},
            "bugs": {"points": 2, "done": 0, "items": 1, "unestimated": 0},
        })

    def test_done_is_closed_as_completed_before_the_board_closed_and_the_rest_carries_over(self):
        board = {**BOARD, "createdAt": "2026-11-23T17:46:56Z", "closedAt": "2026-12-04T14:55:19Z"}
        p = panel(board, [
            item(1, "2026-11-23T18:00:00Z", 3, closed="2026-11-26T10:00:00Z", reason="COMPLETED"),
            item(2, "2026-11-23T18:00:00Z", 5, closed="2026-11-27T10:00:00Z", reason="COMPLETED"),
            item(3, "2026-11-23T18:00:00Z", 2, closed="2026-11-27T11:00:00Z", reason="NOT_PLANNED"),
            item(4, "2026-11-25T18:00:00Z", 1, closed="2026-12-05T10:00:00Z", reason="COMPLETED", title="late"),
            item(5, "2026-11-25T18:00:00Z", None, title="open"),
        ], "2026-12-17")
        self.assertEqual(p["end"], "2026-12-04")
        self.assertEqual(p["planned"]["enabling"], {"points": 8, "done": 8, "items": 2, "unestimated": 0})
        self.assertEqual(p["added"]["enabling"], {"points": 1, "done": 0, "items": 2, "unestimated": 1})
        self.assertEqual([c["number"] for c in p["carryOver"]], [4, 5])
        self.assertEqual(p["dropped"], 1)
        # One row per day from the start to the end, with the points closed that day.
        self.assertEqual(p["flow"][0], {"date": "2026-11-24", "points": 0})
        self.assertEqual(p["flow"][2:4], [{"date": "2026-11-26", "points": 3}, {"date": "2026-11-27", "points": 5}])
        self.assertEqual(p["flow"][-1]["date"], "2026-12-04")

    def test_an_open_board_runs_to_today(self):
        p = panel(BOARD, [], "2026-12-07")
        self.assertIsNone(p["end"])
        self.assertEqual([d["date"] for d in p["flow"]], ["2026-12-05", "2026-12-06", "2026-12-07"])


if __name__ == "__main__":
    unittest.main()
