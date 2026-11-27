"""
Honest tuning of the two own models of python/train.py, and the training loss of the chosen network.

    [ML_KIT=<folder>] python3 python/tuning.py

The 30 challenge layouts are split once, with seed 7, into 15 validation and 15 test layouts. Each setting of the grid
is scored leave-one-layout-out on the validation layouts only: trained on the synthetic layouts and the other
validation layouts, never on a test layout. The best setting of each model is then scored once on the test layouts,
next to the default setting, the same way train.py scores every model.

Reads   data/columns.csv (tools/make-dataset.cjs)
Writes  data/tuning-tables.md           the tables that go into docs/tuning.md
        docs/figures/tuning-hidden.png  validation score against hidden units, one line per L2
        docs/figures/loss.png           loss per epoch of the chosen network
"""
import os
import sys
import time

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import train as T

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.environ.get('ML_KIT') or os.path.join(HERE, '..', 'data')
FIGURES = os.path.join(HERE, '..', 'docs', 'figures')
SPLIT_SEED = 7

MLP_GRID = [(h, l2, e) for h in (8, 16, 32, 64) for l2 in (1e-5, 1e-4, 1e-3) for e in (200, 400, 800, 1600)]
SOFTMAX_GRID = [(l2, e) for l2 in (1e-4, 1e-3, 1e-2) for e in (300, 600, 1200)]


def make_mlp(h, l2, e):
    return lambda: T.MLP(hidden=h, l2=l2, epochs=e)


def make_softmax(l2, e):
    return lambda: T.SoftmaxRegression(l2=l2, epochs=e)


# ----------------------------------------------------------------------------------------------- data
def load():
    path = os.path.join(KIT, 'columns.csv')
    if not os.path.exists(path):
        sys.exit(f'no {path} — run: node tools/synth.cjs; node tools/synth.cjs --challenge; node tools/make-dataset.cjs')
    df = pd.read_csv(path, dtype={'group': str, 'file': str})
    df = df[df.source.isin(['synthetic', 'challenge'])].reset_index(drop=True)
    names = [c for c in df.columns if c not in T.META]
    return df, names


def split(df):
    """15 validation and 15 test layouts, drawn once with a fixed seed."""
    layouts = sorted(df.loc[df.source == 'challenge', 'group'].unique())
    shuffled = [str(g) for g in np.random.default_rng(SPLIT_SEED).permutation(layouts)]
    half = len(shuffled) // 2
    return sorted(shuffled[:half]), sorted(shuffled[half:])


def weights(df):
    """As in train.py: a sheet weighs 1 / (sheets of its layout), so every layout counts the same."""
    sheet = df.group + '/' + df.file + '/' + df.sheet.astype(str)
    return (1.0 / df.group.map(sheet.groupby(df.group).nunique())).values


def fold_data(df, names, held_out, unused):
    """The data T.evaluate needs: it holds out each layout marked 'real' in turn and trains on all the others."""
    d = df[~df.group.isin(unused)].reset_index(drop=True)
    d['source'] = np.where(d.group.isin(held_out), 'real', 'synthetic')
    X = d[names].values.astype(float)
    y = d.label.map(T.ROLES.index).values
    return d, X, y, weights(d)


def score(data, make):
    d, X, y, w = data
    return T.evaluate(d, X, X, y, make, w, True)


def best(results):
    """The highest mean per format, then column accuracy; a tie goes to the first setting in the grid."""
    return max(results, key=lambda k: (results[k]['format_mean'], results[k]['acc']))


# ----------------------------------------------------------------------------------------------- the loss curve
def cross_entropy(P, y, w=None):
    """Mean of −log(probability given to the right role), weighted by w when given."""
    w = np.ones(len(y)) if w is None else w
    return float(-np.sum(w / w.sum() * np.log(P[np.arange(len(y)), y] + 1e-12)))


class LoggedMLP(T.MLP):
    """T.MLP that also writes down, every epoch, its training loss and the cross-entropy on held-out data.

    The loop is MLP.fit from train.py line for line; plot_loss checks that both end with the same weights."""

    def fit(self, X, y, w=None, X_val=None, y_val=None):
        rng = np.random.default_rng(T.SEED)
        n, d = X.shape
        k = len(T.ROLES)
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
        self.train_loss, self.val_loss = [], []
        for t in range(1, self.epochs + 1):
            H = np.maximum(0, X @ self.W1 + self.b1)
            Z = H @ self.W2 + self.b2
            Z -= Z.max(1, keepdims=True)
            P = np.exp(Z)
            P /= P.sum(1, keepdims=True)
            # the loss whose gradient the lines below compute: the + l2 · W in gW means a penalty of l2 / 2 · W²
            penalty = self.l2 / 2 * (np.sum(self.W1 ** 2) + np.sum(self.W2 ** 2))
            self.train_loss.append(cross_entropy(P, y, w) + penalty)
            if X_val is not None:
                self.val_loss.append(cross_entropy(self.proba(X_val), y_val))
            G2 = (P - Y) * w[:, None]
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


