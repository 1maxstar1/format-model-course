"""
Which roles the default network mixes up, on the challenge layouts.

    [ML_KIT=<folder>] python3 python/confusion.py

Leave one challenge layout out, as train.py does: T.MLP() is trained on the synthetic layouts and the 29 other
challenge layouts, and every column of the held-out layout gets two answers — the role the network gives it on its
own (argmax), and the role it ends with after T.assign gives each role to at most one column of the sheet.
Draws both 8 × 8 matrices into docs/figures/confusion.png and prints every mistake, with the format sample of the
first two sheets that have one.

Reads   data/columns.csv, data/challenge.jsonl.gz
"""
import gzip
import json
import os
import sys

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import train as T

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.environ.get('ML_KIT') or os.path.join(HERE, '..', 'data')
FIGURES = os.path.join(HERE, '..', 'docs', 'figures')
SHOW = 2
ROWS_SHOWN = 16


def load():
    path = os.path.join(KIT, 'columns.csv')
    if not os.path.exists(path):
        sys.exit(f'no {path} — run: node tools/synth.cjs; node tools/synth.cjs --challenge; node tools/make-dataset.cjs')
    df = pd.read_csv(path, dtype={'group': str, 'file': str})
    df = df[df.source.isin(['synthetic', 'challenge'])].reset_index(drop=True)
    return df, [c for c in df.columns if c not in T.META]


def predict(df, X, y):
    """One row per challenge column: its layout, file, sheet, column number, true role, role before and after assign.
    Also returns each fold's model and standardisation, for why()."""
    sheet = df.group + '/' + df.file + '/' + df.sheet.astype(str)
    w = (1.0 / df.group.map(sheet.groupby(df.group).nunique())).values
    other = T.ROLES.index('other')
    out, folds = [], {}
    for g in sorted(df.loc[df.source == 'challenge', 'group'].unique()):
        test = (df.group == g).values
        train = ~test
        mu, sd = X[train].mean(0), X[train].std(0) + 1e-6
        model = T.MLP().fit((X[train] - mu) / sd, y[train], w[train])
        folds[g] = (model, mu, sd, train)
        P = model.proba((X[test] - mu) / sd)
        sub = df[test]
        for (f, s), idx in sub.groupby(['file', 'sheet']).indices.items():
            after = np.full(len(idx), other)
            for role, c in T.assign(P[idx]).items():
                after[c] = T.ROLES.index(role)
            for c, i in enumerate(idx):
                out.append((g, f, s, sub.col.values[i], y[test][i], P[i].argmax(), after[c]))
    return pd.DataFrame(out, columns=['group', 'file', 'sheet', 'col', 'true', 'before', 'after']), folds


def why(df, names, X, y, folds, g, f, s, col, top=5):
    """For one wrong column: the features least like a training column of its true role, and whether giving the column
    the typical value of those features would change the answer."""
    model, mu, sd, train = folds[g]
    row = ((df.group == g) & (df.file == f) & (df.sheet == s) & (df.col == col)).values
    x, t = X[row][0], y[row][0]
    p = model.proba(((x - mu) / sd)[None])[0]
    like = X[train][y[train] == t]
    pred = X[train][y[train] == p.argmax()]
    z = np.abs(x - like.mean(0)) / (like.std(0) + 1e-6)
    order = np.argsort(-z)[:top]
    print(f'   column {col}: P({T.ROLES[t]}) = {p[t]:.3f}, P({T.ROLES[p.argmax()]}) = {p.max():.3f}')
    heads = ('mean, training ' + T.ROLES[t], 'mean, training ' + T.ROLES[p.argmax()])
    print(f'   {"feature":12s} {"this column":>12s} {heads[0]:>22s} {heads[1]:>22s}')
    for j in order:
        print(f'   {names[j]:12s} {x[j]:12.3f} {like[:, j].mean():22.3f} {pred[:, j].mean():22.3f}')
    x2 = x.copy()
    for k, j in enumerate(order, 1):
        x2[j] = like[:, j].mean()
        q = model.proba(((x2 - mu) / sd)[None])[0]
        print(f'   with the first {k} set to the training {T.ROLES[t]} mean: P({T.ROLES[t]}) = {q[t]:.3f}, '
              f'answer {T.ROLES[q.argmax()]}')


def matrix(res, which):
    M = np.zeros((len(T.ROLES), len(T.ROLES)), int)
    np.add.at(M, (res.true.values, res[which].values), 1)
    return M


