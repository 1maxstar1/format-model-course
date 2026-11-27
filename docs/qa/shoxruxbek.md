# Questions on my part: probes and failure analysis

*Soliyev Shoxruxbek*

**1. What does the arithmetic gate check, and why 95 % of at least 3 lines?**
It takes the columns the model proposed for quantity, price and sum, and looks at every line where all three cells are
numbers (title, header and subtotal rows are skipped). A line agrees when quantity × price equals the sum, give or take
rounding (`sample.agree`: within 0.51 for a whole-number sum, otherwise within 0.1 %). The layout is kept only if at
least 3 lines are counted and at least 95 % of them agree. 95 % and not 100 %, because a real estimate can have a line
whose sum was typed or rounded by hand, and one such line should not throw away a good sheet (95 % allows one bad line
in 20). At least 3 lines, because with one or two lines a wrong set of columns can multiply out by chance.

**2. Why is "refused" safe?**
A refused sheet gets no layout: the demo shows nothing and says why (for example "holds on only 2 of 8 lines"), and a
person sets the columns. No wrong number gets into the totals. The cost of a refusal is time, not a wrong result. Only
WRONG is dangerous: the gate passed, so the program would trust a layout with a column in the wrong place.

**3. Give a case the gate cannot catch.**
Quantity and price swapped: quantity × price is the same as price × quantity, so the gate passes, but every price
would be read from the quantity column. Another one is probe 3: the model put the name on the supplier column. Here
the gate refused only because the sum was also wrong; with the sum right and the name still wrong, the gate passes
(`docs/probes.md`, section 6). The gate never looks at name, unit, № or code.

**4. Why is the base-price pair dangerous?**
Probe 6 has two pairs: base prices (in the probe, current price ÷ 7.3) with their sums, and current prices with theirs.
Both pairs give quantity × price = sum, so the gate passes either one. The probe accepts both, because both are
correct readings of the sheet, but the program needs the current prices. If the model took the base pair, every price
would be about 7 times too low and the gate would still say it is fine. The gate cannot protect against this; only the
model can. The same holds for a VAT pair (probe 16).

**5. How did you choose the probes?**
Each new probe tests one thing that real estimates do: an empty column, subtotal rows, two tables, blank rows, a very
wide sheet, a header split over two rows, the unit inside the name, quantity and price of the same size, no sum
column, a VAT pair, extra columns after the sum, a coefficient. Everything else stays standard (known header words,
the usual columns), so when a probe fails we know which thing caused it. Two of them (11 and 17) target the weakness
the team had already found: numeric columns after the sum. Each probe says what the right layout is (`want`), and
`alsoSafe` when two answers are both acceptable.

**6. What would you add to the training data after seeing the failures?**
Layouts with one or more numeric columns after the sum (weight, VAT amount, coefficient), very wide sheets, sheets
where the sum is not the column with the biggest numbers, and sheets with two price/sum pairs. Then I would train again
and run the probes. If probes 2, 3, 5, 11, 16 and 17 become right, the cause was the training data. Shohruhjon's
`--layouts v2` (PR #3) already adds a VAT pair and a coefficient column, so that is the first thing to try.

**7. What is the "rightmost numeric column" weakness, and how did you show it?**
The model takes the last numeric column for the sum. With `--why`, the true sum column gets P(sum) from 0.61 to 0.95
in the probes where it is the last numeric column, and 0.00 to 0.02 in the probes where numbers stand to its right
(2, 3, 5, 11, 16, 17). In probe 15, which has no sum, the weight column is the last numeric one and gets sum 0.69. A
script changed the "it stands at the end" features of the true sum column by hand: changed separately, P(sum)
stayed 0.16 or less; changed together, it came back to 0.65–0.98 for probes 2, 3, 5 and 17.

**8. What does `--why` print?**
For every column: its header words (for us only; the model never sees them), the two likeliest roles with their
probabilities from `S.ml.layoutModel.probs`, and `want <role>` if the probe expects a role there. If the wanted role
is not one of the two, its probability is shown in brackets. This shows which column lost which role.

**9. Probe 15 has no right layout. Why is it a probe?**
To check that the model does not invent a sum. It did propose one: the weight column, with P(sum) 0.69. The gate
refused, because quantity × price is not the weight. If the gate had passed anything, `probe.cjs` would count it as
WRONG (`want: null`).

**10. Why did probe 18 get P(sum) 0.68 when quantity × price is not the sum?**
In probe 18 sum = quantity × price × 1.15, so the arithmetic features of that column are 0 (`rel_c` = 0, `top_c` = 0).
It still gets 0.68 because it is the last numeric column. The gate refuses it, which is correct: without a coefficient
column in the gate, no layout of this sheet can pass.

**11. What is right*?**
Name, unit, quantity, price and sum are right, but № or code was missed or put elsewhere. It is not dangerous, because
these two columns are not used in quantity × price = sum. None of my 18 probes came out right*.

**12. No probe came out WRONG. Does that prove the model is safe?**
No. It is 18 synthetic sheets, made by me. It says only that none of these sheets got a wrong column past the gate.
Probe 3 was close: one lucky sum column away from a WRONG.
