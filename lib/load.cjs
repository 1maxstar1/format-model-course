/*
 * The browser modules of lib/ are plain scripts that hang everything off one global `S` (the way the program loads
 * them). This builds that global in Node.
 *
 *   const S = require('./load.cjs')();          // S.ml.columns, S.ml.layoutModel
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = function load() {
  const ctx = vm.createContext({ console, Math, JSON, Object, Array, String, Number, Boolean, isFinite });
  for (const f of ['layout-columns.js', 'layout-model.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), ctx, { filename: f });
  }
  return vm.runInContext('S', ctx);
};