def draw(res, path):
    fig, axes = plt.subplots(1, 2, figsize=(12, 5.6))
    titles = {'before': 'Before assembly: each column alone (argmax)',
              'after': 'After assembly: each role to one column (T.assign)'}
    n = len(T.ROLES)
    for ax, which in zip(axes, ('before', 'after')):
        M = matrix(res, which)
        share = M / np.maximum(1, M.sum(1, keepdims=True))
        ax.imshow(share, cmap='Blues', vmin=0, vmax=1)
        for i in range(n):
            for j in range(n):
                if M[i, j]:
                    mistake = i != j
                    ax.text(j, i, M[i, j], ha='center', va='center', fontsize=10 if mistake else 9,
                            fontweight='bold' if mistake else 'normal',
                            color='crimson' if mistake else 'white' if share[i, j] > 0.5 else 'black')
        ax.set_xticks(range(n), T.ROLES, rotation=45)
        ax.set_yticks(range(n), T.ROLES)
        ax.set_xlabel('predicted role')
        ax.set_ylabel('true role')
        acc = np.trace(M) / M.sum()
        ax.set_title(f'{titles[which]}\ncolumn accuracy {acc:.3f} ({M.sum() - np.trace(M)} of {M.sum()} wrong)', fontsize=10)
    fig.suptitle('Default neural network, 30 challenge layouts, each held out in turn')
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


def samples():
    """(layout, file) → the sheets of that workbook's format sample, as tools/synth.cjs wrote them."""
    out = {}
    with gzip.open(os.path.join(KIT, 'challenge.jsonl.gz'), 'rt', encoding='utf8') as fh:
        for line in fh:
            d = json.loads(line)
            out[d['signature'], d['hash'][:8]] = {sh['i']: sh for sh in d['sample']['sheets']}
    return out


def show(sh, cols):
    """Print the format sample rows of one sheet, a ruler of column numbers, and the three answers per column."""
    print('         ' + ''.join(str(c % 10) for c in range(1, sh['cols'] + 1)) + '   ← column number (last digit)')
    for r, line in enumerate(sh['g'][:ROWS_SHOWN]):
        print(f'   {r + 1:4d}  {line}')
    if len(sh['g']) > ROWS_SHOWN:
        print(f'    …    ({len(sh["g"])} rows in all)')
    print('   a × b = c (columns a, b, c, rows):', sh['rel'])
    for which in ('true', 'before', 'after'):
        print(f'   {which:6s} ' + '  '.join(f'{c}:{T.ROLES[v]}' for c, v in zip(cols.col, cols[which])))


def main():
    df, names = load()
    X = df[names].values.astype(float)
    y = df.label.map(T.ROLES.index).values
    res, folds = predict(df, X, y)
    for which in ('before', 'after'):
        wrong = res[res.true != res[which]]
        print(f'{which} assembly: column accuracy {1 - len(wrong) / len(res):.3f} '
              f'({len(wrong)} of {len(res)} columns wrong)')
        for (t, p), n in wrong.groupby(['true', which]).size().items():
            print(f'   true {T.ROLES[t]:6s} → predicted {T.ROLES[p]:6s} {n}')

    bad = res[(res.true != res.before) | (res.true != res.after)]
    keys = list(dict.fromkeys(zip(bad.group, bad.file, bad.sheet)))
    sheets = res.groupby(['group', 'file', 'sheet']).ngroups
    print(f'\nsheets with a mistake before or after assembly: {len(keys)} of {sheets}')
    for g, f, s in keys:
        cols = bad[(bad.group == g) & (bad.file == f) & (bad.sheet == s)]
        print(f'   {g} file {f}: ' + ', '.join(f'col {c} true {T.ROLES[t]}, before {T.ROLES[b]}, after {T.ROLES[a]}'
                                              for c, t, b, a in zip(cols.col, cols.true, cols.before, cols.after)))

    by_file = samples()
    for g, f, s in keys[:SHOW]:
        print(f'\n--- {g}, file {f}: the format sample (what the model sees)')
        show(by_file[g, f][s], res[(res.group == g) & (res.file == f) & (res.sheet == s)])
        for col in bad[(bad.group == g) & (bad.file == f) & (bad.sheet == s)].col:
            why(df, names, X, y, folds, g, f, s, col)

    os.makedirs(FIGURES, exist_ok=True)
    draw(res, os.path.join(FIGURES, 'confusion.png'))
    print('\nwrote docs/figures/confusion.png')


if __name__ == '__main__':
    main()
