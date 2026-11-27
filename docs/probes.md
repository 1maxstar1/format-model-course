# Probes: hard sheets, failures and what the gate can and cannot catch

Part of the SOC4040 format-model project (robustness, Shoxruxbek Soliyev). All sheets here are invented; every number
below comes from a command listed next to it.

## 1. How to repeat everything

```bash
pip install -r python/requirements.txt
node tools/synth.cjs && node tools/synth.cjs --challenge && node tools/make-dataset.cjs
python3 python/train.py                                  # writes data/layout-model.synthetic.json
node tools/probe.cjs data/layout-model.synthetic.json            # the result table (section 2)
node tools/probe.cjs data/layout-model.synthetic.json --why      # two likeliest roles per column (sections 3-4)
```

Sections 5 and 6 use two small one-off scripts that are not part of the repository (they live in `data/`, which git
ignores); their text and how to run them are in the appendix. Training has some randomness, so a model trained again
can give other probabilities; the numbers below are for the model trained for this document.

## 2. The result table

Command: `node tools/probe.cjs data/layout-model.synthetic.json`

**18 probes: 9 right, 0 right\*, 9 refused, 0 wrong.** Probes 1-6 are the original six; 7-18 are new.
Probes 7-18 use the known header words (№, Шифр, Наименование, Ед. изм., Кол-во, Цена, Сумма) except where the title says otherwise,
so that one weakness is tested at a time.

| # | Probe (what is hard) | Result | What the model proposed |
|---|---|---|---|
| 1 | 7 columns, long names, unknown header words | right | the right layout |
| 2 | 10 columns: norm, weight, note added | refused | no layout (no sum found) |
| 3 | 10 columns: price before quantity, supplier first | refused | name on column 1, sum on column 10; the gate failed |
| 4 | 8 columns: price before quantity, known words | right | the right layout |
| 5 | 9 columns: no code, unknown words, weight and norm after the sum | refused | no layout |
| 6 | 10 columns: base-price pair and current-price pair | refused | no layout |
| 7 | an empty column between quantity and price | right | the right layout |
| 8 | a subtotal row after every four lines | right | the right layout |
| 9 | two tables, the second with its own header | right | the right layout |
| 10 | an empty row after every third line | right | the right layout |
| 11 | 22 columns, 15 extra after the sum | refused | no layout |
| 12 | two-row header, words split over both rows | right | the right layout |
| 13 | the unit inside the name, no unit column | right | the right layout (no unit, no code) |
| 14 | quantity and price both 3-digit whole numbers | right | the right layout |
| 15 | no sum column (right answer: refused) | refused | sum on the weight column; the gate failed |
| 16 | price and price with VAT, sum and sum with VAT | refused | no layout |
| 17 | VAT amount and weight after the sum | refused | no layout |
| 18 | a coefficient column: sum = quantity × price × 1.15 | refused | the true layout; the gate failed |

Six refused sheets got **no layout** (2, 5, 6, 11, 16, 17), three got a layout that the **gate stopped** (3, 15, 18).
Probes 15 and 18 are the best possible outcome: in 15 there is nothing to find, in 18 quantity × price is not the sum, so
no layout can pass. The seven refusals that are real misses are 2, 3, 5, 6, 11, 16 and 17.

## 3. The pattern in `--why`

Command: `node tools/probe.cjs data/layout-model.synthetic.json --why`. For every column it prints the two likeliest roles
with their probabilities, and `want <role>` where the probe expects one. Looking only at the **true sum column**:

| Group | Probes | P(sum) on the true sum column |
|---|---|---|
| Sum is the last numeric column | 1, 4, 7-10, 12-14 | 0.61 to 0.95 |
| Numeric columns stand after the sum | 2, 3, 5, 11, 16, 17 | 0.00 to 0.02 (P(other) 0.87 to 1.00) |
| Base pair and current pair | 6 | 0.17 (P(other) 0.81) |

The other direction is visible too: when the sum is missing, the rightmost numeric column gets it. In probe 15 the weight
column gets sum 0.69 (other 0.30); in probe 3 the product-code column «Код ОКП» gets sum 0.81. This is the weakness the team found
(`docs/method.md`, section 9): the model takes the rightmost numeric column for the sum.

## 4. Why each refused probe was refused

Numbers are from `--why`; «other» wins over «sum» means `assign` gives no column to the role.

- **Probe 2** (norm, weight, note after the sum). The true sum «Всего» (column 8): other 0.99, sum 0.00. The last numeric
  column, «Вес, т» (9): other 0.82, sum 0.16. No column has sum ≥ other, so there is no layout.
