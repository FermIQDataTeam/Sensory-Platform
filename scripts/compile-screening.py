"""Build the private screening packet from two Word forms and the sequence workbook.
Usage: python3 scripts/compile-screening.py interview.docx booklet.docx orders.xlsx output.json
Requires openpyxl. Keep the output outside the repository and public web root.
"""
import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import openpyxl


def document(path):
    with ZipFile(path) as archive:
        return ET.fromstring(archive.read("word/document.xml")).find("{*}body")


def text(el):
    return " ".join("".join(t.text or "" for t in p.findall(".//{*}t")).strip()
                    for p in el.iter() if p.tag.endswith("}p")).strip()


def code(number):
    value = str(int(number))
    if float(number) != int(number) or not re.fullmatch(r"\d{3}", value):
        raise ValueError("Invalid sample code")
    return value


def compile_screening(form, booklet, workbook):
    interview = document(form)
    pages = [text(e) for e in document(booklet)]
    tables = interview.findall("{*}tbl")
    questions = []
    section = ""
    for row in tables[-1].findall("{*}tr"):
        cells = [text(el) for el in row.findall("{*}tc")]
        if len(cells) == 1:
            section = cells[0]
        elif cells[0].isdigit():
            n = int(cells[0])
            if n != len(questions) + 1:
                raise ValueError("Interview question order changed")
            choices = [s.strip().split(": ___")[0] for s in cells[2].split("☐") if s.strip()]
            label = re.sub(r"\.(?=[A-Z])", ". ", cells[1])
            questions.append(dict(section=section, label=label, options=choices))
    if len(questions) != 21 or not pages[51].startswith("Activity 5") or "Not sure" not in pages[18]:
        raise ValueError("Unrecognised form version")

    orders, keys = {}, {}
    wb = openpyxl.load_workbook(workbook, data_only=True, read_only=True)
    # Sheet name, participant column, number served, key column, first key row.
    layouts = [("2", 0, 7, 10, 2), ("3-a", 1, 4, 7, 2),
               ("3-b", 1, 4, 7, 3), ("4", 0, 9, 12, 2)]
    for index, (name, participant, count, col, start) in enumerate(layouts, 2):
        rows = list(wb["Activity " + name].iter_rows(max_col=14, values_only=True))
        key = {}
        for row in rows[start-1:start-1+count]:
            label = str(row[col]).strip()
            if index in (3, 4):
                label = label.split()[0].split(".")[0]
            if index == 2:
                label = {"Acid / Sour": "Sour", "Umami / Savoury": "Umami"}.get(label, label)
            key[code(row[col+1])] = label
        keys[index] = key
        for row in rows[1:]:
            candidate = row[participant]
            if not candidate:
                continue
            if not re.fullmatch(r"Cheese\d{3}", str(candidate)):
                raise ValueError("Invalid candidate ID")
            samples = [code(n) for n in row[2:2+count]]
            order = orders.setdefault(candidate, {})
            if index in order or sorted(samples) != sorted(key):
                raise ValueError(f"Invalid or duplicate order for {candidate}, activity {name}")
            order[index] = samples
    wb.close()
    if set(orders) != {f"Cheese{i:03}" for i in range(1, 37)} or any(len(s) != 4 for s in orders.values()):
        raise ValueError("Missing serving orders")

    steps = [dict(title=text(interview[0]), prompt=text(tables[0]).split("Write your candidate")[0].strip())]
    for i in (13, 16, 19, 25, 31, 51):
        prompt = pages[i+1].replace("eight coded cups", "seven coded cups")
        steps.append(dict(title=pages[i], prompt=prompt))
    return dict(version=pages[2], steps=steps, questions=questions, guidance=pages[4:13],
                closing=pages[56:58], tastes=pages[18][pages[18].index("Sweet"):].split("Not sure")[0].split() + ["Not sure"],
                smells=pages[34:49], orders=orders, keys=keys)


if __name__ == "__main__":
    _, form, booklet, workbook, output = sys.argv
    target = Path(output).resolve()
    if Path(__file__).resolve().parents[1] in target.parents:
        raise ValueError("Keep the answer key outside the repository")
    packet = compile_screening(form, booklet, workbook)
    target.write_text(json.dumps(packet, ensure_ascii=False, indent=2), encoding="utf-8")
    target.chmod(0o600)