def plot_loss(df, names, val, setting, path):
    """Train the chosen network on the synthetic layouts; follow its loss there and on the validation layouts."""
    h, l2, e = setting
    epochs = max(e, MLP_GRID[-1][2])  # past the chosen number too, to see what more epochs would have done
    syn = (df.source == 'synthetic').values
    va = df.group.isin(val).values
    X = df[names].values.astype(float)
    y = df.label.map(T.ROLES.index).values
    mu, sd = X[syn].mean(0), X[syn].std(0) + 1e-6
    Xs, Xv = (X[syn] - mu) / sd, (X[va] - mu) / sd
    w = weights(df)[syn]
    logged = LoggedMLP(hidden=h, l2=l2, epochs=epochs).fit(Xs, y[syn], w, Xv, y[va])
    plain = T.MLP(hidden=h, l2=l2, epochs=epochs).fit(Xs, y[syn], w)
    if not (np.allclose(logged.W1, plain.W1) and np.allclose(logged.W2, plain.W2)):
        sys.exit('LoggedMLP no longer trains like T.MLP — compare its fit with train.py')

    fig, ax = plt.subplots(figsize=(7, 4.2))
    x = np.arange(1, epochs + 1)
    ax.plot(x, logged.train_loss, label='training loss (cross-entropy + L2), synthetic layouts')
    ax.plot(x, logged.val_loss, label='cross-entropy on the 15 validation layouts')
    if e < epochs:
        ax.axvline(e, color='grey', linestyle='--', linewidth=1)
        ax.text(e, ax.get_ylim()[1], f' chosen: {e} epochs', va='top', fontsize=8, color='grey')
    ax.set_yscale('log')
    ax.set_xlabel('epoch (one full pass over the training data)')
    ax.set_ylabel('loss')
    ax.set_title(f'Neural network, {h} hidden units, L2 = {l2:g}')
    ax.grid(alpha=0.3, which='both')
    ax.legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)

    print(f'\nloss of the chosen network trained on the synthetic layouts only (same weights as T.MLP: checked)')
    for t in sorted({1, 200, 400, 800, e, epochs}):
        print(f'   epoch {t:4d}   training loss {logged.train_loss[t - 1]:.4f}   '
              f'validation cross-entropy {logged.val_loss[t - 1]:.4f}')
    low = int(np.argmin(logged.val_loss)) + 1
    print(f'   lowest validation cross-entropy {logged.val_loss[low - 1]:.4f} at epoch {low}')


# ----------------------------------------------------------------------------------------------- output
def plot_hidden(mlp, epochs, chosen, path):
    hidden = sorted({h for h, _, _ in mlp})
    fig, axes = plt.subplots(1, 2, figsize=(10, 4))
    # fixed ranges: zoomed in, one sheet in 45 (0.022) would look like a cliff
    panels = (('format_mean', 'Mean per format', (0.80, 1.01)), ('acc', 'Column accuracy', (0.98, 1.001)))
    for ax, (key, title, ylim) in zip(axes, panels):
        # equal lines lie on top of each other, so each gets its own marker size to stay visible
        for (l2, marker, size) in zip(sorted({l2 for _, l2, _ in mlp}), ('o', 's', '^'), (11, 8, 5)):
            ax.plot(hidden, [mlp[h, l2, epochs][key] for h in hidden], marker=marker, markersize=size, label=f'L2 = {l2:g}')
        ax.plot(chosen[0], mlp[chosen][key], marker='*', markersize=16, color='black', linestyle='none', label='chosen')
        ax.set_xscale('log', base=2)
        ax.set_xticks(hidden, [str(h) for h in hidden])
        ax.set_ylim(*ylim)
        ax.set_xlabel('hidden units')
        ax.set_title(title)
        ax.grid(alpha=0.3)
    axes[0].legend(fontsize=8, loc='lower right')
    fig.suptitle(f'Neural network on the 15 validation layouts, {epochs} epochs')
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


def cell(r, chosen, default):
    s = f"{r['format_mean']:.3f} / {r['acc']:.3f}"
    return f'**{s}**' if chosen else f'_{s}_' if default else s


