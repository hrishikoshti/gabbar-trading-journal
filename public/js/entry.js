import { $, esc, icon, cash, num, pct, bar } from './ui.js';
import { groups, coverage, sizePlan, total, threshold, cutoff } from './setup.js';
import { arrive } from './kinetics.js';
import { play } from './sound.js';

function playbook(list) {
  return groups.map(([name, glyph, entries]) => {
    const items = Object.entries(entries);
    const count = items.filter(([k]) => list?.[k]).length;
    return `<section class="check-group">
      <h3>${icon(glyph, 17)} ${esc(name)} <span>${count} / ${items.length}</span></h3>
      <div>${items.map(([k, label]) => list
        ? `<span class="${list[k] ? 'gain' : ''}">${list[k] ? '✓' : '–'} ${esc(label)}</span>`
        : `<label><input type="checkbox" name="${k}"><span>${esc(label)}</span></label>`
      ).join('')}</div>
    </section>`;
  }).join('');
}
export function savedSetup(list) {
  const s = coverage(list);
  if (s) return `<details><summary>Entry playbook · ${s.count}/${total} · ${pct(s.percent)} · ${pct(s.tier)} tier</summary>${playbook(list)}</details>`;
  const legacy = { stage2: 'Stage 2 uptrend', vcp: 'Tight VCP contraction', volume: 'Volume dry-up/surge', rs: 'High relative strength' };
  return `<p>Unscored entry · ${Object.entries(legacy).filter(([k]) => list?.[k]).map(([, v]) => '✓ ' + v).join(' · ') || 'No full playbook recorded'}</p>`;
}
const planField = (id, title, fees = false) => `<label>${title} ₹<input id="plan-${id}" type="number" step="0.0001"
  min="${fees ? 0 : 0.0001}" ${fees ? '' : 'required'}></label>`;
