#!/usr/bin/env python3

import argparse
import ast
import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

FRENCH_GRADES = [
    f"{number}{letter}{suffix}"
    for number in range(4, 10)
    for letter in "abc"
    for suffix in ("", "+")
]
FRENCH_RANK = {grade: rank for rank, grade in enumerate(FRENCH_GRADES)}
UIAA_TO_FRENCH = {
    "IV": "4c",
    "IV+": "5a",
    "V": "5a+",
    "V+": "5b",
    "VI-": "5c",
    "VI": "6a",
    "VI+": "6a+",
    "VII-": "6b",
    "VII": "6b+",
    "VII+": "6c",
    "VIII-": "6c+",
    "VIII": "7a",
    "VIII+": "7a+",
    "IX-": "7b",
    "IX": "7b+",
    "IX+": "7c",
    "X-": "7c+",
    "X": "8a",
    "X+": "8a+",
    "XI-": "8b",
    "XI": "8b+",
    "XI+": "8c",
    "XII-": "8c+",
}
FRENCH_RE = re.compile(
    r"(?<![A-Za-z0-9])([4-9][a-c])(\+\+|\+)?(?![A-Za-z0-9])"
)
UIAA_RE = re.compile(
    r"(?<![A-Za-z0-9])(XII|XI|X|IX|VIII|VII|VI|V|IV)([+-]?)(?![A-Za-z0-9])"
)
SHORTHAND_RE = re.compile(r"([4-9][a-c])(?:\+\+|\+)?/([a-c])")
SLASH_PLUS_RE = re.compile(r"([4-9][a-c])/\+")
CHART_RE = re.compile(r"^```\{\.matplotlib\b")
PREAMBLE_RE = re.compile(r"\bpreamble=([^\s}]+)")
CAPTION_RE = re.compile(r'\bcaption="([^"]*)"')
X_LABELS_RE = re.compile(r"^\s*x\s*=\s*np\.array\((\[.*\])\)", re.MULTILINE)
Y_VALUES_RE = re.compile(r"^(\s*y\s*=\s*np\.array\(\[)[^\]]*(\]\)\s*)$")


@dataclass
class GradeCell:
    value: str
    line: int


@dataclass
class RouteTable:
    start: int
    end: int
    grades: list[GradeCell]


@dataclass
class Chart:
    start: int
    end: int
    preamble: str
    caption: str
    y_line: int


@dataclass
class ChartUpdate:
    line: int
    caption: str
    old: str
    new: str


@dataclass
class FileResult:
    path: Path
    text: str
    updates: list[ChartUpdate]
    warnings: list[str]
    chart_count: int


def parse_grade(value):
    value = SLASH_PLUS_RE.sub(r"\1+", value.strip())
    value = SHORTHAND_RE.sub(
        lambda match: f"{match.group(0)}/{match.group(1)[0]}{match.group(2)}",
        value,
    )
    grades = []
    for match in FRENCH_RE.finditer(value):
        grade = match.group(1) + ("+" if match.group(2) else "")
        grades.append(grade)
    for match in UIAA_RE.finditer(value):
        uiaa = match.group(1) + match.group(2)
        if uiaa in UIAA_TO_FRENCH:
            grades.append(UIAA_TO_FRENCH[uiaa])
    if not grades:
        return None
    return max(grades, key=FRENCH_RANK.__getitem__)


def chart_bin(grade, labels):
    if grade in labels:
        return grade
    if grade == "5c+" and "5+" in labels:
        return "5+"
    if FRENCH_RANK[grade] < FRENCH_RANK["5c"] and "~5b" in labels:
        return "~5b"
    for label in labels:
        if UIAA_TO_FRENCH.get(label) == grade:
            return label
    return None


def split_row(line):
    stripped = line.strip()
    if not stripped.startswith("|"):
        return []
    return [cell.strip() for cell in stripped.strip("|").split("|")]


def mask_comments(text):
    return re.sub(
        r"<!--.*?-->",
        lambda match: "".join(
            "\n" if character == "\n" else " " for character in match.group(0)
        ),
        text,
        flags=re.DOTALL,
    )


def parse_tables(lines):
    tables = []
    index = 0
    while index < len(lines):
        header = split_row(lines[index])
        if "Βαθμός" not in header:
            index += 1
            continue
        grade_column = header.index("Βαθμός")
        grades = []
        end = index + 2
        while end < len(lines) and lines[end].strip().startswith("|"):
            row = split_row(lines[end])
            if len(row) > grade_column:
                grades.append(GradeCell(row[grade_column], end + 1))
            end += 1
        tables.append(RouteTable(index, end, grades))
        index = end
    return tables


def parse_charts(lines):
    charts = []
    index = 0
    while index < len(lines):
        if not CHART_RE.match(lines[index].strip()):
            index += 1
            continue
        preamble_match = PREAMBLE_RE.search(lines[index])
        if not preamble_match:
            raise ValueError(f"Chart on line {index + 1} has no preamble")
        caption_match = CAPTION_RE.search(lines[index])
        end = index + 1
        y_line = None
        while end < len(lines) and lines[end].strip() != "```":
            if Y_VALUES_RE.match(lines[end]):
                y_line = end
            end += 1
        if end == len(lines):
            raise ValueError(f"Chart on line {index + 1} is not closed")
        if y_line is None:
            raise ValueError(f"Chart on line {index + 1} has no y array")
        charts.append(
            Chart(
                start=index,
                end=end + 1,
                preamble=preamble_match.group(1),
                caption=caption_match.group(1) if caption_match else "chart",
                y_line=y_line,
            )
        )
        index = end + 1
    return charts


