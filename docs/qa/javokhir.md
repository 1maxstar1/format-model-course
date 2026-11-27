# Questions on my part — data audit and sample checker (Abdurayimov Javokhir)

**1. Where do the labels come from?**
From the generator. `tools/synth.cjs` first draws a layout at random (which columns, in what order), then writes the
lines. Because it decided where each column goes, it already knows the answer, and it saves it in `b[0].L`
(for example `qty: 6, price: 7`). Nobody labels by hand.

**2. What does one character in a sample mean?**
The *kind* of thing in one cell, never the thing itself. `.` is empty, `0`–`9` is a whole number by its number of
digits minus 1 (so `3` is a number with 4 digits), `a`–`j` a number with a fraction, `x`/`y` short or long text, `u`
a unit, and `#@%*$+&~:=` are header words such as «№» or «цена». The table is at the top of `lib/sample.cjs`.

**3. Why does the model never see names or prices?**
Two reasons. Privacy: real estimates are private documents, and a sample of codes can be shared without showing
anything secret. Generalisation: the model must work on layouts it has never seen, and what tells a column's role is
its shape (numbers of what size, text, header word, a × b = c), not the actual material or price.

**4. What would the checker catch, and what can it not catch?**
It catches any row character outside the code table (a Cyrillic letter, a space, a digit string that makes a row
longer than the sheet, `?` …), `rel` and label columns outside the sheet, a `rel` entry that is not 4 numbers, and
any extra key such as `price` or `client`. It cannot catch a leak that uses only allowed characters, for example a
Latin word made only of code letters (`a`–`j`, `x`, `y`, `z`, `w`, `u`, `A`–`T`, e.g. "bad"), or a wrong but valid label (the column is inside the sheet but
the role is wrong). It checks the form of the file, not whether the labels are true.

**5. Why is the challenge set harder than the synthetic one?**
It is drawn from a different, harder distribution: wider sheets (10.4 vs 7.9 columns), more "other" columns (3.9 vs
1.4 per sheet), fewer header words a rule knows (36 % vs 61 %), the price before the quantity on half the sheets (vs
33 %), and more empty cells (17 % vs 12 %). It is not longer — both have about 33–34 lines per sheet.

**6. Why do you count layouts and not files?**
Each layout has 3 files that differ only in the invented lines, so they look almost the same. If one file of a layout
is in training and another in testing, the test is too easy. That is why `train.py` leaves one whole layout out.

**7. Why is macro-F1 reported, not only accuracy?**
The classes are unbalanced: "other" is 18 % of synthetic and 38 % of challenge columns, and code appears on only
about 58 % of sheets. Accuracy is dominated by the big classes; macro-F1 gives each of the eight roles the same weight.

**8. Which sheets are unusable, and how many were dropped?**
A sheet with no label, or with label blocks that disagree, is skipped by `tools/make-dataset.cjs` (through `labels()`
in `lib/layout-columns.js`). A sheet with fewer than 3 lines cannot pass the arithmetic gate. In our data none were
dropped: `make-dataset.cjs` prints "labelled sheets 450 (skipped 0)", and the shortest sheet has 8 lines.

**9. What does the exit code of the checker mean?**
0 means the file is clean and can be shared; 1 means at least one problem was printed. Because of the exit code the
check can be put in a script or a pipeline that stops when a file is not clean.
