"""The frontend reads its own copy of the frozen codebooks (Vercel uploads only frontend/), and the
database seeds from the same files: the copies must be byte-identical to codebook/, and the shrink
migration must seed the exact sha256 of every shrunk codebook."""

import hashlib
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "codebook"
COPY = ROOT / "frontend" / "src" / "lib" / "codebook"
GROUPS = ["S", "E", "C", "O", "R", "Attr", "Prev"]
NAMES = [
    "Attr.v1.json",
    "C.v1.json", "C.v2.json",
    "E.v1.json", "E.v2.json", "E.v3.json",
    "O.v1.json", "O.v2.json", "O.v3.json",
    "Prev.v1.json", "Prev.v2.json", "Prev.v3.json",
    "R.v1.json", "R.v2.json",
    "S.v1.json", "S.v2.json", "S.v3.json",
]

SHRINK_MIGRATION = ROOT / "supabase" / "migrations" / "20261215100000_shrink_codebook_versions.sql"
FILES = [d / name for d in (SOURCE, COPY) for name in NAMES]


def load(name):
    return json.loads((SOURCE / name).read_text(encoding="utf-8"))


def option(name, cell_id, option_id):
    cell = next(c for c in load(name)["cells"] if c["id"] == cell_id)
    return next((o for o in cell["options"] if o["id"] == option_id), None)


@pytest.mark.parametrize("name", NAMES)
def test_frontend_copy_is_byte_identical_to_the_frozen_codebook(name):
    copy = COPY / name
    assert copy.exists(), f"missing frontend copy {copy.relative_to(ROOT)}"
    assert copy.read_bytes() == (SOURCE / name).read_bytes()


def test_frontend_holds_no_codebook_without_a_source():
    copies = {p.name for p in COPY.glob("*.json")}
    assert copies == set(NAMES)
    assert {p.name for p in SOURCE.glob("*.json")} == set(NAMES)


@pytest.mark.parametrize("name,cell,opt", [
    ("E.v1.json", "type", "type.other"),
    ("Prev.v1.json", "main_action", "main_action.other"),
    ("Prev.v1.json", "extra_action", "extra_action.other"),
])
def test_other_options_that_take_free_text_are_flagged(name, cell, opt):
    assert option(name, cell, opt)["free_text"] is True


def test_prev_party_can_be_unclear():
    assert option("Prev.v1.json", "party", "party.unclear") is not None


def test_c_action_is_per_party_when_both_subjects():
    action = next(c for c in load("C.v1.json")["cells"] if c["id"] == "action")
    assert action["per_party_when"] == "subject.both"


@pytest.mark.parametrize("path", FILES, ids=lambda p: str(p.relative_to(ROOT)))
def test_codebook_files_use_lf_line_endings_so_their_sha256_is_the_same_on_every_checkout(path):
    assert b"\r" not in path.read_bytes()


@pytest.mark.parametrize("path", FILES, ids=lambda p: str(p.relative_to(ROOT)))
def test_git_checks_codebook_files_out_with_lf_whatever_core_autocrlf_says(path):
    rel = path.relative_to(ROOT).as_posix()
    out = subprocess.run(["git", "check-attr", "eol", "--", rel], cwd=ROOT,
                         capture_output=True, text=True, check=True).stdout
    assert out.strip() == f"{rel}: eol: lf"


@pytest.mark.parametrize("name", NAMES)
def test_shrink_migration_seeds_the_sha256_of_every_shrunk_codebook(name):
    cid = name.removesuffix(".json")
    seeded = dict(re.findall(
        r"\('(\w+\.v\d+)', '\w+', \d+, \$cb\$.*?\$cb\$::jsonb,\s*'([0-9a-f]{64})'",
        SHRINK_MIGRATION.read_text(encoding="utf-8"),
        re.S,
    ))
    assert seeded.get(cid) == hashlib.sha256((SOURCE / name).read_bytes()).hexdigest()


def test_shrunk_current_versions_match_expected_final_schemas():
    s3 = load("S.v3.json")
    assert [c["id"] for c in s3["cells"]] == ["weather", "light", "road_type", "surface", "segment"]
    e3 = load("E.v3.json")
    assert e3["max_entities"] == 2
    assert [c["id"] for c in e3["cells"]] == ["type", "dashcam", "vehicle_color"]
    c2 = load("C.v2.json")
    assert "speed" not in [c["id"] for c in c2["cells"]]
    o3 = load("O.v3.json")
    assert any(o["id"] == "level.unclear" for c in o3["cells"] if c["id"] == "level" for o in c["options"])
    prev3 = load("Prev.v3.json")
    assert prev3["inferred_from"] == "C"
    assert any(t["case"] == "C không đủ căn cứ" for t in prev3["templates"])
