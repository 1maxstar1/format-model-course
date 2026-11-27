# Questions an instructor could ask — synthetic data part

*Erkinjonov Shohruhjon*

**1. Why use synthetic data at all?**
Real estimates contain real prices, company names and documents, so they cannot be shared with the team or put in
the repository. Synthetic sheets are invented, so anyone can make them on their own computer. We also know the right
answer for every column for free, and we can make as much data as we want, with any mix of layouts. The cost is that
it is tidier than real files.

**2. How is a label produced for a synthetic sheet?**
The generator first draws the layout: which roles exist and in which column order (`layoutOf`). Because we chose
where the quantity, price and so on go, we know the column of each role. `sheetOf` writes that as
`L = { no, code, name, unit, qty, price, sum, headerRow }`, and `make-dataset.cjs` turns it into one label per
column. Every column not in `L` (extras, base price, coefficient, VAT) is `other`. Nobody labels anything by hand.

**3. What does `--noise` do, and why does every model score about 1.0 at 0?**
`--noise` (0…1) makes the files untidy like real ones:
- empty cells;
- lines where the sum is not quantity × price;
- a second, base-price pair whose arithmetic also holds;
- more unknown header words.

At `--noise 0` every learned model scored 1.000 mean per format on the challenge set, and the header-word baseline
scored 0.000 (`node tools/synth.cjs --noise 0; node tools/synth.cjs --challenge --noise 0; node tools/make-dataset.cjs;
python3 python/train.py`). Without noise the task is too easy: quantity × price = sum always points at the right three
columns. So all models tie, and a comparison tells us nothing.

**4. What is a seed, and why use three?**
A seed is the starting value of the random number generator (mulberry32 in `synth.cjs`). The same seed gives exactly
the same sequence of numbers, so exactly the same files, which is why `cmp` can prove the default output did not
change. One seed is one random draw of the training data, and the result could be lucky or unlucky. With seeds 1, 2
and 3 we see how much the result changes from draw to draw: the line is the mean and the band is min–max.

**5. What does the data-size curve show, and what are its limits?**
- **v1 data:** the neural network improves from 0.940 (15 layouts) to 0.960 (120) and then stays flat. Logistic
  regression is flat at about 0.95 from 15 layouts on. More data helps a little and stops helping at about 120
  layouts.
- **v2 data:** worse on the challenge set at every size, and less stable.

Limits:
- everything is synthetic, so it is tidier than real files and the scores are too optimistic;
- the challenge set has only 90 sheets, so one sheet is about 0.011;
- three seeds are not many;
- the challenge set has no v2 features, so it cannot show where v2 would help.

**6. How did you make sure the default output stayed exactly the same?**
All new random draws happen only when `--layouts v2` is given. `layoutOf` returns before any v2 draw
(`if (!V2) return F;`), and the per-line draws are guarded by `F.blanks && …`, `F.textNums && …` and so on, so they
never call `rnd()` in v1. The sequence of random numbers is therefore the same as before. I checked with `cmp` that the
default synthetic set, the challenge set, `--noise 0` and `--seed 7 --formats 15` give identical bytes before and after.

**7. Why could v2 training data make the challenge score worse?**
The challenge set has none of the v2 features: no coefficient, no VAT columns, and quantity × price = sum on all 90
sheets. In v2 training data the coefficient breaks that equation, so it holds on only 465 of 720 sheets (N = 240). The
models then learn to trust the arithmetic feature less, although on this test set it is the strongest clue. This is a
likely explanation that we did not measure directly.

**8. Why is the coefficient column hard for the model?**
With a coefficient, sum = quantity × price × k. Quantity × price no longer equals the sum, so the triple feature that
usually finds those three columns disappears. The model must rely on the header words, the position and the number
sizes instead, which is exactly the situation in real files that have coefficients.
