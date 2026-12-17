"""Acceptance tests name the acceptance criteria they check (grilling Q9).

`@pytest.mark.ac("57.1", ...)` names AC ids; `@pytest.mark.no_ac("reason")` marks a test that checks none.
Every test under an `acceptance/` directory needs one of them, or collection fails. Each id becomes an
`ac` property of the test in the JUnit XML, from which CI builds the AC-to-test matrix.
"""

import re

import pytest

AC_ID = re.compile(r"\d+\.\d+")


def pytest_collection_modifyitems(items):
    errors = []
    for item in items:
        if "acceptance" not in item.path.parent.parts:
            continue
        ids = [ac_id for marker in item.iter_markers("ac") for ac_id in marker.args]
        reasons = [marker.args[0] if marker.args else "" for marker in item.iter_markers("no_ac")]
        bad = [ac_id for ac_id in ids if not (isinstance(ac_id, str) and AC_ID.fullmatch(ac_id))]
        if bad:
            errors.append(f"{item.nodeid}: malformed AC ids {bad}, expected ids like '57.1'")
        elif ids and reasons:
            errors.append(f"{item.nodeid}: has both ac and no_ac")
        elif not ids and not (reasons and all(reason.strip() for reason in reasons)):
            errors.append(f"{item.nodeid}: names no acceptance criterion; add @pytest.mark.ac or @pytest.mark.no_ac(reason)")
        item.user_properties.extend(("ac", ac_id) for ac_id in dict.fromkeys(ids))
    if errors:
        raise pytest.UsageError("\n".join(errors))
