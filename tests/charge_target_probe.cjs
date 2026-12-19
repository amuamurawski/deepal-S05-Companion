/* Helper of test_charge_target_consumers.py (not a test of its own): runs the frontend's Charge Target helpers
   (source/ui/ui-tools.js, loaded as they are in the card bundle) for the contracts given on stdin and prints the answers
   as JSON, so the Python test can compare them with the backend policy. No browser, no Home Assistant. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'source', 'ui', 'ui-tools.js'), 'utf8');
const UI = vm.runInNewContext(src + '\n;UI', {});
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const answer = (contract) => {
  const policy = contract === null ? undefined : contract, out = { values: {}, invalid: {} };
  for (let v = 0; v <= 100; v++) {
    out.values[v] = {
      acts: UI.chargeTargetValue(v, policy), valid: UI.chargeTargetValid(v, policy), legacy: UI.chargeTargetLegacy(v, policy),
      snap: UI.chargeTargetSnap(v, policy), up: UI.chargeTargetStep(v, 1, policy), down: UI.chargeTargetStep(v, -1, policy),
      slider: UI.chargeTargetSliderValue(v, policy),
    };
  }
  for (const [name, raw] of Object.entries(input.invalid)) {
    out.invalid[name] = { acts: UI.chargeTargetValue(raw, policy), valid: UI.chargeTargetValid(raw, policy), legacy: UI.chargeTargetLegacy(raw, policy) };
  }
  out.offPos = UI.chargeTargetOffPos(policy);
  out.policy = UI.chargeTargetPolicy(policy);
  out.snapRange = {};
  for (let raw = 0; raw <= 1000; raw++) out.snapRange[raw / 10] = UI.chargeTargetSnap(raw / 10, policy);
  return out;
};
process.stdout.write(JSON.stringify({ contracts: input.contracts.map(answer) }));
