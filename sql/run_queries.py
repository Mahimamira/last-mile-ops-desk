"""Run every query in queries.sql against a snapshot of the app database and write results.md.

Usage (from the project root):
    python3 sql/run_queries.py                 # snapshot web/data/ops-desk.db, then run
    python3 sql/run_queries.py path/to/file.db ["label"]  # snapshot another database file, then run

The snapshot is a copy, so running the queries never touches the live app.
"""
import re
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
LIVE = HERE.parent / "web" / "data" / "ops-desk.db"
SNAPSHOT = HERE / "snapshot.db"
MAX_ROWS = 20


def snapshot(src: Path) -> Path:
    SNAPSHOT.unlink(missing_ok=True)
    with sqlite3.connect(f"file:{src}?mode=ro", uri=True) as live, sqlite3.connect(SNAPSHOT) as copy:
        live.backup(copy)
    return SNAPSHOT


def parse(sql_text: str):
    """Yield (name, question, sql) for each '-- name:' block."""
    for block in re.split(r"^-- name: ", sql_text, flags=re.M)[1:]:
        name, rest = block.split("\n", 1)
        q = re.search(r"^-- Q: (.*)$", rest, flags=re.M)
        body = "\n".join(l for l in rest.splitlines() if not l.startswith("--")).strip()
        yield name.strip(), q.group(1) if q else "", body


def md_table(cols, rows) -> str:
    fmt = lambda v: "–" if v is None else (f"{v:,.2f}".rstrip("0").rstrip(".") if isinstance(v, float) else str(v))
    out = ["| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
    out += ["| " + " | ".join(fmt(v) for v in r) + " |" for r in rows]
    return "\n".join(out)


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else LIVE
    label = sys.argv[2] if len(sys.argv) > 2 else f"`{src.name}`"
    db_path = snapshot(src)  # always query a copy, never the file a running server is using
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    ist = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    parts = [
        "# SQL results",
        "",
        f"Run on {ist:%d %b %Y, %H:%M} IST against a snapshot of {label}.",
        "All data is simulated. Queries: [`queries.sql`](queries.sql). Re-run with `python3 sql/run_queries.py`.",
        "",
    ]
    for name, question, sql in parse((HERE / "queries.sql").read_text(encoding="utf-8")):
        cur = con.execute(sql)
        cols = [d[0] for d in cur.description]
        rows = cur.fetchall()
        shown = rows[:MAX_ROWS]
        parts += [f"## {name}", "", f"**{question}**", "", "```sql", sql, "```", "",
                  md_table(cols, shown) if rows else "_No rows._", ""]
        if len(rows) > len(shown):
            parts += [f"_{len(rows) - len(shown)} more rows not shown._", ""]
        print(f"{name}: {len(rows)} rows")
    (HERE / "results.md").write_text("\n".join(parts), encoding="utf-8")
    print(f"wrote {HERE / 'results.md'}")


if __name__ == "__main__":
    main()
