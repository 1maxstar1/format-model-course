# Data audit and sample checker — Abdurayimov Javokhir

**What I did.** Before training, I checked the data the format model learns from, and I wrote a checker that is run
on any samples file before it is shared.

**How.** The notebook `python/data-audit.ipynb` reads the two generated sample files and `data/columns.csv` and
compares the synthetic set (training) with the challenge set (testing): size, columns per role, sheet width and
length, how often the price stands before the quantity, empty cells and known header words. The checker
`tools/check-samples.cjs` reads a `.jsonl.gz` file and reports every row character outside the code table (a
Cyrillic letter, a space or anything else would mean a name or a price leaked), `rel` triples and label columns
outside the sheet, and any key the generator does not write. `test/check-samples.test.cjs` builds one good sample
and ten bad ones and checks that each bad one is caught.

**Result.** Data made with `node tools/synth.cjs`, `node tools/synth.cjs --challenge` and
`node tools/make-dataset.cjs`:

| | Synthetic | Challenge |
|---|---|---|
| Workbooks (layouts) | 360 (120) | 90 (30) |
| Columns | 2,832 | 939 |
| Columns per sheet (mean) | 7.9 | 10.4 |
| "Other" columns per sheet | 1.4 | 3.9 |
| Known header words | 61 % | 36 % |
| Price before quantity | 33 % | 50 % |
| Empty cells in the lines | 12 % | 17 % |

The challenge set is harder on purpose: wider sheets, more extra columns, fewer header words a rule would know and
more price-first sheets. "Other" is the largest class, so macro-F1 is the fair score. No sheet was dropped (all 450
are labelled and have at least 8 lines), and `node tools/check-samples.cjs` reports 0 problems on both files.

**Limitation.** The checker only knows *which characters* are allowed. Many codes are Latin letters (`a`–`j`, `x`, `y`,
`z`, `w`, `u`, `A`–`T`), so a leaked Latin word made only of those letters (for example "bad") would pass. And all the data is synthetic, so the
numbers describe the generator, not real estimates.