def load_labels(root, preamble, cache):
    if preamble not in cache:
        path = root / preamble
        text = path.read_text(encoding="utf-8")
        match = X_LABELS_RE.search(text)
        if not match:
            raise ValueError(f"Cannot find x labels in {path}")
        labels = ast.literal_eval(match.group(1))
        if not isinstance(labels, list) or not all(
            isinstance(label, str) for label in labels
        ):
            raise ValueError(f"Invalid x labels in {path}")
        cache[preamble] = labels
    return cache[preamble]


def format_value(value):
    return str(value) if value else "0.1"


def update_text(text, path, root):
    masked_lines = mask_comments(text).splitlines()
    tables = parse_tables(masked_lines)
    charts = parse_charts(masked_lines)
    heading_starts = [
        index
        for index, line in enumerate(masked_lines)
        if re.match(r"^#{1,6}\s+", line)
    ]
    lines = text.splitlines(keepends=True)
    updates = []
    warnings = []
    removed_ranges = []
    label_cache = {}

    for chart in charts:
        preceding_tables = [table for table in tables if table.end <= chart.start]
        is_overall = chart.start == charts[0].start and not preceding_tables
        if is_overall:
            selected_tables = tables
        else:
            section_start = max(
                (start for start in heading_starts if start < chart.start),
                default=0,
            )
            selected_tables = [
                table
                for table in tables
                if section_start < table.start and table.end <= chart.start
            ]
        if not selected_tables:
            warnings.append(
                f"{path}:{chart.start + 1}: no associated route table; chart unchanged"
            )
            continue

        labels = load_labels(root, chart.preamble, label_cache)
        counts = {label: 0 for label in labels}
        for table in selected_tables:
            for cell in table.grades:
                grade = parse_grade(cell.value)
                if grade is None:
                    continue
                label = chart_bin(grade, labels)
                if label is None:
                    warnings.append(
                        f"{path}:{cell.line}: {cell.value!r} ({grade}) has no bin "
                        f"in {chart.preamble}; ignored"
                    )
                    continue
                counts[label] += 1

        grade_count = sum(counts.values())
        if not is_overall and grade_count < 5:
            removed_ranges.append((chart.start, chart.end))
            updates.append(
                ChartUpdate(
                    chart.start + 1,
                    chart.caption,
                    f"Matplotlib block ({grade_count} counted grade entries)",
                    "removed (fewer than 5)",
                )
            )
            continue

        values = ",".join(format_value(counts[label]) for label in labels)
        old_line = lines[chart.y_line].rstrip("\r\n")
        match = Y_VALUES_RE.match(old_line)
        new_line = f"{match.group(1)}{values}{match.group(2)}"
        if new_line == old_line:
            continue
        ending = lines[chart.y_line][len(old_line) :]
        lines[chart.y_line] = new_line + ending
        updates.append(
            ChartUpdate(chart.start + 1, chart.caption, old_line.strip(), new_line.strip())
        )

    for start, end in sorted(removed_ranges, reverse=True):
        del lines[start:end]

    return "".join(lines), updates, warnings


def process_file(path, root):
    text = path.read_text(encoding="utf-8")
    new_text, updates, warnings = update_text(text, path, root)
    chart_count = len(parse_charts(mask_comments(text).splitlines()))
    return FileResult(path, new_text, updates, warnings, chart_count)


def display_path(path, root):
    try:
        return path.relative_to(root)
    except ValueError:
        return path


def main(argv=None):
    parser = argparse.ArgumentParser(
        description=(
            "Recalculate Matplotlib y arrays from climbing route tables and "
            "remove crag charts with fewer than five counted grade entries. "
            "Blank, unknown, and project grades are ignored; dual grades use "
            "the hardest value. UIAA grades are converted to French grades. "
            "Area-wide charts include all tables. By default, changes are only displayed."
        )
    )
    parser.add_argument("files", nargs="*", type=Path, help="Markdown files to process")
    parser.add_argument("--write", action="store_true", help="write changed Markdown files")
    args = parser.parse_args(argv)

    paths = args.files or sorted(ROOT.glob("*/*.md"))
    paths = [path.resolve() for path in paths]
    results = []
    try:
        for path in paths:
            if ".matplotlib" not in path.read_text(encoding="utf-8"):
                continue
            results.append(process_file(path, ROOT))
    except (OSError, ValueError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1

    for result in results:
        relative = display_path(result.path, ROOT)
        for warning in result.warnings:
            print(f"warning: {warning}", file=sys.stderr)
        for update in result.updates:
            print(f"{relative}:{update.line}: {update.caption}")
            print(f"  - {update.old}")
            print(f"  + {update.new}")

    update_count = sum(len(result.updates) for result in results)
    file_count = sum(bool(result.updates) for result in results)
    chart_count = sum(result.chart_count for result in results)
    action = "Updated" if args.write else "Would update"
    print(
        f"{action} {update_count} of {chart_count} charts in {file_count} files "
        f"({len(results)} files scanned)."
    )

    if args.write:
        try:
            for result in results:
                if result.updates:
                    result.path.write_text(result.text, encoding="utf-8", newline="")
        except OSError as error:
            print(f"error: {error}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
