# Install report

Vokhidjonov Asadbek, 26 November 2026. The question: does `README.md`, followed exactly as written from a fresh clone,
give a working project?

## Where it was run

**Not on my own computer.** This run was done in a cloud Linux container, on a fresh clone of `main`
at commit `7814216`. A run on my own laptop is still to be done; its results will be added below when I have them.

| | Version |
|---|---|
| OS | Ubuntu 24.04.5 LTS, Linux 6.18, x86_64 |
| Node.js | v22.23.5 (README asks for 18+) |
| Python | 3.13.18 (README asks for 3.10+), pip 24.0 |
| Installed by `pip install -r python/requirements.txt` | scikit-learn 1.9.1, matplotlib 3.11.2, scipy 1.18.1, jupyter 1.1.1 (numpy and pandas were already there) |

## Every step of «Run it», in order

| # | Command (as in the README) | Result | Time |
|---|---|---|---|
| 1 | `pip install -r python/requirements.txt` | worked; one warning (below) | about 1 min |
| 2 | `node test/model.test.cjs` | `model.test: all ok` (14 checks) | < 1 s |
| 3 | `node test/app.test.cjs` | `app.test: all ok` (11 checks) | 1 s |
| 4 | `node tools/synth.cjs` | `synthetic: 120 formats × 3 files = 360 workbooks (seed 1, noise 0.5)` | < 1 s |
| 5 | `node tools/synth.cjs --challenge` | `challenge: 30 formats × 3 files = 90 workbooks (seed 99, noise 0.7)` | < 1 s |
| 6 | `node tools/make-dataset.cjs` | `workbooks 450; labelled sheets 450 (skipped 0); columns 3771` | < 1 s |
| 7 | `python3 python/train.py` | the table of 9 approaches; the neural network saved to `data/layout-model.synthetic.json` | 132 s |
| 8 | `node tools/probe.cjs data/layout-model.synthetic.json` | `probes: 2 right, 0 right*, 4 refused, 0 wrong (of 6)`, as the README says | < 1 s |
| 9 | `node app/serve.cjs` | `format model demo: http://localhost:8090`, `model: data/layout-model.synthetic.json`; the address answers | — |

The notebook `python/format-model.ipynb` was not run.

## What went wrong or was unclear

1. **One number in the README is not what I got.** The results table says Random forest (300 trees) has *mean per
   format* **1.000**. My run of step 7 printed **0.989** (sheet fully right 0.989, core columns 0.998). Every other row of
   the table came out exactly as in the README. A likely reason is a different scikit-learn version (mine is 1.9.1);
   I did not check this further. *Correction for the README:* either give the scikit-learn version the table was made
   with, or say that the random forest row may differ by about 0.01 between versions.
2. **A warning in step 7.** scikit-learn 1.9 prints `FutureWarning: The probability parameter was deprecated in 1.9 and
   will be removed in version 1.11` many times, during the SVM. The results are still printed, but the screen is full of
   warnings, which looks like an error to a new user. *For the README:* say that this warning is expected; with
   scikit-learn 1.11 or newer the SVM line of `train.py` will stop working.
3. **Step 7 takes about 2 minutes** with no output for the first approaches. The README does not say so; a user may
   think it has hung. *For the README:* add «about 2 minutes» next to the command.
4. **pip warned** `Running pip as the 'root' user can result in broken permissions …`. This comes from the container, where
   everything runs as root, not from the project. On many computers (newer Ubuntu, macOS with Homebrew Python),
   `pip install` outside a virtual environment is refused with `externally-managed-environment`. *For the README:*
   suggest `python3 -m venv .venv && source .venv/bin/activate` before the `pip install` (`.venv/` is already in `.gitignore`).
5. **Not a README error, but worth knowing:** the saved model is trained on *both* the synthetic and the challenge sheets
   (`"trained_on": {"sheets": 450, "formats": 150, "sources": "synthetic+challenge"}` in the JSON). So when the demo or
   the explanation view is shown on a challenge sheet, the model has already seen it. For an honest view of unseen sheets
   I trained a second model on the synthetic sheets only (see `docs/report/asadbek.md`).

## Commands to repeat this

```bash
git clone https://github.com/1maxstar1/format-model-course.git && cd format-model-course
node --version; python3 --version
# then the README's «Run it» block, line by line
```
