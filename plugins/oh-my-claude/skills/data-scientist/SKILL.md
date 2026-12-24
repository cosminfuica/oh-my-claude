---
name: data-scientist
description: "Processes and analyzes data with DuckDB, Polars and one-shot tools. Use for CSV/parquet/JSON analysis, group-by/join/aggregation, time series, distributions, cleaning, or plotting a dataset."
---

# Data Scientist: Hybrid-Engine Data Processing

Answer data questions through the cheapest engine and surface that can prove the answer, and
decide where the computation should live before touching the data.

## Execution surfaces: one script per question, results kept in files

No interpreter stays alive between two calls. Every run is a new process that pays its
spawn-plus-import cost, and without care it scans the input file again. Two habits win that
back: put the questions you already have into one script, and save what a later script needs
to a file. A DuckDB database file does the second job: after a one-time load, a repeat query
runs on the stored table instead of the raw input. Exploration is repeat queries, so this
difference dominates the session.

1. **Python with uv** (the default): write the script to a scratch folder and run it with Bash,
   `uv run --no-project --with duckdb --with polars --with pyarrow python <script>`. uv keeps the packages in
   its own cache, so nothing is installed into the project. `duckdb.connect("<scratch>/work.duckdb")`
   keeps loaded tables for the next script.
2. **JavaScript with Node**: run `bash "${CLAUDE_SKILL_DIR}/scripts/ensure-js-deps.sh"` once; it
   prints the absolute import path for `@duckdb/node-api`. Import it in an `.mjs` file and run
   that with `node`. Use it when the numbers feed JavaScript code or uv is not available.
3. **An existing Python interpreter** (the project's venv, the user's notebook): Polars and pyarrow
   come from `scripts/ensure-py-deps.sh`, which installs them once into a user cache keyed to
   that interpreter and prints the directory to put on `sys.path`. The interpreter itself is
   never mutated.
4. **No script at all**: the bundled CLI, see the end of this file.

Per-surface patterns and pitfalls: read `references/execution-surfaces.md` before first use.
In every reference file, `$SKILL_DIR` means `${CLAUDE_SKILL_DIR}`. Write the absolute path in
commands.

## Engine selection

- **DuckDB** for SQL-shaped work: direct file queries, joins, aggregation, subqueries,
  window functions. It queries CSV/Parquet/JSON in place without loading, spills to disk
  past its memory limit, and reads remote files with the same syntax.
- **Polars** when the pipeline is DataFrame-shaped: expression-chain transforms, reshapes,
  streaming datasets past RAM. Read `references/polars-lane.md` — the current 1.x API differs
  from widely-memorized older spellings.
- **numpy** when numeric work goes beyond SQL/DataFrame aggregation: statistical tests,
  linear algebra, FFT, random sampling.
- **matplotlib** for charts in a file or a document; a chart shown inline beside a
  reply is drawn in HTML instead. Read `references/visualization.md` first either way; it
  carries the quality bar, the inline case and a mandatory visual check.

Performance folklore ("X is Nx faster at filtering") varies with data shape, cardinality,
and hardware. When the engine choice materially matters, measure on the actual data instead
of trusting remembered multipliers.

## Placement: decide where the computation lives

Probe before you compute — one script: file size, free RAM, and (when unclear) a row count via
a direct scan. Then place the work:

- **Load once** when the working set stays within roughly a quarter of free RAM AND
  the session will run repeated queries: `CREATE TABLE t AS SELECT ...` in the DuckDB
  database file (or a DataFrame written to Parquet) once, then iterate. One scan up front
  converts every later query from a file re-scan into milliseconds.
- **Query in place / stream** when the question is single-pass, or the data exceeds RAM:
  DuckDB reads files directly (`FROM 'data.csv'`); past RAM, cap DuckDB's memory and let it
  spill, or use Polars' streaming engine. NEVER load a larger-than-RAM dataset fully into
  memory — swapping stalls the whole machine, while streaming merely takes longer.
- **Query remotely, in place** when the data lives elsewhere: DuckDB reads http(s)/S3
  Parquet and CSV with projection and predicate pushdown, so fetch the columns and rows the
  question needs, never the whole file. When data sits in a database, run the aggregation
  there in its own SQL and pull back the result rows, never a table dump. When data sits on
  another machine you can execute on, ship the query to the data and return the small
  result. Rule: result much smaller than data — move the query; repeated local iteration
  planned — move a pruned copy of the data once.

Sizing heuristics and recipes: `references/placement.md`.

## Hard rules

- **NEVER use pandas.** DuckDB and Polars beat it decisively on every workload this skill
  covers, and the environments this skill assumes do not ship it — `.df()` on a DuckDB
  result raises unless pandas is installed; convert with `.pl()` via Arrow instead.
- Excel files are not read directly: export to CSV or Parquet first.

## Output contract

Answer the question; report row counts and timing for anything heavy; then stop — no bonus
charts, no extra exploration passes beyond what the question needed. Chart when asked, or
when the answer is a shape (trend, distribution, comparison) that prose cannot carry — then
follow `references/visualization.md` including its visual QA step.

## References

| Read | When |
| --- | --- |
| `references/execution-surfaces.md` | before the first query on any surface: script patterns, keeping results, escalation rules |
| `references/polars-lane.md` | DataFrame-shaped pipeline or data past RAM: current API, Arrow handoff, package sets |
| `references/placement.md` | before heavy or remote work: sizing probe, memory limits, remote reads |
| `references/visualization.md` | before any chart: type selection, quality bar, CJK fonts, visual QA |
| `references/uv-setup.md` | uv missing or broken on this machine |

## CLI for ad-hoc questions

`uv run "${CLAUDE_SKILL_DIR}/scripts/quick-query.py" <file> [SQL]`
(`--filter <polars-sql-expr>`, `--describe`) answers ad-hoc questions with zero code.
Supports CSV, Parquet, JSON, NDJSON.
