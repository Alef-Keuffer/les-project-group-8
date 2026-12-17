#!/usr/bin/env python3
"""Turn `scripts/traceability.py --json` output into the published views (ADR 0014, grilling Q11, Q21).

    python3 scripts/publish_views.py traceability.json OUT_DIR --ref iter-4 --sha SHA --run-url URL --repo OWNER/REPO

Writes into OUT_DIR, the directory the publish workflow copies to GitHub Pages:
- views.md: the Release body. It names the ref, commit and run it came from, then the MVP progress, the AC-to-test
  matrix, the story index and the epic map.
- badge.svg: the MVP progress, "N of M stories", which the claim embeds.
- traceability.json: the input, as a Release asset and for the site.
- index.html: a plain page linking the files above and any file another generator wrote into OUT first, such as
  scripts/iteration_backlog.py's backlog.md, until the site app exists.
When OUT_DIR already holds increment.md and increment.json (`scripts/product_increment.py`), the Release body puts the
Product Increment before the matrix and index.html links them.
Self-check: scripts/test_publish_views.py.
"""
import argparse
import html
import json
import shutil
import sys
from pathlib import Path

from traceability import render_markdown, stories_count


def badge_text(report):
    overall = report["progress"]["overall"]
    return stories_count(overall) if report["progress"]["available"] else "not available"


def badge(report):
    """A flat SVG badge, "MVP progress | N of M stories"."""
    label, value = "MVP progress", badge_text(report)
    # shortcut: widths estimated at 7px a character (Verdana 11px); measure text if a label ever looks clipped.
    left, right = 7 * len(label) + 10, 7 * len(value) + 10
    width = left + right
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="20" role="img" aria-label="{label}: {value}">
<title>{label}: {value}</title>
<rect width="{left}" height="20" fill="#555"/>
<rect x="{left}" width="{right}" height="20" fill="#007ec6"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">
<text x="{left / 2}" y="14">{label}</text>
<text x="{left + right / 2}" y="14">{value}</text>
</g>
</svg>
"""


def cell(text):
    return str(text).replace("|", "\\|")


def release_body(report, ref, sha, run_url, repo, increment=""):
    """The Release body: where it came from, the MVP progress and matrix, the story index and the epic map."""
    link = {story["id"]: f"[{story['id']}](https://github.com/{repo}/blob/{ref}/docs/stories/{story['id']}.md)"
            for story in report["stories"]}
    lines = [f"Generated from `{ref}` at commit {sha} by run {run_url}. Do not edit: CI writes it.", ""]
    if ref.startswith("iter-"):
        n = ref.removeprefix("iter-")
        lines += [f"Claim: https://github.com/{repo}/blob/{ref}/docs/iterations/{n}/CLAIM.md", ""]
        if n.isdigit() and int(n) > 0:
            lines += [f"Changes since iteration {int(n) - 1}: https://github.com/{repo}/compare/iter-{int(n) - 1}...{ref}", ""]
    # The increment block already gives the MVP headline and per-outcome table, so the matrix keeps only the story status.
    lines += ([increment] if increment else []) + [render_markdown(report, headline=not increment), "## Story index", "",
             "| Story | Title | Epic | Outcome | Status | Issue |", "| --- | --- | --- | --- | --- | --- |"]
    for story in report["stories"]:
        fields = story["frontmatter"]
        issue = f"#{fields['issue']}" if fields.get("issue") else ""
        stretch = " (stretch)" if story["stretch"] else ""
        lines.append(f"| {link[story['id']]} | {cell(story['title'])} | {cell(fields.get('epic', ''))} | "
                     f"{cell(fields.get('outcome', ''))} | {cell(story['status'])}{stretch} | {issue} |")
    # Each epic's stories, with how many are Done of those not Obsolete.
    lines += ["", "## Epic map", "", "| Epic | Done | Stories |", "| --- | --- | --- |"]
    epics = {}
    for story in report["stories"]:
        epics.setdefault(story["frontmatter"].get("epic", ""), []).append(story)
    for epic, stories in sorted(epics.items(), key=lambda item: (len(item[0]), item[0])):
        counted = [story for story in stories if story["status"] != "Obsolete"]
        done = sum(story["status"] == "Done" for story in counted)
        listed = ", ".join(f"{link[story['id']]} ({story['status']})" for story in stories)
        lines.append(f"| {cell(epic)} | {done} of {len(counted)} stories | {listed} |")
    # shortcut: a Release body holds 125,000 characters; past that, move the matrix's details table to the site only.
    return "\n".join(lines) + "\n"


def index_page(ref, sha, run_url, files):
    """A plain page linking the generated files, until the site app exists."""
    items = "\n".join(f'<li><a href="{html.escape(name)}">{html.escape(name)}</a></li>' for name in files)
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Generated views: {html.escape(ref)}</title></head>
<body>
<h1>Generated views: {html.escape(ref)}</h1>
<p><img src="badge.svg" alt="MVP progress"></p>
<p>Generated from <code>{html.escape(ref)}</code> at commit <code>{html.escape(sha)}</code> by
<a href="{html.escape(run_url)}">{html.escape(run_url)}</a>.</p>
<ul>
{items}
</ul>
</body>
</html>
"""


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("report", type=Path, help="the JSON `scripts/traceability.py --json` wrote")
    parser.add_argument("out", type=Path, help="the directory to write the views into")
    parser.add_argument("--ref", required=True, help="the tag or branch the views are of: iter-4, staging")
    parser.add_argument("--sha", required=True, help="the commit the views are of")
    parser.add_argument("--run-url", required=True, help="the workflow run that generated them")
    parser.add_argument("--repo", required=True, help="OWNER/REPO, for links to the story files at the ref")
    args = parser.parse_args(argv)
    report = json.loads(args.report.read_text())
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "badge.svg").write_text(badge(report))
    increment = args.out / "increment.md"
    increment = increment.read_text() if increment.exists() else ""
    (args.out / "views.md").write_text(release_body(report, args.ref, args.sha, args.run_url, args.repo, increment))
    if args.report.resolve() != (args.out / "traceability.json").resolve():
        shutil.copyfile(args.report, args.out / "traceability.json")
    files = ["views.md", "traceability.json", "badge.svg"]
    # Views other generators wrote into OUT first, such as scripts/iteration_backlog.py's.
    files += sorted(path.name for path in args.out.iterdir() if path.name not in files + ["index.html"])
    (args.out / "index.html").write_text(index_page(args.ref, args.sha, args.run_url, files))
    return 0


if __name__ == "__main__":
    sys.exit(main())
