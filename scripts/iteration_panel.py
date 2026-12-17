#!/usr/bin/env python3
"""The iteration panel and flow chart the site shows (grilling Q25b, views 2 and 3).

    python3 scripts/iteration_panel.py <out.json> [--ref staging|iter-N]

Reads every "Group 8 — Iteration N" board from iteration 3 on (up to N on tag
iter-N) and writes, per board, planned vs done in points, the items added
mid-iteration apart, split into value (stories), enabling (Tasks outside a
story) and bugs, the carry-over, and the points closed per day. Points are the
board's Estimate. An iteration starts at the end of the day its board was
created (docs/agents/issue-tracker.md: a new iteration starts by creating its
board, with the planned work on it) and ends when the board is closed. Needs a
token with the project scope (PROJECT_TOKEN in CI). Never fails on GitHub: it
warns and writes {"available": false}, and the site says so.
"""
import json
import re
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone

PREFIX = "Group 8 — Iteration"
FIRST = 3  # points from iteration 3 on; iterations 1 and 2 had no Estimates
KINDS = ("value", "enabling", "bugs")


def warn(message):
    print(f"::warning::{' '.join(str(message).split())}", file=sys.stderr)


def kind(issue):
    """value, enabling or bugs; None for what is never counted (an epic, a Task under a story)."""
    labels = {l["name"] for l in issue["labels"]["nodes"]}
    parent = {l["name"] for l in (issue["parent"] or {"labels": {"nodes": []}})["labels"]["nodes"]}
    if "epic" in labels:
        return None
    if "user-story" in labels:
        return "value"
    if (issue["issueType"] or {}).get("name") == "Bug":
        return "bugs"
    return None if "user-story" in parent else "enabling"


def panel(board, items, today):
    """One board's panel. today is an ISO date: an open board's flow chart runs to it."""
    start = (datetime.fromisoformat(board["createdAt"]).astimezone(timezone.utc).date() + timedelta(days=1)).isoformat()
    closed_at = board["closedAt"]
    groups = {g: {k: {"points": 0, "done": 0, "items": 0, "unestimated": 0} for k in KINDS} for g in ("planned", "added")}
    carry, dropped, per_day = [], 0, {}
    for item in items:
        issue = item["content"]
        k = issue and kind(issue)
        if not k:
            continue
        if issue["closedAt"] and issue["stateReason"] in ("NOT_PLANNED", "DUPLICATE"):
            dropped += 1
            continue
        points = (item["estimate"] or {}).get("number")
        done = issue["closedAt"] is not None and (closed_at is None or issue["closedAt"] < closed_at)
        cell = groups["planned" if item["createdAt"][:10] < start else "added"][k]
        cell["items"] += 1
        if points is None:
            cell["unestimated"] += 1
        else:
            cell["points"] += points
            cell["done"] += points if done else 0
        if done:
            day = issue["closedAt"][:10]
            per_day[day] = per_day.get(day, 0) + (points or 0)
        else:
            carry.append({"number": issue["number"], "title": issue["title"], "url": issue["url"], "kind": k,
                          "points": points})
    end = closed_at and closed_at[:10]
    days = (date.fromisoformat(end or today) - date.fromisoformat(start)).days + 1
    flow = [(date.fromisoformat(start) + timedelta(days=i)).isoformat() for i in range(max(days, 0))]
    return {
        "iteration": int(re.search(r"\d+$", board["title"]).group()),
        "board": board["number"], "url": board["url"], "start": start, "end": end,
        **groups, "carryOver": carry, "dropped": dropped,
        "flow": [{"date": d, "points": per_day.get(d, 0)} for d in flow],
    }


BOARDS = (
    "query($o:String!,$c:String){organization(login:$o){projectsV2(first:50,after:$c)"
    "{pageInfo{hasNextPage endCursor}nodes{number title url createdAt closedAt}}}}"
)
ITEMS = (
    "query($o:String!,$n:Int!,$c:String){organization(login:$o){projectV2(number:$n){"
    "items(first:100,after:$c){pageInfo{hasNextPage endCursor}nodes{createdAt "
    'estimate:fieldValueByName(name:"Estimate"){... on ProjectV2ItemFieldNumberValue{number}} '
    "content{... on Issue{number title url closedAt stateReason issueType{name} labels(first:20){nodes{name}} "
    "parent{labels(first:20){nodes{name}}}}}}}}}}"
)


def gql(query, **variables):
    args = ["gh", "api", "graphql", "-f", f"query={query}"]
    for k, v in variables.items():
        args += ["-F" if isinstance(v, int) else "-f", f"{k}={v}"]
    return json.loads(subprocess.run(args, check=True, capture_output=True, text=True).stdout)["data"]


def pages(query, path, **variables):
    cursor = None
    while True:
        conn = gql(query, **variables, **({"c": cursor} if cursor else {}))
        for key in path:
            conn = conn[key]
        yield from conn["nodes"]
        if not conn["pageInfo"]["hasNextPage"]:
            return
        cursor = conn["pageInfo"]["endCursor"]


def iteration_of(ref):
    """N on tag iter-N, None (every iteration) elsewhere."""
    m = re.fullmatch(r"iter-(\d+)", ref)
    return int(m.group(1)) if m else None


def main(argv):
    out = argv[0]
    ref = argv[argv.index("--ref") + 1] if "--ref" in argv else "staging"
    repo = argv[argv.index("--repo") + 1] if "--repo" in argv else "MESW-LES-2627/les-project-group-8"
    last = iteration_of(ref)
    owner = repo.split("/")[0]
    today = datetime.now(timezone.utc).date().isoformat()
    try:
        boards = []
        for b in pages(BOARDS, ("organization", "projectsV2"), o=owner):
            m = re.fullmatch(re.escape(PREFIX) + r" (\d+)", b["title"])
            if m and int(m.group(1)) >= FIRST and (last is None or int(m.group(1)) <= last):
                boards.append(b)
        result = {"available": True, "iterations": sorted(
            (panel(b, list(pages(ITEMS, ("organization", "projectV2", "items"), o=owner, n=b["number"])), today)
             for b in boards),
            key=lambda p: p["iteration"],
        )}
    except (subprocess.CalledProcessError, KeyError, TypeError, json.JSONDecodeError) as e:
        reason = getattr(e, "stderr", None) or repr(e)
        warn(f"Could not read the iteration boards, so the site shows no iteration panel: {reason}")
        result = {"available": False, "iterations": []}
    with open(out, "w") as f:
        json.dump(result, f, indent=1)


if __name__ == "__main__":
    main(sys.argv[1:])
