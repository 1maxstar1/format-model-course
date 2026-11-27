# Questions on my part — Vokhidjonov Asadbek

**1. How is the trained model stored, and how is it loaded?**
As one JSON file (`data/layout-model.synthetic.json`, or `app/demo-model.json`). It holds `v` (format version 1), `roles`
(the 8 roles), `features` (the 60 feature names), `mu` and `sd` (the mean and spread of each feature in training,
60 each), `trained_on`, `selected`, and `model`: for the neural network `kind: "mlp"`, `W1` (60 × 32), `b1` (32),
`W2` (32 × 8), `b2` (8). `python/train.py` writes it. My tool reads it with `JSON.parse` and gives it to
`S.ml.layoutModel.set()`, which refuses it if its feature names or roles are not exactly the ones in `lib/` — then the
tool stops with «the model does not fit these features».

**2. What does the forward pass do with the 60 features?**
For one column: standardise each feature, z = (x − mu) / sd. Hidden layer: h = ReLU(z · W1 + b1), 32 numbers, negative
ones set to 0. Output: softmax(h · W2 + b2), 8 numbers. Code: `forward()` in `lib/layout-model.js`.

**3. What do the bars in your view mean, and why do they add up to 1?**
The eight bars above a column are the eight outputs of the forward pass for that column: the probability that the column
is the №, code, name, unit, quantity, price, sum or other. Softmax makes them add up to 1: it takes e to the power of each
of the 8 scores and divides each by their sum, so all are positive and the total is 1. A bar 40 px high means 1.

**4. How does the one-role-per-column assembly pick the layout?**
`S.ml.columns.assign`: it lists every (column, role) pair except «other» with its probability and sorts them from most to
least likely. Going down the list, a pair is taken only if its role is still free, its column is still free, and the role
is likelier than «other» in that column. If name, quantity, price or sum is still missing at the end, `propose` returns
nothing and the sheet is refused.

**5. What should a user do when the view shows a low probability?**
Not trust that column: look at the grid and the bars to see which roles compete, and check the column in the real file.
The program only uses a layout when quantity × price = sum holds on at least 95 % of the lines; if the sheet is refused,
the columns have to be set by hand. And a high percentage is no proof either: in layout ch-4 the model was 93 % sure
that the sum column was «other».

**6. What went wrong in the install test?**
On my Windows laptop, `python3 python/train.py` did not run: `python3` there is only a Microsoft Store shortcut (exit
code 9009), so I had to type `python`. After that everything ran. In both runs (Linux cloud and Windows) the random
forest gave 0.997 / 0.997 / 0.989 instead of the README's 0.998 / 0.998 / 1.000, with scikit-learn 1.9.1. Also:
scikit-learn 1.9 prints many `FutureWarning`s during the SVM; `pip install` (about 8 min) and `train.py` (2–6 min) are
slow with no hint in the README; and on some computers `pip install` outside a virtual environment is refused.

**7. Why did you train a second model for the results?**
The saved model was trained on the synthetic *and* the challenge sheets, so showing it a challenge sheet is showing it
something it learned. Trained on the synthetic sheets only, it proposed a layout for 82 of the 90 challenge sheets, all 82
fully right, and refused 8.

**8. How does the page work without the internet?**
Everything is inside the one HTML file: the styles, the script, and all sheets as JSON. The dropdown and the arrows
call the same `render` function the tool used in Node. The test checks there is no `http://`, `https://`, `src=`,
`<link` or `@import` in the page.
