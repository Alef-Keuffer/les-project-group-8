"""The "Group 8 — Iteration N" boards and their items, through `gh api graphql`.

Shared by the scripts that read the iteration boards. Needs a token with the project scope (PROJECT_TOKEN in CI).
Self-check: scripts/test_board.py.
"""
import json
import re
import subprocess
import sys

PREFIX = "Group 8 — Iteration"
# What a failed board read raises: gh failing, an answer that is not JSON, or one without the data asked for.
READ_ERRORS = (subprocess.CalledProcessError, json.JSONDecodeError, KeyError, TypeError)
BOARDS = (
    "query($o:String!,$c:String){organization(login:$o){projectsV2(first:100,after:$c)"
    "{pageInfo{hasNextPage endCursor}nodes{number title url closed createdAt closedAt}}}}"
)
ESTIMATE = 'estimate:fieldValueByName(name:"Estimate"){... on ProjectV2ItemFieldNumberValue{number}}'


def warn(message):
    """A GitHub Actions warning annotation, on one line, on stderr so it stays out of the summary."""
    print(f"::warning::{' '.join(str(message).split())}", file=sys.stderr)


def gql(query, **variables):
    args = ["gh", "api", "graphql", "-f", f"query={query}"]
    for k, v in variables.items():
        args += ["-F" if isinstance(v, int) else "-f", f"{k}={v}"]
    return json.loads(subprocess.run(args, check=True, capture_output=True, text=True).stdout)["data"]


def pages(query, path, **variables):
    """The nodes of the connection at path, over every page."""
    cursor = None
    while True:
        conn = gql(query, **variables, **({"c": cursor} if cursor else {}))
        for key in path:
            conn = conn[key]
        yield from conn["nodes"]
        if not conn["pageInfo"]["hasNextPage"]:
            return
        cursor = conn["pageInfo"]["endCursor"]


def iteration_boards(owner):
    """Every "Group 8 — Iteration N" board of owner, open or closed, with its N as `iteration`, by board number."""
    boards = []
    for b in pages(BOARDS, ("organization", "projectsV2"), o=owner):
        m = re.fullmatch(re.escape(PREFIX) + r" (\d+)", b["title"])
        if m:
            boards.append(b | {"iteration": int(m.group(1))})
    return sorted(boards, key=lambda b: b["number"])


def current_board(owner, iteration=None):
    """The board "Group 8 — Iteration N" when iteration is given, even closed; otherwise the open one with the
    highest number. None when there is no such board."""
    boards = [b for b in iteration_boards(owner)
              if (b["iteration"] == iteration if iteration is not None else not b["closed"])]
    return boards[-1] if boards else None


def board_items(owner, number, content):
    """The items of board number, each with its id, createdAt, Estimate and the issue fields content selects."""
    query = (
        "query($o:String!,$n:Int!,$c:String){organization(login:$o){projectV2(number:$n){"
        "items(first:100,after:$c){pageInfo{hasNextPage endCursor}nodes{id createdAt " + ESTIMATE + " "
        "content{" + content + "}}}}}}"
    )
    return pages(query, ("organization", "projectV2", "items"), o=owner, n=number)
