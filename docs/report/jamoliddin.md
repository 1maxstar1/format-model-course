# Model study: hyperparameters and the confusion matrix

*Iloldinov Jamoliddin*

**What I did.** I checked whether better settings make our two own models (the neural network and softmax regression)
read new layouts better, and which column roles the network still mixes up.

**How.** To tune without choosing on the test data, I split the 30 challenge layouts once (seed 7) into 15 validation
and 15 test layouts. I tried 48 settings of the network (hidden units, L2, epochs) and 9 of softmax regression, each
scored leave-one-layout-out on the validation layouts only, with the same measure as `train.py`. The best setting of
each model was then scored once on the test layouts, next to the default. For the confusion matrix I held out each
challenge layout in turn and compared the true role of every column with the network's answer, before and after the
step that gives each role to only one column.

**Result.** (`python3 python/tuning.py`, full tables in `docs/tuning.md`)

| Neural network | Validation: mean per format | Test: mean per format | Test: column accuracy |
|---|---|---|---|
| Default: 32 hidden units, L2 1e-4, 800 epochs | 0.933 | 1.000 | 1.000 |
| Tuned: 8 hidden units, L2 1e-5, 200 epochs | 0.933 | 0.978 | 0.996 |

Tuning did not help. 45 of 48 settings tie on validation, the tie rule picked the smallest network, and on the test
layouts it missed one sheet that the default read correctly. The confusion matrix (`python3 python/confusion.py`,
`docs/figures/confusion.png`) shows one kind of mistake only: in one layout the sum column is called "other" (3 of 939
columns). In that layout three numeric extra columns stand to the right of the sum, and the network has learned that
the sum is the last numeric column. Without a sum the sheet is refused, so the mistake is safe.

**Limitation.** With 15 validation layouts one sheet changes the score by 0.022, so close settings cannot be told
apart, and all layouts are synthetic, so the numbers say little about real files.
