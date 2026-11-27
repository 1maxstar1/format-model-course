# Questions on my part: tuning and the confusion matrix

*Iloldinov Jamoliddin*

**1. What do softmax and cross-entropy do?**
The network gives each column 8 scores, one per role. Softmax turns them into probabilities:
p_k = e^(z_k) / (e^(z_1) + … + e^(z_8)). They are positive, add up to 1, and the biggest score gets the biggest
probability. Cross-entropy is the loss for one column: −log p(true role). If the model gives the true role probability
1, the loss is 0; if it gives 0.01, the loss is 4.6, so confident wrong answers cost a lot. Training minimises the
weighted mean of this over all columns. (The code subtracts the biggest score before e^ only to avoid overflow; the
probabilities do not change.)

**2. What does backpropagation compute?**
The gradient: for every weight, how much the loss changes when that weight changes a little. It uses the chain rule
from the output back to the input. For softmax with cross-entropy the gradient at the scores is simply P − Y
(predicted probabilities minus the one-hot true role). Then: gradient of W2 = Hᵀ (P − Y); going back through W2 gives
(P − Y) W2ᵀ; the ReLU lets it through only where the hidden unit was positive (H > 0); gradient of W1 = Xᵀ times that.

**3. What do Adam and L2 do?**
Adam is the update rule. It keeps a running average of each weight's gradient (m, the direction) and of its square
(v, the size), and moves the weight by lr · m / √v. So every weight gets its own step size, and noisy directions are
smoothed. Because m and v start at 0, both are divided by (1 − 0.9^t) and (1 − 0.999^t) to fix the start.
L2 adds λ/2 · (sum of squared weights) to the loss, so each gradient gets + λ·w: every step pulls the weights a little
toward 0. Small weights make a smoother model that overfits less. The biases are not penalised.

**4. What is overfitting, and how does the validation/test split avoid choosing on the test set?**
Overfitting is learning details of the training data that are not true for new data: the training loss keeps falling
but the score on unseen data stops improving or gets worse. Choosing settings is fitting too: if I try 57 settings and
keep the best one on the test layouts, the test score is partly luck and too optimistic. So I chose only on the 15
validation layouts (the test layouts were not even in the training data), with a rule fixed in the script before, and
scored the 15 test layouts once, after the choice.

**5. Why leave one layout out instead of a random split of the columns?**
The three files of one layout look almost the same. With a random split of columns, columns of the same layout would
be in training and in test, so the model would be tested on layouts it has already seen and the score would be too
high. The real question is a file in a layout nobody wrote a rule for, so a whole layout is held out at a time.

**6. What does the confusion matrix show?**
An 8 × 8 table: the row is the true role, the column the predicted role, the cell the number of columns. The diagonal
is right; anything off the diagonal says which role is taken for which. Ours: everything is on the diagonal except 3
sum columns predicted as "other", all from layout ch-4, the same before and after the one-role-per-column assembly.

**7. What is one epoch here?**
One pass over all the training data. Training is full batch: one epoch is one forward pass over all training columns,
one gradient and one Adam step. 800 epochs = 800 updates.

**8. Why was the sum in ch-4 missed?**
Three numeric extra columns (norm, weight) stand to the right of the sum. In training the sum is almost always the last
numeric column (`num_index` averages 0.928 for sum columns; here it is 0.500). Setting only that feature to 0.928 turns
the answer into sum (P = 0.977), so the network relies on "the sum is the rightmost number" more than on the header
word or on quantity × price = sum.

**9. Is that mistake dangerous?**
No. No column gets the role sum, and a layout needs name, quantity, price and sum, so nothing is proposed and the
sheet is refused. Dangerous would be a wrong layout that still passes the quantity × price = sum check.

**10. Did tuning help? Why did you not switch to the default after seeing the test score?**
No. 45 of 48 network settings tie on validation; the tie rule took the smallest one (8 hidden units, 200 epochs),
which missed one test sheet (0.978) while the default got all of them (1.000). Switching after seeing the test score
would be choosing on the test set, which is what the split is there to prevent.

**11. How did you record the loss without changing `train.py`?**
`LoggedMLP` is a subclass of `T.MLP` whose `fit` is the same loop plus two lines that save the loss every epoch. The
script checks that it ends with the same weights as `T.MLP`, so the copy really is the same training.

**12. Why does the loss start at 3.1 and not at ln 8 ≈ 2.08 (guessing 1/8 for every role)?**
The starting weights are random, so the first probabilities are uneven: on average the true role gets less than 1/8
(e^−3.1 ≈ 0.045). Guessing 1/8 everywhere would cost exactly 2.08.
