# Explanation view and install test — Vokhidjonov Asadbek

**What I did.** I made `tools/explain.cjs`, a tool that turns one file of format samples and a saved model into one
HTML page, `data/explain.html`. For a sheet it draws the format sample as a coloured grid (the only thing the model
sees). Above every column it draws eight bars, the model's probability for each role, and under them the role the column
gets and how sure the model is. If the sheet has a label, each column is underlined green when the model is right and red
when it is wrong. A dropdown moves between all sheets of the file. The page needs no internet and no library.
`test/explain.test.cjs` checks it on two invented sheets. I also followed the README from a fresh clone and wrote down
what went wrong (`docs/install-report.md`).

**How.** The tool loads the model code with `lib/load.cjs` and asks `S.ml.layoutModel.probs(sheet)` for the
probabilities and `propose(sheet)` for the layout. The same small `render` function draws the sheet in Node and again
in the browser when you choose another sheet.

**Result.** The model saved by `train.py` has seen the challenge sheets in training, so to look at *unseen* sheets I
trained the same neural network on the 360 synthetic sheets only and ran the view on all 90 challenge sheets:

| Challenge sheets | Layout proposed | Proposed and fully right | Refused |
|---|---|---|---|
| 90 (939 columns) | 82 | 82 | 8: sum taken for «other» in 7 (layouts ch-0, ch-4 ×3, ch-26 ×3), price in 1 (ch-19) |

No sheet was read wrong: every miss made the sheet refused. The view shows why. In ch-4 (`docs/figures/explain.png`)
the sum stands in column 7 with three numeric columns after it, and the model says «other» for column 7 with 93 %.

```bash
mkdir -p data/synth-only && cp data/synthetic.jsonl.gz data/synth-only/
ML_KIT=data/synth-only node tools/make-dataset.cjs
ML_KIT=data/synth-only python3 python/train.py --sources synthetic --only Neural
node tools/explain.cjs data/synth-only/layout-model.synthetic.json data/challenge.jsonl.gz --sheet 12
```

**Limitation.** The percentage under a column is not a warning light: in ch-4 the model is 93 % sure of a wrong answer,
and only 3 of the 939 columns were under 60 %. What keeps the user safe is the refusal and the quantity × price = sum
check, not the model's confidence. The install test on my own Windows laptop found that the README's
`python3` does not run on Windows; `python` has to be used instead.
