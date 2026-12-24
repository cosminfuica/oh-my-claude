# Execution surfaces

How to run the engines on each surface, and when to escalate between them.

## Python with uv (the default)

Write the script to a scratch folder outside the repository, then run it with Bash:

```bash
uv run --no-project --with duckdb --with polars --with pyarrow python <scratch>/load.py
```

Load once into a DuckDB database file. Every later script opens the same file and queries the
stored table, so the input is scanned a single time:

```python
# load.py: once per dataset
import duckdb
con = duckdb.connect("<scratch>/work.duckdb")
con.sql("CREATE OR REPLACE TABLE sales AS SELECT * FROM 'sales.csv'")
```

```python
# ask.py: one script per batch of questions
import duckdb
import polars as pl
con = duckdb.connect("<scratch>/work.duckdb", read_only=True)
print(con.sql("SELECT region, SUM(qty) AS total FROM sales GROUP BY 1").pl())
```

- Include exactly the packages the code imports, plus pyarrow whenever `.pl()` is used.
- Each invocation pays process spawn plus imports (roughly 0.3s warm), so put the questions you
  already have into one script instead of one process per question.
- Save an intermediate result that a later script needs: a table in the DuckDB file, or
  `df.write_parquet("<scratch>/step1.parquet")` for a Polars frame. Print only the rows the
  answer needs.
- One process at a time can write to a DuckDB file. Scripts that run side by side open it with
  `read_only=True`.
- `duckdb.sql("SELECT ... FROM 'data.csv'")` queries files in place; a single question needs no
  database file.
- For one short line, `python -c "<code>"` works too. Past a few lines, a file beats `-c` quoting.

## JavaScript with Node

One-time setup per machine — the bundled script installs `@duckdb/node-api` with npm into a
user-level cache outside any repo and prints the absolute import path (its only stdout line):

```bash
bash "$SKILL_DIR/scripts/ensure-js-deps.sh"
```

Then write an `.mjs` file and run it with `node`:

```js
const { DuckDBInstance } = await import("<printed path>");
const db = await DuckDBInstance.create("<scratch>/work.duckdb");   // or ":memory:"
const conn = await db.connect();
const reader = await conn.runAndReadAll("SELECT category, SUM(v) AS total FROM 'data.csv' GROUP BY 1");
console.log(reader.getRowObjects());     // array of plain row objects
```

- Both languages open the same database file, so a table loaded from Python can be queried here.
- COUNT/SUM over integer columns return BigInt; convert (`Number(x)` or `String(x)`) before
  `JSON.stringify`, which throws on BigInt.
- nodejs-polars is NOT part of this skill's toolkit: its API lags the Python release by
  major versions (option objects that work in Python throw napi type errors). Polars work
  belongs to Python.

## An existing Python interpreter

For code that must run in the project's own venv or in the user's notebook. The script installs
Polars and pyarrow on first use, then just prints the path:

```bash
site="$(bash "$SKILL_DIR/scripts/ensure-py-deps.sh" .venv/bin/python)"
PYTHONPATH="$site" .venv/bin/python script.py
```

- The install goes to a user cache keyed to that interpreter's version; the interpreter itself
  is never mutated (it is frequently an externally-managed system Python, and mutating it
  breaks other tools).
- In a notebook, put the printed directory first on `sys.path` before `import polars`.

## Zero-code CLI

```bash
uv run "$SKILL_DIR/scripts/quick-query.py" data.csv "SELECT ..."
```

## Escalation rules

Start with a uv script. Move a step down when a concrete need appears:

- The same file is about to be scanned a second time: load it into the DuckDB file.
- A run may take longer than two minutes: start it with Bash in the background and let it write
  its result to a file.
- The code needs the project's own packages: use its interpreter (above).
- uv is missing: read `uv-setup.md`, or use the Node surface.
- Data lives remotely or exceeds local RAM: read `placement.md` and move the query, not
  the data.