- **Probe 3** (supplier first, price before quantity). The sum «Сумма, сум» (8): other 1.00. The last numeric column, «Код ОКП»
  (10): sum 0.81, so the model proposes `sum:10`; quantity × price ≠ a product code, so the gate refuses. A second error is hidden
  behind it: the supplier text column 1 got name 1.00 (the real name column 3 got 0.99), so `name:1`.
  Section 6 shows that this sheet is one lucky sum away from a WRONG.
- **Probe 5** (weight and norm after the sum). The sum «Всего» (6): other 0.87, sum 0.02 (price 0.11). No layout.
- **Probe 6** (base pair and current pair). The current price «Цена тек.» (8) is right (price 1.00), but the current sum (9)
  gets other 0.81, sum 0.17, and the base columns 6 and 7 get other 0.97 and 1.00. No sum, no layout. Here the sum *is* the last numeric
  column; what differs is `top_c` (section 5).
- **Probe 11** (22 columns). The sum «Сумма» (7): other 1.00. Most extra columns after it also get other 0.99 to 1.00; five are unsure («Срок, дн.»
  other 0.39, no 0.32; «Код ОКП» code 0.62; «Поставщик» other 0.55, name 0.44; «Склад» other 0.68, name 0.32; «Длина, м» no 0.58), but none of them is taken for the sum.
- **Probe 16** (VAT pair). Both prices get price 1.00; the sum without VAT (8): other 1.00, sum 0.00; the sum with VAT (9): other 0.58,
  sum 0.41, which is still below «other». No sum, no layout.
- **Probe 17** (VAT amount and weight after the sum). The sum (7): other 1.00, price 0.00. The VAT amount column (8) gets price 1.00.
- **Probe 15** (no sum column, the weight stands last). The weight gets sum 0.69, so `sum:7` is proposed; the gate refuses. Correct.
- **Probe 18** (coefficient). The layout is the true one; the sum gets sum 0.68 even though no a × b = c holds for it
  (`rel_c` = 0, section 5). The gate refuses. Correct and unavoidable.

## 5. Which features misled the model

`--why` shows probabilities, not their causes. The model sees 60 features per column (`docs/method.md`, section 3). One-off script
`data/explain.cjs` (appendix) prints some of them for the true sum column, and then changes them by hand in the model's own forward
pass to see what brings «sum» back. First a check that the script is faithful: its forward pass gives the same probabilities as
`S.ml.layoutModel.probs` (`true`).

Features of the true sum column (command: `node data/explain.cjs data/layout-model.synthetic.json`):

| Probes | P(sum) | `last` | `num_last` | `num_index` | `r_num` | `r_empty` | `rel_c` | `top_c` |
|---|---|---|---|---|---|---|---|---|
| right ones, e.g. 1, 8, 12 | 0.89 | 1 | 1 | 1.00 | 0 | 1 | 1 | 1 |
| 2 | 0.00 | 0 | 0 | 0.80 | 1 | 0 | 1 | 1 |
| 3, 5, 17 | 0.00 / 0.02 / 0.00 | 0 | 0 | 0.60 | 1 | 0 | 1 | 1 |
| 11 | 0.00 | 0 | 0 | 0.20 | 1 | 0 | 1 | 1 |
| 16 | 0.00 | 0 | 0 | 0.80 | 1 | 0 | 1 | 1 |
| 6 | 0.17 | 0 | 1 | 1.00 | 0 | 1 | 1 | **0** |
| 18 | 0.68 | 1 | 1 | 1.00 | 0 | 1 | **0** | **0** |

(`last`: the column is the last one; `num_last` / `num_index`: it is the last numeric column / where it stands among the numeric columns, 1 = last;
`r_num`, `r_empty`: what stands to its right; `rel_c`, `top_c`: it is the product in an a × b = c, and in the most frequent one.)

Reading it:

1. **The sum stops being the last numeric column.** In every refused probe with columns after the sum, `last` = 0, `num_last` = 0 and a numeric
   neighbour stands to the right (`r_num` = 1). The arithmetic evidence is the same as in the right probes (`rel_c` = 1, `top_c` = 1), and still
   «other» wins. So position outweighs arithmetic in this model.
2. **When there is no arithmetic, position decides alone.** In probe 18 `rel_c` = 0 and `top_c` = 0, yet the sum, as the last numeric column,
   gets 0.68. Probe 15's weight column gets 0.69 for the same reason.
