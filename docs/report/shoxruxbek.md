# Robustness: hard probes and failure analysis

*Soliyev Shoxruxbek*

**What I did.** A probe is a small sheet made by hand to be hard in one way. `tools/probe.cjs` runs each probe through
the trained model and the arithmetic gate (quantity × price = sum on at least 95 % of at least 3 lines) and gives one
of four verdicts: right, right* (only № or code missed), refused, or WRONG. Only WRONG is dangerous: a wrong layout
passed the check and would be used. I kept the 6 old probes and added 12 new ones, one weakness each: an empty column,
subtotal rows, two tables on one sheet, blank rows, 22 columns, a two-row header, the unit inside the name, quantity
and price of the same size, no sum column, a VAT pair, a VAT amount and weight after the sum, and a coefficient
column. I also added a `--why` flag that prints the two likeliest roles of every column, so a refusal can be explained.

**How.** I ran the probes on the synthetic model and read `--why` for every refused one. A small script then changed
some features of the true sum column by hand and ran the model again, to see which features made it refuse. A second
script tried wrong layouts on the gate to see which ones it lets through.

**Result.** (`node tools/probe.cjs data/layout-model.synthetic.json`, full analysis in `docs/probes.md`)

| Probes | Number | Right | Refused | WRONG |
|---|---|---|---|---|
| Old (1–6) | 6 | 2 | 4 | 0 |
| New (7–18) | 12 | 7 | 5 | 0 |
| All | 18 | 9 | 9 | 0 |

No probe came out WRONG. Two refusals are the right answer: probe 15 has no sum column, and in probe 18 the sum is
quantity × price × 1.15, so no layout can pass. In six of the seven real misses (probes 2, 3, 5, 11, 16, 17) numeric
columns stand to the right of the sum, and the true sum column gets P(sum) of 0.02 or less. The model has learned that
the sum is the last numeric column; in probe 18 that position alone gives the sum 0.68 with no arithmetic behind it.
The gate stops a column that is not a product (a weight, a product code, a mixed pair). It cannot catch quantity and
price swapped, the other of two price pairs (base and current, with and without VAT) or a wrong name or unit column.

**Limitation.** The probes are 18 synthetic sheets, so "0 WRONG" means only that none of these sheets got past the
gate with a wrong column, not that the model is safe on real files. The feature check changes features by hand, which
no real sheet does, so it shows what the model leans on, not the full cause.
