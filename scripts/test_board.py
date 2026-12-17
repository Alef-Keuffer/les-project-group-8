import unittest
from unittest import mock

import board
from board import board_items, current_board, iteration_boards


def page(path, nodes, cursor=None):
    """One page of a connection at path, as gql returns it."""
    conn = {"pageInfo": {"hasNextPage": cursor is not None, "endCursor": cursor}, "nodes": nodes}
    for key in reversed(path):
        conn = {key: conn}
    return conn


def projects(*nodes, cursor=None):
    return page(("organization", "projectsV2"), [
        {"number": n, "title": t, "url": f"https://github.com/orgs/o/projects/{n}", "closed": closed,
         "createdAt": "2026-10-01T00:00:00Z", "closedAt": None} for n, t, closed in nodes], cursor)


# Two pages of the organization's projects, the iteration boards out of number order across them.
BOARDS = [
    projects((30, "Group 8 — Iteration 5", False), (31, "Another team's board", False),
             (8, "Group 8 — Backlog", False), cursor="P1"),
    projects((12, "Group 8 — Iteration 3", True), (27, "Group 8 — Iteration 4", False)),
]


class IterationBoardsTest(unittest.TestCase):
    def boards(self, *args, **kwargs):
        with mock.patch.object(board, "gql", side_effect=BOARDS) as gql:
            return iteration_boards(*args, **kwargs), gql

    def test_reads_every_page_and_keeps_only_the_iteration_boards_in_number_order(self):
        boards, gql = self.boards("o")
        self.assertEqual([(b["number"], b["iteration"]) for b in boards], [(12, 3), (27, 4), (30, 5)])
        self.assertEqual(gql.call_args_list[1].kwargs["c"], "P1")
        self.assertNotIn("c", gql.call_args_list[0].kwargs)


class CurrentBoardTest(unittest.TestCase):
    def current(self, *args):
        with mock.patch.object(board, "gql", side_effect=BOARDS):
            return current_board(*args)

    def test_without_an_iteration_it_is_the_open_board_with_the_highest_number(self):
        self.assertEqual(self.current("o")["number"], 30)

    def test_with_an_iteration_it_is_that_board_even_closed(self):
        self.assertEqual(self.current("o", 3)["title"], "Group 8 — Iteration 3")

    def test_an_iteration_with_no_board_has_none(self):
        self.assertIsNone(self.current("o", 9))


class BoardItemsTest(unittest.TestCase):
    def test_yields_the_items_of_every_page_with_the_content_asked_for(self):
        path = ("organization", "projectV2", "items")
        pages = [page(path, [{"id": "A"}], "I1"), page(path, [{"id": "B"}])]
        with mock.patch.object(board, "gql", side_effect=pages) as gql:
            items = list(board_items("o", 27, "... on Issue{number}"))
        self.assertEqual([i["id"] for i in items], ["A", "B"])
        query, = gql.call_args.args
        self.assertIn("content{... on Issue{number}}", query)
        self.assertEqual((gql.call_args.kwargs["n"], gql.call_args.kwargs["c"]), (27, "I1"))


if __name__ == "__main__":
    unittest.main()
