"""
Which column is which: models compared on format samples (README.md, docs/method.md).

    [ML_KIT=<folder>] python3 python/train.py [--sources synthetic+challenge|synthetic|real|real+synthetic]
                                                       [--no-weights] [--only <name part>]

Data folder: data/ in the repo (never committed), or $ML_KIT.
Reads $ML_KIT/columns.csv (tools/make-dataset.cjs). Every model is measured the same way: leave one FORMAT out
(a format = a group of sheets laid out alike). A model is trained on the other formats and tested on the one it has
never seen, since an unread file is a layout nobody wrote a rule for.

  synthetic+challenge (default)  train on the synthetic layouts, test on the harder challenge layouts one by one
  synthetic                      the synthetic layouts are both trained on and held out one by one (easy: ~1.0)
  real, real+synthetic           only on the team lead's computer, where the real samples are

Writes $ML_KIT/results-<sources>.md (the comparison table) and the selected own model (trained on everything) as
$ML_KIT/layout-model.synthetic.json, or layout-model.json for the real modes, in the form lib/layout-model.js reads.
"""
import argparse
import json
import os
import sys
import time

import warnings

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

ROLES = ['no', 'code', 'name', 'unit', 'qty', 'price', 'sum', 'other']
CORE = ['no', 'name', 'unit', 'qty', 'price', 'sum']
META = ['group', 'source', 'file', 'sheet', 'col', 'header', 'label']
SEED = 7
# numpy 2.0 with Apple's Accelerate reports «divide by zero / overflow encountered in matmul» for ordinary
# finite matrices (a known false alarm); the saved weights are checked to be finite by tools/probe.cjs loading them
warnings.filterwarnings('ignore', message='.*encountered in matmul', category=RuntimeWarning)


# ----------------------------------------------------------------------------------------------- own models
class SoftmaxRegression:
    """Multinomial logistic regression, written from scratch: softmax, cross-entropy, L2, full-batch Adam."""

    def __init__(self, l2=1e-3, lr=0.05, epochs=600):
        self.l2, self.lr, self.epochs = l2, lr, epochs

    def fit(self, X, y, w=None):
        n, d = X.shape
        k = len(ROLES)
        w = np.ones(n) if w is None else w
        w = w / w.sum()
        Y = np.eye(k)[y]
        self.W = np.zeros((d, k))
        self.b = np.zeros(k)
        m = [np.zeros_like(self.W), np.zeros_like(self.b)]
        v = [np.zeros_like(self.W), np.zeros_like(self.b)]
        for t in range(1, self.epochs + 1):
            P = self.proba(X)
            G = (P - Y) * w[:, None]                     # d loss / d logits, weighted mean
            gW = X.T @ G + self.l2 * self.W
            gb = G.sum(0)
            for i, (p, g) in enumerate(((self.W, gW), (self.b, gb))):
                m[i] = 0.9 * m[i] + 0.1 * g
                v[i] = 0.999 * v[i] + 0.001 * g * g
                p -= self.lr * (m[i] / (1 - 0.9 ** t)) / (np.sqrt(v[i] / (1 - 0.999 ** t)) + 1e-8)
        return self

    def proba(self, X):
        Z = X @ self.W + self.b
        Z -= Z.max(1, keepdims=True)
        E = np.exp(Z)
        return E / E.sum(1, keepdims=True)

    def export(self):
        return {'kind': 'softmax', 'W': self.W.round(6).tolist(), 'b': self.b.round(6).tolist()}


