import unittest

from iteration_panel import panel, start_of

# A board as the GraphQL query returns it, trimmed to the fields panel() reads.
BOARD = {"number": 27, "title": "Group 8 — Iteration 4", "url": "https://github.com/orgs/o/projects/27",
         "createdAt": "2026-12-04T14:51:49Z", "closedAt": None}


def item(number, created, points, kind="Task", labels=(), parent_labels=None, closed=None, reason=None, title="t"):
    return {
        "createdAt": created,
        "estimate": None if points is None else {"number": points},
        "content": {
            "number": number, "title": title, "url": f"https://github.com/o/r/issues/{number}",
            "issueType": None if kind is None else {"name": kind}, "labels": {"nodes": [{"name": l} for l in labels]},
            "parent": None if parent_labels is None else {"labels": {"nodes": [{"name": l} for l in parent_labels]}},
            "closedAt": closed, "stateReason": reason,
        },
    }


def cell(items=0, done=0, points=0, points_done=0, unestimated=0):
    return {"items": items, "done": done, "points": points, "pointsDone": points_done, "unestimated": unestimated}


class StartOf(unittest.TestCase):
    def test_reads_the_start_line_of_a_backlog_doc(self):
        self.assertEqual(start_of("# Iteration 4 backlog\n\nStart: 2026-12-05\n\nSelected outcomes: x\n"), "2026-12-05")

    def test_a_backlog_doc_without_a_start_line_has_no_start(self):
        self.assertIsNone(start_of("# Iteration 2 backlog\n\nWe started on 2026-11-08.\n"))


