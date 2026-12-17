#!/usr/bin/env python3
"""Build the AC-to-test matrix from the story files and the tests' AC ids (grilling Q9, Q17; ADR 0014).

    python3 scripts/traceability.py [--key KEY] [--junit backend=junit.xml --run backend=RUN_ID:HEAD_SHA[:EVENT]]
                                    [--junit e2e=junit.xml --run e2e=RUN_ID:HEAD_SHA[:EVENT]] [--json matrix.json] [--github]

Reads every docs/stories/USn.md, finds the tests that name ACs in backend/tests (pytest marker `ac`) and
frontend/e2e/*.spec.ts (Playwright tag `@ac:<id>`), and prints the matrix (story, AC, tests, result) as
Markdown. A suite given a JUnit file takes its tests and results from it; a suite without one lists the tests
found in the source with "no result yet"; --key and --run name where a suite's JUnit came from. --json also
writes the matrix as JSON for the publish workflow: each story's raw frontmatter, its ACs and their tests, and
the key, run and commit of each suite's JUnit. Exits 1 when a test names an unknown or superseded AC, a story
file misses a required field, an AC id cell is not a valid id, or an AC id is another story's or listed twice.
An AC with no test is a gap, not an error, and a story's `manual:` frontmatter can give the reason it is checked
by hand. An Obsolete story has no gaps. Above the matrix it prints each story's derived status and the MVP progress
("N of M stories", overall and per outcome); --github reads the story issues and the iteration board for them with gh.
The rules and the JSON fields: docs/pipeline.md#story-status-and-mvp-progress. Self-check: scripts/test_traceability.py.
"""
import argparse
import ast
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

REQUIRED = ("id", "title", "epic")
NO_RESULT = "no result yet"
UNKNOWN = "Unknown"
ITERATION_PROJECT = "Group 8 — Iteration"
# test(…) or test.describe(…), with an optional modifier, then its title string.
E2E_CALL = re.compile(
    r"""(?<![.\w])test(\.describe)?(?:\.(?:only|skip|fixme|fail|serial|parallel))?\(\s*(['"`])((?:\\.|(?!\2).)*)\2"""
)
AC_TAG = re.compile(r"@ac:(\d+\.\d+)")


def frontmatter(text):
    """The `key: value` pairs between the opening `---` lines; a key with no value holds the indented pairs below it."""
    lines = text.split("\n")
    if lines[0].strip() != "---":
        return {}
    fields, parent = {}, None
    for line in lines[1:]:
        if line.strip() == "---":
            break
        key, _, value = line.strip().partition(":")
        if line.startswith((" ", "\t")) and parent is not None:
            fields[parent][key.strip()] = value.strip()
        elif not value.strip():
            parent = key.strip()
            fields[parent] = {}
        else:
            parent = None
            fields[key.strip()] = value.strip()
    return fields


def acceptance_criteria(text, where, errors):
    """[(ac_id, superseded)] from the first column of the `## Acceptance criteria` table; a struck id is superseded."""
    section = text.partition("## Acceptance criteria")[2].split("\n## ")[0]
    rows = []
    for line in section.split("\n"):
        if not line.strip().startswith("|"):
            continue
        cell = line.strip().strip("|").split("|")[0].strip()
        match = re.fullmatch(r"~~(\d+\.\d+)~~|(\d+\.\d+)", cell)
        if match:
            rows.append((match.group(1) or match.group(2), bool(match.group(1))))
        elif cell != "AC" and not re.fullmatch(r":?-+:?", cell):  # neither the header nor its separator row
            errors.append(f"{where}: AC id cell {cell!r} is not an id like 1.4 or ~~1.4~~")
    return rows


def load_stories(root, errors):
    stories, seen = [], {}  # seen: AC id -> the file that lists it first
    for path in sorted((root / "docs/stories").glob("US*.md"), key=lambda p: int(p.stem[2:])):
        text = path.read_text()
        fields = frontmatter(text)
        where = path.relative_to(root).as_posix()
        errors += [f"{where}: missing required field {field}" for field in REQUIRED if not fields.get(field)]
        if fields.get("id") and fields["id"] != path.stem:
            errors.append(f"{where}: id {fields['id']} does not match the file name")
        rows = acceptance_criteria(text, where, errors)
        for ac_id, _ in rows:
            if ac_id.split(".")[0] != path.stem[2:]:
                errors.append(f"{where}: AC {ac_id} does not belong to {path.stem}")
            if ac_id not in seen:
                seen[ac_id] = where
            elif seen[ac_id] == where:
                errors.append(f"{where}: AC {ac_id} is listed twice")
            else:
                errors.append(f"{where}: AC {ac_id} is also in {seen[ac_id]}")
        manual = fields.get("manual") if isinstance(fields.get("manual"), dict) else {}
        stories.append({
            "id": path.stem,
            "title": fields.get("title", ""),
            "frontmatter": {key: value for key, value in fields.items() if key != "manual"},
            "acs": [
                {"id": ac_id, "superseded": superseded, "manual": manual.get(ac_id), "tests": []}
                for ac_id, superseded in rows
            ],
        })
    return stories