class MLP:
    """A small neural network from scratch: one hidden ReLU layer, softmax output, Adam, L2, early epochs fixed."""

    def __init__(self, hidden=32, l2=1e-4, lr=0.01, epochs=800):
        self.h, self.l2, self.lr, self.epochs = hidden, l2, lr, epochs

    def fit(self, X, y, w=None):
        rng = np.random.default_rng(SEED)
        n, d = X.shape
        k = len(ROLES)
        w = np.ones(n) if w is None else w
        w = w / w.sum()
        Y = np.eye(k)[y]
        self.W1 = rng.normal(0, np.sqrt(2 / d), (d, self.h))
        self.b1 = np.zeros(self.h)
        self.W2 = rng.normal(0, np.sqrt(2 / self.h), (self.h, k))
        self.b2 = np.zeros(k)
        params = [self.W1, self.b1, self.W2, self.b2]
        m = [np.zeros_like(p) for p in params]
        v = [np.zeros_like(p) for p in params]
        for t in range(1, self.epochs + 1):
            H = np.maximum(0, X @ self.W1 + self.b1)          # forward
            Z = H @ self.W2 + self.b2
            Z -= Z.max(1, keepdims=True)
            P = np.exp(Z)
            P /= P.sum(1, keepdims=True)
            G2 = (P - Y) * w[:, None]                          # backward
            gW2 = H.T @ G2 + self.l2 * self.W2
            gb2 = G2.sum(0)
            GH = (G2 @ self.W2.T) * (H > 0)
            gW1 = X.T @ GH + self.l2 * self.W1
            gb1 = GH.sum(0)
            for i, (p, g) in enumerate(zip(params, (gW1, gb1, gW2, gb2))):
                m[i] = 0.9 * m[i] + 0.1 * g
                v[i] = 0.999 * v[i] + 0.001 * g * g
                p -= self.lr * (m[i] / (1 - 0.9 ** t)) / (np.sqrt(v[i] / (1 - 0.999 ** t)) + 1e-8)
        return self

    def proba(self, X):
        H = np.maximum(0, X @ self.W1 + self.b1)
        Z = H @ self.W2 + self.b2
        Z -= Z.max(1, keepdims=True)
        P = np.exp(Z)
        return P / P.sum(1, keepdims=True)

    def export(self):
        return {'kind': 'mlp', 'W1': self.W1.round(6).tolist(), 'b1': self.b1.round(6).tolist(),
                'W2': self.W2.round(6).tolist(), 'b2': self.b2.round(6).tolist()}


class HeaderWords:
    """Baseline with no learning: a column is what its header word says (№ → no, наименование → name, …)."""
    MAP = [('h_no', 'no'), ('h_code', 'code'), ('h_name', 'name'), ('h_unit', 'unit'), ('h_qty', 'qty'),
           ('h_price', 'price'), ('h_sum', 'sum')]

    def __init__(self, names):
        self.idx = [(names.index(f), ROLES.index(r)) for f, r in self.MAP]

    def fit(self, X, y, w=None):
        return self

    def proba(self, Xraw):
        P = np.full((len(Xraw), len(ROLES)), 0.0)
        P[:, ROLES.index('other')] = 0.5
        for i, x in enumerate(Xraw):
            for f, r in self.idx:
                if x[f] > 0:
                    P[i, r] = 1.0
        return P


class Sk:
    """A scikit-learn classifier behind the same face (library models, used as stated)."""

    def __init__(self, make, weights=True):
        self.make, self.weights = make, weights

    def fit(self, X, y, w=None):
        self.m = self.make()
        if self.weights and w is not None:
            try:
                self.m.fit(X, y, sample_weight=w)
                return self
            except TypeError:
                pass
        self.m.fit(X, y)
        return self

    def proba(self, X):
        P = np.zeros((len(X), len(ROLES)))
        P[:, self.m.classes_] = self.m.predict_proba(X)
        return P


# ----------------------------------------------------------------------------------------------- measuring
def assign(P):
    """The same greedy assignment as S.ml.columns.assign: each role to at most one column, likeliest first."""
    other = ROLES.index('other')
    pairs = sorted(((P[c, k], c, k) for c in range(len(P)) for k in range(len(ROLES) - 1)), reverse=True)
    out, used = {}, set()
    for p, c, k in pairs:
        if ROLES[k] in out or c in used or p < P[c, other]:
            continue
        out[ROLES[k]] = c
        used.add(c)
    return out


def macro_f1(y, p):
    f = []
    for k in range(len(ROLES)):
        tp = np.sum((p == k) & (y == k))
        fp = np.sum((p == k) & (y != k))
        fn = np.sum((p != k) & (y == k))
        if tp + fp + fn:
            f.append(2 * tp / (2 * tp + fp + fn))
    return float(np.mean(f))


