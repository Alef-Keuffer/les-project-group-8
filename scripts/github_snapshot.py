#!/usr/bin/env python3
"""The GitHub snapshot the site reads instead of sending the reader to GitHub (#647, ADR 0017).

    python3 scripts/github_snapshot.py <out.json> --ref staging|iter-N --repo owner/name [--sha SHA]

Writes snapshot.json: the pull requests and issues created or closed in the iteration's window, the board's items,
the CI runs on `staging` and `main`, the compare from the previous tag, and the branch rules of `main` and `staging`.
The window runs from the previous iter tag's commit (iter-(N-1) on tag iter-N, the last tag on staging) to SHA's
commit. Everything is read with GH_TOKEN (`github.token` in CI) but the board, which needs the project scope:
PROJECT_TOKEN, when set. Never fails on GitHub: a part that cannot be read is null, its reason under `errors`, and
the site shows it as a gap. The format is documented in docs/pipeline.md ("GitHub snapshot") and typed in
site/src/lib/snapshot.ts. Self-check: scripts/test_github_snapshot.py.
"""
import argparse
import json
import os
import re
import subprocess
from datetime import datetime, timezone

from board import ESTIMATE, READ_ERRORS, current_board, pages, warn

VERSION = 1
BRANCHES = ("staging", "main")
PULLS = (
    "query($o:String!,$r:String!,$c:String){repository(owner:$o,name:$r){pullRequests(first:50,after:$c,"
    "orderBy:{field:UPDATED_AT,direction:DESC}){pageInfo{hasNextPage endCursor}nodes{number title url state isDraft "
    "createdAt updatedAt mergedAt closedAt baseRefName author{login} reviews(states:APPROVED,first:20)"
    "{nodes{author{login}}}}}}}"
)
ISSUES = (
    "query($o:String!,$r:String!,$c:String){repository(owner:$o,name:$r){issues(first:100,after:$c,"
    "orderBy:{field:UPDATED_AT,direction:DESC}){pageInfo{hasNextPage endCursor}nodes{number title url state "
    "stateReason createdAt updatedAt closedAt issueType{name} labels(first:20){nodes{name}} "
    "assignees(first:10){nodes{login}} author{login}}}}}"
)
ITEMS = (
    "query($o:String!,$n:Int!,$c:String){organization(login:$o){projectV2(number:$n){items(first:100,after:$c)"
    "{pageInfo{hasNextPage endCursor}nodes{" + ESTIMATE + " "
    'status:fieldValueByName(name:"Status"){... on ProjectV2ItemFieldSingleSelectValue{name}} '
    "content{... on Issue{number title url state issueType{name} assignees(first:10){nodes{login}}}}}}}}}"
)


def login(actor):
    return (actor or {}).get("login") or "ghost"  # GitHub's name for a deleted account


def pull(node):
    """A pull request with its distinct approvers other than its author."""
    author = login(node["author"])
    approvers = []
    for review in node["reviews"]["nodes"]:
        who = login(review["author"])
        if who != author and who not in approvers:
            approvers.append(who)
    return {
        "number": node["number"], "title": node["title"], "url": node["url"], "state": node["state"],
        "draft": node["isDraft"], "base": node["baseRefName"], "author": author, "approvers": approvers,
        "created": node["createdAt"], "merged": node["mergedAt"], "closed": node["closedAt"],
    }


def issue(node):
    return {
        "number": node["number"], "title": node["title"], "url": node["url"], "state": node["state"],
        "stateReason": node["stateReason"], "type": (node["issueType"] or {}).get("name"),
        "labels": [l["name"] for l in node["labels"]["nodes"]],
        "assignees": [a["login"] for a in node["assignees"]["nodes"]], "author": login(node["author"]),
        "created": node["createdAt"], "closed": node["closedAt"],
    }


def item(node):
    """A board item that is an issue, with its Status, Estimate and assignees; None for a draft or a PR."""
    content = node["content"] or {}
    if "number" not in content:
        return None
    estimate = (node["estimate"] or {}).get("number")
    return {
        "number": content["number"], "title": content["title"], "url": content["url"],
        "type": (content["issueType"] or {}).get("name"), "state": content["state"],
        "status": (node["status"] or {}).get("name"),
        "estimate": int(estimate) if estimate is not None and estimate == int(estimate) else estimate,
        "assignees": [a["login"] for a in content["assignees"]["nodes"]],
    }


def run(r):
    return {
        "id": r["id"], "workflow": r["name"], "branch": r["head_branch"], "event": r["event"], "status": r["status"],
        "conclusion": r["conclusion"], "sha": r["head_sha"], "created": r["created_at"], "url": r["html_url"],
    }


def in_window(entry, since, until):
    """Created or closed in [since, until]; since None means from the start. ISO UTC strings compare as text."""
    return any(t and (since is None or t >= since) and t <= until for t in (entry["created"], entry["closed"]))


