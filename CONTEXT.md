# Entry: make.fun "Diff two texts faster" (diff-speed-01-run-20261126)

Build the fastest drop-in replacement for the house reference `makefun-diff 1.0.0`.

## Read first
- `/root/makefun/diff-speed-01-run-20261126-kit/RULES.txt` — the task, the exact output rule, the runtime sandbox.
- `/root/makefun/diff-speed-01-run-20261126-kit/baselines/makefun-diff/vendor/makefun-diff/index.js` — the reference implementation (its header states the whole rule; read the code, then write your own faster `solve.js`).
- `/root/makefun/diff-speed-01-run-20261126-kit/baselines/makefun-diff/main.ts` — the driver shape.

## Files to write in this repo (this directory)
1. `solve.js` — an ES module exporting `run(input)` where input is `{ old: string, new: string }` and the return value is the patch string, exactly matching the reference for every input. Must be dependency-free (stdlib only, no imports).
2. `main.ts` — the harness driver: same contract as the house driver (reads `/input/cases.json` honoring `MAKEFUN_INPUT_DIR`/`MAKEFUN_OUTPUT_DIR`, sets `--no-incremental-marking` via `setFlagsFromString` from `node:v8` before importing `solve.js`, writes `/output/answers.json`). Write it yourself; do not byte-copy the house driver.
3. `package.json` — `{"name":"diff-speed-entry","type":"module","private":true}`.

## Required algorithm for solve.js (match the reference output EXACTLY)
- Tokenize each text by splitting on `\n`: every line carries its `\n`, except a last line with no trailing newline stays bare. The empty final split part (text ending in `\n`) is not a line.
- Intern every line (including its newline-or-absence distinction) into an integer id via a `Map`; keep the bare strings too for the patch output. Keep ids in `Int32Array`s.
- Common prefix, then common suffix of the remainder (compare ids).
- Myers greedy search on the middle, EXACTLY the reference's semantics: for d = 1,2,... and each diagonal k = -d..d step 2, the deletion candidate is (furthest (d-1) point on k-1) + 1, the insertion candidate is the furthest (d-1) point on k+1; take the candidate further into the old text, and the DELETION when they tie; a move past either text's end is no candidate; then snake greedily while lines are equal; a cell whose candidates are both unavailable is unreachable. The first path to consume both texts wins. Implement the rolling furthest-reach with two `Int32Array`s (V holding furthest x **plus 1**, and seen holding the step each cell was written at, init -1).
- Record the choice (deletion/insertion) for every reached cell (d, k) in bit-packed `Uint8Array`s (one per step, cell index j = (k+d)/2, bit j&7 of byte j>>3).
- Reconstruct runs by backtracking the choice bits from (dEnd, kEnd), then replaying the path forward recomputing snakes, building {kind, count} runs merged for equal consecutive kinds.
- Prepend a keep-run of the common prefix and append one of the common suffix.
- Patch assembly must mirror the reference exactly: header `makefun-diff/1 old=<n> new=<m> hunks=<H> deleted=<D> inserted=<I>\n`; change runs merge when contiguous (o+dels==o && p+ins==p); hunks merge when two change runs have at most 6 kept lines between them; hunk context 3 kept lines before/after; hunk header `@ os ol ns nl`; each covered line written as `=`/`-`/`+` + line + `\n`, except a bare final line (no trailing newline in its text) written as op+line+`\n%\n`; identical texts produce only the header line.
- Performance: the hot loop must avoid object allocation; use typed arrays and integer ops only. No per-cell function calls in the d/k loop.

## Verify before finishing
- Run a self-test: `node -e` script that imports solve.js, runs it on the practice cases in `/root/makefun/diff-speed-01-run-20261126-kit/practice/input/cases.json`, and compares against `/root/makefun/diff-speed-01-run-20261126-kit/practice/reference/expected.json` (the `cases[].output` strings). ALL 4 must match byte for byte.
- Also test edge cases: identical texts, empty old, empty new, text without trailing newline, single-line texts.
