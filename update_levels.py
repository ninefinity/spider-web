#!/usr/bin/env python3
"""Update and maintain Spider Web levels.json.

Examples:
  python3 update_levels.py status
  python3 update_levels.py status --empty-only
  python3 update_levels.py set-sentence care careful "Be careful on icy roads."
  python3 update_levels.py set-field hope hopeful pos adjective
  python3 update_levels.py fill-from sentences_patch.json
  python3 update_levels.py validate
  python3 update_levels.py renumber
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
DEFAULT_LEVELS = ROOT / "levels.json"


def load_levels(path: Path) -> list[dict[str, Any]]:
    with path.open(encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, list):
        raise SystemExit(f"Expected a JSON array in {path}")
    return data


def save_levels(path: Path, levels: list[dict[str, Any]]) -> None:
    text = json.dumps(levels, ensure_ascii=False, indent=2) + "\n"
    path.write_text(text, encoding="utf-8")


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", str(s or "").strip().lower())


def find_level(levels: list[dict[str, Any]], key: str) -> dict[str, Any]:
    key_n = norm(key)
    for lvl in levels:
        if norm(lvl.get("id", "")) == key_n:
            return lvl
        if norm(lvl.get("root", "")) == key_n:
            return lvl
        if str(lvl.get("level", "")).strip() == str(key).strip():
            return lvl
    raise SystemExit(f"Level not found: {key!r} (try id, root, or level number)")


def find_derivative(level: dict[str, Any], word: str) -> dict[str, Any]:
    word_n = norm(word)
    for d in level.get("derivatives") or []:
        if norm(d.get("word", "")) == word_n:
            return d
    raise SystemExit(f"Derivative {word!r} not found in level {level.get('id')}")


def word_in_sentence(word: str, sentence: str) -> bool:
    """True if the target word appears as a whole word (case-insensitive)."""
    w = str(word or "").strip()
    s = str(sentence or "")
    if not w or not s.strip():
        return False
    escaped = re.escape(w)
    return re.search(rf"\b{escaped}\b", s, flags=re.IGNORECASE) is not None


def cmd_status(args: argparse.Namespace) -> int:
    levels = load_levels(args.file)
    total = 0
    empty = 0
    rows: list[tuple[str, str, str]] = []

    for lvl in levels:
        lid = lvl.get("id") or lvl.get("root") or "?"
        for d in lvl.get("derivatives") or []:
            total += 1
            sent = str(d.get("sentence") or "").strip()
            if not sent:
                empty += 1
                rows.append((str(lid), str(d.get("word") or ""), str(d.get("pos") or "")))
            elif not args.empty_only and args.verbose:
                rows.append((str(lid), str(d.get("word") or ""), "ok"))

    print(f"Levels: {len(levels)}")
    print(f"Derivatives: {total}")
    print(f"Empty sentences: {empty}")
    print(f"Filled sentences: {total - empty}")

    if args.empty_only or args.verbose:
        print()
        for lid, word, pos in rows:
            if args.empty_only:
                print(f"  {lid}\t{word}\t{pos}")
            else:
                print(f"  {lid}\t{word}\t{pos}")

    if args.by_level:
        print()
        for lvl in levels:
            ders = lvl.get("derivatives") or []
            e = sum(1 for d in ders if not str(d.get("sentence") or "").strip())
            if args.empty_only and e == 0:
                continue
            print(f"  {lvl.get('level')}. {lvl.get('root')} ({lvl.get('id')}): {len(ders) - e}/{len(ders)} sentences")

    return 0


def cmd_set_sentence(args: argparse.Namespace) -> int:
    levels = load_levels(args.file)
    level = find_level(levels, args.level)
    der = find_derivative(level, args.word)
    sentence = args.sentence.strip()
    if not sentence:
        raise SystemExit("Sentence must not be empty (use clear-sentence to blank it)")
    if not args.force and not word_in_sentence(der["word"], sentence):
        raise SystemExit(
            f"Sentence does not contain the word {der['word']!r} as a whole word.\n"
            f"  Pass --force to set it anyway."
        )
    der["sentence"] = sentence
    save_levels(args.file, levels)
    print(f"Updated {level.get('id')} / {der['word']}")
    return 0


def cmd_clear_sentence(args: argparse.Namespace) -> int:
    levels = load_levels(args.file)
    level = find_level(levels, args.level)
    der = find_derivative(level, args.word)
    der["sentence"] = ""
    save_levels(args.file, levels)
    print(f"Cleared sentence for {level.get('id')} / {der['word']}")
    return 0


def cmd_set_field(args: argparse.Namespace) -> int:
    allowed = {"word", "from", "pos", "quality", "sentence", "definition"}
    field = args.field
    if field not in allowed:
        raise SystemExit(f"Field must be one of: {', '.join(sorted(allowed))}")

    levels = load_levels(args.file)
    level = find_level(levels, args.level)
    der = find_derivative(level, args.word)

    value = args.value
    if field in {"quality", "definition"} and value == "":
        der.pop(field, None)
    else:
        der[field] = value

    if field == "sentence" and value and not args.force and not word_in_sentence(der.get("word", args.word), value):
        raise SystemExit(
            f"Sentence does not contain the word {der.get('word')!r}. Pass --force to override."
        )

    save_levels(args.file, levels)
    print(f"Set {level.get('id')} / {der.get('word')} .{field} = {der.get(field)!r}")
    return 0


def cmd_fill_from(args: argparse.Namespace) -> int:
    """Merge sentences (and optional fields) from a patch file.

    Patch formats accepted:
      1) Full levels array (same shape as levels.json) — merges by id+word
      2) Flat list: [{"level": "care", "word": "careful", "sentence": "..."}, ...]
      3) Map: {"careful": "Be careful...", ...}  (optional --level to scope)
      4) Nested map: {"care-family": {"careful": "Be careful..."}}
    """
    levels = load_levels(args.file)
    patch_path = Path(args.patch)
    with patch_path.open(encoding="utf-8") as f:
        patch = json.load(f)

    updated = 0
    skipped = 0
    missing = 0

    def apply_one(level_key: str | None, word: str, sentence: str, extra: dict[str, Any] | None = None) -> None:
        nonlocal updated, skipped, missing
        try:
            if level_key:
                level = find_level(levels, level_key)
            elif args.level:
                level = find_level(levels, args.level)
            else:
                # search all levels for the word
                hits = [
                    (lvl, d)
                    for lvl in levels
                    for d in (lvl.get("derivatives") or [])
                    if norm(d.get("word", "")) == norm(word)
                ]
                if not hits:
                    missing += 1
                    print(f"  miss: {word!r} (no level)", file=sys.stderr)
                    return
                if len(hits) > 1 and not args.force:
                    missing += 1
                    ids = ", ".join(h[0].get("id", "?") for h in hits)
                    print(f"  ambiguous: {word!r} in [{ids}] — pass --level or --force", file=sys.stderr)
                    return
                level, _ = hits[0]
            der = find_derivative(level, word)
        except SystemExit as exc:
            missing += 1
            print(f"  {exc}", file=sys.stderr)
            return

        sent = str(sentence or "").strip()
        if not sent:
            skipped += 1
            return
        if der.get("sentence") and not args.overwrite:
            skipped += 1
            return
        if not args.force and not word_in_sentence(der["word"], sent):
            print(f"  skip (word missing in sentence): {level.get('id')}/{der['word']}", file=sys.stderr)
            skipped += 1
            return

        der["sentence"] = sent
        if extra:
            for k, v in extra.items():
                if k in {"word", "sentence"}:
                    continue
                if k in {"from", "pos", "quality", "definition"} and v is not None:
                    der[k] = v
        updated += 1

    if isinstance(patch, list) and patch and isinstance(patch[0], dict) and "derivatives" in patch[0]:
        for plvl in patch:
            lid = plvl.get("id") or plvl.get("root")
            for d in plvl.get("derivatives") or []:
                apply_one(lid, d.get("word", ""), d.get("sentence", ""), d)
    elif isinstance(patch, list):
        for row in patch:
            apply_one(
                row.get("level") or row.get("id") or row.get("root"),
                row.get("word", ""),
                row.get("sentence", ""),
                row,
            )
    elif isinstance(patch, dict):
        # nested {level: {word: sentence}} or flat {word: sentence}
        sample_val = next(iter(patch.values()), None)
        if isinstance(sample_val, dict):
            for level_key, words in patch.items():
                for word, sentence in words.items():
                    if isinstance(sentence, dict):
                        apply_one(level_key, word, sentence.get("sentence", ""), sentence)
                    else:
                        apply_one(level_key, word, str(sentence), None)
        else:
            for word, sentence in patch.items():
                if isinstance(sentence, dict):
                    apply_one(None, word, sentence.get("sentence", ""), sentence)
                else:
                    apply_one(None, word, str(sentence), None)
    else:
        raise SystemExit("Unrecognized patch format")

    save_levels(args.file, levels)
    print(f"Updated: {updated}  skipped: {skipped}  missing: {missing}")
    return 0 if missing == 0 else 1


def cmd_validate(args: argparse.Namespace) -> int:
    levels = load_levels(args.file)
    issues = 0

    seen_ids: set[str] = set()
    for lvl in levels:
        lid = str(lvl.get("id") or "")
        if not lid:
            print("ERROR: level missing id")
            issues += 1
        elif lid in seen_ids:
            print(f"ERROR: duplicate id {lid!r}")
            issues += 1
        else:
            seen_ids.add(lid)

        if not lvl.get("root"):
            print(f"ERROR: {lid or '?'} missing root")
            issues += 1

        words_in_level: set[str] = set()
        for d in lvl.get("derivatives") or []:
            word = str(d.get("word") or "").strip()
            if not word:
                print(f"ERROR: {lid} has derivative with empty word")
                issues += 1
                continue
            wn = norm(word)
            if wn in words_in_level:
                print(f"ERROR: {lid} duplicate word {word!r}")
                issues += 1
            words_in_level.add(wn)

            if not d.get("pos"):
                print(f"WARN: {lid}/{word} missing pos")
                issues += 1

            sent = str(d.get("sentence") or "").strip()
            if not sent:
                if args.strict:
                    print(f"ERROR: {lid}/{word} empty sentence")
                    issues += 1
                continue
            if not word_in_sentence(word, sent):
                print(f"ERROR: {lid}/{word} sentence does not contain the word")
                print(f"       {sent!r}")
                issues += 1

    if issues == 0:
        print("OK — no issues found")
        return 0
    print(f"{issues} issue(s)")
    return 1


def cmd_renumber(args: argparse.Namespace) -> int:
    levels = load_levels(args.file)
    for i, lvl in enumerate(levels, start=1):
        lvl["level"] = str(i)
    save_levels(args.file, levels)
    print(f"Renumbered {len(levels)} levels (1…{len(levels)})")
    return 0


def cmd_export_empty(args: argparse.Namespace) -> int:
    """Write a patch template for all empty sentences."""
    levels = load_levels(args.file)
    out: dict[str, dict[str, str]] = {}
    for lvl in levels:
        lid = str(lvl.get("id") or lvl.get("root") or "")
        bucket: dict[str, str] = {}
        for d in lvl.get("derivatives") or []:
            if not str(d.get("sentence") or "").strip():
                bucket[str(d.get("word") or "")] = ""
        if bucket:
            out[lid] = bucket

    dest = Path(args.out)
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    n = sum(len(v) for v in out.values())
    print(f"Wrote {n} empty slots across {len(out)} levels → {dest}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Update Spider Web levels.json")
    p.add_argument(
        "-f",
        "--file",
        type=Path,
        default=DEFAULT_LEVELS,
        help=f"Path to levels.json (default: {DEFAULT_LEVELS.name})",
    )

    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("status", help="Count empty / filled sentences")
    s.add_argument("--empty-only", action="store_true", help="List items with empty sentences")
    s.add_argument("--by-level", action="store_true", help="Per-level fill counts")
    s.add_argument("-v", "--verbose", action="store_true")
    s.set_defaults(func=cmd_status)

    s = sub.add_parser("set-sentence", help="Set one derivative sentence")
    s.add_argument("level", help="Level id, root, or number")
    s.add_argument("word", help="Derivative word")
    s.add_argument("sentence", help="Full sentence containing the word")
    s.add_argument("--force", action="store_true", help="Allow sentence without the target word")
    s.set_defaults(func=cmd_set_sentence)

    s = sub.add_parser("clear-sentence", help="Blank one derivative sentence")
    s.add_argument("level")
    s.add_argument("word")
    s.set_defaults(func=cmd_clear_sentence)

    s = sub.add_parser("set-field", help="Set an arbitrary derivative field")
    s.add_argument("level")
    s.add_argument("word")
    s.add_argument("field", help="word|from|pos|quality|sentence|definition")
    s.add_argument("value")
    s.add_argument("--force", action="store_true")
    s.set_defaults(func=cmd_set_field)

    s = sub.add_parser("fill-from", help="Merge sentences from a patch JSON")
    s.add_argument("patch", help="Path to patch JSON")
    s.add_argument("--level", help="Default level when patch rows omit it")
    s.add_argument("--overwrite", action="store_true", help="Replace existing non-empty sentences")
    s.add_argument("--force", action="store_true", help="Allow missing-word sentences / ambiguous words")
    s.set_defaults(func=cmd_fill_from)

    s = sub.add_parser("validate", help="Check ids, duplicates, and word-in-sentence")
    s.add_argument("--strict", action="store_true", help="Treat empty sentences as errors")
    s.set_defaults(func=cmd_validate)

    s = sub.add_parser("renumber", help="Rewrite level numbers 1…N in file order")
    s.set_defaults(func=cmd_renumber)

    s = sub.add_parser("export-empty", help="Write a patch template for empty sentences")
    s.add_argument("-o", "--out", default="sentences_patch.json", help="Output path")
    s.set_defaults(func=cmd_export_empty)

    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args) or 0)


if __name__ == "__main__":
    raise SystemExit(main())
