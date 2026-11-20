# Method

## 1. The task

Input: one sheet of an estimate whose layout no rule knows. Output: for each column one of eight roles —
`no`, `code`, `name`, `unit`, `qty`, `price`, `sum`, `other` — with at most one column per role (except `other`).

## 2. The data: format samples

The model never sees the content of a cell, only its kind (`lib/sample.cjs`):

| Character | Meaning |
|---|---|
| `.` | empty |
| `0`…`9` | a whole number, by its number of digits − 1 (capped at 9) |
| `a`…`j` | a number with a fraction, by the digits of its whole part |
| `x` `y` | text with letters, short / long (over 24 characters) |
| `z` | text without letters that is not a number |
| `u` | a unit of measure |
| `#` `@` `%` `*` `$` `+` `&` `~` `:` `=` | header words: №, наименование, ед. изм., кол-во, цена, сумма, шифр, примечание, сум, итого |
| `^` | a section band |

A sheet is `{ cols, g, rel }`: `g` one string per row, `rel` the column triples (a, b, c, rows) where a × b = c
holds, the most frequent first. A labelled sheet also has `b[0].L`, the right column of each role — the label.

Here every sample is **synthetic** (`tools/synth.cjs`): each layout is drawn at random (which columns, in what order,
which header words, one or two header rows, sections, totals, extra columns, short or long names), each file gets
invented lines, and the label comes from the drawn layout. `--noise` adds what real files have: empty cells, sums
that are not quantity × price, a second base-price pair, unknown header words. `--challenge` draws from a harder,
different distribution and is used only for testing.

## 3. Features (60 per column, `lib/layout-columns.js`)

| Group | Names | What they say |
|---|---|---|
| Position | `pos first last ncols` | where the column stands |
| Body | `b_*` (17) | shares of kinds of cells in the lines of the estimate; mean and spread of number sizes |
| Header row | `h_*` (10) | which header word stands in the guessed header row (or the two under it) |
| Top of sheet | `t_*` (10) | which header word stands anywhere in the first 80 rows |
| Arithmetic | `rel_f rel_c top_f top_c f_small f_large` | is the column a factor or the product of a × b = c; of the two factors, which has the smaller numbers (usually the quantity) — told apart by their numbers, never by their order |
| Neighbours | `l_* r_*` (8) | what stands left and right |
| Ranks | `text_rank1 lvl_rank num_first num_last num_index` | the most texty column, the column with the biggest numbers, order among numeric columns |

## 4. Models (`python/train.py`)

- Baseline: header words only, no learning.
- Own softmax regression (numpy): cross-entropy, L2, gradient descent.
- Own neural network (numpy): 60 → 32 ReLU → 8 softmax, backpropagation, Adam, L2.
- scikit-learn: logistic regression, Gaussian naive Bayes, k-NN, decision tree, random forest, SVM.

Features are standardised (mean 0, sd 1). Every layout counts the same: a sheet weighs 1 / (sheets of its layout).

## 5. Evaluation

Leave one layout out: train on all other layouts, test on the held-out one, for every layout. In the default mode
(`--sources synthetic+challenge`) the training data is the synthetic set and the held-out layouts are the challenge
set. Metrics: column accuracy, macro-F1 over the eight roles, core columns right, sheet fully right (all six core
columns), and the headline *mean per format*.

## 6. From probabilities to a layout

`S.ml.columns.assign`: the most likely (column, role) pairs are taken first; each role goes to at most one column,
and never to a column where `other` is likelier. A layout needs at least name, quantity, price and sum.

## 7. Safety: the arithmetic gate and probes

A proposed layout is kept only when quantity × price = sum holds on at least 95 % of at least 3 lines. `tools/probe.cjs`
builds hard sheets by hand and calls each result **right**, **right*** (only № or code missed), **refused** (nothing
proposed or the gate failed — safe) or **WRONG** (the gate passed with a core column in the wrong place — the only
dangerous outcome).

## 8. The demo app (`app/`)

The page reads the workbook in the browser with SheetJS, turns each sheet into cells with a kind (numbers, also typed
as text; units; text above the first lines as header cells; one-cell rows as section bands), makes the format sample
with `lib/sample.cjs`, asks the saved model for probabilities and a layout, and applies the arithmetic gate. The row of
column numbers under a header (1, 2, 3 …) is not counted as a line.

## 9. Limits

Synthetic layouts are tidier than real files, so scores here are higher than on real data. One weakness found while
building the demo: the model trained only on synthetic layouts takes the rightmost numeric column for the sum, so an
extra column after the sum (e.g. «Вес, т») makes it refuse the sheet; the model trained on real layouts reads the same
sheet correctly. The model only says where
the columns are; it does not read the values.
