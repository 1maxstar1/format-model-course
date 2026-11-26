# Install report

Vokhidjonov Asadbek, 26 November 2026. The question: does `README.md`, followed exactly as written from a fresh clone,
give a working project?

## Where it was run

Twice, both on a fresh clone of `main` at commit `7814216`. The first run was done in a cloud Linux
container (this section and the next). The second run was on my own laptop with Windows; it is in
[«Run on my own computer (Windows 11)»](#run-on-my-own-computer-windows-11) at the end.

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

## Run on my own computer (Windows 11)

26 November 2026, a fresh clone of `main` at commit `7814216`, in PowerShell. The commands were run on my laptop
and I checked the output.

| | Version |
|---|---|
| OS | Windows 11 Home, build 10.0.26300 |
| Node.js | v26.13.0 |
| Python | 3.12.10 (`python`), pip 25.0.1 |
| Installed by `pip install -r python/requirements.txt` | numpy 2.5.5, pandas 3.1.1, scikit-learn 1.9.1, matplotlib 3.11.2, scipy 1.18.1, jupyter 1.1.1 |

| # | Command (as in the README) | Result | Time |
|---|---|---|---|
| 1 | `pip install -r python/requirements.txt` | worked; only the «new release of pip is available» notice | 482 s |
| 2 | `node test/model.test.cjs` | `model.test: all ok` | < 1 s |
| 3 | `node test/app.test.cjs` | `app.test: all ok` | < 1 s |
| 4 | `node tools/synth.cjs` | `synthetic: 120 formats × 3 files = 360 workbooks (seed 1, noise 0.5)` | < 1 s |
| 5 | `node tools/synth.cjs --challenge` | `challenge: 30 formats × 3 files = 90 workbooks (seed 99, noise 0.7)` | < 1 s |
| 6 | `node tools/make-dataset.cjs` | `workbooks 450; labelled sheets 450 (skipped 0); columns 3771` | < 1 s |
| 7 | `python3 python/train.py` | **failed**: prints only `Python`, exit code 9009 (see below) | — |
| 7b | `python python/train.py` | the table of 9 approaches; the neural network saved to `data/layout-model.synthetic.json`; 30 `FutureWarning` lines | 363 s |
| 8 | `node tools/probe.cjs data/layout-model.synthetic.json` | `probes: 2 right, 0 right*, 4 refused, 0 wrong (of 6)` | < 1 s |
| 9 | `node app/serve.cjs` | `format model demo: http://localhost:8090`; the address answers with HTTP 200 | — |

What went wrong or was unclear on Windows:

1. **`python3` does not work on Windows.** On Windows the Python installer makes `python` (and `py`), not `python3`.
   The `python3` that exists is a Microsoft Store shortcut (`...\AppData\Local\Microsoft\WindowsApps\python3.exe`).
   It prints only `Python` and exits with code 9009, so step 7 does nothing and step 8 then has no model to load.
   I fixed it by typing `python python/train.py`. *Correction for the README:* add «on Windows: `python` instead of `python3`».
2. **The random forest row is different here too**, and the difference is the same as in the Linux run: column accuracy
   0.997, macro-F1 0.997, mean per format 0.989. The README says 0.998, 0.998, 1.000. Both runs used scikit-learn 1.9.1,
   so the README table was most likely made with a different version. All other rows matched the README exactly.
3. **Step 1 and step 7 are slow on a laptop.** `pip install` took about 8 minutes (it also installs Jupyter) and
   `train.py` about 6 minutes. During training the screen shows little except warnings. *For the README:* give rough
   times next to these two commands.
4. The README commands are written for bash, but all of them worked unchanged in PowerShell except `python3`.

```powershell
git clone https://github.com/1maxstar1/format-model-course.git; cd format-model-course
node --version; python --version
pip install -r python/requirements.txt
# then the README's «Run it» block, line by line, with python instead of python3
```
