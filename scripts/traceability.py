#!/usr/bin/env python3
"""Build the AC-to-test matrix from the story files and the tests' AC ids (grilling Q9, Q17; ADR 0014).

    python3 scripts/traceability.py [--junit backend=junit.xml] [--junit e2e=junit.xml] [--json matrix.json]

Reads every docs/stories/USn.md, finds the tests that name ACs in backend/tests (pytest marker `ac`) and
frontend/e2e/*.spec.ts (Playwright tag `@ac:<id>`), and prints the matrix (story, AC, tests, result) as
Markdown. A suite given a JUnit file takes its tests and results from it; a suite without one lists the tests
found in the source with "no result yet". --json also writes the matrix as JSON, for the publish workflow.
Exits 1 when a test names an unknown or superseded AC, or a story file misses a required field. An AC with
no test is a gap, not an error, and a story's `manual:` frontmatter can give the reason it is checked by
hand. A legacy `status: Obsolete` story has no gaps. Self-check: scripts/test_traceability.py.
"""
import argparse
import ast
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SUITES = ("backend", "e2e")
REQUIRED = ("id", "title", "epic")
NO_RESULT = "no result yet"
E2E_TEST = re.compile(r"""\btest(?:\.(?:only|skip|fixme|fail))?\(\s*(['"`])((?:\\.|(?!\1).)*)\1""")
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


def acceptance_criteria(text):
    """[(ac_id, superseded)] from the first column of the `## Acceptance criteria` table; a struck id is superseded."""
    section = text.partition("## Acceptance criteria")[2].split("\n## ")[0]
    rows = []
    for line in section.split("\n"):
        cell = line.strip().strip("|").split("|")[0].strip() if line.strip().startswith("|") else ""
        match = re.fullmatch(r"~~(\d+\.\d+)~~|(\d+\.\d+)", cell)
        if match:
            rows.append((match.group(1) or match.group(2), bool(match.group(1))))
    return rows


def load_stories(root, errors):
    stories = []
    for path in sorted((root / "docs/stories").glob("US*.md"), key=lambda p: int(p.stem[2:])):
        text = path.read_text()
        fields = frontmatter(text)
        where = path.relative_to(root).as_posix()
        required = REQUIRED + (() if "status" in fields else ("issue",))
        errors += [f"{where}: missing required field {field}" for field in required if not fields.get(field)]
        if fields.get("id") and fields["id"] != path.stem:
            errors.append(f"{where}: id {fields['id']} does not match the file name")
        manual = fields.get("manual") if isinstance(fields.get("manual"), dict) else {}
        stories.append({
            "id": path.stem,
            "title": fields.get("title", ""),
            "issue": fields.get("issue"),
            "obsolete": fields.get("status") == "Obsolete",
            "acs": [
                {"id": ac_id, "superseded": superseded, "manual": manual.get(ac_id), "tests": []}
                for ac_id, superseded in acceptance_criteria(text)
            ],
        })
    return stories


def marker_ids(decorators):
    ids = []
    for node in decorators:
        if isinstance(node, ast.Call) and ast.unparse(node.func) == "pytest.mark.ac":
            ids += [arg.value for arg in node.args if isinstance(arg, ast.Constant)]
    return ids


def scan_backend(root):
    """[(name, ac_ids)] of the pytest tests that carry the `ac` marker, on the function, its class or the module."""
    tests = []
    for path in sorted((root / "backend/tests").rglob("test_*.py")):
        tree = ast.parse(path.read_text())
        where = path.relative_to(root).as_posix()
        module = [n.value for n in tree.body if isinstance(n, ast.Assign) and ast.unparse(n.targets[0]) == "pytestmark"]

        def visit(body, prefix, inherited):
            for node in body:
                if isinstance(node, ast.ClassDef):
                    visit(node.body, f"{prefix}{node.name}::", inherited + marker_ids(node.decorator_list))
                elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test"):
                    ids = inherited + marker_ids(node.decorator_list)
                    if ids:
                        tests.append((f"{where}::{prefix}{node.name}", ids))

        visit(tree.body, "", marker_ids(module))
    return tests


def scan_e2e(root):
    """[(name, ac_ids)] of the Playwright tests whose call line carries `@ac:<id>` tags."""
    tests = []
    for path in sorted((root / "frontend/e2e").glob("*.spec.ts")):
        where = path.relative_to(root).as_posix()
        for line in path.read_text().split("\n"):
            match = E2E_TEST.search(line)
            ids = AC_TAG.findall(line)
            if match and ids:  # shortcut: tags must sit on the test( line, as all do today; parse the call if one wraps.
                title = re.sub(r"\\(.)", r"\1", match.group(2))  # the source's \' is ' in the title
                tests.append((f"{where} › {title}", ids))
    return tests