def base_tag(ref, tags):
    """The tag the window and compare start from: iter-(N-1) for iter-N, the highest tag elsewhere, or None."""
    numbers = sorted(int(t[5:]) for t in tags if re.fullmatch(r"iter-\d+", t))
    m = re.fullmatch(r"iter-(\d+)", ref)
    earlier = [n for n in numbers if m is None or n < int(m.group(1))]
    return f"iter-{earlier[-1]}" if earlier else None


def snapshot(readers, *, ref, repo, base, since, until):
    """The snapshot from readers {part: () -> data}. A part whose read fails is null, its reason under `errors`;
    pulls and issues are kept only inside the window."""
    result = {"version": VERSION, "ref": ref, "repo": repo, "base": base, "since": since, "until": until,
              "taken": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"), "errors": {}}
    for name in ("pulls", "issues", "board", "runs", "compare", "rules"):
        read = readers.get(name)
        try:
            data = read() if read else None
        except READ_ERRORS as e:
            reason = " ".join(str(getattr(e, "stderr", None) or e).split())
            warn(f"GitHub snapshot: could not read {name}, so the site shows it as a gap: {reason}")
            result["errors"][name], data = reason, None
        if name in ("pulls", "issues") and data is not None:
            data = [e for e in data if in_window(e, since, until)]
        result[name] = data
    return result


# The reads, through `gh` and GH_TOKEN.

def gh_json(*args):
    out = subprocess.run(["gh", "api", *args], check=True, capture_output=True, text=True).stdout
    return [json.loads(line) for line in out.splitlines() if line.strip()]


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout.strip()


def utc(timestamp):
    return datetime.fromisoformat(timestamp).astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def recent(query, path, since, **variables):
    """Nodes of a connection ordered by updatedAt descending, until one was last updated before since."""
    for node in pages(query, path, **variables):
        if since and node["updatedAt"] < since:
            return
        yield node


def readers(repo, ref, base, since, until, target):
    owner, name = repo.split("/")
    project_token = os.environ.get("PROJECT_TOKEN")

    def board():
        if not project_token:
            raise KeyError("PROJECT_TOKEN is not set")
        token = os.environ.get("GH_TOKEN")
        os.environ["GH_TOKEN"] = project_token  # only the board reads need the project scope
        try:
            m = re.fullmatch(r"iter-(\d+)", ref)
            b = current_board(owner, int(m.group(1)) if m else None)
            if b is None:
                return None
            items = [item(n) for n in pages(ITEMS, ("organization", "projectV2", "items"), o=owner, n=b["number"])]
            return {"number": b["number"], "title": b["title"], "url": b["url"], "items": [i for i in items if i]}
        finally:
            if token is None:
                os.environ.pop("GH_TOKEN", None)
            else:
                os.environ["GH_TOKEN"] = token

    def runs():
        window = f"{since or '*'}..{until}"
        return [run(r) for branch in BRANCHES for r in gh_json(
            "--paginate", f"repos/{repo}/actions/runs?branch={branch}&created={window}&per_page=100",
            "--jq", ".workflow_runs[]")]

    def compare():
        if base is None:
            return None
        path = f"repos/{repo}/compare/{base}...{target}"
        [head] = gh_json(path, "--jq", "{aheadBy: .ahead_by, total: .total_commits, url: .html_url}")
        commits = gh_json("--paginate", f"{path}?per_page=100", "--jq", '.commits[] | {sha, author: '
                          '(.author.login // .commit.author.name), date: .commit.committer.date, '
                          'message: (.commit.message | split("\\n")[0])}')
        return head | {"base": base, "head": target, "commits": commits}

    def rules():
        return {branch: gh_json(f"repos/{repo}/rules/branches/{branch}", "--jq", "[.[] | {type, parameters}]")[0]
                for branch in BRANCHES}

    return {
        "pulls": lambda: [pull(n) for n in recent(PULLS, ("repository", "pullRequests"), since, o=owner, r=name)],
        "issues": lambda: [issue(n) for n in recent(ISSUES, ("repository", "issues"), since, o=owner, r=name)],
        "board": board, "runs": runs, "compare": compare, "rules": rules,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("out")
    parser.add_argument("--ref", default="staging")
    parser.add_argument("--repo", default="MESW-LES-2627/les-project-group-8")
    parser.add_argument("--sha", default="HEAD", help="the commit the window ends at, and the compare's head")
    args = parser.parse_args(argv)
    base = base_tag(args.ref, git("tag", "-l", "iter-*").split())
    since = base and utc(git("log", "-1", "--format=%cI", base))
    until = utc(git("log", "-1", "--format=%cI", args.sha))
    target = args.ref if args.ref.startswith("iter-") else git("rev-parse", args.sha)
    result = snapshot(readers(args.repo, args.ref, base, since, until, target),
                      ref=args.ref, repo=args.repo, base=base, since=since, until=until)
    with open(args.out, "w") as f:
        json.dump(result, f, indent=1)


if __name__ == "__main__":
    main()
