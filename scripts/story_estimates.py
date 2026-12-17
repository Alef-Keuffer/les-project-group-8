#!/usr/bin/env python3
"""Keep each story's board Estimate equal to the sum of its Tasks' Estimates.

    python3 scripts/story_estimates.py [--dry-run]

Works on the open iteration board ("Group 8 — Iteration N", highest number).
For each issue labelled user-story (never an epic) with at least one Task
sub-issue: when every Task has an Estimate on that board, the story's Estimate
becomes their sum; otherwise it is cleared. A story with no Task sub-issues
(an iteration 3 story, or one not split yet) is left alone. Only differences
are written, so a second run changes nothing. --dry-run prints the changes and
writes nothing. Needs a token with the project scope (PROJECT_TOKEN in CI).
"""
import os
import subprocess
import sys

from board import ESTIMATE, board_items, current_board, gql

SKIP = object()


def story_estimate(task_estimates):
    """The story's Estimate: the sum, None (empty) if a Task has none, SKIP if no Tasks."""
    if not task_estimates:
        return SKIP
    if any(e is None for e in task_estimates):
        return None
    return sum(task_estimates)


CONTENT = (
    "... on Issue{number labels(first:20){nodes{name}} "
    "subIssues(first:50){nodes{number issueType{name} "
    "projectItems(first:20){nodes{project{number} " + ESTIMATE + "}}}}}"
)
FIELD = 'query($o:String!,$n:Int!){organization(login:$o){projectV2(number:$n){id field(name:"Estimate"){... on ProjectV2Field{id}}}}}'


def number(value):
    return value["number"] if value else None


def fmt(value):
    return "empty" if value is None else f"{value:g}"


def main(argv):
    dry = "--dry-run" in argv
    repo = os.environ.get("REPO") or subprocess.run(
        ["gh", "repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"],
        check=True, capture_output=True, text=True,
    ).stdout.strip()
    owner = repo.split("/")[0]
    current = current_board(owner)
    if current is None:
        sys.exit("No open iteration board.")
    proj = current["number"]

    changes = []
    for item in board_items(owner, proj, CONTENT):
        issue = item["content"] or {}
        labels = {l["name"] for l in issue.get("labels", {}).get("nodes", [])}
        if "user-story" not in labels or "epic" in labels:
            continue
        tasks = [s for s in issue["subIssues"]["nodes"] if (s["issueType"] or {}).get("name") == "Task"]
        estimates = [
            next((number(p["estimate"]) for p in t["projectItems"]["nodes"] if p["project"]["number"] == proj), None)
            for t in tasks
        ]
        want = story_estimate(estimates)
        have = number(item["estimate"])
        if want is not SKIP and want != have:
            changes.append((issue["number"], item["id"], have, want))

    print(f"Board #{proj}: {len(changes)} story Estimate(s) to change.")
    board = gql(FIELD, o=owner, n=proj)["organization"]["projectV2"] if changes and not dry else None
    for n, item_id, have, want in changes:
        print(f"#{n}: {fmt(have)} -> {fmt(want)}")
        if dry:
            continue
        if want is None:
            gql("mutation($p:ID!,$i:ID!,$f:ID!){clearProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f}){projectV2Item{id}}}",
                p=board["id"], i=item_id, f=board["field"]["id"])
        else:
            # gh -F would send a float as a string, so the value goes inline.
            gql("mutation($p:ID!,$i:ID!,$f:ID!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,"
                f"value:{{number:{want:g}}}}}){{projectV2Item{{id}}}}}}",
                p=board["id"], i=item_id, f=board["field"]["id"])


if __name__ == "__main__":
    main(sys.argv[1:])
