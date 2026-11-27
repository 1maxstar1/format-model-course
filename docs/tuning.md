# Model study: tuning and the confusion matrix

Iloldinov Jamoliddin. Scripts: `python/tuning.py`, `python/confusion.py`. Neither changes `python/train.py`; both
import it (`import train as T`) and reuse its models, its measure and its one-role-per-column assembly.

Every number below comes from these commands, run from the repository root on 21 November 2026 (Python 3.13,
numpy 2.5.5, pandas 3.1.1, scikit-learn 1.9.1, matplotlib 3.11.2, Node 20.19.6):

```bash
node tools/synth.cjs && node tools/synth.cjs --challenge && node tools/make-dataset.cjs
python3 python/tuning.py       # about 5 minutes: tables → data/tuning-tables.md, figures → docs/figures/
python3 python/confusion.py    # about 15 seconds: docs/figures/confusion.png, mistakes printed
```

Same seeds, same numbers: running `tuning.py` twice gave identical tables.

## 1. Honest tuning

**Why a split.** `train.py` scores every model on the 30 challenge layouts. If I tried many settings and kept the one
that scores best on those same layouts, the score would be partly luck that I picked on purpose, and it would no longer
say how the model does on layouts it has never seen. So the challenge layouts are split once, before looking at any
result, into two halves:

| Part | Layouts | Used for |
|---|---|---|
| Validation (15) | ch-0 ch-2 ch-3 ch-4 ch-5 ch-7 ch-8 ch-11 ch-12 ch-20 ch-21 ch-24 ch-25 ch-26 ch-29 | choosing the setting |
| Test (15) | ch-1 ch-6 ch-9 ch-10 ch-13 ch-14 ch-15 ch-16 ch-17 ch-18 ch-19 ch-22 ch-23 ch-27 ch-28 | one final score |

The split is `numpy.random.default_rng(7).permutation` of the 30 layout names, first half validation.

**How a setting is scored.** Leave one layout out, on the validation layouts only: for each validation layout, train on
the synthetic layouts and the 14 other validation layouts, then score the held-out one. The test layouts are not used
at all in this stage, not even for training. The measure is `train.py`'s own (`T.evaluate`): *mean per format* (the
share of a layout's sheets whose six core columns are all right, averaged over layouts) and column accuracy.

**Grid.** Neural network: hidden units 8, 16, 32, 64 × L2 1e-5, 1e-4, 1e-3 × epochs 200, 400, 800, 1600 (48
settings). Softmax regression: L2 1e-4, 1e-3, 1e-2 × epochs 300, 600, 1200 (9 settings). Learning rates stay at the
`train.py` values (0.01 and 0.05).

**Choosing.** The highest validation mean per format, then the highest column accuracy; if settings still tie, the first
in the grid order above wins (fewest hidden units, smallest L2, fewest epochs). This rule was written into the script
before the test layouts were scored.

### Neural network on the validation layouts

Each cell: mean per format / column accuracy. **Bold**: chosen. _Italic_: the default of train.py.

| Hidden | L2 | 200 epochs | 400 epochs | 800 epochs | 1600 epochs |
|---|---|---|---|---|---|
| 8 | 1e-05 | **0.933 / 0.994** | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 8 | 0.0001 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 8 | 0.001 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 16 | 1e-05 | 0.911 / 0.992 | 0.911 / 0.992 | 0.933 / 0.994 | 0.933 / 0.994 |
| 16 | 0.0001 | 0.911 / 0.992 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 16 | 0.001 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 32 | 1e-05 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 32 | 0.0001 | 0.933 / 0.994 | 0.933 / 0.994 | _0.933 / 0.994_ | 0.933 / 0.994 |
| 32 | 0.001 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 64 | 1e-05 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 64 | 0.0001 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |
| 64 | 0.001 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 | 0.933 / 0.994 |

### Softmax regression on the validation layouts