def marker_ids(nodes):
    """The AC ids of every `pytest.mark.ac(...)` in nodes, also inside a list or a `pytest.param(..., marks=...)`."""
    ids = []
    for node in (inner for outer in nodes for inner in ast.walk(outer)):
        if isinstance(node, ast.Call) and ast.unparse(node.func) == "pytest.mark.ac":
            ids += [arg.value for arg in node.args if isinstance(arg, ast.Constant)]
    return ids


def pytestmark(body):
    """The values assigned to `pytestmark` in a module or class body."""
    return [n.value for n in body if isinstance(n, ast.Assign) and ast.unparse(n.targets[0]) == "pytestmark"]


def scan_backend(root):
    """[(name, ac_ids, file)] of the pytest tests that carry the `ac` marker, on the function, its class or the module."""
    tests = []
    for path in sorted((root / "backend/tests").rglob("test_*.py")):
        tree = ast.parse(path.read_text())
        where = path.relative_to(root).as_posix()

        def visit(body, prefix, inherited):
            for node in body:
                if isinstance(node, ast.ClassDef):
                    marks = node.decorator_list + pytestmark(node.body)
                    visit(node.body, f"{prefix}{node.name}::", inherited + marker_ids(marks))
                elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test"):
                    ids = inherited + marker_ids(node.decorator_list)
                    if ids:
                        tests.append((f"{where}::{prefix}{node.name}", ids, where))

        visit(tree.body, "", marker_ids(pytestmark(tree.body)))
    return tests


def strip_comments(source):
    """source with its // and /* */ comments blanked out; strings stay, and so does every offset.

    shortcut: a regex literal holding a quote or // is misread; no spec has one, parse with a TS parser if one does.
    """
    out, quote, i = list(source), None, 0
    while i < len(source):
        char = source[i]
        if quote:
            if char == "\\":
                i += 1
            elif char == quote:
                quote = None
        elif char in "'\"`":
            quote = char
        elif source.startswith(("//", "/*"), i):
            end = source.find("\n", i) if source[i + 1] == "/" else source.find("*/", i) + 2
            end = len(source) if end < 2 else end
            out[i:end] = [c if c == "\n" else " " for c in source[i:end]]
            i = end
            continue
        i += 1
    return "".join(out)


def group_end(source, start):
    """The offset just past the bracket group that opens at source[start], skipping strings."""
    depth, quote, i = 0, None, start
    while i < len(source):
        char = source[i]
        if quote:
            if char == "\\":
                i += 1
            elif char == quote:
                quote = None
        elif char in "'\"`":
            quote = char
        elif char in "([{":
            depth += 1
        elif char in ")]}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return len(source)


def scan_e2e(root):
    """[(name, ac_ids, file)] of the Playwright tests tagged `@ac:<id>`, on the test or on a test.describe around it."""
    tests = []
    for path in sorted((root / "frontend/e2e").glob("*.spec.ts")):
        where = path.relative_to(root).as_posix()
        source = strip_comments(path.read_text())
        calls = []  # (start, end, is_describe, title, ac_ids)
        for match in E2E_CALL.finditer(source):
            title = re.sub(r"\\(.)", r"\1", match.group(3))  # the source's \' is ' in the title
            rest = source[match.end():]
            options = re.match(r"\s*,\s*\{", rest)
            tags = title
            if options:
                brace = match.end() + options.end() - 1
                tags += source[brace:group_end(source, brace)]
            paren = source.index("(", match.start())
            calls.append((match.start(), group_end(source, paren), bool(match.group(1)), title, AC_TAG.findall(tags)))
        for start, _, is_describe, title, own in calls:
            if is_describe:
                continue
            around = [call for call in calls if call[2] and call[0] < start < call[1]]
            ids = [ac_id for call in around for ac_id in call[4]] + own
            if ids:
                tests.append((" › ".join([where] + [call[3] for call in around] + [title]), ids, where))
    return tests