class Panel(unittest.TestCase):
    def test_items_on_the_board_by_the_end_of_the_start_day_are_planned_later_ones_added(self):
        p = panel(BOARD, [
            item(1, "2026-12-04T14:53:00Z", 5, "Feature", ["user-story"]),
            item(2, "2026-12-05T23:59:59Z", 3),
            item(3, "2026-12-06T00:00:00Z", 2),
        ], "2026-12-17", "2026-12-05")
        self.assertEqual(p["start"], "2026-12-05")
        self.assertEqual(p["groups"]["planned"]["value"]["points"], 5)
        self.assertEqual(p["groups"]["planned"]["enabling"]["points"], 3)
        self.assertEqual(p["groups"]["added"]["enabling"]["points"], 2)

    def test_without_a_start_date_there_is_no_planned_and_added_split(self):
        p = panel(BOARD, [item(1, "2026-12-04T14:53:00Z", 5), item(2, "2026-12-09T10:00:00Z", 3)], "2026-12-17", None)
        self.assertIsNone(p["start"])
        self.assertEqual(p["groups"], {"all": {
            "value": cell(), "enabling": cell(2, points=8), "bugs": cell(), "unclassified": cell(),
        }})

    def test_stories_count_tasks_outside_a_story_are_enabling_and_other_types_are_unclassified(self):
        p = panel(BOARD, [
            item(1, "2026-12-04T15:00:00Z", 8, "Feature", ["user-story"]),
            item(2, "2026-12-04T15:00:00Z", 5, parent_labels=["user-story"]),  # a story's Task
            item(3, "2026-12-04T15:00:00Z", 3, parent_labels=["epic"]),  # technical work under an epic
            item(4, "2026-12-04T15:00:00Z", 2, "Bug", parent_labels=["user-story"]),
            item(5, "2026-12-04T15:00:00Z", None, "Feature", ["epic"]),
            item(6, "2026-12-04T15:00:00Z", 1, "Feature"),  # a Feature that is no story
            item(7, "2026-12-04T15:00:00Z", 1, None),  # no issue type
        ], "2026-12-17", "2026-12-05")
        self.assertEqual(p["groups"]["planned"], {
            "value": cell(1, points=8),
            "enabling": cell(1, points=3),
            "bugs": cell(1, points=2),
            "unclassified": cell(2, points=2),
        })

    def test_done_is_closed_as_completed_before_the_board_closed_and_the_rest_carries_over(self):
        board = {**BOARD, "createdAt": "2026-11-23T17:46:56Z", "closedAt": "2026-12-04T14:55:19Z"}
        p = panel(board, [
            item(1, "2026-11-23T18:00:00Z", 3, closed="2026-11-24T10:00:00Z", reason="COMPLETED"),
            item(2, "2026-11-23T18:00:00Z", 5, closed="2026-11-27T10:00:00Z", reason="COMPLETED"),
            item(4, "2026-11-26T18:00:00Z", 1, closed="2026-12-05T10:00:00Z", reason="COMPLETED", title="late"),
            item(5, "2026-11-26T18:00:00Z", None, title="open"),
        ], "2026-12-17", "2026-11-25")
        self.assertEqual(p["end"], "2026-12-04")
        self.assertEqual(p["groups"]["planned"]["enabling"], cell(2, 2, 8, 8))
        self.assertEqual(p["groups"]["added"]["enabling"], cell(2, 0, 1, 0, 1))
        self.assertEqual([c["number"] for c in p["carryOver"]], [4, 5])

    def test_dropped_before_the_board_closed_stays_in_its_group_and_is_listed_apart_never_done(self):
        board = {**BOARD, "closedAt": "2026-12-10T12:00:00Z"}
        p = panel(board, [
            item(1, "2026-12-04T15:00:00Z", 2, closed="2026-12-07T10:00:00Z", reason="NOT_PLANNED"),
            item(2, "2026-12-04T15:00:00Z", 3, closed="2026-12-08T10:00:00Z", reason="DUPLICATE"),
            item(3, "2026-12-04T15:00:00Z", 1, closed="2026-12-11T10:00:00Z", reason="NOT_PLANNED"),
        ], "2026-12-17", "2026-12-05")
        self.assertEqual(p["groups"]["planned"]["enabling"], cell(3, 0, 6, 0))
        self.assertEqual([d["number"] for d in p["dropped"]], [1, 2])
        self.assertEqual([c["number"] for c in p["carryOver"]], [3])  # dropped after the board closed
        self.assertEqual(sum(d["closed"] for d in p["flow"]), 0)

    def test_the_flow_runs_from_the_board_creation_day_and_sums_to_done(self):
        board = {**BOARD, "createdAt": "2026-11-23T17:46:56Z", "closedAt": "2026-12-04T14:55:19Z"}
        p = panel(board, [
            item(1, "2026-11-23T18:00:00Z", 3, closed="2026-11-23T19:00:00Z", reason="COMPLETED"),
            item(2, "2026-11-23T18:00:00Z", 5, closed="2026-11-27T10:00:00Z", reason="COMPLETED"),
        ], "2026-12-17", "2026-11-25")
        self.assertEqual(p["flow"][0], {"date": "2026-11-23", "closed": 3})
        self.assertEqual(p["flow"][4], {"date": "2026-11-27", "closed": 5})
        self.assertEqual(p["flow"][-1]["date"], "2026-12-04")
        self.assertEqual(sum(d["closed"] for d in p["flow"]), p["groups"]["planned"]["enabling"]["pointsDone"])

    def test_a_closure_before_the_board_existed_starts_the_flow_that_day(self):
        p = panel(BOARD, [item(1, "2026-12-04T15:00:00Z", 2, closed="2026-12-01T10:00:00Z", reason="COMPLETED")],
                  "2026-12-05", "2026-12-05")
        self.assertEqual(p["flow"][0], {"date": "2026-12-01", "closed": 2})
        self.assertEqual(sum(d["closed"] for d in p["flow"]), 2)

    def test_a_counts_only_panel_flows_items_closed_per_day(self):
        board = {**BOARD, "title": "Group 8 — Iteration 1", "createdAt": "2026-10-30T18:42:31Z",
                 "closedAt": "2026-11-01T00:00:00Z"}
        p = panel(board, [item(1, "2026-10-30T19:00:00Z", None, closed="2026-10-31T10:00:00Z", reason="COMPLETED")],
                  "2026-12-17", None, points=False)
        self.assertFalse(p["points"])
        self.assertEqual(p["iteration"], 1)
        self.assertEqual(p["flow"], [{"date": "2026-10-30", "closed": 0}, {"date": "2026-10-31", "closed": 1},
                                     {"date": "2026-11-01", "closed": 0}])

    def test_an_open_board_runs_to_today(self):
        p = panel(BOARD, [], "2026-12-07", "2026-12-05")
        self.assertIsNone(p["end"])
        self.assertEqual([d["date"] for d in p["flow"]], ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"])


if __name__ == "__main__":
    unittest.main()
