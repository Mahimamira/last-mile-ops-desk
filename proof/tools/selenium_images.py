"""Makes the two Selenium proof images in proof/screenshots/ from the saved run and the real source files.

  21-selenium-testng-report.png  TestNG's own emailable report (31 passed, 0 failed), rendered by headless Chrome
  22-selenium-test-code.png      one real test next to the page-object methods it calls, plus the saved run summary

Nothing is typed by hand: the code is read from qa/selenium/src and the summary line from qa/selenium/report/TestSuite.txt.
Run from the project root after a Selenium run:  python3 proof/tools/selenium_images.py
Needs Google Chrome. Standard library only.
"""
import html
import pathlib
import re
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SEL = ROOT / "qa/selenium"
OUT = ROOT / "proof/screenshots"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def shoot(url: str, out: pathlib.Path, w: int, h: int) -> None:
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    f"--window-size={w},{h}", "--virtual-time-budget=4000", f"--screenshot={out}", url],
                   check=True, capture_output=True)
    print("wrote", out.relative_to(ROOT))


def method(path: pathlib.Path, name: str) -> tuple[int, list[str]]:
    """Returns (first line number, lines) of a Java method, with its annotation or javadoc line above it."""
    lines = path.read_text().splitlines()
    start = next(i for i, l in enumerate(lines) if re.search(rf"\b{name}\(", l) and ("public" in l or "void" in l))
    while start > 0 and lines[start - 1].strip().startswith(("@", "/**", "*")):
        start -= 1
    depth, seen, end = 0, False, start
    for end in range(start, len(lines)):
        depth += lines[end].count("{") - lines[end].count("}")
        seen = seen or "{" in lines[end]
        if seen and depth == 0:
            break
    return start + 1, lines[start:end + 1]


KEYWORDS = r"\b(public|private|static|final|void|new|return|boolean|String|true|false|int|var)\b"


def highlight(line: str) -> str:
    out, pos = [], 0
    for m in re.finditer(r'(//.*$|/\*\*.*?\*/|"(?:[^"\\]|\\.)*"|@\w+|\b\d[\d_]*\b)', line):
        out.append(re.sub(KEYWORDS, r'<span class="k">\1</span>', html.escape(line[pos:m.start()])))
        tok = m.group(0)
        cls = "c" if tok.startswith(("//", "/*")) else "s" if tok.startswith('"') else "a" if tok.startswith("@") else "n"
        out.append(f'<span class="{cls}">{html.escape(tok)}</span>')
        pos = m.end()
    out.append(re.sub(KEYWORDS, r'<span class="k">\1</span>', html.escape(line[pos:])))
    return "".join(out)


def block(first: int, lines: list[str]) -> str:
    indent = min(len(l) - len(l.lstrip()) for l in lines if l.strip())
    rows = [f'<div><i>{first + i}</i>{highlight(l[indent:]) or " "}</div>' for i, l in enumerate(lines)]
    return "".join(rows)


def code_page() -> str:
    test = SEL / "src/test/java/desk/tests/TicketLifecycleTest.java"
    page = SEL / "src/test/java/desk/pages/TicketSheet.java"
    t_first, t_lines = method(test, "checkerCannotApproveOwnResolution")
    parts = [method(page, n) for n in ("hasAction", "resolve", "approvalNotice")]
    summary = next(l for l in (SEL / "report/TestSuite.txt").read_text().splitlines() if l.startswith("Tests run"))
    right = '<div class="gap"></div>'.join(block(f, l) for f, l in parts)
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{{margin:0;background:#0f0f12;font-family:system-ui,-apple-system,sans-serif;color:#d6d6d6;padding:36px}}
h1{{margin:0 0 6px;font-size:22px;color:#f5f5f5;font-weight:600}} p.sub{{margin:0 0 24px;color:#9a9aa2;font-size:14px}}
.grid{{display:grid;grid-template-columns:1.25fr 1fr;gap:18px}}
.card{{background:#17171b;border:1px solid #2a2a31;border-radius:14px;overflow:hidden}}
.head{{padding:12px 16px;border-bottom:1px solid #2a2a31;font-size:13px;color:#cbc1fd;display:flex;justify-content:space-between}}
.head span{{color:#8a8a92}}
pre{{margin:0;padding:14px 0;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:normal}}
pre div{{padding:0 16px 0 52px;text-indent:-36px;white-space:pre-wrap;overflow-wrap:anywhere}} pre i{{display:inline-block;width:36px;text-indent:0;color:#55555e;font-style:normal}}
.k{{color:#c792ea}} .s{{color:#c3e88d}} .c{{color:#7f8696;font-style:italic}} .a{{color:#ffcb6b}} .n{{color:#f78c6c}}
.gap{{height:12px;border-bottom:1px dashed #2a2a31;margin:0 16px 12px}}
.run{{margin-top:18px;background:#0b0b0d;border:1px solid #2a2a31;border-radius:14px;padding:14px 18px;
font:13px/1.6 ui-monospace,Menlo,monospace;color:#7ee2a8}} .run span{{color:#8a8a92}}
</style></head><body>
<h1>One Selenium test, written with the Page Object Model</h1>
<p class="sub">The test reads like the steps a person would take. The page object (right) holds the selectors and clicks, so a screen change is fixed in one place.</p>
<div class="grid">
 <div class="card"><div class="head">qa/selenium/src/test/java/desk/tests/TicketLifecycleTest.java<span>the test</span></div><pre>{block(t_first, t_lines)}</pre></div>
 <div class="card"><div class="head">qa/selenium/src/test/java/desk/pages/TicketSheet.java<span>the page object</span></div><pre>{right}</pre></div>
</div>
<div class="run"><span>qa/selenium/report/TestSuite.txt (saved from the last run)</span><br>{html.escape(summary)}</div>
</body></html>"""


def main() -> None:
    shoot((SEL / "report/emailable-report.html").as_uri(), OUT / "21-selenium-testng-report.png", 800, 1050)
    with tempfile.TemporaryDirectory() as d:
        f = pathlib.Path(d) / "code.html"
        f.write_text(code_page())
        shoot(f.as_uri(), OUT / "22-selenium-test-code.png", 1440, 790)


if __name__ == "__main__":
    main()