def read_junit(path, separator, file_of):
    """[(name, ac_ids, result, file)] of every testcase in a JUnit file that has `ac` properties."""
    tests = []
    for case in ET.parse(path).iter("testcase"):
        ids = [p.get("value") for p in case.iter("property") if p.get("name") == "ac"]
        if not ids:
            continue
        if case.find("failure") is not None or case.find("error") is not None:
            result = "failed"
        elif case.find("skipped") is not None:
            result = "skipped"
        else:
            result = "passed"
        classname = case.get("classname")
        tests.append((f"{classname}{separator}{case.get('name')}", ids, result, file_of(classname)))
    return tests


def backend_file(classname):
    """The repo path of a pytest classname: pytest runs in backend/, and a class (Test*) follows its module (test_*)."""
    parts = classname.split(".")
    module = max((i for i, part in enumerate(parts) if part.startswith("test_")), default=len(parts) - 1)
    return f"backend/{'/'.join(parts[:module + 1])}.py"


# Each suite: how to find its tests in the source, how its JUnit joins classname and name, and the file a classname
# is in (Playwright's classname is the spec's path under its testDir, e2e).
SUITES = {
    "backend": {"scan": scan_backend, "separator": "::", "file": backend_file},
    "e2e": {"scan": scan_e2e, "separator": " › ", "file": lambda classname: f"frontend/e2e/{classname}"},
}


def derive_status(fields, found):
    """A story's status (grilling Q15, Q26) from its issue as fetch_issues gives it, or its frozen `status:`."""
    if not fields.get("issue"):
        return fields.get("status") or UNKNOWN
    if found is None:
        return UNKNOWN
    if found["state"] == "CLOSED":
        return "Done" if found["state_reason"] == "COMPLETED" else "Obsolete"
    if "stretch" in found["labels"] or found["board_status"] in (None, "Not Planned"):
        return "Later"
    return "Next" if found["board_status"] == "To do" else "In progress"


def progress(stories):
    """MVP progress (grilling Q2, Q25): stories Done of those with an outcome, not Obsolete, Later or stretch."""
    in_scope = [
        story for story in stories
        if story["frontmatter"].get("outcome") and story["status"] not in ("Obsolete", "Later") and not story["stretch"]
    ]

    def tally(group):
        return {
            "done": sum(story["status"] == "Done" for story in group),
            "total": len(group),
            "unknown": sum(story["status"] == UNKNOWN for story in group),
        }

    outcomes = sorted({story["frontmatter"]["outcome"] for story in in_scope})
    # An Unknown story in the denominator would deflate the figure, so progress is then not available.
    return {
        "available": not any(story["status"] == UNKNOWN for story in in_scope),
        "overall": tally(in_scope),
        "outcomes": {o: tally([s for s in in_scope if s["frontmatter"]["outcome"] == o]) for o in outcomes},
    }


def warn(message):
    """A GitHub Actions warning annotation, on one line, on stderr so it stays out of the summary."""
    print(f"::warning::{' '.join(str(message).split())}", file=sys.stderr)


def fetch_issues(numbers, repo):
    """{number: {state, state_reason, labels, board_status}} for the given issue numbers, through `gh api graphql`.

    board_status is the issue's `Status` on the current iteration's project (the open "Group 8 — Iteration" project
    with the highest number), or None when it is not on that project. Needs a token with the `project` scope.
    """
    owner, name = repo.split("/")
    fields = (
        "state stateReason labels(first: 50) { nodes { name } } "
        "projectItems(first: 20, includeArchived: false) { nodes { project { number } "
        'fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } }'
    )
    issues = " ".join(f"i{n}: issue(number: {int(n)}) {{ {fields} }}" for n in numbers)
    query = (
        f'query {{ organization(login: "{owner}") {{ projectsV2(first: 100) {{ nodes {{ number title closed }} }} }} '
        f'repository(owner: "{owner}", name: "{name}") {{ {issues} }} }}'
    )
    # Never fail the check on GitHub: keep what it could read, warn about the rest, and leave the others Unknown.
    out = subprocess.run(["gh", "api", "graphql", "-f", f"query={query}"], capture_output=True, text=True)
    try:
        body = json.loads(out.stdout)
    except json.JSONDecodeError:
        body = {}
    for error in body.get("errors") or []:
        warn(f"Reading the story issues: {error.get('message', error)}")
    data = body.get("data")
    if not data or not data.get("organization") or not data.get("repository"):
        reason = body.get("message") or out.stderr.strip() or f"gh exited {out.returncode}"
        warn(f"Could not read the story issues, so their stories show Unknown: {reason}")
        return {}
    iterations = [
        p["number"] for p in data["organization"]["projectsV2"]["nodes"]
        if p and not p["closed"] and p["title"].startswith(ITERATION_PROJECT)
    ]
    current = max(iterations, default=None)
    found = {}
    for alias, item in data["repository"].items():
        if item is None:
            continue
        on_board = [i for i in item["projectItems"]["nodes"] if i["project"]["number"] == current]
        found[alias[1:]] = {
            "state": item["state"],
            "state_reason": item["stateReason"],
            "labels": [label["name"] for label in item["labels"]["nodes"]],
            "board_status": ((on_board[0]["fieldValueByName"] or {}).get("name") or "To do") if on_board else None,
        }
    return found


