# Format model — which column is which

SOC4040 team project, Inha University in Tashkent, fall 2026.

Construction estimates arrive as Excel files laid out in many different ways: the quantity may stand before or after
the price, the header may say «Кол-во», «Объём» or «Расход», there may be notes, norms, weights or a second price pair.
A program that reads them needs a rule for every layout, and a file in a new layout reads as nothing.

This project trains a model that looks at a sheet it has never seen and says which column is the **№**, the **code**,
the **name**, the **unit**, the **quantity**, the **price**, the **sum** — or **other**. It never sees a name or a
price: a sheet is turned into a *format sample* first, one character per cell saying what kind of thing stands there
(a whole number with 4 digits, a short text, a unit, the header word «цена» …), plus the column triples where
a × b = c holds. The model's answer is only used when quantity × price = sum holds on at least 95 % of the lines.

## Team

| Member | Part |
|---|---|
| Anvarov Ayubkhon (team lead) | Project idea and all data collection; features, models, evaluation, integration into the estimate program |
| Abdurayimov Javokhir | Data audit and the sample checker |
| Erkinjonov Shohruhjon | Synthetic data: new layouts and the data-size experiment |
| Iloldinov Jamoliddin | Model study: hyperparameters and the confusion matrix |
| Shoxruxbek Soliyev | Robustness: more probes and failure analysis |
| Vokhidjonov Asadbek | Explanation view and demo |

Each member's work is in their own commits and pull requests.

## Run it

Needs Node.js 18+ and Python 3.10+.

```bash
pip install -r python/requirements.txt
node test/model.test.cjs                         # the model code, on hand-made sheets
node tools/synth.cjs                             # 120 synthetic layouts × 3 files  → data/synthetic.jsonl.gz
node tools/synth.cjs --challenge                 # 30 harder, different layouts      → data/challenge.jsonl.gz
node tools/make-dataset.cjs                      # one row per column, 60 features  → data/columns.csv
python3 python/train.py                          # 9 approaches compared            → data/results-*.md, model
node tools/probe.cjs data/layout-model.synthetic.json   # 6 hand-built hard sheets through the model and the gate
```

Everything goes to `data/` (never committed; delete it any time). The notebook `python/format-model.ipynb` runs the
same steps one by one. `ML_KIT=<folder>` puts the data somewhere else.

## What is where

| Path | What it does |
|---|---|
| `lib/sample.cjs` | Turns rows of cells into a format sample (the coding table is at the top of the file) |
| `lib/layout-columns.js` | 60 features per column, the label of a sheet, and the one-role-per-column assembly |
| `lib/layout-model.js` | The trained model at run time: probabilities per column and the proposed layout |
| `lib/load.cjs` | Loads the two browser modules in Node |
| `tools/synth.cjs` | The synthetic layout generator (`--noise`, `--challenge`, `--seed`, `--formats`, `--files`) |
| `tools/make-dataset.cjs` | Samples → `columns.csv` |
| `tools/probe.cjs` | Targeted probes: right / right* / refused / WRONG |
| `python/train.py` | Own softmax regression and own neural network (numpy), scikit-learn baselines, leave-one-format-out |
| `docs/method.md` | The method in more detail |

## Results (synthetic training, challenge test)

Trained on 360 synthetic workbooks, tested on 30 challenge layouts, each held out in turn. *Mean per format* is the
share of sheets whose six core columns are all right, averaged over layouts.

| Approach | Built | Column accuracy | Macro-F1 | Mean per format |
|---|---|---|---|---|
| Header words only (no learning) | rule | 0.466 | 0.436 | 0.000 |
| Logistic regression | own (numpy) | 0.995 | 0.996 | 0.944 |
| Logistic regression | scikit-learn | 0.997 | 0.997 | 0.967 |
| Naive Bayes (Gaussian) | scikit-learn | 0.930 | 0.954 | 1.000 |
| k-NN (k = 5) | scikit-learn | 0.993 | 0.994 | 0.944 |
| Decision tree (depth 8) | scikit-learn | 0.991 | 0.993 | 0.944 |
| Random forest (300 trees) | scikit-learn | 0.998 | 0.998 | 1.000 |
| SVM (RBF) | scikit-learn | 0.997 | 0.997 | 0.967 |
| Neural network, 1 hidden layer | own (numpy) | 0.997 | 0.997 | 0.967 |

Probes with the synthetic model: 2 right, 4 refused, 0 wrong. Synthetic and challenge layouts are easier than real
files; the measurement on real layouts and the live demo in the estimate program are run by the team lead, whose real
files and program are not part of this repository.

## Rules for working here

- Work in your own branch (`git checkout -b <your-name>/<task>`), commit your own work, open a pull request.
- Only synthetic data. No real estimate, price or document name ever goes into this repository.
- Do not change another member's files without asking them.
- `node test/model.test.cjs` must still pass before a pull request.

## Reuse

The own models (softmax regression, neural network with backpropagation and Adam) are written from scratch in numpy.
The baselines use scikit-learn.

See `LICENSE`: shared with the team and the course staff only.
