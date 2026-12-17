#!/usr/bin/env python3
"""Generate the iteration backlog from the iteration's board (grilling Q27, ADR 0014).

    python3 scripts/iteration_backlog.py traceability.json OUT_DIR --repo OWNER/REPO --ref REF [--iteration N]

Reads the board "Group 8 — Iteration N" (--iteration), or the open one with the highest number, and writes
OUT_DIR/backlog.md and OUT_DIR/backlog.json: one row per story on it (label user-story, never an epic), with its
epic (the parent issue), board Estimate, assignees, open blocked-by issues (GitHub's issue relationships) and outcome
(from the story file, matched through the traceability JSON's `issue` frontmatter). Needs a token with the project
scope in GH_TOKEN (PROJECT_TOKEN in CI). Self-check: scripts/test_iteration_backlog.py.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

from story_estimates import ESTIMATE, find_project, gql
from traceability import warn

ITEMS = (
    "query($o:String!,$n:Int!,$c:String){organization(login:$o){projectV2(number:$n){title "
    "items(first:50,after:$c){pageInfo{hasNextPage endCursor}nodes{" + ESTIMATE + " "
    "content{... on Issue{number title url labels(first:20){nodes{name}} assignees(first:10){nodes{login}} "
    "parent{number title} blockedBy(first:20){nodes{number title state}}}}}}}}}"
)


def fetch_board(owner, iteration=None):
    """(board title, item nodes) through `gh api graphql`, or None when there is no such board."""
    number = find_project(owner, iteration)
    if number is None:
        return None
    items, cursor = [], None
    while True:
        board = gql(ITEMS, o=owner, n=number, **({"c": cursor} if cursor else {}))["organization"]["projectV2"]
        items += board["items"]["nodes"]
        if not board["items"]["pageInfo"]["hasNextPage"]:
            return board["title"], items
        cursor = board["items"]["pageInfo"]["endCursor"]


def backlog_rows(items, report):
    """One row per story on the board, in board order."""
    files = {int(s["frontmatter"]["issue"]): s for s in report["stories"] if s["frontmatter"].get("issue")}
    rows = []
    for item in items:
        issue = item["content"] or {}
        labels = {label["name"] for label in issue.get("labels", {}).get("nodes", [])}
        if "user-story" not in labels or "epic" in labels:
            continue
        story = files.get(issue["number"])
        estimate = (item["estimate"] or {}).get("number")
        rows.append({
            "issue": issue["number"], "title": story["title"] if story else issue["title"], "url": issue["url"],
            "story": story["id"] if story else None,
            "epic": {"number": issue["parent"]["number"], "title": issue["parent"]["title"]} if issue["parent"] else None,
            "estimate": None if estimate is None else (int(estimate) if estimate == int(estimate) else estimate),
            "assignees": [a["login"] for a in issue["assignees"]["nodes"]],
            "blocked_by": [{"number": b["number"], "title": b["title"]}
                           for b in issue["blockedBy"]["nodes"] if b["state"] == "OPEN"],
            "outcome": story["frontmatter"].get("outcome") if story else None,
        })
    return rows


def cell(text):
    return str(text).replace("|", "\\|")


def render_markdown(rows, title, repo, ref):
    issues = f"https://github.com/{repo}/issues"
    lines = ["## Iteration backlog", "", f"The stories on the board {title}. Do not edit: CI writes it.", "",
             "| Story | Epic | Estimate | Assignee | Blocked by | Outcome |", "| --- | --- | --- | --- | --- | --- |"]
    for row in rows:
        issue = f"[#{row['issue']}]({row['url']})"
        if row["story"]:
            story = (f"[{row['story']}: {cell(row['title'])}](https://github.com/{repo}/blob/{ref}/docs/stories/"
                     f"{row['story']}.md) ({issue})")
        else:
            story = f"{issue} {cell(row['title'])}"
        epic = f"[#{row['epic']['number']}]({issues}/{row['epic']['number']}) {cell(row['epic']['title'])}" if row["epic"] else ""
        estimate = "" if row["estimate"] is None else row["estimate"]
        assignees = ", ".join(f"@{login}" for login in row["assignees"])
        blocked = ", ".join(f"[#{b['number']}]({issues}/{b['number']})" for b in row["blocked_by"])
        lines.append(f"| {story} | {epic} | {estimate} | {assignees} | {blocked} | {row['outcome'] or ''} |")
    return "\n".join(lines) + "\n"


def main(argv=None, fetch_board=fetch_board):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("report", type=Path, help="the JSON `scripts/traceability.py --json` wrote")
    parser.add_argument("out", type=Path, help="the directory to write backlog.md and backlog.json into")
    parser.add_argument("--repo", required=True, help="OWNER/REPO")
    parser.add_argument("--ref", required=True, help="the tag or branch to link story files at")
    parser.add_argument("--iteration", type=int, help="the board's iteration number; default: the open board")
    args = parser.parse_args(argv)
    # The backlog is one view among many: a failed board read warns and publishes the rest, never fails it.
    try:
        board = fetch_board(args.repo.split("/")[0], args.iteration)
    except (subprocess.CalledProcessError, json.JSONDecodeError, KeyError, TypeError) as error:
        warn(f"No iteration backlog: reading the board failed: {error!r}")
        return 0
    if board is None:
        warn(f"No iteration backlog: no board for iteration {args.iteration}." if args.iteration is not None
             else "No iteration backlog: no open iteration board.")
        return 0
    title, items = board
    rows = backlog_rows(items, json.loads(args.report.read_text()))
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "backlog.json").write_text(json.dumps({"project": title, "stories": rows}, indent=2) + "\n")
    (args.out / "backlog.md").write_text(render_markdown(rows, title, args.repo, args.ref))
    return 0


if __name__ == "__main__":
    sys.exit(main())