def build(root, junit, issues=None):
    """The matrix as a dict: stories with their ACs, tests and derived status, the MVP progress, the gaps and the errors.

    junit maps a suite to {"path", and optionally "key", "run_id", "head_sha", "event"}: its file and the run it came from.
    issues maps an issue number to that issue as fetch_issues gives it; a story whose issue is missing is Unknown.
    """
    root = Path(root)
    errors = []
    issues = {str(number): found for number, found in (issues or {}).items()}
    stories = load_stories(root, errors)
    for story in stories:
        found = issues.get(story["frontmatter"].get("issue", ""))
        story["status"] = derive_status(story["frontmatter"], found)
        story["stretch"] = bool(found) and "stretch" in found["labels"]
        for ac in story["acs"]:
            ac["live"] = story["status"] != "Obsolete" and not ac["superseded"]
    acs = {ac["id"]: ac for story in stories for ac in story["acs"]}
    for suite, spec in SUITES.items():
        scanned = [(name, ids, NO_RESULT, file) for name, ids, file in spec["scan"](root)]
        # With JUnit, its tests carry the results; a test absent from it (deleted since the run) is still checked
        # from the source, with no result so it joins no AC.
        tests = (
            (read_junit(junit[suite]["path"], spec["separator"], spec["file"]) + [(name, ids, None, file) for name, ids, _, file in scanned])
            if suite in junit else scanned
        )
        for name, ids, result, file in tests:
            for ac_id in dict.fromkeys(ids):
                if ac_id not in acs:
                    errors.append(f"{name} names unknown AC {ac_id}")
                elif acs[ac_id]["superseded"]:
                    errors.append(f"{name} names superseded AC {ac_id}")
                elif result:
                    acs[ac_id]["tests"].append({"suite": suite, "name": name, "result": result, "file": file})
    gaps = [
        {"story": story["id"], "ac": ac["id"], "manual": ac["manual"]}
        for story in stories for ac in story["acs"] if ac["live"] and not ac["tests"]
    ]
    return {"stories": stories, "progress": progress(stories), "gaps": gaps, "errors": list(dict.fromkeys(errors)), "junit": {
        suite: {field: junit[suite].get(field) for field in ("key", "run_id", "head_sha", "event")} for suite in sorted(junit)
    }}


def untested(item):
    """What the matrix shows for an AC, or its gap, with no automated test."""
    return f"manual: {item['manual']}" if item["manual"] else "no test"


def stories_count(tally):
    if tally["unknown"]:
        return f"not available, {tally['unknown']} stories Unknown"
    return f"{tally['done']} of {tally['total']} stories"


def render_progress(report, headline=True):
    """The MVP progress block: overall and per outcome as "N of M stories", then each story's derived status.
    Without headline, only the story status: the Product Increment already shows the rest."""
    unknown = [story["id"] for story in report["stories"] if story["status"] == UNKNOWN]
    overall = report["progress"]["overall"]
    lines = []
    if headline:
        lines += ["## MVP progress", "", (
            f"MVP progress: {stories_count(overall)} Done." if report["progress"]["available"] else
            f"MVP progress is not available: the issue states of {overall['unknown']} stories could not be read."
        ), ""]
    if unknown:
        lines += [f"Status unknown, issue not read: {', '.join(unknown)}.", ""]
    if headline:
        lines += ["| Outcome | Done |", "| --- | --- |"]
        lines += [f"| {outcome} | {stories_count(tally)} |" for outcome, tally in report["progress"]["outcomes"].items()]
        lines += [""]
    lines += ["<details><summary>Story status</summary>", "", "| Story | Title | Outcome | Status |", "| --- | --- | --- | --- |"]
    for story in report["stories"]:
        title = story["title"].replace("|", "\\|")
        outcome = story["frontmatter"].get("outcome", "")
        stretch = " (stretch)" if story["stretch"] else ""
        lines.append(f"| {story['id']} | {title} | {outcome} | {story['status']}{stretch} |")
    return lines + ["", "</details>", ""]


