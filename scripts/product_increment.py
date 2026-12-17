#!/usr/bin/env python3
"""Generate the Product Increment: the MVP progress block, then "Delivered in `iter-N`" (grilling Q3, Q28).

    python3 scripts/product_increment.py traceability.json OUT_DIR --ref iter-4 --repo OWNER/REPO [--github]

Reads `scripts/traceability.py --json` output and writes OUT_DIR/increment.md and OUT_DIR/increment.json, which
`scripts/publish_views.py` puts in the Release body and on Pages. With --github, it reads through `gh` the iteration's
board (for tag iter-N, "Group 8 — Iteration N"; otherwise the open one with the highest number), each story issue's
open sub-issues labelled `debt`, and the story gallery on the `screenshots` branch. Without it, or when GitHub cannot be
read, the table says it is not available. Only the review verdict is hand-written, in the claim
(docs/pipeline.md#product-increment).
Self-check: scripts/test_product_increment.py.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

from board import PREFIX, READ_ERRORS, current_board, warn
from traceability import stories_count


def gh(*args):
    """gh's parsed JSON output, or None with a warning when it fails."""
    out = subprocess.run(["gh", *args], capture_output=True, text=True)
    try:
        body = json.loads(out.stdout)
    except json.JSONDecodeError:
        body = None
    if out.returncode or body is None:
        reason = (body or {}).get("message") if isinstance(body, dict) else None
        warn(f"gh {args[0]} {args[1]} failed: {reason or out.stderr.strip() or f'exited {out.returncode}'}")
        return None
    return body


def fetch_board(numbers, repo, iteration):
    """{board, url, issues, debt} for the story issues: the iteration board's title and link, the given issues on it,
    and each one's open sub-issues labelled `debt`. iteration is N for tag iter-N, or None for the open board."""
    owner, name = repo.split("/")
    fields = (
        "projectItems(first: 20, includeArchived: false) { nodes { project { number } } } "
        "subIssues(first: 50) { nodes { number title state labels(first: 20) { nodes { name } } } }"
    )
    # `id` keeps the selection valid when there are no story issues; it is skipped below.
    issues = " ".join(["id"] + [f"i{n}: issue(number: {int(n)}) {{ {fields} }}" for n in numbers])
    query = f'query {{ repository(owner: "{owner}", name: "{name}") {{ {issues} }} }}'
    # gh exits 1 on any partial error, such as one missing issue: keep the data it read and warn about the rest.
    out = subprocess.run(["gh", "api", "graphql", "-f", f"query={query}"], capture_output=True, text=True)
    try:
        body = json.loads(out.stdout)
    except json.JSONDecodeError:
        body = {}
    for error in body.get("errors") or []:
        warn(f"Reading the story issues: {error.get('message', error)}")
    data = body.get("data") or {}
    if not data.get("repository"):
        reason = body.get("message") or out.stderr.strip() or f"gh exited {out.returncode}"
        warn(f"Could not read the iteration board, so the Delivered table is not available: {reason}")
        return None
    try:
        board = current_board(owner, iteration)
    except READ_ERRORS as error:
        warn(f"Could not read the iteration board, so the Delivered table is not available: "
             f"{getattr(error, 'stderr', None) or error!r}")
        return None
    if board is None:
        warn(f"No {PREFIX} {iteration or ''} board found, so the Delivered table is not available.")
        return None
    found = {alias[1:]: item for alias, item in data["repository"].items() if alias != "id" and item}
    return {
        "board": board["title"],
        "url": board["url"],
        "issues": [n for n, item in found.items()
                   if any(i["project"]["number"] == board["number"] for i in item["projectItems"]["nodes"])],
        "debt": {n: [{"number": sub["number"], "title": sub["title"]} for sub in item["subIssues"]["nodes"]
                     if sub["state"] == "OPEN" and any(label["name"] == "debt" for label in sub["labels"]["nodes"])]
                 for n, item in found.items()},
    }


def fetch_gallery(repo):
    """{sha, ids, stills}: the `screenshots` commit the story gallery is read at, and the story ids with a GIF
    and with a still (the recording's last frame, a PNG) there."""
    sha = subprocess.run(["gh", "api", f"repos/{repo}/commits/screenshots", "--jq", ".sha"],
                         capture_output=True, text=True)
    if sha.returncode:
        warn(f"Could not read the story gallery, so no GIFs: {sha.stdout.strip() or sha.stderr.strip()}")
        return None
    sha = sha.stdout.strip()
    names = gh("api", f"repos/{repo}/contents/stories?ref={sha}")
    if names is None:
        return None
    def ids(ext):
        return [entry["name"].removesuffix(ext) for entry in names if entry["name"].endswith(ext)]
    return {"sha": sha, "ids": ids(".gif"), "stills": ids(".png")}


