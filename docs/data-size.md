# Data-size experiment

*Erkinjonov Shohruhjon — synthetic data part.*

**Question.** Does more synthetic training data give a better result on the challenge set? And does training on the
richer `--layouts v2` generator help?

**Setup.** For N = 15, 30, 60, 120 and 240 synthetic layouts (× 3 files each) and seeds 1, 2 and 3, each run gets its
own folder `data/size-N-sS/` (v2: `data/size-N-sS-v2/`):

```bash
ML_KIT=data/size-N-sS node tools/synth.cjs --formats N --seed S [--layouts v2]
ML_KIT=data/size-N-sS node tools/synth.cjs --challenge
ML_KIT=data/size-N-sS node tools/make-dataset.cjs
ML_KIT=data/size-N-sS python3 python/train.py --only own
```

`python3 python/data_size.py` runs all 30 of them. It reads *mean per format* from each `results-synthetic+challenge.md`
and writes the table below (`data/data-size.md`) and the figure. The test set is always the same: 30 challenge layouts
× 3 files = 90 sheets (seed 99), with one layout held out at a time. One sheet out of 90 is worth about 0.011, so
differences smaller than that mean nothing.

Sanity check: the N = 120, seed 1, v1 run is the project's default data. It gives the same numbers as the full
`python3 python/train.py` run: 0.944 for logistic regression and 0.967 for the neural network.

![data-size curve](figures/data-size.png)

| Training data | Model | N layouts | Workbooks | Mean per format (mean of 3 seeds) | Min | Max |
|---|---|---|---|---|---|---|
| v1 | Logistic regression (own) | 15 | 45 | 0.956 | 0.956 | 0.956 |
| v1 | Logistic regression (own) | 30 | 90 | 0.956 | 0.944 | 0.967 |
| v1 | Logistic regression (own) | 60 | 180 | 0.952 | 0.944 | 0.956 |
| v1 | Logistic regression (own) | 120 | 360 | 0.948 | 0.944 | 0.956 |
| v1 | Logistic regression (own) | 240 | 720 | 0.948 | 0.944 | 0.956 |
| v1 | Neural network (own) | 15 | 45 | 0.940 | 0.933 | 0.944 |
| v1 | Neural network (own) | 30 | 90 | 0.948 | 0.944 | 0.956 |
| v1 | Neural network (own) | 60 | 180 | 0.956 | 0.944 | 0.967 |
| v1 | Neural network (own) | 120 | 360 | 0.960 | 0.956 | 0.967 |
| v1 | Neural network (own) | 240 | 720 | 0.960 | 0.956 | 0.967 |
| v2 | Logistic regression (own) | 15 | 45 | 0.918 | 0.900 | 0.944 |
| v2 | Logistic regression (own) | 30 | 90 | 0.933 | 0.900 | 0.956 |
| v2 | Logistic regression (own) | 60 | 180 | 0.945 | 0.911 | 0.967 |
| v2 | Logistic regression (own) | 120 | 360 | 0.922 | 0.900 | 0.956 |
| v2 | Logistic regression (own) | 240 | 720 | 0.915 | 0.889 | 0.944 |
| v2 | Neural network (own) | 15 | 45 | 0.937 | 0.922 | 0.956 |
| v2 | Neural network (own) | 30 | 90 | 0.867 | 0.844 | 0.889 |
| v2 | Neural network (own) | 60 | 180 | 0.919 | 0.867 | 0.956 |
| v2 | Neural network (own) | 120 | 360 | 0.922 | 0.922 | 0.922 |
| v2 | Neural network (own) | 240 | 720 | 0.937 | 0.922 | 0.956 |

All runs per seed are in `data/data-size.csv`. Column accuracy stayed between 0.978 and 0.997 in every run.

## What the curve says

With v1 data, more data helps the neural network a little: it rises from 0.940 at 15 layouts to 0.960 at 120. It
stops improving after 120 layouts, and 240 gives the same result. Logistic regression does not need more data. It
already scores 0.956 with 15 layouts and stays between 0.948 and 0.956, which is less than one sheet of difference.
That makes sense: it has few parameters (60 features × 8 roles), so a small data set is enough to fit it. Both models
level off at about 0.95–0.96, so beyond roughly 60–120 layouts more of the same synthetic data does not raise the
score. The remaining errors must come from something more data of this kind does not teach (we did not check which
sheets they are).

Training on **v2 data did not help on the challenge set.** It was lower than v1 at every N:
- logistic regression 0.915–0.945 against 0.948–0.956;
- neural network 0.867–0.937 against 0.940–0.960.

It also varied more between seeds: the bands are wider. The neural network at 30 layouts was the worst point (0.867).
A likely reason: the challenge set has none of the v2 features (no coefficients, no VAT columns, and quantity × price =
sum holds on all 90 sheets). In v2 training data that equation holds on only 465 of 720 sheets at N = 240, so the models
learn to rely less on the arithmetic feature. On this test set that feature is exactly the strongest signal. We did not
measure this explanation directly.

## Limits

- Synthetic data, training and test alike, is still tidier than real files, so all these scores are higher than they
  would be on real estimates.
- The challenge set is small: 30 layouts, 90 sheets. One sheet is worth 0.011.
- There are only 3 seeds, so the bands show the spread, not a confidence interval.
- The challenge set contains no v2 features, so this experiment can only show whether v2 hurts on v1-like files. It
  cannot show whether v2 helps on files that have subtotals, coefficients or VAT columns. That would need a test set
  with those features, for example `--challenge --layouts v2` or real files.
