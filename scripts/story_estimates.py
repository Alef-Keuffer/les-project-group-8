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
import json
import os
import subprocess
import sys

SKIP = object()
PREFIX = "Group 8 — Iteration"


def story_estimate(task_estimates):
    """The story's Estimate: the sum, None (empty) if a Task has none, SKIP if no Tasks."""
    if not task_estimates:
        return SKIP
    if any(e is None for e in task_estimates):
        return None
    return sum(task_estimates)


def gql(query, **variables):
    args = ["gh", "api", "graphql", "-f", f"query={query}"]
    for k, v in variables.items():
        args += ["-F" if isinstance(v, int) else "-f", f"{k}={v}"]
    return json.loads(subprocess.run(args, check=True, capture_output=True, text=True).stdout)["data"]


def find_project(owner, iteration=None):
    """The board's number: "Group 8 — Iteration N" when given, otherwise the open one with the highest number."""
    best, cursor = None, None
    while True:
        page = gql(
            "query($o:String!,$c:String){organization(login:$o){projectsV2(first:50,after:$c)"
            "{pageInfo{hasNextPage endCursor}nodes{number title closed}}}}",
            o=owner, **({"c": cursor} if cursor else {}),
        )["organization"]["projectsV2"]
        for p in page["nodes"]:
            if iteration is not None:
                if p["title"] == f"{PREFIX} {iteration}":
                    return p["number"]
            elif not p["closed"] and p["title"].startswith(PREFIX) and (best is None or p["number"] > best):
                best = p["number"]
        if not page["pageInfo"]["hasNextPage"]:
            return best
        cursor = page["pageInfo"]["endCursor"]


ESTIMATE = 'estimate:fieldValueByName(name:"Estimate"){... on ProjectV2ItemFieldNumberValue{number}}'
ITEMS = (
    "query($o:String!,$n:Int!,$c:String){organization(login:$o){projectV2(number:$n){id "
    'field(name:"Estimate"){... on ProjectV2Field{id}} '
    "items(first:50,after:$c){pageInfo{hasNextPage endCursor}nodes{id " + ESTIMATE + " "
    "content{... on Issue{number labels(first:20){nodes{name}} "
    "subIssues(first:50){nodes{number issueType{name} "
    "projectItems(first:20){nodes{project{number} " + ESTIMATE + "}}}}}}}}}}}"
)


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
    proj = find_project(owner)
    if proj is None:
        sys.exit("No open iteration board.")

    changes, cursor = [], None
    while True:
        board = gql(ITEMS, o=owner, n=proj, **({"c": cursor} if cursor else {}))["organization"]["projectV2"]
        for item in board["items"]["nodes"]:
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
        if not board["items"]["pageInfo"]["hasNextPage"]:
            break
        cursor = board["items"]["pageInfo"]["endCursor"]

    print(f"Board #{proj}: {len(changes)} story Estimate(s) to change.")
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
