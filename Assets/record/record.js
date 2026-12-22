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

function hours(n) {
  const v = Number(n) || 0;
  // "12 h", with the space: the number is written in the hand and the unit is printed, so they are two marks
  // rather than one word.
  return v > 0 && v < 2000000000 ? v + ' h' : '';
}

/** The vial, or the frame with the letter in it when there is no item to show a picture of. Smaller in the
    resting card, where it shares a line instead of heading a record. */
function budNode(row, any, rest) {
  if (any) return el('div', 'rec-any', 'X');
  const small = rest ? ' small' : '';
  if (row.icon === false) return el('div', 'rec-mark' + small, initials(row.name || row.id));
  return img('rec-bud' + small, 's1://icon/' + row.id);
}

/** The head block every state shares: picture, name, one line under it. In the resting card the name is
    written smaller, because it shares the block with the line that says which field it belongs to.

    ANSWERS THE NAME'S COLUMN, not the block: the effect pills are written under the name and have to start
    where it does, which they cannot do from outside it. */
function recTop(box, row, any, sub, rest) {
  const top = el('div', 'rec-top' + (rest ? ' spaced' : ''));
  top.appendChild(budNode(row, any, rest));

  const id = el('div', 'rec-id');
  const wide = letters(row && (row.name || row.id));
  const name = 'rec-name' + (wide > 23 ? ' longer' : rest ? ' small' : wide > 17 ? ' long' : '') + (any ? ' dim' : '');
  id.appendChild(el('div', name, any ? say((row && row.name) || 'Any') : (row.name || row.id)));
  if (sub) id.appendChild(el('div', 'rec-sub', sub));
  top.appendChild(id);

  // ONLY IN THE RESTING CARD. On the record it hung in the far top corner of the sheet, a gold mark with
  // nothing beside it - the grid already stars the tile the pointer is on, and saying it twice on one screen
  // reads as a stray. In the resting card it belongs: that block is the state of the field, and whether the
  // field's own seed is a favourite is part of it.
  if (rest && !any && row.fav) top.appendChild(img('rec-star', 'star.png'));

  box.appendChild(top);
  return id;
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

  row.appendChild(el('div', 'cross-x', 'x'));

  const b = el('div', 'parent');
  b.appendChild(el('div', 'parent-k', say('PARENT')));
  b.appendChild(el('div', 'parent-v', parts[1]));
  row.appendChild(b);

  box.appendChild(row);
}

/** BUDS / TIME / VALUE / TIER, in four equal cells. A cell with no number says so with a dash rather than
    disappearing - four cells that move about are harder to read than one that is empty. */
function cellsNode(box, row) {
  const cells = el('div', 'cells');

  const four = [
    [say('BUDS'), row.yield ? String(row.yield) : '-'],
    [say('TIME'), hours(row.growth) || '-'],
    [say('VALUE'), money(row.value) || '-'],
    [say('TIER'), row.tier ? String(row.tier) : '-'],
  ];

  for (const [k, v] of four) {
    const cell = el('div', 'cell');
    cell.appendChild(el('div', 'cell-k', k));
    cell.appendChild(el('div', 'cell-v', v));
    cells.appendChild(cell);
  }

  box.appendChild(cells);
}

function draw() {
  const box = $('sheet');
  box.replaceChildren();
  if (!now) return;

  // ---- hovered: the full record of whatever the pointer is on
  const row = now.row;
  if (!now.rest) {
    const id = recTop(box, row, false, now.sub);

    // Chunked in script like every other row of things on this page: there is no flex-wrap here, and a strain
    // with eight effects would otherwise run off the sheet and be clipped without a mark to say so. Chunked
    // against the NAME'S column rather than the sheet, because that is where they stand.
    if (row.effects && row.effects.length) {
      const room = now.room;
      let line = null;
      let used = 0;
      for (const e of row.effects) {
        const w = dchipWidth(e);
        if (!line || used + w > room) {
          line = el('div', 'pill-row');
          id.appendChild(line);
          used = 0;
        }
        line.appendChild(el('span', 'pill', cap(e)));
        used += w + 6;
      }
    }

    box.appendChild(img('rec-rule', 'rule.png'));

    crossNode(box, row.note);
    cellsNode(box, row);

    // The rest of what is known, under the numbers rather than instead of them. Same rule as ever: no value,
    // no row - and whatever the registering mod answered goes last, so it cannot push the game's own facts off
    // the top of the sheet.
    fact(box, say('PRODUCT'), row.product);
    fact(box, say('TYPE'), row.drug);
    fact(box, say('BUY'), money(row.buy));
    if (row.disc === false) fact(box, say('DISCOVERED'), say('not yet'));
    for (const extra of row.facts || []) fact(box, extra.k, extra.v);
    return;
  }

  // ---- resting, and the Any state, which is the same block with a dashed frame instead of a picture
  //
  // Resting says what the FIELD holds, not what the pointer last touched: with nothing hovered the useful
  // question is "what is this pot set to", and the answer was previously nowhere on the screen.
  const isAny = now.any;

  // Boxed, so it reads as the state of the field rather than as the record of a seed. The frame is empty when
  // nothing is planted, the same way the Any tile is.
  const card = el('div', 'rec-card' + (isAny ? ' any' : ''));
  card.appendChild(el('div', 'rec-head', now.owner));
  recTop(card, row, isAny, now.sub, true);
  box.appendChild(card);

  box.appendChild(el('div', 'rec-gap', say('Point at a seed to read it here.')));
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
