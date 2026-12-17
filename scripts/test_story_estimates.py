import unittest

from story_estimates import SKIP, story_estimate


class StoryEstimateTest(unittest.TestCase):
    def test_all_tasks_estimated_gives_their_sum(self):
        self.assertEqual(story_estimate([2, 5, 3, 3, 2]), 15)

    def test_an_unestimated_task_gives_an_empty_estimate(self):
        self.assertIsNone(story_estimate([3, None, 5]))

    def test_a_story_without_tasks_is_left_alone(self):
        self.assertIs(story_estimate([]), SKIP)


if __name__ == "__main__":
    unittest.main()