3. **Probe 6** differs in `top_c` only: the base triple (5, 6, 7) and the current triple (5, 8, 9) hold on the same number of rows, and `relations`
   in `lib/sample.cjs` sorts ties by their text, so the base triple is the top one and the current sum gets `top_c` = 0.

What brings «sum» back (counterfactual: the same column with some features set by hand, the others unchanged; probabilities from the model's
forward pass):

| Probe | as is | `num_last`=1 | `num_index`=1 | nothing to the right | `last`=1, `pos`=1 | all six together |
|---|---|---|---|---|---|---|
| 2 | 0.00 | 0.02 | 0.02 | 0.02 | 0.02 | 0.65 |
| 3 | 0.00 | 0.00 | 0.02 | 0.00 | 0.00 | 0.65 |
| 5 | 0.02 | 0.07 | 0.16 | 0.06 | 0.12 | 0.98 |
| 17 | 0.00 | 0.00 | 0.02 | 0.00 | 0.01 | 0.75 |
| 11 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.01 |
| 16 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.15 |

("all six" = `num_last`, `num_index`, `r_num` = 0, `r_empty` = 1, `last`, `pos` all set as for a sum that stands at the end.)

- For probes 2, 3, 5 and 17 no single feature brings the sum back, but **together they do** (0.65 to 0.98): the model reads the whole
  "stands at the end, nothing numeric to the right" picture, not one feature.
- Probes 11 and 16 need something more. In 11 the sheet is wide (`ncols` = 22/30 = 0.73, against 0.23 for a 7-column sheet); with the six
  features and `ncols` = 7/30, P(sum) is 0.89. In 16 the sum is not the column with the biggest numbers, because the sum with VAT is larger
  (`lvl_rank` = 0.80 against 1.00); with the six and `lvl_rank` = 1, P(sum) is 0.75, and with `ncols` also set, 0.89.

Limits of this check: it changes features by hand, which no real sheet does (a real sheet with fewer columns would change other features
too). It shows which features the model leans on, not that they are the only cause. It is evidence for the team's finding, not a proof.

## 6. What the gate catches and what it cannot

The gate (`gate` in `tools/probe.cjs`): quantity × price = sum on at least 95 % of at least 3 lines, using the proposed quantity, price and
sum columns. Command: `node data/gate-demo.cjs data/layout-model.synthetic.json` (appendix). These layouts are made by hand to test the gate; they
are not proposals of the model, except where the line says so.

| Layout tested | Gate |
|---|---|
| probe 1, the right layout | passes |
| probe 1, quantity and price **swapped** | **passes** (a × b = b × a) |
| probe 1, name and unit swapped, quantity, price, sum right | **passes** (the gate does not look at name or unit) |
| probe 6, current pair (price 8, sum 9) | passes |
| probe 6, base pair (price 6, sum 7) | **passes** |
| probe 6, mixed (price 6, sum 9) | refused |
| probe 16, without VAT (6, 8) / with VAT (7, 9) | **both pass** |
| probe 16, mixed (6, 9) | refused |
| probe 3, the model's own layout (sum 10) | refused |
| probe 3, sum right (8) but name still on the supplier column 1 | **passes** |
| probe 15, the weight taken for the sum | refused |
| probe 18, the true layout | refused |
| probe 1 with only 2 lines | refused (needs at least 3 lines) |

**It catches** a column that is not a product: the product code (probe 3), the weight (probe 15), a pair taken half from each (mixed pairs),
and a sheet with too few lines. This is what makes "refused" safe.

**It cannot catch** anything where quantity × price = sum still holds, or that it does not look at:

- quantity and price swapped (the product is the same);
- the **other pair** when there are two (base and current, without and with VAT): both are consistent, so the gate cannot tell which one the
  user wants, and a wrong choice shows wrong totals as if they were confirmed;
- name, unit, № and code columns: the gate never reads them. Probe 3 shows this is not hypothetical: the model put the name on the supplier column,
  and only the wrong sum column made the gate refuse. With the sum right and the name still wrong, the gate would pass and the verdict
  would be **WRONG**.

**Finding.** No probe came out WRONG, but this is not a safety proof: it only says that none of these 18 sheets got a wrong core column past
the gate. The gate would not have stopped the wrong name in probe 3 had the sum been right.

## 7. What the failures suggest for the training data (a suggestion; the generator belongs to Shohruhjon)

- layouts with one to several numeric columns **after the sum** (weight, VAT amount, coefficient), including very wide sheets;
- layouts where the sum does **not** have the biggest numbers (a second, larger sum next to it);
- two price/sum pairs (base and current, without and with VAT), with either pair labelled as the right one.

