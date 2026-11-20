/*
 * The format model at run time: a sheet's format sample in, a probability per role for every column out, and from
 * those one proposed layout. The weights come from python/train.py (layout-model*.json); a model made for other
 * features or roles is refused.
 *
 *   S.ml.layoutModel.set(json)          take a model; false (and no model) when it does not fit these features
 *   S.ml.layoutModel.ready()            → whether there is one
 *   S.ml.layoutModel.probs(sheet)       → [[p per role] per column]
 *   S.ml.layoutModel.propose(sheet)     → { no, code, name, unit, qty, price, sum, headerRow } or null (no name,
 *                                         quantity, price and sum found)
 *
 * In the full program a proposed layout is used only when quantity × price = sum holds on at least MIN_SCORE of at
 * least MIN_ROWS lines; tools/probe.cjs applies the same gate here.
 *
 * Pure — no page, no server, no clock.
 */
var S = (typeof S !== 'undefined' && S) || {};
(function (S) {
  'use strict';
  var ML = S.ml = S.ml || {};
  var MIN_SCORE = 0.95, MIN_ROWS = 3;
  var model = null;

  function valid(m) {
    if (!m || m.v !== 1 || !m.model || !Array.isArray(m.mu) || !Array.isArray(m.sd)) return false;
    var C = ML.columns;
    if (!C || !Array.isArray(m.features) || m.features.join(',') !== C.NAMES.join(',')) return false;
    if (!Array.isArray(m.roles) || m.roles.join(',') !== C.ROLES.join(',')) return false;
    var k = m.model.kind;
    return (k === 'softmax' && Array.isArray(m.model.W)) || (k === 'mlp' && Array.isArray(m.model.W1) && Array.isArray(m.model.W2));
  }
  function set(m) {
    if (!valid(m)) { model = null; return false; }
    model = m;
    return true;
  }

  function dense(x, W, b) {
    var out = b.slice();
    for (var i = 0; i < x.length; i++) {
      var xi = x[i], Wi = W[i];
      if (!xi) continue;
      for (var j = 0; j < out.length; j++) out[j] += xi * Wi[j];
    }
    return out;
  }
  function softmax(z) {
    var m = Math.max.apply(null, z), e = z.map(function (v) { return Math.exp(v - m); });
    var s = e.reduce(function (a, b) { return a + b; }, 0);
    return e.map(function (v) { return v / s; });
  }
  function forward(x) {
    var M = model.model;
    var z = x.map(function (v, i) { return (v - model.mu[i]) / model.sd[i]; });
    if (M.kind === 'softmax') return softmax(dense(z, M.W, M.b));
    var h = dense(z, M.W1, M.b1).map(function (v) { return v > 0 ? v : 0; });
    return softmax(dense(h, M.W2, M.b2));
  }

  function probs(sheet) {
    if (!model) return null;
    return ML.columns.columns(sheet).X.map(forward);
  }
  function propose(sheet) {
    if (!model) return null;
    var d = ML.columns.columns(sheet), P = d.X.map(forward), A = ML.columns.assign(P);
    if (!A.name || !A.qty || !A.price || !A.sum) return null;
    A.headerRow = d.header >= 0 ? d.header + 1 : 0;
    return A;
  }

  ML.layoutModel = {
    set: set, ready: function () { return !!model; }, probs: probs, propose: propose,
    MIN_SCORE: MIN_SCORE, MIN_ROWS: MIN_ROWS
  };
})(S);