def read_junit(path, suite):
    """[(name, ac_ids, result)] of every testcase in a JUnit file that has `ac` properties."""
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
        separator = "::" if suite == "backend" else " › "
        tests.append((f"{case.get('classname')}{separator}{case.get('name')}", ids, result))
    return tests


def build(root, junit):
    """The matrix as a dict: stories with their ACs and tests, the gaps and the errors. junit maps a suite to its file."""
    root = Path(root)
    errors = []
    stories = load_stories(root, errors)
    acs = {ac["id"]: ac for story in stories for ac in story["acs"]}
    scanned = {"backend": scan_backend(root), "e2e": scan_e2e(root)}
    for suite in SUITES:
        if suite in junit:
            tests = read_junit(junit[suite], suite)
        else:
            tests = [(name, ids, NO_RESULT) for name, ids in scanned[suite]]
        # A test absent from a suite's JUnit (deleted since the run) is still checked from the source.
        checked = tests + [(name, ids, None) for name, ids in scanned[suite]] if suite in junit else tests
        for name, ids, _ in checked:
            for ac_id in dict.fromkeys(ids):
                if ac_id not in acs:
                    errors.append(f"{name} names unknown AC {ac_id}")
                elif acs[ac_id]["superseded"]:
                    errors.append(f"{name} names superseded AC {ac_id}")
        for name, ids, result in tests:
            for ac_id in dict.fromkeys(ids):
                if ac_id in acs and not acs[ac_id]["superseded"]:
                    acs[ac_id]["tests"].append({"suite": suite, "name": name, "result": result})
    gaps = [
        {"story": story["id"], "ac": ac["id"], "manual": ac["manual"]}
        for story in stories if not story["obsolete"]
        for ac in story["acs"] if not ac["superseded"] and not ac["tests"]
    ]
    return {"stories": stories, "gaps": gaps, "errors": list(dict.fromkeys(errors)), "junit": sorted(junit)}


def render_markdown(report):
    live = [(story, ac) for story in report["stories"] if not story["obsolete"] for ac in story["acs"] if not ac["superseded"]]
    tested = sum(1 for _, ac in live if ac["tests"])
    manual = sum(1 for gap in report["gaps"] if gap["manual"])
    missing = [suite for suite in SUITES if suite not in report["junit"]]
    lines = ["## AC-to-test matrix", ""]
    lines.append(
        f"{tested} of {len(live)} acceptance criteria have an automated test; "
        f"{len(report['gaps'])} are gaps, {manual} of them checked by hand."
    )
    if missing:
        lines.append(f"No JUnit results yet for {', '.join(missing)}: those tests show \"{NO_RESULT}\".")
    if report["errors"]:
        lines += ["", "### Errors", ""] + [f"- {error}" for error in report["errors"]]
    lines += ["", "### Gaps", ""]
    lines += [f"- {gap['story']} {gap['ac']}: " + (f"manual: {gap['manual']}" if gap["manual"] else "no test") for gap in report["gaps"]]
    lines += ["", "<details><summary>Story, AC, test and result</summary>", "", "| Story | AC | Test | Result |", "| --- | --- | --- | --- |"]
    for story, ac in live:
        for test in ac["tests"]:
            name = test["name"].replace("|", "\\|")
            lines.append(f"| {story['id']} | {ac['id']} | `{name}` | {test['result']} |")
        if not ac["tests"]:
            lines.append(f"| {story['id']} | {ac['id']} | none | " + (f"manual: {ac['manual']}" if ac["manual"] else "gap") + " |")
    lines += ["", "</details>", ""]
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--junit", action="append", default=[], metavar="SUITE=PATH", help="backend=… or e2e=…")
    parser.add_argument("--json", type=Path, help="also write the matrix as JSON here")
    args = parser.parse_args()
    junit = dict(item.split("=", 1) for item in args.junit)
    unknown = set(junit) - set(SUITES)
    if unknown:
        parser.error(f"unknown suite {', '.join(sorted(unknown))}; expected {' or '.join(SUITES)}")
    report = build(Path(__file__).resolve().parent.parent, junit)
    if args.json:
        args.json.write_text(json.dumps(report, indent=2) + "\n")
    print(render_markdown(report))
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