After adding them the probes should be run again; if probes 2, 3, 5, 11, 16 and 17 become right, the cause was the training data.

## Appendix: the one-off scripts

Run from the repository folder, after the model exists. They write only to `data/`.

```bash
node data/make-probe-lib.cjs                                       # a copy of tools/probe.cjs without its output part
node data/explain.cjs data/layout-model.synthetic.json             # section 5
node data/gate-demo.cjs data/layout-model.synthetic.json           # section 6
```

`data/make-probe-lib.cjs`:

```js
// one-off (not committed): a copy of tools/probe.cjs without its output part, so the checks can reuse PROBES and gate
const fs = require('fs');
const t = fs.readFileSync('tools/probe.cjs', 'utf8');
const cut = t.lastIndexOf('/**', t.indexOf('function why'));
fs.writeFileSync('data/probe-lib.cjs', t.slice(0, cut) + '\nmodule.exports = { PROBES, S, sample, cell, H, TOP, gate };\n');
```

`data/explain.cjs`:

```js
// one-off check (not committed): the features of the true sum column, and what brings «sum» back
// usage: node data/explain.cjs data/layout-model.synthetic.json
const fs = require('fs');
const { PROBES, S, sample, cell, H, TOP } = require('./probe-lib.cjs');
const M = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), mm = M.model;
const N = S.ml.columns.NAMES, R = S.ml.columns.ROLES, ix = (n) => N.indexOf(n);
const dense = (x, W, b) => { const o = b.slice(); for (let i = 0; i < x.length; i++) for (let j = 0; j < o.length; j++) o[j] += x[i] * W[i][j]; return o; };
const soft = (z) => { const m = Math.max(...z), e = z.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };
const fwd = (x) => soft(dense(dense(x.map((v, i) => (v - M.mu[i]) / M.sd[i]), mm.W1, mm.b1).map((v) => (v > 0 ? v : 0)), mm.W2, mm.b2));
const sheetOf = (p) => sample.sheet((p.sheet ? p.sheet(p.items) : [...TOP, H(...p.head), ...p.items.map(p.row)]).map((r) => r.map(cell)), null);
const K = R.indexOf('sum'), O = R.indexOf('other');
const SHOW = ['last', 'num_last', 'num_index', 'rel_c', 'top_c', 'r_num', 'r_text', 'r_empty'];
// sanity: our forward pass is the model's own
const sh0 = sheetOf(PROBES[6]), X0 = S.ml.columns.columns(sh0).X, P0 = S.ml.layoutModel.probs(sh0);
console.log('forward pass equals layoutModel.probs:', fwd(X0[7]).every((v, k) => Math.abs(v - P0[7][k]) < 1e-9));
console.log('\nfeatures of the TRUE sum column (probe number, P(sum), P(other), then the features)');
console.log('probe'.padEnd(6) + 'P(sum) P(oth) ' + SHOW.join(' '));
PROBES.forEach((p, n) => {
  if (!p.want || !p.want.sum) return;
  const x = S.ml.columns.columns(sheetOf(p)).X[p.want.sum - 1], P = fwd(x);
  console.log(String(n + 1).padEnd(6) + P[K].toFixed(2).padEnd(7) + P[O].toFixed(2).padEnd(7) + SHOW.map((f) => (+x[ix(f)]).toFixed(2).padStart(f.length)).join(' '));
});
console.log('\nwhat brings «sum» back: the true sum column of each refused probe, features changed one by one, then together');
const sets = [['base', {}], ['num_last=1', { num_last: 1 }], ['num_index=1', { num_index: 1 }], ['nothing right (r_num=0, r_empty=1)', { r_num: 0, r_empty: 1 }],
  ['last=1, pos=1', { last: 1, pos: 1 }], ['all of these', { num_last: 1, num_index: 1, r_num: 0, r_empty: 1, last: 1, pos: 1 }]];
console.log('probe  ' + sets.map((s) => s[0]).join(' | '));
[2, 3, 5, 11, 16, 17].forEach((n) => {
  const p = PROBES[n - 1], x = S.ml.columns.columns(sheetOf(p)).X[p.want.sum - 1];
  console.log(String(n).padEnd(7) + sets.map(([, ch]) => { const y = x.slice(); Object.keys(ch).forEach((f) => { y[ix(f)] = ch[f]; }); return 'sum ' + fwd(y)[K].toFixed(2); }).join(' | '));
});

console.log('\nprobes 11 and 16 need more: what else differs from a right probe (probe 8) for the true sum column');
const FEW = ['ncols', 'pos', 'lvl_rank', 'text_rank1', 'l_num', 'l_text', 'b_num', 'b_empty'];
console.log('probe  ' + FEW.join(' '));
[8, 11, 16, 17].forEach((n) => { const p = PROBES[n - 1], x = S.ml.columns.columns(sheetOf(p)).X[p.want.sum - 1]; console.log(String(n).padEnd(7) + FEW.map((f) => (+x[ix(f)]).toFixed(2).padStart(f.length)).join(' ')); });
const ALL = { num_last: 1, num_index: 1, r_num: 0, r_empty: 1, last: 1, pos: 1 };
const more = [['all + ncols=7/30', Object.assign({ ncols: 7 / 30 }, ALL)], ['all + lvl_rank=1', Object.assign({ lvl_rank: 1 }, ALL)], ['all + both', Object.assign({ ncols: 7 / 30, lvl_rank: 1 }, ALL)]];
console.log('probe  ' + more.map((s) => s[0]).join(' | '));
[11, 16].forEach((n) => {
  const p = PROBES[n - 1], x = S.ml.columns.columns(sheetOf(p)).X[p.want.sum - 1];
  console.log(String(n).padEnd(7) + more.map(([, ch]) => { const y = x.slice(); Object.keys(ch).forEach((f) => { y[ix(f)] = ch[f]; }); return 'sum ' + fwd(y)[K].toFixed(2); }).join(' | '));
});
```