def evaluate(df, X, Xraw, y, make, weights, use_synth):
    """Leave one real format out. Returns per-column and per-sheet scores over every held-out format."""
    real_groups = sorted(df.loc[df.source == 'real', 'group'].unique())
    col_true, col_pred = [], []
    sheets = exact = core_cols = core_ok = 0
    per_group = []
    for g in real_groups:
        test = (df.group == g).values & (df.source == 'real').values
        train = ~(df.group == g).values
        if not use_synth:
            train &= (df.source == 'real').values
        mu = X[train].mean(0)
        sd = X[train].std(0) + 1e-6
        model = make()
        w = weights[train] if weights is not None else None
        if isinstance(model, HeaderWords):
            P = model.proba(Xraw[test])
        else:
            model.fit((X[train] - mu) / sd, y[train], w)
            P = model.proba((X[test] - mu) / sd)
        col_true.append(y[test])
        col_pred.append(P.argmax(1))
        g_ok = g_n = 0
        sub = df[test]
        for (f, s), idx in sub.groupby(['file', 'sheet']).indices.items():
            Ps = P[idx]
            truth = {ROLES[y[test][i]]: n for n, i in enumerate(idx)}
            got = assign(Ps)
            ok = all(got.get(r) == truth.get(r) for r in CORE)
            sheets += 1
            exact += ok
            g_n += 1
            g_ok += ok
            for r in CORE:
                core_cols += 1
                core_ok += got.get(r) == truth.get(r)
        per_group.append(g_ok / g_n)
    yt = np.concatenate(col_true)
    yp = np.concatenate(col_pred)
    return {
        'acc': float(np.mean(yt == yp)),
        'f1': macro_f1(yt, yp),
        'sheet': exact / sheets,
        'format_mean': float(np.mean(per_group)),
        'formats_perfect': int(sum(1 for x in per_group if x == 1.0)),
        'formats': len(per_group),
        'core': core_ok / core_cols,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sources', default='synthetic+challenge', choices=['real', 'real+synthetic', 'synthetic', 'synthetic+challenge'])
    ap.add_argument('--no-weights', action='store_true')
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    kit = os.environ.get('ML_KIT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
    if not os.path.exists(os.path.join(kit, 'columns.csv')):
        sys.exit(f'no {os.path.join(kit, "columns.csv")} — run: node tools/synth.cjs; node tools/synth.cjs --challenge; node tools/make-dataset.cjs')
    df = pd.read_csv(os.path.join(kit, 'columns.csv'), dtype={'group': str, 'file': str})
    use_synth = a.sources == 'real+synthetic'
    if a.sources == 'synthetic+challenge':
        # trained on the synthetic layouts, tested on the harder challenge layouts, one held out at a time
        df = df[df.source.isin(['synthetic', 'challenge'])].reset_index(drop=True)
        df['source'] = df.source.map({'challenge': 'real', 'synthetic': 'synthetic'})
        use_synth = True
        if not (df.source == 'real').any():
            sys.exit('no challenge data — run: node tools/synth.cjs --challenge, then node tools/make-dataset.cjs')
    elif a.sources == 'synthetic':
        # the invented layouts play the part of the real ones, each held out in turn
        df = df[df.source == 'synthetic'].reset_index(drop=True)
        df['source'] = 'real'
        if df.empty:
            sys.exit('no synthetic data — run: node tools/synth.cjs, then node tools/make-dataset.cjs')
    elif not use_synth:
        df = df[df.source == 'real'].reset_index(drop=True)
    names = [c for c in df.columns if c not in META]
    X = df[names].values.astype(float)
    y = df.label.map(ROLES.index).values
    # every format counts the same, however many sheets of it there are: a sheet weighs 1 / sheets of its format
    sheet_key = df.group + '/' + df.file + '/' + df.sheet.astype(str)
    per_format = sheet_key.groupby(df.group).nunique()
    weights = None if a.no_weights else (1.0 / df.group.map(per_format)).values

    models = [
        ('Baseline: header words only (no learning)', lambda: HeaderWords(names), 'rule'),
        ('Logistic regression (own, numpy)', lambda: SoftmaxRegression(), 'own'),
        ('Logistic regression (scikit-learn)', lambda: Sk(lambda: LogisticRegression(C=10, max_iter=3000)), 'library'),
        ('Naive Bayes (Gaussian)', lambda: Sk(lambda: GaussianNB()), 'library'),
        ('k-NN (k=5)', lambda: Sk(lambda: KNeighborsClassifier(5), weights=False), 'library'),
        ('Decision tree (depth 8)', lambda: Sk(lambda: DecisionTreeClassifier(max_depth=8, random_state=SEED)), 'library'),
        ('Random forest (300 trees)', lambda: Sk(lambda: RandomForestClassifier(300, min_samples_leaf=2, random_state=SEED, n_jobs=-1)), 'library'),
        ('SVM (RBF kernel)', lambda: Sk(lambda: SVC(C=10, probability=True, random_state=SEED)), 'library'),
        ('Neural network, 1 hidden layer (own, numpy)', lambda: MLP(), 'own'),
    ]
    if a.only:
        models = [m for m in models if a.only.lower() in m[0].lower()]
    rows = []
    for name, make, built in models:
        t0 = time.time()
        r = evaluate(df, X, X, y, make, weights, use_synth)
        r.update(name=name, built=built, secs=time.time() - t0)
        rows.append(r)
        print(f"{name:48s} col-acc {r['acc']:.3f}  macro-F1 {r['f1']:.3f}  core cols {r['core']:.3f}  "
              f"sheet exact {r['sheet']:.3f}  per-format {r['format_mean']:.3f}  ({r['secs']:.0f}s)", flush=True)

    sheets = sheet_key[df.source == 'real'].nunique()
    formats = df.loc[df.source == 'real', 'group'].nunique()
    kind = {'synthetic': 'synthetic', 'synthetic+challenge': 'challenge'}.get(a.sources, 'real')
    head = (f"Data: {sheets} {kind} sheets, {formats} formats, {int((df.source == 'real').sum())} columns"
            + (f", plus {int((df.source == 'synthetic').sum())} synthetic columns in training" if use_synth else '')
            + f"; weights per format: {'off' if a.no_weights else 'on'}.\n"
            f"Test: leave one {kind} format out (the model has never seen the format it is tested on).\n\n")
    table = ['| # | Approach | Built | Column accuracy | Macro-F1 | Core columns right | Sheet fully right | Mean per format |',
             '|---|---|---|---|---|---|---|---|']
    for i, r in enumerate(rows, 1):
        table.append(f"| {i} | {r['name']} | {r['built']} | {r['acc']:.3f} | {r['f1']:.3f} | {r['core']:.3f} | "
                     f"{r['sheet']:.3f} | {r['format_mean']:.3f} |")
    tag = a.sources + ('' if not a.no_weights else '-noweights')
    with open(os.path.join(kit, f'results-{tag}.md'), 'w') as fh:
        fh.write(head + '\n'.join(table) + '\n')
    print('\n' + head + '\n'.join(table))

    # the selected model: the best by «mean per format» among the ones the app can run (own models), trained on all
    own = [r for r in rows if r['built'] == 'own']
    if own:
        best = max(own, key=lambda r: (r['format_mean'], r['core']))
        make = dict((n, m) for n, m, _ in models)[best['name']]
        mu = X.mean(0)
        sd = X.std(0) + 1e-6
        model = make().fit((X - mu) / sd, y, weights)
        out = {'v': 1, 'roles': ROLES, 'features': names, 'mu': mu.round(6).tolist(), 'sd': sd.round(6).tolist(),
               'trained_on': {'sheets': int(sheet_key.nunique()), 'formats': int(df.group.nunique()), 'sources': a.sources},
               'selected': best['name'], 'model': model.export()}
        name = {'synthetic': 'layout-model.synthetic.json', 'synthetic+challenge': 'layout-model.synthetic.json'}.get(a.sources, 'layout-model.json')
        with open(os.path.join(kit, name), 'w') as fh:
            json.dump(out, fh)
        print(f"\nselected for the app: {best['name']} -> {os.path.join(kit, name)}")


if __name__ == '__main__':
    main()
