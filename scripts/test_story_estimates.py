import unittest
from unittest import mock

import story_estimates
from story_estimates import SKIP, find_project, story_estimate

# One page of the projectsV2 query in find_project.
BOARDS = {"organization": {"projectsV2": {"pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": [
    {"number": 12, "title": "Group 8 — Iteration 3", "closed": True},
    {"number": 27, "title": "Group 8 — Iteration 4", "closed": False},
    {"number": 30, "title": "Group 8 — Iteration 5", "closed": False},
    {"number": 31, "title": "Another team's board", "closed": False},
]}}}


class StoryEstimateTest(unittest.TestCase):
    def test_all_tasks_estimated_gives_their_sum(self):
        self.assertEqual(story_estimate([2, 5, 3, 3, 2]), 15)

    def test_an_unestimated_task_gives_an_empty_estimate(self):
        self.assertIsNone(story_estimate([3, None, 5]))

    def test_a_story_without_tasks_is_left_alone(self):
        self.assertIs(story_estimate([]), SKIP)


class FindProjectTest(unittest.TestCase):
    def test_without_an_iteration_it_finds_the_open_board_with_the_highest_number(self):
        with mock.patch.object(story_estimates, "gql", return_value=BOARDS):
            self.assertEqual(find_project("MESW-LES-2627"), 30)

    def test_with_an_iteration_it_finds_that_board_even_closed(self):
        with mock.patch.object(story_estimates, "gql", return_value=BOARDS):
            self.assertEqual(find_project("MESW-LES-2627", 3), 12)
            self.assertIsNone(find_project("MESW-LES-2627", 9))


if __name__ == "__main__":
    unittest.main()
