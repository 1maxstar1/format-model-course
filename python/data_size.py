"""
Data-size experiment: does more synthetic training data give better results on the challenge set?

    python3 python/data_size.py                 # run everything that is missing, then draw the figure
    python3 python/data_size.py --layouts v1    # only the v1 runs (v2 likewise); handy to run the two side by side
    python3 python/data_size.py --plot-only     # only redraw from data/data-size.csv

For every N (layouts) in 15, 30, 60, 120, 240 (each × 3 files), every seed in 1, 2, 3 and both generator versions
(v1 = default, v2 = --layouts v2) it makes its own folder under data/, e.g. data/size-60-s2/ or data/size-60-s2-v2/:

    ML_KIT=<folder> node tools/synth.cjs --formats N --seed S [--layouts v2]
    ML_KIT=<folder> node tools/synth.cjs --challenge                  # the same challenge set every time (seed 99)
    ML_KIT=<folder> node tools/make-dataset.cjs
    ML_KIT=<folder> python3 python/train.py --only own                # the two own models

and reads «Mean per format» from <folder>/results-synthetic+challenge.md. A folder that already has a results file
is not run again. Writes data/data-size.csv (all runs), data/data-size.md (the table) and docs/figures/data-size.png.
"""
import argparse
import os
import subprocess

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import pandas as pd

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DATA = os.path.join(ROOT, 'data')
SIZES = [15, 30, 60, 120, 240]
SEEDS = [1, 2, 3]
MODELS = {'Logistic regression (own, numpy)': 'Logistic regression (own)',
          'Neural network, 1 hidden layer (own, numpy)': 'Neural network (own)'}


def run(cmd, kit):
    print('  $', ' '.join(cmd), flush=True)
    subprocess.run(cmd, cwd=ROOT, env=dict(os.environ, ML_KIT=kit), check=True, stdout=subprocess.DEVNULL)


def read_results(path):
    """The rows of the results table: model name → (column accuracy, mean per format)."""
    out = {}
    for line in open(path, encoding='utf-8'):
        cells = [c.strip() for c in line.strip().strip('|').split('|')]
        if len(cells) == 8 and cells[1] in MODELS:
            out[MODELS[cells[1]]] = (float(cells[3]), float(cells[7]))
    return out


def one_run(n, seed, layouts):
    kit = os.path.join(DATA, f'size-{n}-s{seed}' + ('-v2' if layouts == 'v2' else ''))
    results = os.path.join(kit, 'results-synthetic+challenge.md')
    if not os.path.exists(results):
        print(f'N={n} seed={seed} layouts={layouts} → {kit}', flush=True)
        synth = ['node', 'tools/synth.cjs', '--formats', str(n), '--seed', str(seed)]
        run(synth + (['--layouts', 'v2'] if layouts == 'v2' else []), kit)
        run(['node', 'tools/synth.cjs', '--challenge'], kit)
        run(['node', 'tools/make-dataset.cjs'], kit)
        run(['python3', 'python/train.py', '--only', 'own'], kit)
    return [dict(n=n, seed=seed, layouts=layouts, model=m, col_acc=a, mean_per_format=f)
            for m, (a, f) in read_results(results).items()]


def table(df):
    g = df.groupby(['layouts', 'model', 'n']).mean_per_format.agg(['mean', 'min', 'max']).reset_index()
    lines = ['| Training data | Model | N layouts | Workbooks | Mean per format (mean of 3 seeds) | Min | Max |',
             '|---|---|---|---|---|---|---|']
    for _, r in g.iterrows():
        lines.append(f"| {r.layouts} | {r.model} | {r.n} | {3 * r.n} | {r['mean']:.3f} | {r['min']:.3f} | {r['max']:.3f} |")
    return g, '\n'.join(lines) + '\n'


def plot(g, path):
    """Two panels (v1 and v2 training data), one line per model: mean of the seeds, min–max band."""
    fig, axes = plt.subplots(1, 2, figsize=(9, 4), sharey=True)
    colors = {'Logistic regression (own)': '#257de0', 'Neural network (own)': '#f47230'}
    for ax, layouts in zip(axes, ['v1', 'v2']):
        for model, d in g[g.layouts == layouts].groupby('model'):
            d = d.sort_values('n')
            ax.plot(d.n, d['mean'], marker='o', ms=5, lw=2, color=colors[model], label=model)
            ax.fill_between(d.n, d['min'], d['max'], color=colors[model], alpha=0.15, lw=0)
        ax.set_xscale('log')
        ax.set_xticks(SIZES)
        ax.set_xticklabels([str(n) for n in SIZES])
        ax.minorticks_off()
        ax.set_title(f'trained on {layouts} synthetic data', fontsize=10)
        ax.set_xlabel('synthetic layouts in training (× 3 files, log scale)')
        ax.grid(alpha=0.3)
        for s in ('top', 'right'):
            ax.spines[s].set_visible(False)
    axes[0].set_ylabel('mean per format on the challenge set')
    axes[0].legend(fontsize=8, frameon=False, loc='lower right')
    fig.suptitle('Training-data size vs. challenge score (line: mean of seeds 1–3; band: min–max)', fontsize=10)
    fig.tight_layout()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fig.savefig(path, dpi=150)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--layouts', choices=['v1', 'v2', 'both'], default='both')
    ap.add_argument('--plot-only', action='store_true')
    a = ap.parse_args()
    csv = os.path.join(DATA, 'data-size.csv')
    if not a.plot_only:
        versions = ['v1', 'v2'] if a.layouts == 'both' else [a.layouts]
        rows = [r for v in versions for n in SIZES for s in SEEDS for r in one_run(n, s, v)]
        if a.layouts != 'both':
            return                                  # the half-runs only fill the folders; run once more to collect
        pd.DataFrame(rows).to_csv(csv, index=False)
    df = pd.read_csv(csv)
    g, md = table(df)
    with open(os.path.join(DATA, 'data-size.md'), 'w', encoding='utf-8') as fh:
        fh.write(md)
    plot(g, os.path.join(ROOT, 'docs', 'figures', 'data-size.png'))
    print('\n' + md)
    print('→ data/data-size.csv, data/data-size.md, docs/figures/data-size.png')


if __name__ == '__main__':
    main()
