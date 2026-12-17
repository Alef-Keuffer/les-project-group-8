#!/usr/bin/env python3
"""The iteration panel and flow chart the site shows (grilling Q25b, views 2 and 3).

    python3 scripts/iteration_panel.py <out.json> [--ref staging|iter-N] [--repo owner/name]

Reads every "Group 8 — Iteration N" board (up to N on tag iter-N) and writes,
per board, planned vs done, the items added mid-iteration apart, split into
value (stories), enabling (Tasks outside a story), bugs and unclassified, what
was dropped, the carry-over, and what was closed per day. From iteration 3 on
the figures are in points, the board's Estimate; iterations 1 and 2 had no
Estimates, so theirs count items. The start date is the `Start: YYYY-MM-DD`
line of the iteration's backlog doc (docs/pipeline.md#the-site): an item is
planned when it was on the board by the end of that day (UTC). Without it the
panel shows no planned/added split. An iteration ends when its board is closed.
Needs a token with the project scope (PROJECT_TOKEN in CI). Never fails on
GitHub: it warns and writes {"available": false}, and the site says so.
"""
import argparse
import json
import re
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

PREFIX = "Group 8 — Iteration"
POINTS_FROM = 3  # iterations 1 and 2 had no Estimates: their panel counts items
KINDS = ("value", "enabling", "bugs", "unclassified")
DROPPED = ("NOT_PLANNED", "DUPLICATE")
ROOT = Path(__file__).resolve().parent.parent


def warn(message):
    print(f"::warning::{' '.join(str(message).split())}", file=sys.stderr)


def start_of(backlog):
    """The `Start: YYYY-MM-DD` line of a backlog doc, or None."""
    m = re.search(r"^Start: (\d{4}-\d{2}-\d{2})\s*$", backlog, re.M)
    return m and m.group(1)


def kind(issue):
    """value, enabling, bugs or unclassified; None for what is never counted (an epic, a Task under a story)."""
    labels = {l["name"] for l in issue["labels"]["nodes"]}
    parent = {l["name"] for l in (issue["parent"] or {"labels": {"nodes": []}})["labels"]["nodes"]}
    issue_type = (issue["issueType"] or {}).get("name")
    if "epic" in labels:
        return None
    if "user-story" in labels:
        return "value"
    if issue_type == "Bug":
        return "bugs"
    if issue_type == "Task":
        return None if "user-story" in parent else "enabling"
    return "unclassified"


def day(timestamp):
    return datetime.fromisoformat(timestamp).astimezone(timezone.utc).date().isoformat()


def panel(board, items, today, start, points=True):
    """One board's panel. today is an ISO date (an open board's flow runs to it); start the backlog's, or None."""
    closed_at = board["closedAt"]
    groups = {g: {k: {"items": 0, "done": 0, "points": 0, "pointsDone": 0, "unestimated": 0} for k in KINDS}
              for g in (("planned", "added") if start else ("all",))}
    carry, dropped, per_day = [], [], {}
    for item in items:
        issue = item["content"]
        k = issue and kind(issue)
        if not k:
            continue
        estimate = (item["estimate"] or {}).get("number") if points else None
        closed_in = issue["closedAt"] is not None and (closed_at is None or issue["closedAt"] < closed_at)
        is_dropped = closed_in and issue["stateReason"] in DROPPED
        done = closed_in and not is_dropped
        group = "all" if not start else "planned" if day(item["createdAt"]) <= start else "added"
        c = groups[group][k]
        c["items"] += 1
        c["done"] += done
        if estimate is None:
            c["unestimated"] += points  # counts-only panels track no Estimates
        else:
            c["points"] += estimate
            c["pointsDone"] += estimate if done else 0
        if done:
            d = day(issue["closedAt"])
            per_day[d] = per_day.get(d, 0) + ((estimate or 0) if points else 1)
        else:
            entry = {"number": issue["number"], "title": issue["title"], "url": issue["url"], "kind": k,
                     "group": group, "points": estimate}
            (dropped if is_dropped else carry).append(entry)
    end = closed_at and day(closed_at)
    # The flow starts on the board's creation day, or the first earlier closure, so it sums to done.
    first = date.fromisoformat(min([day(board["createdAt"]), *per_day]))
    days = (date.fromisoformat(end or today) - first).days + 1
    flow = [(first + timedelta(days=i)).isoformat() for i in range(max(days, 0))]
    return {
        "iteration": int(re.search(r"\d+$", board["title"]).group()),
        "board": board["number"], "url": board["url"], "points": points, "start": start, "end": end,
        "groups": groups, "carryOver": carry, "dropped": dropped,
        "flow": [{"date": d, "closed": per_day.get(d, 0)} for d in flow],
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


def backlog_start(n):
    """The start date in iteration n's backlog doc in this checkout, or None."""
    path = ROOT / "docs" / "iterations" / str(n) / f"i{n:02d}.d008-iteration-backlog.md"
    return start_of(path.read_text()) if path.exists() else None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out")
    parser.add_argument("--ref", default="staging")
    parser.add_argument("--repo", default="MESW-LES-2627/les-project-group-8")
    args = parser.parse_args(argv)
    tag = re.fullmatch(r"iter-(\d+)", args.ref)
    last = int(tag.group(1)) if tag else None  # iterations up to N on tag iter-N, every one elsewhere
    owner = args.repo.split("/")[0]
    today = datetime.now(timezone.utc).date().isoformat()
    try:
        boards = {}
        for b in pages(BOARDS, ("organization", "projectsV2"), o=owner):
            m = re.fullmatch(re.escape(PREFIX) + r" (\d+)", b["title"])
            if m and (last is None or int(m.group(1)) <= last):
                boards[int(m.group(1))] = b
        result = {"available": True, "iterations": [
            panel(b, list(pages(ITEMS, ("organization", "projectV2", "items"), o=owner, n=b["number"])), today,
                  backlog_start(n), points=n >= POINTS_FROM)
            for n, b in sorted(boards.items())
        ]}
    except Exception as e:  # the site degrades to "not available" rather than failing the publish
        reason = getattr(e, "stderr", None) or repr(e)
        warn(f"Could not read the iteration boards, so the site shows no iteration panel: {reason}")
        result = {"available": False, "iterations": []}
    with open(args.out, "w") as f:
        json.dump(result, f, indent=1)


if __name__ == "__main__":
    main()