def render_markdown(report, headline=True):
    live = [(story, ac) for story in report["stories"] for ac in story["acs"] if ac["live"]]
    tested = sum(1 for _, ac in live if ac["tests"])
    manual = sum(1 for gap in report["gaps"] if gap["manual"])
    missing = [suite for suite in SUITES if suite not in report["junit"]]
    lines = render_progress(report, headline) + ["## AC-to-test matrix", ""]
    lines.append(
        f"{tested} of {len(live)} acceptance criteria have an automated test; "
        f"{len(report['gaps'])} are gaps, {manual} of them checked by hand."
    )
    for suite, origin in report["junit"].items():
        if origin["run_id"]:
            commit = f"PR head {origin['head_sha']}" if origin.get("event") == "pull_request" else origin["head_sha"]
            lines += ["", f"{suite} results: run {origin['run_id']} at {commit} (key {origin['key']})."]
    if missing:
        lines += ["", f"No JUnit results yet for {', '.join(missing)}: those tests show \"{NO_RESULT}\"."]
    if report["errors"]:
        lines += ["", "### Errors", ""] + [f"- {error}" for error in report["errors"]]
    lines += ["", "### Gaps", ""]
    lines += [f"- {gap['story']} {gap['ac']}: {untested(gap)}" for gap in report["gaps"]]
    lines += ["", "<details><summary>Story, AC, test and result</summary>", "", "| Story | AC | Test | Result |", "| --- | --- | --- | --- |"]
    for story, ac in live:
        for test in ac["tests"]:
            name = test["name"].replace("|", "\\|")
            lines.append(f"| {story['id']} | {ac['id']} | `{name}` | {test['result']} |")
        if not ac["tests"]:
            lines.append(f"| {story['id']} | {ac['id']} | none | {untested(ac)} |")
    lines += ["", "</details>", ""]
    return "\n".join(lines)


def main(argv=None, root=Path(__file__).resolve().parent.parent):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--junit", action="append", default=[], metavar="SUITE=PATH", help="backend=… or e2e=…")
    parser.add_argument("--run", action="append", default=[], metavar="SUITE=RUN_ID:HEAD_SHA[:EVENT]",
                        help="the workflow run, commit and run event (pull_request, push) a suite's JUnit came from")
    parser.add_argument("--key", help="the tree key the JUnit artifacts were found under")
    parser.add_argument("--json", type=Path, help="also write the matrix as JSON here")
    parser.add_argument("--github", action="store_true",
                        help="read the story issues and the iteration board with gh (needs the `project` scope)")
    args = parser.parse_args(argv)
    junit = {suite: {"path": path, "key": args.key} for suite, path in (item.split("=", 1) for item in args.junit)}
    runs = dict(item.split("=", 1) for item in args.run)
    unknown = (set(junit) | set(runs)) - set(SUITES)
    if unknown:
        parser.error(f"unknown suite {', '.join(sorted(unknown))}; expected {' or '.join(SUITES)}")
    if set(runs) - set(junit):
        parser.error("--run names a suite with no --junit")
    for suite, run in runs.items():
        junit[suite]["run_id"], _, rest = run.partition(":")
        junit[suite]["head_sha"], _, junit[suite]["event"] = rest.partition(":")
    issues = {}
    if args.github:
        numbers = sorted({fields["issue"] for fields in (frontmatter(p.read_text()) for p in (root / "docs/stories").glob("US*.md"))
                          if str(fields.get("issue", "")).isdigit()}, key=int)
        issues = fetch_issues(numbers, os.environ.get("GITHUB_REPOSITORY", "MESW-LES-2627/les-project-group-8"))
    report = build(root, junit, issues)
    if args.json:
        args.json.write_text(json.dumps(report, indent=2) + "\n")
    print(render_markdown(report))
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