| L2 | 300 epochs | 600 epochs | 1200 epochs |
|---|---|---|---|
| 0.0001 | **0.933 / 0.994** | 0.933 / 0.994 | 0.933 / 0.994 |
| 0.001 | 0.911 / 0.992 | _0.911 / 0.992_ | 0.911 / 0.992 |
| 0.01 | 0.911 / 0.992 | 0.911 / 0.992 | 0.911 / 0.992 |

### Once on the 15 test layouts

For each test layout: trained on everything else (the synthetic layouts and the other 29 challenge layouts), exactly
as `train.py` does.

| Model | Setting | Validation: mean per format | Validation: column accuracy | Test: mean per format | Test: column accuracy |
|---|---|---|---|---|---|
| Neural network | default: hidden 32, L2 0.0001, 800 epochs | 0.933 | 0.994 | 1.000 | 1.000 |
| Neural network | tuned: hidden 8, L2 1e-05, 200 epochs | 0.933 | 0.994 | 0.978 | 0.996 |
| Softmax regression | default: L2 0.001, 600 epochs | 0.911 | 0.992 | 0.978 | 0.998 |
| Softmax regression | tuned: L2 0.0001, 300 epochs | 0.933 | 0.994 | 0.978 | 0.998 |

![Validation score against hidden units](figures/tuning-hidden.png)

### Did tuning help?

No. The grid is almost flat: 45 of the 48 network settings score exactly 0.933 / 0.994 on validation, and the other
three only 0.911 / 0.992. Every layout has 3 sheets, so 0.933 means 3 of the 45 validation sheets are wrong — as many
as ch-4 has, the validation layout where the default network misreads the sum (section 2). With 15 layouts of 3 sheets, one sheet more or less moves the
mean per format by 0.022, so the validation set cannot tell these settings apart. The
choice of the network was therefore made by the tie rule, which took the smallest and shortest setting (8 hidden
units, 200 epochs). On the test layouts that setting missed one sheet (0.978) where the default got all 45 right
(1.000). For softmax regression the tuned setting looked better on validation (0.933 against 0.911), but on test both
score 0.978 / 0.998. In short: on this data the defaults of `train.py` were already as good as anything in the grid,
and the one real difference the test shows is against the setting tuning picked. A rule that keeps the default unless
validation is strictly better would have been the better rule here; I did not switch to it after seeing the test
score, because that would be choosing on the test set again.

### Training loss

`tuning.py` adds a loss record without editing `train.py`: `LoggedMLP` is a subclass of `T.MLP` whose `fit` is the
same loop with two lines added that write down, every epoch, the training loss (weighted cross-entropy + L2/2 · sum of
squared weights) and the cross-entropy on the 15 validation layouts. The script checks that it ends with the same
weights as `T.MLP`. Here the chosen network is trained on the synthetic layouts only, for 1600 epochs, to see past the
chosen 200:

| Epoch | Training loss | Validation cross-entropy |
|---|---|---|
| 1 | 3.1351 | 3.1256 |
| 200 | 0.0074 | 0.0818 |
| 400 | 0.0026 | 0.0692 |
| 800 | 0.0011 | 0.0649 |
| 1600 | 0.0007 | 0.0627 |

![Loss per epoch](figures/loss.png)

The training loss keeps falling (it reaches 0.0007), while the validation loss falls fast for the first 200 epochs and
only slowly after (0.0818 at epoch 200, 0.0627 at 1600, where it is lowest). The gap between the two curves is the part of the synthetic layouts the network has
learned that does not carry over to the harder challenge layouts. No overfitting shows in the sense of the validation
loss going back up, which fits the flat grid: more epochs neither help nor hurt much here.

## 2. Confusion matrix

`confusion.py` takes the default network (`T.MLP()`), holds out each of the 30 challenge layouts in turn (trained on
the synthetic layouts and the other 29), and records for every column of the held-out layout its true role, the role
the network gives it on its own (argmax of the 8 probabilities), and the role it ends with after `T.assign` gives each
role to at most one column. Rows of the matrices are the true role, columns the predicted role.