def tables(mlp, soft, best_mlp, best_soft, default_mlp, default_soft, final):
    out = ['### Neural network on the validation layouts', '',
           'Each cell: mean per format / column accuracy. **Bold**: chosen. _Italic_: the default of train.py.', '',
           '| Hidden | L2 | ' + ' | '.join(f'{e} epochs' for e in (200, 400, 800, 1600)) + ' |',
           '|---|---|---|---|---|---|']
    for h in (8, 16, 32, 64):
        for l2 in (1e-5, 1e-4, 1e-3):
            cells = [cell(mlp[h, l2, e], (h, l2, e) == best_mlp, (h, l2, e) == default_mlp) for e in (200, 400, 800, 1600)]
            out.append(f'| {h} | {l2:g} | ' + ' | '.join(cells) + ' |')
    out += ['', '### Softmax regression on the validation layouts', '',
            '| L2 | ' + ' | '.join(f'{e} epochs' for e in (300, 600, 1200)) + ' |', '|---|---|---|---|']
    for l2 in (1e-4, 1e-3, 1e-2):
        out.append(f'| {l2:g} | ' + ' | '.join(
            cell(soft[l2, e], (l2, e) == best_soft, (l2, e) == default_soft) for e in (300, 600, 1200)) + ' |')
    out += ['', '### Once on the 15 test layouts', '',
            '| Model | Setting | Validation: mean per format | Validation: column accuracy | '
            'Test: mean per format | Test: column accuracy |', '|---|---|---|---|---|---|']
    for model, which, setting, v, t in final:
        out.append(f"| {model} | {which}: {setting} | {v['format_mean']:.3f} | {v['acc']:.3f} | "
                   f"{t['format_mean']:.3f} | {t['acc']:.3f} |")
    return '\n'.join(out) + '\n'


def main():
    df, names = load()
    val, test = split(df)
    print('validation layouts:', ' '.join(val))
    print('test layouts:      ', ' '.join(test))

    tune = fold_data(df, names, held_out=val, unused=test)
    mlp, soft = {}, {}
    t0 = time.time()
    for h, l2, e in MLP_GRID:
        r = mlp[h, l2, e] = score(tune, make_mlp(h, l2, e))
        print(f"MLP      hidden {h:2d}  L2 {l2:<6g} epochs {e:4d}   per-format {r['format_mean']:.3f}  "
              f"col-acc {r['acc']:.3f}   ({time.time() - t0:.0f}s)", flush=True)
    for l2, e in SOFTMAX_GRID:
        r = soft[l2, e] = score(tune, make_softmax(l2, e))
        print(f"softmax             L2 {l2:<6g} epochs {e:4d}   per-format {r['format_mean']:.3f}  "
              f"col-acc {r['acc']:.3f}   ({time.time() - t0:.0f}s)", flush=True)

    d, s = T.MLP(), T.SoftmaxRegression()
    default_mlp, default_soft = (d.h, d.l2, d.epochs), (s.l2, s.epochs)
    best_mlp, best_soft = best(mlp), best(soft)

    # the test layouts, once: each held out in turn and trained on everything else, as train.py does
    final_data = fold_data(df, names, held_out=test, unused=[])
    final = []
    for which, (h, l2, e) in (('default', default_mlp), ('tuned', best_mlp)):
        final.append(('Neural network', which, f'hidden {h}, L2 {l2:g}, {e} epochs', mlp[h, l2, e],
                      score(final_data, make_mlp(h, l2, e))))
    for which, (l2, e) in (('default', default_soft), ('tuned', best_soft)):
        final.append(('Softmax regression', which, f'L2 {l2:g}, {e} epochs', soft[l2, e],
                      score(final_data, make_softmax(l2, e))))

    text = tables(mlp, soft, best_mlp, best_soft, default_mlp, default_soft, final)
    with open(os.path.join(KIT, 'tuning-tables.md'), 'w') as fh:
        fh.write(text)
    print('\n' + text)

    os.makedirs(FIGURES, exist_ok=True)
    plot_hidden(mlp, best_mlp[2], best_mlp, os.path.join(FIGURES, 'tuning-hidden.png'))
    plot_loss(df, names, val, best_mlp, os.path.join(FIGURES, 'loss.png'))
    print(f'\nwrote {os.path.join(KIT, "tuning-tables.md")}, docs/figures/tuning-hidden.png, docs/figures/loss.png '
          f'({time.time() - t0:.0f}s)')


if __name__ == '__main__':
    main()