def increment(report, board, gallery, ref, repo):
    """The Product Increment as a dict: the MVP progress and, when the board was read, each story on it."""
    delivered = None
    if board is not None:
        delivered = []
        for story in report["stories"]:
            fields = story["frontmatter"]
            issue = str(fields.get("issue", ""))
            # An Obsolete story was dropped, though its issue may still be on the board.
            if issue not in board["issues"] or story["status"] == "Obsolete":
                continue
            has_gif = gallery is not None and story["id"] in gallery["ids"]
            delivered.append({
                "id": story["id"], "title": story["title"], "issue": issue, "outcome": fields.get("outcome"),
                "status": story["status"], "route": fields.get("route"),
                "gif": f"https://github.com/{repo}/raw/{gallery['sha']}/stories/{story['id']}.gif" if has_gif else None,
                "debt": board["debt"].get(issue, []),
            })
    return {"ref": ref, "repo": repo, "progress": report["progress"],
            "board": board and {"title": board["board"], "url": board["url"]},
            "gallery": gallery and f"https://github.com/{repo}/blob/{gallery['sha']}/stories/README.md",
            "gifs": gallery,  # the site's story gallery reads this instead of GitHub
            "delivered": delivered}


def cell(text):
    return str(text).replace("|", "\\|")


def render(inc):
    """The block first (overall and per-outcome MVP progress), then the Delivered table under "See more"."""
    ref, repo, progress = inc["ref"], inc["repo"], inc["progress"]
    blob = f"https://github.com/{repo}/blob/{ref}"
    headline = (
        f"MVP progress: {stories_count(progress['overall'])} Done." if progress["available"] else
        f"MVP progress is not available: the issue states of {progress['overall']['unknown']} stories could not be read."
    )
    lines = ["## Product Increment", "", headline, "", "| Outcome | Done |", "| --- | --- |"]
    lines += [f"| [{o}]({blob}/docs/mvp.md#{o.lower()}) | {stories_count(t)} |" for o, t in progress["outcomes"].items()]
    lines += ["", f"<details><summary>See more: Delivered in `{ref}`</summary>", ""]
    if inc["delivered"] is None:
        lines += ["Not available: the iteration board could not be read.", ""]
    else:
        gallery = f" GIFs come from the [story gallery]({inc['gallery']})." if inc["gallery"] else ""
        lines += [f"One row per story on the [{inc['board']['title']}]({inc['board']['url']}) board, "
                  f"with its derived status.{gallery} Known debt is the story's open sub-issues labelled `debt`.", "",
                  "| Story | Outcome | Status | Where to see it | GIF | Known debt |",
                  "| --- | --- | --- | --- | --- | --- |"]
        for row in inc["delivered"]:
            story = (f"[{row['id']}: {cell(row['title'])}]({blob}/docs/stories/{row['id']}.md), "
                     f"[#{row['issue']}](https://github.com/{repo}/issues/{row['issue']})")
            route = f"`{cell(row['route'])}`" if row["route"] else "none"
            gif = f"[GIF]({row['gif']})" if row["gif"] else "none"
            debt = "<br>".join(f"[#{d['number']}](https://github.com/{repo}/issues/{d['number']}) {cell(d['title'])}"
                               for d in row["debt"]) or "None"
            lines.append(f"| {story} | {cell(row['outcome'] or 'none')} | {row['status']} | {route} | {gif} | {debt} |")
        lines.append("")
    return "\n".join(lines + ["</details>", ""])


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("report", type=Path, help="the JSON `scripts/traceability.py --json` wrote")
    parser.add_argument("out", type=Path, help="the directory to write increment.md and increment.json into")
    parser.add_argument("--ref", required=True, help="the tag or branch: iter-4, staging")
    parser.add_argument("--repo", required=True, help="OWNER/REPO")
    parser.add_argument("--github", action="store_true", help="read the board, debt and gallery with gh (`project` scope)")
    args = parser.parse_args(argv)
    report = json.loads(args.report.read_text())
    board = gallery = None
    if args.github:
        numbers = sorted({s["frontmatter"]["issue"] for s in report["stories"]
                          if str(s["frontmatter"].get("issue", "")).isdigit()}, key=int)
        n = args.ref.removeprefix("iter-")
        board = fetch_board(numbers, args.repo, int(n) if args.ref.startswith("iter-") and n.isdigit() else None)
        gallery = fetch_gallery(args.repo)
    inc = increment(report, board, gallery, args.ref, args.repo)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "increment.json").write_text(json.dumps(inc, indent=2) + "\n")
    (args.out / "increment.md").write_text(render(inc))
    return 0


if __name__ == "__main__":
    sys.exit(main())
