/*
  THE RECORD OF ONE SEED, on the second sheet of the pad.

  A page of its own, so that filling it does not rebuild the list beside it - see renderSheet in clipwise/app.js,
  which sends everything that is drawn here. The mod passes it on as `record.show`.
*/

let now = null;

/** One "LABEL value" line, and only when there is a value. A record that promises a field and shows nothing
    under it is worse than a shorter record. */
function fact(box, key, value) {
  if (value === null || value === undefined || value === '') return;
  const line = el('div', 'fact');
  line.appendChild(el('span', 'fact-k', key));
  line.appendChild(el('span', 'fact-v', String(value)));
  box.appendChild(line);
}

/** One line of the record: an icon, what it is, the value at the far end. */
function stat(box, icon, key, value, tight) {
  if (!value) return;
  const cls = tight ? ' tight' : '';
  const line = el('div', 'stat' + cls);
  line.appendChild(img('stat-icon' + cls, icon));
  line.appendChild(el('div', 'stat-k' + cls, key));
  line.appendChild(el('div', 'stat-v' + cls, value));
  box.appendChild(line);
}

/** The picture, the name and one line under it. Answers the name's column, where the effects go. */
function recTop(box, row, any, sub) {
  const top = el('div', 'rec-top');

  const bud = el('div', 'rec-bud');
  if (any) bud.appendChild(img('rec-cross', 'cross.png'));
  else if (row.icon === false) bud.appendChild(el('div', 'rec-mark', initials(row.name || row.id)));
  else bud.appendChild(img('rec-img', 's1://icon/' + row.id));
  top.appendChild(bud);

  const id = el('div', 'rec-id');
  const name = any ? say(row.name || 'Any') : String(row.name || row.id).replace(/\s+seeds?$/i, '');
  const wide = letters(name);
  id.appendChild(el('div', 'rec-name' + (wide > 26 ? ' longer' : wide > 13 ? ' long' : ''), name));
  if (sub) id.appendChild(el('div', 'rec-sub', sub));
  top.appendChild(id);

  box.appendChild(top);
  return id;
}

/** The effects under the name, cut into rows here because there is no flex-wrap. */
function pillsNode(id, effects) {
  let line = null;
  let used = 0;
  for (const e of effects || []) {
    const w = dchipWidth(e);
    if (!line || used + w > now.room) {
      line = el('div', 'pill-row');
      id.appendChild(line);
      used = 0;
    }
    line.appendChild(el('span', 'pill', cap(e)));
    used += w + 6;
  }
}

/** The two parents of a cross, as the mod wrote them: "A x B". A vanilla seed has no note and gets no cells. */
function crossNode(box, note) {
  if (!note) return;

  const parts = String(note).split(/\s+[xX]\s+/);
  if (parts.length !== 2) { fact(box, say('CROSS'), note); return; }

  const row = el('div', 'cross');

  const a = el('div', 'parent');
  a.appendChild(el('div', 'parent-k', say('PARENT')));
  a.appendChild(el('div', 'parent-v', parts[0]));
  row.appendChild(a);

  row.appendChild(img('cross-x', 'cross.png'));

  const b = el('div', 'parent');
  b.appendChild(el('div', 'parent-k', say('PARENT')));
  b.appendChild(el('div', 'parent-v', parts[1]));
  row.appendChild(b);

  box.appendChild(row);
}

/** What the pointer is on, or what the field holds while it is on nothing. */
function draw() {
  const box = $('sheet');
  box.replaceChildren();
  if (!now) return;

  const row = now.row;
  if (now.rest) box.appendChild(el('div', 'rec-head', now.owner));

  const id = recTop(box, row, now.any, now.sub);
  if (!now.any) pillsNode(id, row.effects);
  box.appendChild(img('rec-rule', 'rule.png'));

  if (now.any) {
    box.appendChild(el('div', 'rec-hint', say('Point at a seed to read it here.')));
    return;
  }

  // A bred seed has parents and its mod's own facts as well, so its lines stand closer together.
  const facts = row.facts || [];
  const tight = !!row.note || facts.length > 0;

  crossNode(box, row.note);
  stat(box, 'buds.png', cap(say(row.harvest || 'buds')), row.yield ? String(row.yield) : '', tight);
  stat(box, 'time.png', say('Growth time'), hours(row.growth), tight);
  stat(box, 'value.png', say('Sells for'), money(row.value), tight);
  stat(box, 'buy.png', say('Seed price'), money(row.buy), tight);
  stat(box, 'type.png', say('Type'), row.drug, tight);
  if (row.disc === false) fact(box, say('DISCOVERED'), say('not yet'));
  for (const extra of facts) fact(box, extra.k, extra.v);
}

function show(text) {
  if (!text) return;
  try {
    now = JSON.parse(text.substring(text.indexOf('\n') + 1));
  } catch (err) {
    console.error('record.show was not JSON: ' + err.message);
    return;
  }

  $('pageR').style.width = now.w + 'px';
  if (now.h > 0) {
    // As tall as the sheet it lies on. The dock under it belongs to the other page and has to stay clickable.
    $('sheet').style.flex = 'none';
    $('sheet').style.height = now.h + 'px';
  }
  draw();
}

s1.on('record.show', show);

/* One step of the pad's fold. What is built while the sheet is folded is clipped to the folded width, so it is
   drawn again when the sheet lies open. */
let lying = false;

s1.on('record.fold', (value) => {
  const k = Number(value) || 0;
  $('pageR').style.transform = k < 1 ? 'scaleX(' + k.toFixed(3) + ')' : '';
  if (k >= 1 && !lying) { $('pageR').className = 'page right bare'; draw(); }
  lying = k >= 1;
});

show(s1.call('record.get'));
