"""The `ac` marker names the acceptance criteria a test checks and lands them in the JUnit XML (grilling Q9)."""

import xml.etree.ElementTree as ET

pytest_plugins = ["pytester"]

CONFTEST = "from tests.ac_markers import *  # noqa: F401,F403\n"
INI = "[pytest]\naddopts = --strict-markers\nmarkers =\n    ac(*ids): x\n    no_ac(reason): x\n"


def run(pytester, test_source):
    pytester.makeini(INI)
    pytester.makeconftest(CONFTEST)
    pytester.mkdir("acceptance")
    pytester.path.joinpath("acceptance", "test_story.py").write_text(test_source)
    return pytester.runpytest("--junitxml=junit.xml")


def test_ac_ids_are_test_properties_in_the_junit_xml(pytester):
    result = run(
        pytester,
        "import pytest\n"
        "pytestmark = pytest.mark.ac('57.1')\n"
        "@pytest.mark.ac('57.2', '57.3')\n"
        "def test_one(): pass\n",
    )

    result.assert_outcomes(passed=1)
    case = ET.parse(pytester.path / "junit.xml").find(".//testcase")
    properties = [(p.get("name"), p.get("value")) for p in case.iter("property")]
    assert sorted(properties) == [("ac", "57.1"), ("ac", "57.2"), ("ac", "57.3")]


def test_acceptance_test_without_ac_or_no_ac_fails_collection(pytester):
    result = run(pytester, "def test_unlinked(): pass\n")

    assert result.ret != 0
    result.stderr.fnmatch_lines(["*test_unlinked*names no acceptance criterion*"])


def test_no_ac_needs_a_reason(pytester):
    result = run(pytester, "import pytest\n@pytest.mark.no_ac('')\ndef test_x(): pass\n")

    assert result.ret != 0
    result.stderr.fnmatch_lines(["*test_x*"])


def test_malformed_ac_id_fails_collection(pytester):
    result = run(pytester, "import pytest\n@pytest.mark.ac('US57')\ndef test_x(): pass\n")

    assert result.ret != 0
    result.stderr.fnmatch_lines(["*US57*"])


def test_no_ac_with_a_reason_passes(pytester):
    result = run(pytester, "import pytest\n@pytest.mark.no_ac('health check')\ndef test_x(): pass\n")

    result.assert_outcomes(passed=1)