`data/gate-demo.cjs`:

```js
// one-off check (not committed): what the arithmetic gate lets through, on the probes' own lines
const { PROBES, H, TOP, gate } = require('./probe-lib.cjs');
const lines = (n) => { const p = PROBES[n - 1]; return p.sheet ? p.sheet(p.items) : [...TOP, H(...p.head), ...p.items.map(p.row)]; };
const show = (what, n, L) => console.log(String(gate(lines(n), L) ? 'PASSES' : 'refused').padEnd(8) + what);
console.log('probe 1 (7 columns), the right layout and three wrong ones');
show('right: qty 5, price 6, sum 7', 1, { qty: 5, price: 6, sum: 7 });
show('qty and price swapped: qty 6, price 5, sum 7', 1, { qty: 6, price: 5, sum: 7 });
show('name and unit swapped too (gate does not look at them): name 4, unit 3, qty 5, price 6, sum 7', 1, { name: 4, unit: 3, qty: 5, price: 6, sum: 7 });
show('sum column = the sum column of another pair (none here): qty 5, price 6, sum 5', 1, { qty: 5, price: 6, sum: 5 });
console.log('\nprobe 6 (base pair 6,7 and current pair 8,9)');
show('current pair: qty 5, price 8, sum 9', 6, { qty: 5, price: 8, sum: 9 });
show('base pair:    qty 5, price 6, sum 7', 6, { qty: 5, price: 6, sum: 7 });
show('mixed:        qty 5, price 6, sum 9', 6, { qty: 5, price: 6, sum: 9 });
console.log('\nprobe 16 (price 6, price with VAT 7, sum 8, sum with VAT 9)');
show('without VAT: price 6, sum 8', 16, { qty: 5, price: 6, sum: 8 });
show('with VAT:    price 7, sum 9', 16, { qty: 5, price: 7, sum: 9 });
show('mixed:       price 6, sum 9', 16, { qty: 5, price: 6, sum: 9 });
console.log('\nprobe 3 (supplier text in column 1; the model put name on column 1 and sum on column 10)');
show('model\'s own layout: name 1, qty 7, price 6, sum 10', 3, { name: 1, qty: 7, price: 6, sum: 10 });
show('sum right, name still wrong: name 1, qty 7, price 6, sum 8', 3, { name: 1, qty: 7, price: 6, sum: 8 });
console.log('\nprobe 15 and 18');
show('15: the weight column taken for the sum: qty 5, price 6, sum 7', 15, { qty: 5, price: 6, sum: 7 });
show('18: the true layout, sum has a coefficient: qty 5, price 6, sum 8', 18, { qty: 5, price: 6, sum: 8 });
console.log('\nfewer than 3 lines (probe 1 with only 2 lines)');
console.log(String(gate(lines(1).slice(0, 5), { qty: 5, price: 6, sum: 7 }) ? 'PASSES' : 'refused').padEnd(8) + 'right layout, 2 lines only');
```