export function entryFlow(details) {
  return `<div class="quality" style="--threshold:${threshold}%">
    <div class="between"><div class="quality-title">Setup quality <strong aria-live="polite"></strong></div>
      <button type="button" class="primary" data-step="1">Size position ${icon('right', 16)}</button>
      <button type="button" data-step="0" hidden>Edit checks</button>
    </div>
    ${bar(0)}
    <div class="between"><span class="quality-note"></span><b></b></div>
  </div>
  <section class="entry-step" tabindex="-1">
    <div class="step-heading"><em>01 / 03</em><h3>The playbook</h3></div>
    <small>Tick each condition the stock meets. The risk tier moves from 0.5% to 1% at ${cutoff} of ${total} checks.</small>
    ${playbook()}
    <button type="button" class="primary submit" data-step="1">Size position ${icon('right')}</button>
  </section>
  <fieldset class="entry-step" tabindex="-1" disabled hidden>
    <div class="step-heading"><em>02 / 03</em><h3>Position size calculator</h3></div>
    <div class="size-context"></div>
    <div class="fields plan-fields">${planField('price','Planned fill')}${planField('stop','Initial stop')}${planField('fees','Entry fees', true)}</div>
    <div class="plan-results" aria-live="polite"></div>
    <small>Whole shares, rounded down. Entry fees count against risk and cash. Assumes a fill at the stop, before exit costs and slippage.</small>
    <button type="button" class="primary submit" id="apply-size" disabled>Use size ${icon('right')}</button>
    <button type="button" class="link" data-step="2">Record actual fill manually ${icon('right', 15)}</button>
  </fieldset>
  <fieldset class="entry-step" tabindex="-1" disabled hidden>
    <div class="step-heading"><em>03 / 03</em><h3>Trade details</h3><button type="button" data-step="1">Recalculate</button></div>
    <div class="actual-plan"></div>
    ${details}
  </fieldset>`;
}
const stat = (label, value) => `<div><small>${label}</small><strong>${value}</strong></div>`;
export function wireEntry(form, { rules, analytics }, update) {
  const steps = [...form.querySelectorAll('.entry-step')];
  const quality = $('.quality', form);
  const inputs = [...form.querySelectorAll('.plan-fields input')];
  const apply = $('#apply-size', form);
  const plannedValues = () => inputs.map(x => x.id === 'plan-fees' && !x.value ? 0 : x.valueAsNumber);
  let step = 0, plan;
  function change(next) {
    const direction = Math.sign(next - step);
    if (next === 2) {
      const [price, stop, fees] = plannedValues();
      form.calculator = inputs.every(x => x.validity.valid) && price > stop ? { price, stop, fees } : null;
    }
    if (step === 2 && next === 1) {
      const fields = form.elements;
      const actual = [fields.price.value, fields.initial_stop.value, fields.fees.value];
      if (actual[0] && actual[1]) inputs.forEach((input, i) => input.value = actual[i] || '0');
    }
    step = next;
    steps.forEach((page, i) => {
      page.hidden = i !== step;
      if (page.tagName === 'FIELDSET') page.disabled = page.hidden;
    });
    for (const b of quality.querySelectorAll('button')) b.hidden = +b.dataset.step !== (step ? 0 : 1);
    update();
    form.closest('.body').scrollTop = 0;
    steps[step].focus({ preventScroll: true });
    arrive(steps[step], direction, 'card');
    play('tab', direction);
  }
  form.querySelectorAll('[data-step]').forEach(b => b.onclick = () => change(+b.dataset.step));
  apply.onclick = () => {
    if (!plan.qty || !inputs.every(input => input.reportValidity())) return;
    const fields = form.elements;
    [fields.price.value, fields.initial_stop.value, fields.fees.value] = inputs.map(x => x.value);
    fields.qty.value = plan.qty;
    change(2);
  };
  form.addEventListener('keydown', e => {
    if (step === 1 && e.key === 'Enter' && inputs.includes(e.target)) {
      e.preventDefault();
      apply.click();
    }
  });
  return (data, issues) => {
    const { count, percent, tier } = coverage(data.checklist);
    const high = count >= cutoff;
    const values = step === 2 ? [data.price, data.initial_stop, data.fees] : plannedValues();
    plan = sizePlan(tier, rules, analytics, ...values);
    $('.quality-title strong', form).textContent = pct(percent) + ' · ' + count + '/' + total;
    $('.track i', quality).style.width = percent + '%';
    quality.classList.toggle('below', !high);
    $('.quality-note', quality).textContent = high ? 'Coverage ≥ ' + threshold + '%' : 'Low coverage · under ' + threshold + '%';
    $('b', quality).textContent = pct(tier) + ' tier · ' + cash(plan.budget) + ' budget';
    if (step === 0) {
      for (const group of steps[0].querySelectorAll('.check-group')) {
        $('h3 span', group).textContent = group.querySelectorAll(':checked').length + ' / ' + group.querySelectorAll('input').length;
      }
      return false;
    }
    if (step === 1) {
      $('.size-context', form).innerHTML = stat('Account', cash(rules.account_capital)) +
        stat('Trade cap', pct(plan.rate)) + stat('Heat left', cash(plan.heat)) + stat('Cash available', cash(plan.available));
      const valid = inputs.every(x => x.validity.valid);
      apply.disabled = !valid || !plan.qty;
      const msg = !valid ? 'Enter a positive fill and stop, plus any entry fees.' :
        plan.qty === null ? 'The initial stop must be below the fill.' :
        !plan.qty ? 'No whole share fits within the current limits.' :
        100 * plan.gap / values[0] > rules.max_stop_pct ? 'Stop exceeds the ' + pct(rules.max_stop_pct) + ' distance cap.' : '';
      $('.plan-results', form).innerHTML = `<div><small>Suggested shares</small><strong>${valid && plan.qty != null ? num(plan.qty) : '—'}</strong></div>
        <div>${valid && plan.qty !== null ? `<b>${cash(plan.risk)} at risk · ${cash(plan.cost)} cost</b>
        <small>₹${num(plan.gap, 4)} per share · ${plan.limit} limits size</small>` : ''}
        ${msg ? `<span class="warn">${msg}</span>` : ''}</div>`;
      return false;
    }
    const risk = plan.qty == null ? null : data.qty * plan.gap + data.fees;
    $('.actual-plan', form).textContent = risk == null ? 'Enter the actual fill and stop to check your size.' :
      `${num(plan.qty)} shares suggested · ${plan.limit} · ${cash(risk)} at risk incl. entry fees`;
    if (plan.qty != null && data.qty > plan.qty)
      issues.push('Quantity exceeds the suggested size of ' + num(plan.qty) + ' shares.');
    return true;
  };
}