![Confusion matrices before and after assembly](figures/confusion.png)

| | Columns wrong | Column accuracy | Mistakes |
|---|---|---|---|
| Before assembly | 3 of 939 | 0.997 | true sum → predicted other: 3 |
| After assembly | 3 of 939 | 0.997 | true sum → predicted other: 3 |

The 0.997 before assembly is the same column accuracy `train.py` reports for its network, as it should be: it is the
same model measured the same way. Assembly changes nothing here, because it can only move a role between columns that
compete for it; when the network thinks a column is likelier `other` than `sum`, assembly leaves it `other`.

**Which roles get confused.** Only one confusion: the sum column read as `other`. All three mistakes are the same
column (7) in the three files of one layout, ch-4. Every other role is right in all 90 sheets.

**Why.** This is what the model sees of the first file (`python3 python/confusion.py` prints it):

```
         12345678901   ← column number (last digit)
      5  #&xxxx+xxx~
      6  00000000011
      7  ..^
      8  0xyub2d.bbx
      9  0xxu044baa
     10  0.xu16.bbb
     11  0.xub5hbaa
     12  0xxu135baax
   a × b = c (columns a, b, c, rows): [[5, 6, 7, 22], [5, 10, 1, 2], [5, 7, 6, 2], [2, 3, 6, 1], [2, 4, 8, 1], [2, 5, 10, 1]]
   true   1:no  2:code  3:name  4:unit  5:qty  6:price  7:sum  8:other  9:other  10:other  11:other
   before 1:no  2:code  3:name  4:unit  5:qty  6:price  7:other  8:other  9:other  10:other  11:other
```

Row 5 is the header (`#` №, `&` code, `+` a sum word, `x` words no rule knows, `~` note); the lines below hold whole
numbers (`0`–`9`, by digits), fractions (`a`–`j`) and units (`u`). Columns 8, 9 and 10 are extra columns with small
fractional numbers (norm or weight), and they stand to the right of the sum. The arithmetic does point at column 7:
5 × 6 = 7 holds on 22 lines. But the network still gives it P(sum) = 0.161 and P(other) = 0.838.

The script then lists the features in which this column is least like the sum columns the network was trained on:

| Feature | This column | Training sum columns (mean) | Training other columns (mean) |
|---|---|---|---|
| `num_index` (place among the numeric columns, 0 first … 1 last) | 0.500 | 0.928 | 0.301 |
| `pos` (place among all columns) | 0.600 | 0.923 | 0.568 |
| `r_num` (share of numbers in the column to the right) | 0.854 | 0.229 | 0.423 |
| `num_last` (the last numeric column) | 0.000 | 0.711 | 0.151 |
| `ncols` (columns in the sheet / 30) | 0.367 | 0.279 | 0.323 |

and tries giving the column the typical sum value of these features one at a time: setting only `num_index` to 0.928
already makes the answer `sum` (P(sum) = 0.977 in the first file, 0.874 in the second). So the network has learned that
the sum is the rightmost numeric column — true for most training layouts (`num_index` averages 0.928 over training sum
columns) — and it leans on that more than on the header word or on 5 × 6 = 7. Numeric extra columns after the sum break
that habit. `docs/method.md` (section 9) already notes the same weakness from the demo app; this matrix shows it is the
only kind of mistake the default network makes on the challenge layouts.

**Is it dangerous?** No: with no column for the sum, the layout lacks one of the four columns it needs (name, quantity,
price, sum — `propose` in `lib/layout-model.js` returns nothing), so the sheet is refused, not read wrong.

## 3. Limits

- 30 challenge layouts, all synthetic, and only one of them shows a mistake: the matrix has three off-diagonal cells,
  all from one layout, which is too little to say how often this happens on real files.
- With 15 validation layouts the grid cannot separate settings that differ by less than one sheet.
- Only the settings in the grid were tried; the learning rate and the network's depth were left as in `train.py`.
