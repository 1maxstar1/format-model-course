# Synthetic data: new layouts and the data-size experiment

*Erkinjonov Shohruhjon*

**What I did.** The model learns from synthetic sheets made by `tools/synth.cjs`. I added a new mode, `--layouts v2`,
which draws five features found in real estimates:
- subtotal rows «Итого по разделу» after each section;
- a coefficient column «Коэфф.» (so sum = quantity × price × k);
- a VAT pair «Цена с НДС» / «Сумма с НДС»;
- blank separator rows;
- words like «по факту» or «договорная» in a number cell.

Each feature has its own probability, and every new column is labelled `other`. The default output did not change:
with the same seed, `cmp` shows the old and new files are identical byte for byte, because the new random draws only
happen with the flag. Then I measured how the amount of training data affects the result. For 15, 30, 60, 120 and
240 layouts (× 3 files) and seeds 1, 2 and 3, I generated data, trained the two own models (`train.py --only own`) and
read *mean per format* on the 30 challenge layouts. I did this for both v1 and v2 data
(`python3 python/data_size.py`).

**Result.** See `docs/data-size.md` and `docs/figures/data-size.png`. With v1 data:
- the neural network rises from 0.940 (15 layouts) to 0.960 (120 layouts) and then stays flat;
- logistic regression is already at 0.956 with 15 layouts and stays between 0.948 and 0.956.

So more data helps only a little, and only up to about 120 layouts. Training on v2 data was worse on the challenge
set at every size (logistic regression 0.915–0.945, neural network 0.867–0.937), and it varied more between seeds. A
likely reason is that the challenge set has none of the v2 features, while v2 training data weakens the
quantity × price = sum signal that the models depend on.

**Limitation.** The challenge set is synthetic and has no v2 features, so this shows only that v2 data does not help
on tidy, v1-like files. Whether it helps on real files with coefficients and VAT columns needs a test on real data.
