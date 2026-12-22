/*
  The picker, in two shapes.

  A FIELD picker is a pad: vanilla's own seed card is the top sheet, and the next sheet hangs off its perforated
  edge and lies past the right edge of the board.

  A SLOT FILTER is ONE sheet - vanilla's card and nothing else, because that mode builds a list of hundreds of
  items and the second sheet is a record that has to be laid out again on every hover. See `solo` and
  `soloShell`.

  Wire format is deliberately flat: `picker.view` answers one JSON object, `picker.pick` takes one item id,
  `picker.fav` stars one, `picker.back` closes without choosing. Everything else - what was typed, which filter
  is on - is the page's own business and never crosses the bridge, so a keystroke costs nothing on the C# side.

  s1.call is SYNCHRONOUS and returns a string. An empty string means no handler or a handler that threw, and
  both are states this page has to survive: it draws the empty case rather than throwing on JSON.parse.

  NO SYMBOL GLYPHS ANYWHERE. Anything outside Latin-1 comes out as a box in the game's font, so a star is a
  picture, a cross is the letter X and an ellipsis is three full stops.

  TILES, NOT ROWS, because this replaces the game's own seed page and that page is a grid. A tile is square,
  sized so that five of them fill the sheet, and holds a picture; everything a row used to say - the parents,
  the tier, the effects, the numbers - is on the record on the facing sheet, which stays put instead of
  following the pointer.
*/

const $ = (id) => document.getElementById(id);

/** The text in the player's language, from Localization/<code>.json in this bundle. The English text is the key. */
const say = (text, ...values) => t(text, ...values);

/** How many letters wide a text is. The widths below are estimated per letter, and a Chinese or Japanese sign is
    about twice as wide as a Latin one. */
function letters(text) {
  let n = 0;
  for (const c of String(text || '')) n += c.charCodeAt(0) >= 0x2e80 ? 1.9 : 1;
  return n;
}

/*
  THE GRID IS VANILLA'S GRID, MEASURED, NOT DIVIDED OUT OF THE ROOM.

  The card this page replaces lays its options out with a GridLayoutGroup: cell 74x74, spacing 0, padding 0,
  starting 25 in from the left edge of a 420 card. Inside each cell sits a 69x69 outline - 2.5 of bare paper on
  every side - and a 60x60 icon. A tile HERE is that outline, so a tile plus a gap is one of the game's cells.

  A FIXED TILE, AND THE COLUMNS DIVIDED OUT INSTEAD. It used to be the other way round: five columns fixed and
  the size divided out of whatever sheet the mod measured, which put 62px tiles on vanilla's own card and 74s
  nowhere. The game does the opposite - its cell never changes size, and a wider box simply holds more of them
  (its constraint is Flexible). So does this: 69 everywhere, and `gridCols` counts how many fit. That matters
  off the clipboard, where the mod has nothing to measure and falls back to a wider page
  (SurfacePicker.FallbackWidth) - a slot filter is reached from a shelf, so for that mode it is the normal case.
*/
let PER_ROW = 5;
const PER_ROW_MIN = 5;

/* Vanilla's outline: 69 of tile and 5 of gap make one 74 cell. */
const TILE = 69;
const TILE_GAP = 5;

/* The outline's own stroke, 3.4px (the sprite is sliced at 102/512 with a pixelsPerUnitMultiplier of 30). A box
   is measured border-box here, so what is left inside a tile for the picture is TILE - 2 * TILE_INK. */
const TILE_INK = 3.4;

/* The first cell's 2.5 of bare paper, which is `.line`'s own left margin: the cells start at vanilla's 25 and
   the outlines inside them at 27.5. */
const GRID_INSET = 2.5;

/* What a tier heading is set in from its section. The TILES under it are not set in with it - at a 74 cell
   there is nothing left over to indent them by, see `.line`. */
const TIER_INDENT = 14;

/* The side padding of each page, from app.css. The mod sends the page widths; what is left after the padding
   is the only width this script can lay anything out against. */
const PAD_LEFT = 40;    // .page.left  - 25 + 15, vanilla's own inset less the 10 `.list` keeps for the bar
const PAD_RIGHT = 54;   // .page.right - 32 + 22, the left one clearing the other half of the crease

/* `.list`'s own right padding. The scroll bar is painted OVER the content rather than laid out beside it, so
   without this the bar sits on every section count and on the last column of every line. Anything laid out
   inside the list is divided out of the room that is left, not out of the whole sheet. */
const LIST_PAD = 10;

/* The header vial on the facing sheet and the gap after it, from `.rec-bud` / `.rec-top`. The pills stand in
   the name's column, so what is left beside the vial is the width they are chunked against. */
const BUD_W = 72;
const BUD_GAP = 16;

let view = {
  title: 'Select', tabs: [], rows: [], none: null, added: 'Added by mods', tags: [],
  w: 840, h: 620, pageW: 420, pageRW: 420, gap: 0,
};

let query = '';

/*
  TWO MODES, AND THEY ARE NOT THE SAME SCREEN.

  A FIELD picker chooses one seed and closes, and it is a pad: vanilla's card plus a second sheet carrying the
  record of whatever the pointer is on.

  A SLOT FILTER builds a list. It stays open while items go on and come off, it runs to three hundred items and
  more, and the record sheet is the single most expensive thing on the page - a document write is the whole page
  rebuilt on the mod's side, so every hover paid for one. On one sheet it does not exist, the opening fold does
  not run, and what is left is exactly vanilla's own card at vanilla's own size.

  `mode` decides the CONTROLS (tick boxes, no stars, no favourites); the width the mod measured decides the
  GEOMETRY. They agree - SurfacePicker sends `pageRW: 0` in filter mode - but each is read where it belongs, so
  neither can silently answer for the other.
*/
function filtering() { return view.mode === 'filter'; }
function solo() { return !(view.pageRW > 0); }

/** One flat A-Z grid instead of a group per class. The way out for a player who knows the name and not the
    class it was filed under - see filterChips. */
let flat = false;

/*
  Filters are independent toggles, not one choice out of a list, because that is what they were before this
  screen was rebuilt: a player who wants their favourites of one tier picks both. `tags` is what the effect
  chips in the dock write into.
*/
let f = { fav: false, hidden: false, fx: [], tags: [] };

/*
  ONE SORT, AND TIER IS NO LONGER ONE OF ITS MODES.

  Ordering the tier groups and ordering the tiles inside them are two different questions, and as one chip they
  could not both be answered: picking "tier down" gave up A-Z. So the tier order moved to its own control in
  the section head and these are what is left. Index 0 keeps the order the mod supplied, which is the only
  order that means anything to the mod that supplied it.
*/
const SORTS = ['Sort: default', 'Sort: A-Z', 'Sort: yield', 'Sort: growth', 'Sort: value'];
let sort = 0;

/* Tier groups inside a mod's section, and which way round they run. Both are the player's and are kept on the
   C# side - see remember(). */
let tierGroups = true;
let tierDesc = false;

/* Has the opening effect run. False for exactly one render - the one it starts from. */
let opened = false;

/* The sheet is folding back and the surface goes when it lands. Everything that would write to the document
   stands down while this is true: one write is a whole page rebuilt (405ms at two hundred seeds), which lands
   as a hole in the middle of a 300ms effect - see shut(). */
let closing = false;

/* ---- sounds and small movements ------------------------------------------------------------------------- */

/** One of the game's own sounds, by the name the mod knows it under - see PickerSounds. */
function sound(name) { s1.call('picker.sound', name); }

/* How many times slower everything moves. 1, unless the test kit asks for more to photograph a movement. */
let pace = 1;
s1.on('picker.pace', (value) => { pace = Number(value) || 1; });

/* One step of a movement. Every movement on this page is a run of inline `transform` writes, because that is the
   only write the engine answers by repainting a single box - see foldSheet. */
const STEP_MS = 21;

/** Run `draw(k)` with k from just above 0 to exactly 1 over `ms`, then `done`. */
function move(ms, draw, done) {
  const steps = Math.max(2, Math.round(ms / STEP_MS));
  let step = 0;
  const timer = setInterval(() => {
    step++;
    draw(step / steps);
    if (step < steps) return;
    clearInterval(timer);
    if (done) done();
  }, STEP_MS * pace);
}

/** 0 at both ends and 1 in the middle: there and back in one movement. */
function arc(k) { return Math.sin(Math.PI * k); }

/* The tile the pointer last ticked on. A rebuild raises the pointer's enter again and crossing from the picture
   onto its star raises another; neither is a new tile. */
let tickedAt = -1;

function tickFor(slot) {
  if (tickedAt === slot) return;
  tickedAt = slot;
  sound('tick');
}

/** The star nodes on the page by item id - a starred seed is drawn twice. Thrown away with the grid. */
let starAt = {};

/** A star that was just set jumps once, on every copy of the seed. */
function popStar(id) {
  const nodes = starAt[id];
  if (!nodes) return;
  move(190, (k) => {
    if (starAt[id] !== nodes) return;
    for (const node of nodes) node.style.transform = k < 1 ? 'scale(' + (1 + 0.8 * arc(k)).toFixed(3) + ')' : '';
  });
}

/*
  THE CHOICE IS CIRCLED, THEN THE PAD FOLDS SHUT.

  The mod writes the choice to the field the moment it is told, so nothing that happens to the movement can lose
  it, and then keeps the picker up until the fold calls back.

  The ring is already on the tile's line, scaled to nothing - see ringNode - so circling costs two repaints a step
  and no rebuild.
*/
const MARK_MS = 170;
const MARK_HOLD_MS = 60;

function choose(id, tile, at) {
  if (closing) return;
  if (s1.call('picker.choose', id) !== 'ok') return;

  closing = true;
  dropHover();
  hideTip(slipAt);
  sound('mark');

  move(MARK_MS, (k) => {
    const near = 1 - Math.pow(1 - k, 3);
    tile.style.transform = k < 1 ? 'scale(' + (1 + 0.12 * arc(k)).toFixed(3) + ')' : '';
    if (at.ring) {
      at.ring.style.transform = 'translate(' + at.col * (TILE + TILE_GAP) + 'px, 0px) rotate('
        + (-70 * (1 - near)).toFixed(1) + 'deg) scale(' + (0.55 + 0.45 * near).toFixed(3) + ')';
    }
  }, () => setTimeout(() => { closing = false; shut(); }, MARK_HOLD_MS * pace));
}

/** The pointer's queued answer is cancelled, not just ignored: it ends in a page rebuild, which would land in the
    middle of a movement - see hoverCatchUp. */
function dropHover() {
  if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = 0; }
  hoverWant = null;
}

/* ---- the wire ------------------------------------------------------------------------------------------ */

function load() {
  const raw = s1.call('picker.view');
  if (!raw) return;
  try {
    view = JSON.parse(raw);
  } catch (err) {
    console.error('picker.view was not JSON: ' + err.message);
    return;
  }

  // Opened the way it was left. These are the player's settings, kept on the mod's side.
  sort = view.sort || 0;
  pace = view.pace || 1;
  f.fav = !!view.onlyFav;
  tierGroups = view.group !== false;
  tierDesc = !!view.dir;

  // 5 and 6 were "tier up" and "tier down" while the sort chip still owned them. A stored one means the player
  // asked for a tier order, so it is carried across to the control that owns it now rather than dropped.
  if (sort === 5) { tierGroups = true; tierDesc = false; sort = 0; }
  else if (sort === 6) { tierGroups = true; tierDesc = true; sort = 0; }
  if (sort < 0 || sort >= SORTS.length) sort = 0;
}

/** Push the settings that outlive one open back to the mod. */
function remember() {
  // The third field is the discovered filter, which this page no longer has - the mod still stores it, so it
  // is sent back unchanged rather than silently turned off for anybody using the other picker.
  s1.call('picker.state',
    sort + '|' + (f.fav ? 1 : 0) + '|' + (view.onlyDisc ? 1 : 0)
    + '|' + (tierGroups ? 1 : 0) + '|' + (tierDesc ? 1 : 0));
}

/* ---- filtering and sorting ------------------------------------------------------------------------------ */

/** A name with everything taken out that two mods can write differently: "Long faced", "long-faced" and
    "LongFaced" are one effect. */
function plain(name) {
  return String(name || '').toLowerCase().replace(/[\s_'-]+/g, '');
}

/** Whether this row carries an effect, however either side spelled it. */
function hasEffect(row, name) {
  const want = plain(name);
  return (row.effects || []).some((e) => plain(e) === want);
}

function visible() {
  const q = query.trim().toLowerCase();

  let rows = (view.rows || []).filter((row) => {
    // The current selection is always reachable. Filtering it away would leave the player unable to see what
    // the field is even set to.
    if (row.sel) return true;

    if (!f.hidden && row.hidden) return false;
    if (f.fav && !row.fav) return false;

    // AND, not OR. Ticking two effects asks for a seed that has both - which is the question a breeder is
    // actually holding when they tick the second one.
    //
    // Matched without regard to spelling, because the same effect arrives written two ways: the game's own rows
    // report "long-faced" and a mod that fills the field itself writes "Long faced". One chip, either spelling.
    for (const fx of f.fx) if (!hasEffect(row, fx)) return false;
    for (const tag of f.tags) if ((row.tags || []).indexOf(tag) < 0) return false;

    if (!q) return true;
    return (
      (row.name || '').toLowerCase().indexOf(q) >= 0 ||
      (row.note || '').toLowerCase().indexOf(q) >= 0 ||
      (row.effects || []).some((e) => plain(e).indexOf(plain(q)) >= 0)
    );
  });

  if (sort > 0) rows = rows.slice().sort(compare);
  return rows;
}

function byName(a, b) {
  const an = (a.name || '').toLowerCase();
  const bn = (b.name || '').toLowerCase();
  return an < bn ? -1 : an > bn ? 1 : 0;
}

/** Ties always fall back to the name, so a sort is stable to look at rather than merely stable in memory. */
function compare(a, b) {
  let r = 0;
  switch (sort) {
    case 1: r = byName(a, b); break;
    case 2: r = (b.yield || 0) - (a.yield || 0); break;          // biggest first
    case 3: r = (a.growth || 0) - (b.growth || 0); break;        // fastest first
    case 4: r = (b.value || 0) - (a.value || 0); break;          // most valuable first
  }
  return r !== 0 ? r : byName(a, b);
}

/** First letter up, and nothing else touched. */
function cap(text) {
  const s = String(text || '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function el(kind, cls, text) {
  const node = document.createElement(kind);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function img(cls, src) {
  const node = document.createElement('img');
  node.className = cls;
  node.src = src;
  return node;
}

/* ---- the two pages --------------------------------------------------------------------------------------- */

/*
  The page is told how big it is, because it cannot ask.

  A surface answers layout coordinates and nothing about the viewport, so "how wide is half of me" has no answer
  here. The mod measured vanilla's own card in `SurfacePicker.Fit` and sent the numbers along, and this is where
  they land on the boxes. The two are equal by construction - the second sheet is the same sheet of paper - and
  that ceiling is applied on the C# side, where the measuring happens, so there is one place it can be got wrong.
*/
function shell() {
  const left = Math.round(view.pageW || 420);
  const right = Math.round(view.pageRW || left);

  $('pageL').style.width = left + 'px';

  // On the clipboard both pages lie on the game's own paper and draw none - see PaperSheet on the mod's side.
  $('pageL').className = 'page left' + (view.paper ? ' bare' : '');

  // There is no second sheet in filter mode and no node to write to - see soloShell.
  if (!solo()) $('pageR').style.width = right + 'px';
}

/*
  ONE SHEET, AND THE OTHER IS TAKEN OUT OF THE DOCUMENT RATHER THAN HIDDEN.

  Run once, after the view has arrived and before the first render.

  A hidden node is still a DOM node and still a cascade cost; a removed one is neither. The perforation alone is
  seventeen boxes whose entire job is to say that a second sheet hangs off this edge, and in this mode none does.

  What this buys, in the two units that matter on this page:
    - the record sheet is GONE, so a hover costs one page rebuild instead of two;
    - there is no fold to play, so the picker opens with ONE render instead of the two `flip` needs.

  THE PADDING IS THE SAME IN BOTH MODES NOW. It used to be widened here, because the 30px that cleared the fold
  was 30px the grid could have back and it bought five pixels on every tile. The tile no longer takes what is
  left over - it is vanilla's 69 either way - so the room a missing fold frees buys a COLUMN when there is one
  to be had, and nothing when there is not.
*/
function soloShell() {
  if (!solo()) return;

  const page = $('pageR');
  if (page) page.remove();
  const fold = $('foldL');
  if (fold) fold.remove();
  const perf = $('perf');
  if (perf) perf.remove();

  // Nothing is waiting for a fold, so the first render is the finished page.
  opened = true;
  foldAt = 1;
}

/** What is left of the top sheet after its own padding: the width everything on it is laid out against. */
function leftRoom() {
  return Math.round(view.pageW || 420) - PAD_LEFT;
}

/** What is left inside the scrolling list, which is everything the grid and its headings are laid out against. */
function listRoom() {
  return leftRoom() - LIST_PAD;
}

/** The same for the facing sheet. */
function rightRoom() {
  return Math.round(view.pageRW || view.pageW || 420) - PAD_RIGHT;
}

/** The room inside the record, which scrolls and so keeps the bar's column free like the list does. */
function sheetRoom() {
  return rightRoom() - LIST_PAD;
}

/** The width of the name's column on the facing sheet: the sheet, less the vial standing beside it. */
function recRoom() {
  return sheetRoom() - BUD_W - BUD_GAP;
}

/** The width a line of tiles is laid out in: the list, less the bare paper the first cell starts with. */
function gridRoom() {
  return listRoom() - GRID_INSET;
}

/** How many of vanilla's cells the sheet holds, never fewer than the design's five - see PER_ROW. A cell is a
    tile and a gap; the last one on the line needs no gap after it, which is what the addition is for. On a 420
    card this is 367.5 + 5 over 74, and the answer is 5. */
function gridCols() {
  return Math.max(PER_ROW_MIN, Math.floor((gridRoom() + TILE_GAP) / (TILE + TILE_GAP)));
}

/* ---- the filter chips ------------------------------------------------------------------------------------ */

/*
  CHIP WIDTHS ARE ESTIMATED, NOT MEASURED, and that is the only option here. There is no flex-wrap in this
  engine, so a row of chips either runs off the sheet or gets chunked in script - and chunking needs to know how
  wide each chip will be BEFORE it is laid out. `el.rect()` reports the last render, which is a frame too late.
  Six per em plus the padding matches the sheet's font closely enough that a row breaks one chip early at
  worst, and one chip early is invisible while one chip late is a word sliced in half at the edge of the board.
*/
const CHIP_PAD = 28;

function chipWidth(label) {
  return Math.round(letters(label) * 7.4) + CHIP_PAD;
}

function chip(row, label, on, act) {
  const button = el('button', 'chip' + (on ? ' on' : ''), label);
  button.addEventListener('click', () => { act(); render(); });
  row.push({ node: button, width: chipWidth(label) });
  return button;
}

/*
  A SLOT FILTER'S OWN CONTROLS, AND THEY ARE NOT THE SEED PICKER'S.

  Favourites, effects and hidden rows are the three questions a breeder asks of a seed catalogue. None of them
  is asked here: there are no stars in this mode, a lamp has no effects, and the dock those effect chips lived
  in was on the sheet that is gone. What is left is the two questions three hundred items actually raise - how
  is this ordered, and can I see all the class headings at once.
*/
function filterChips(rows) {
  const wanted = [];

  // BY CLASS IS THE DEFAULT, because that is the order the game's own filter grid uses and the order the
  // headings are. A-Z is the way out of it for somebody who knows the name and not the class.
  chip(wanted, flat ? say('Sort: A-Z') : say('Sort: class'), flat, () => { flat = !flat; });

  // Only while there are headings to fold. Eleven classes over 138 vanilla items is six sheets of scrolling;
  // folded, the same list is an index that fits on one.
  if (!flat) {
    const keys = drawnKeys(rows);
    const shut = keys.length > 0 && keys.every((k) => folded.has(k));
    chip(wanted, shut ? say('Unfold all') : say('Fold all'), shut, () => {
      for (const k of keys) { if (shut) folded.delete(k); else folded.add(k); }
    });
  }

  if (query) {
    chip(wanted, say('Clear'), false, () => {
      query = '';
      $('find').value = '';
      // A keystroke waiting for its render would otherwise land after this one and type the query back in.
      findWant = null;
    });
  }

  return wanted;
}

function renderChips(rows) {
  const box = $('chips');
  box.replaceChildren();

  const wanted = filtering() ? filterChips(rows || []) : seedChips();
  layoutChips(box, wanted);
}

function seedChips() {
  const wanted = [];

  chip(wanted, say('Favorites'), f.fav, () => { f.fav = !f.fav; remember(); });

  /*
    THERE IS NO VANILLA/BRED CHIP, AND THAT IS THE POINT OF THE SECTIONS.

    It used to cycle all -> vanilla -> bred, which is the split the grid already draws: the game's own seeds
    stand under "Vanilla seeds" and every mod has a heading of its own. A chip that hides one of two headings
    answers a question the headings answer better, and it cost the row the width that pushed Clear onto a
    second line.
  */

  // What the dock has ticked, said on the sheet the player is looking at. Clicking it clears them, which is the
  // only thing this chip could usefully do that the dock does not already do better.
  //
  // ALWAYS DRAWN, EVEN AT ZERO. Appearing only once something was ticked made the chip row change width the
  // moment a filter went on, which moved `Favorites` under the pointer - and the row is where a player looks to
  // find out whether a filter IS on, so the one state worth showing is the one that was being hidden.
  const ticked = f.fx.length + f.tags.length;
  chip(wanted, ticked ? say('Effects') + ' ' + ticked : say('Effects'), ticked > 0,
       () => { f.fx.length = 0; f.tags.length = 0; });

  if (view.hiddenCount || f.hidden) {
    chip(wanted, say('Hidden') + ' (' + (view.hiddenCount || 0) + ')', f.hidden, () => { f.hidden = !f.hidden; });
  }

  // Only when something is actually on. A button that does nothing is worse than no button.
  if (f.fav || ticked || query || sort !== 0) {
    chip(wanted, say('Clear'), false, () => {
      // Emptied in place rather than replaced: the dock hands each chip the array it writes into, and a fresh
      // array would leave the chips of this render pointing at the old one.
      f.fav = false; f.fx.length = 0; f.tags.length = 0;
      sort = 0;
      query = '';
      $('find').value = '';
      // A keystroke waiting for its render would otherwise land after this one and type the query back in.
      findWant = null;
      remember();
    });
  }

  return wanted;
}

/** No flex-wrap in this engine, so the rows are cut here - see chipWidth for why the widths are estimated. */
function layoutChips(box, wanted) {
  const room = leftRoom();
  let row = null;
  let used = 0;
  for (const one of wanted) {
    if (!row || used + one.width > room) {
      row = el('div', 'chip-row');
      box.appendChild(row);
      used = 0;
    }
    row.appendChild(one.node);
    used += one.width + 6;   // the row's gap
  }
}

/* ---- the dock: effect filters ------------------------------------------------------------------------------ */

/** The tag groups a mod declared, as `prefix -> [tag]`, so `mod:effect/calming` becomes the "effect" list. */
function groups() {
  const out = new Map();

  for (const t of view.tags || []) {
    const cut = t.id.indexOf('/');
    const colon = t.id.indexOf(':');
    if (cut < 0 || colon < 0 || cut < colon) continue;

    const name = t.id.substring(colon + 1, cut);
    if (!out.has(name)) out.set(name, []);
    out.get(name).push(t);
  }

  return out;
}

/*
  WHAT THE CHIPS ARE, AND WHY THEY ARE NOT ONLY THE MOD'S TAGS.

  The drop-down this replaces was built from `view.tags` - the tags a MOD declared - so on a save with no
  strain catalogue installed the whole filter had nothing in it and hid itself. That is a filter that only
  exists for people who already have another mod, and the effects are the game's own data: every row already
  carries `effects`, vanilla seeds included.

  So the list is the union of the effects the rows actually have, and then any other group a mod declared
  after it. Nothing is invented and nothing is asked for over the bridge - both halves are already on the row.
*/
function filterDefs() {
  const out = [];

  // ONE CHIP PER EFFECT, NOT ONE PER SPELLING. The game's own rows report "calming" and a mod that fills the
  // field itself writes "Calming", so a case-sensitive list put both in the dock - the same filter twice, side
  // by side, each one ticking half the catalogue.
  const names = [];
  for (const row of view.rows || []) {
    for (const e of row.effects || []) {
      if (!names.some((n) => plain(n) === plain(e))) names.push(e);
    }
  }
  names.sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
  // Capitalised for the chip only. The game's own effect names arrive lowercase and a mod's tag labels do not,
  // so a dock built straight off the data read "calming, energizing, Refreshing, Sedating" - one filter, two
  // spellings. The value that is filtered on is untouched.
  for (const name of names) out.push({ key: 'fx:' + name, label: cap(name), list: f.fx, value: name });

  // Whatever else a mod files - a "flavour" group, a "source" group - gets its chip under the effects rather
  // than being dropped for not being the group this sheet was drawn for.
  for (const [name, list] of groups()) {
    if (name === 'tier') continue;   // tier is what the section head does, and having it twice is a filter fighting itself
    for (const t of list) {
      if (out.some((x) => x.key === 'tag:' + t.id)) continue;

      // A mod that tags its own strains "Calming" while the game already reports the effect "calming" was
      // getting TWO chips for one question, and ticking either of them answered it. The mod's spelling is the
      // nicer one, so it wins the label; the filter stays on the effect, which is the half that also works for
      // a vanilla seed.
      const same = out.find((x) => plain(x.label) === plain(t.label));
      if (same) { same.label = cap(t.label); continue; }

      out.push({ key: 'tag:' + t.id, label: t.label, list: f.tags, value: t.id });
    }
  }

  return out;
}

function dchipWidth(label) {
  return Math.round(letters(label) * 7.5) + 25;
}

function renderDock() {
  const box = $('fx');
  box.replaceChildren();

  const defs = filterDefs();
  if (defs.length === 0) { box.style.display = 'none'; return; }
  box.style.display = 'flex';

  const on = f.fx.length + f.tags.length;

  const head = el('div', 'dock-head');
  head.appendChild(el('div', 'dock-name', say('Filter by effect')));
  head.appendChild(el('div', 'dock-fill'));
  head.appendChild(el('div', 'dock-count', on ? say('{0} on', on) : say('none on')));
  box.appendChild(head);

  const rows = el('div', 'dock-rows');
  box.appendChild(rows);

  // There is no flex-wrap in this engine, so the rows are made rather than found.
  const room = rightRoom();
  let line = null;
  let used = 0;
  for (const def of defs) {
    const lit = def.list.indexOf(def.value) >= 0;
    const node = el('button', 'dchip' + (lit ? ' on' : ''), def.label);
    node.addEventListener('click', () => {
      const at = def.list.indexOf(def.value);
      if (at >= 0) def.list.splice(at, 1); else def.list.push(def.value);
      render();
    });

    const w = dchipWidth(def.label);
    if (!line || used + w > room) {
      line = el('div', 'dock-row');
      rows.appendChild(line);
      used = 0;
    }
    line.appendChild(node);
    used += w + 5;
  }
}

/* ---- the record on the facing sheet ------------------------------------------------------------------------ */

/*
  Which row the record is showing. Not bookkeeping - it is what stops the page rebuilding forever.

  Every DOM write rebuilds the page, and a rebuild destroys and recreates every box on it. The pointer has not
  moved, but the box under it is a NEW object, so uGUI raises its enter again, which fills the record, which
  writes to the DOM, which rebuilds. A probe listener counted about ten of those rounds a second with the
  pointer standing still.

  It is not only wasted work. uGUI raises a click only when the press and the release land on the SAME object,
  and while this runs the tile a player pressed is destroyed several times over before they let go - so no click
  is raised at all, nothing is picked, and nothing is logged either, since there was no click event to log. That
  is "I click a seed and nothing happens", and it needs nothing in the way to happen.

  So a request for the row that is already showing is answered with nothing at all.
*/
let shown = null;

/*
  WHICH TILE, not which seed.

  A starred seed is drawn TWICE - once under Favourites and once in its own tier group - and both tiles carry
  the same row object with the same id. Keyed by the row, "is this the hovered one" was true in both places at
  once, so pointing at the favourite lit its label AND the label of the copy further down the page.

  So a tile is numbered as it is built, in render order, and the number is what the hover is remembered by. It
  is stable across a rebuild - the same list builds the same tiles in the same order - which is what keeps the
  loop below closed: the tile the pointer is on comes back with the number it had.
*/
let shownAt = 0;

/** Handed to every tile as it is built - see `shownAt`. Reset per render, so the numbers are the positions. */
let slots = 0;

/*
  WHERE EACH TILE'S LABEL IS, BY SLOT: the node itself and the two numbers that place it.

  A HOVER MUST NOT REBUILD THE CATALOGUE. Two things change when the pointer moves to another tile - the record
  on the facing sheet and which line's label carries a word - and both are writes to nodes that already exist.
  Reaching them through `render()` meant `renderRows` opened with `replaceChildren`, so every tile on the page
  was thrown away and made again: a tile is three nodes, a starred seed is drawn twice, and several hundred seeds
  therefore cost a few thousand nodes rebuilt per tile crossed. This is the handle that makes the write
  targeted. Filled as the grid is built, thrown away with the grid.
*/
let tipAt = [];

/* Which slot's label carries the `up` class right now - on screen, or scaled away by hideTip and still up. Not
   the same question as `shownAt`: leaving the grid takes the slip off the screen and leaves the class where it
   was, and something has to know which node to put back. Reset with the grid, which hands out fresh nodes. */
let slipAt = 0;

/** The Any tile has no row of its own, so it points at this. Compared by identity, never by id. */
const ANY = { id: ' any', name: 'Any' };

/*
  EVERY TILE ON THE PAGE THAT SHOWS THE SAME ITEM, by item id. Only filled while building a slot filter's list.

  A LIST PER ID RATHER THAN ONE NODE, because an item can be on the page more than once and the two copies have
  to say the same thing about one filter.

  EVERY WRITE HERE IS PAINT-ONLY (Sideload/Css/PaintOnlyProperties.cs), and that is the entire reason a filter
  can be built without the list flickering. `outline` and `transform` repaint the single box they were written
  to; the RENDER COUNT DOES NOT MOVE. A class, a `display`, a border WIDTH or a `color` would each rebuild the
  page - every GameObject destroyed and made again - which at 138 items is about a quarter of a second per
  click, per tile.

  Two nodes per copy, because the tick is two boxes: the tile carries the outline that makes a ticked item
  findable at a glance across the grid, and the box in the corner carries the mark itself.

  Thrown away with the grid, like `tipAt`.
*/
let tickAt = {};

/** Draws the tick, or takes it away, on every copy of one item. `none` rather than a width of zero: an outline
    takes no room either way, and "none" is what the style applier reads as off. `scale(0)` rather than
    `display` for the mark, for exactly the same reason - see the block above. */
function markTick(itemId, on) {
  const nodes = tickAt[itemId];
  if (!nodes) return;
  for (const at of nodes) {
    if (at.tile) at.tile.style.outline = on ? '2px solid #3c3c3c' : 'none';
    if (at.mark) at.mark.style.transform = on ? 'scale(1)' : 'scale(0)';
  }
}

/** A class write that is skipped when it would change nothing: every write to the document rebuilds the page,
    so a write that says what the node already says costs a whole rebuild for no change at all. */
function setClass(node, name) {
  if (node && node.className !== name) node.className = name;
}

/*
  THE POINTER OUTRUNS THE PAGE, AND IT IS ALLOWED TO.

  A write to the document does not repaint a box here - it rebuilds the whole page on the mod's side, every
  GameObject destroyed and made again. Measured on a catalogue of five hundred seeds: about a second, and the
  pointer crosses five tiles in that second. Answering each one in turn meant five seconds of frozen screen for
  a flick of the wrist, and the four records in the middle were never on screen long enough to be read.

  So the pointer's position is remembered and the sheet catches up once, a fraction of a second later. A sweep
  across the grid costs ONE rebuild instead of one per tile, and the only thing given up is that the record
  arrives a tenth of a second after the pointer does - which is what a tooltip does everywhere else.
*/
const HOVER_MS = 90;
let hoverTimer = 0;
let hoverWant = null;

function showRecord(row, slot) {
  if (closing) return;

  const at = slot || 0;
  const same = (shown === row || (shown && row && shown.id === row.id)) && shownAt === at;
  if (same) {
    // A leave is raised before the enter that follows it, so crossing from the picture onto the star of the same
    // tile queues a "gone" and then arrives back at the tile it never really left. Take the queued one back.
    if (hoverWant && hoverWant.gone) hoverWant = null;
    return;
  }

  tickFor(at);

  // The LAST tile the pointer was on wins. Nothing is written here at all - see hoverCatchUp.
  hoverWant = { row: row, slot: at, gone: false };
  if (!hoverTimer) hoverTimer = setTimeout(hoverCatchUp, HOVER_MS);
}

/*
  THE POINTER LEFT A TILE WITHOUT ARRIVING AT ANOTHER ONE.

  The slip belongs to the pointer and goes with it; the record on the facing sheet stays, because that sheet is
  the memory of what was last pointed at and saying the same name twice on one screen is what made the slip look
  stuck.

  Queued through the same timer as an enter, not done on the spot: uGUI raises the leave of the old tile and the
  enter of the new one in the same frame, so a hide that wrote at once would cost one paint on the way out and
  another on the way in for every tile crossed. Both land in `hoverWant` and only the last one is paid for.

  NO LEAVE ARRIVES FOR A DESTROYED TILE (Sideload/Input/Interaction.cs:117-119), which is what makes this safe
  against the rebuild every write causes: the tile the pointer is on is destroyed and remade constantly, and not
  one of those raises a spurious leave.
*/
function leaveRecord(slot) {
  if (closing) return;

  const at = slot || 0;
  if (hoverWant) { if (hoverWant.slot !== at) return; }
  else if (shownAt !== at) return;

  hoverWant = { row: shown, slot: at, gone: true };
  if (!hoverTimer) hoverTimer = setTimeout(hoverCatchUp, HOVER_MS);
}

function hoverCatchUp() {
  hoverTimer = 0;

  const want = hoverWant;
  hoverWant = null;
  if (!want) return;

  // A hover queued up to 90ms ago and answered now, while the sheet is folding away. showRecord and
  // leaveRecord stand down during a close, but the pointer that entered a tile BEFORE Escape was pressed has
  // its answer already in the queue - and this one ends in renderSheet, which is the whole page rebuilt on top
  // of the fold. Dropped rather than deferred: it is a note about a sheet that is leaving.
  if (closing) return;

  if (want.gone) {
    // The record is left exactly as it is - see leaveRecord.
    hideTip(shownAt);
    shownAt = 0;
    return;
  }

  if (shown === want.row && shownAt === want.slot) return;

  // Coming back to the tile that is already on the sheet - off the picture onto the star and back, or onto the
  // paper and back - leaves the record saying what it already says. Rebuilding it to write the same words is a
  // whole page rebuilt for nothing.
  const changed = shown !== want.row;
  shown = want.row;
  shownAt = want.slot;
  hoverPaint(changed);
}

/*
  THE HOVER'S OWN PAINT, AND IT NEVER TOUCHES THE LIST.

  The label the pointer left goes back to its resting class, the label it arrived at is filled, and the facing
  sheet is redrawn. The grid, the chip row, the dock and the head are left exactly as they are, because nothing
  on any of them says which tile the pointer is on.

  One rebuild still happens on the mod's side - a label that goes from `display: none` to a slip is a layout
  change and there is no cheaper answer to that. What this removes is the SECOND cost, which was building the
  whole catalogue again in script to reach two nodes.
*/
function hoverPaint(record) {
  // `slipAt`, not the tile just left: the pointer may have gone off the grid in between, and that takes the slip
  // off the screen without giving its node the resting class back - see hideTip.
  if (slipAt && slipAt !== shownAt) {
    const before = tipAt[slipAt];
    if (before) setClass(before.node, 'tip');
    slipAt = 0;
  }

  const now = tipAt[shownAt];
  if (now && view.tips !== false && shown && shown !== ANY) {
    fillTip(now.node, shown, now.col);
    slipAt = shownAt;
  }

  // The record lives on the second sheet, and a filter list does not have one. What is left is the label on the
  // tile's own line, which is the half that answers "which one is this" - and it is also the cheaper half: the
  // record was a second full page rebuild on top of this one, for every tile the pointer settled on.
  if (record && !solo()) renderSheet();
}

/** One "LABEL value" line, and only when there is a value. A record that promises a field and shows nothing
    under it is worse than a shorter record. */
function fact(box, key, value) {
  if (value === null || value === undefined || value === '') return;
  const line = el('div', 'fact');
  line.appendChild(el('span', 'fact-k', key));
  line.appendChild(el('span', 'fact-v', String(value)));
  box.appendChild(line);
}

function money(n) {
  const v = Number(n) || 0;
  if (v <= 0) return '';
  return '$' + (Math.round(v * 100) / 100);
}

function hours(n) {
  const v = Number(n) || 0;
  // "12 h", with the space: the number is written in the hand and the unit is printed, so they are two marks
  // rather than one word.
  return v > 0 && v < 2000000000 ? v + ' h' : '';
}

/** "Tier 4 - Breed to Seed Strains", or whichever half of it exists. */
function subLine(row) {
  const bits = [];
  if (row.tier) bits.push(say('Tier {0}', row.tier));

  // The category the registering mod NAMED, not its assembly id: `source` is `doodesch.breedtoseed`, and
  // "Breed to Seed Strains" is what that mod calls its own shelf on this very page.
  const from = row.vanilla ? '' : tabLabel(row.tab || '');
  if (from) bits.push(from);
  else if (row.source) bits.push(String(row.source));

  return bits.join(' - ');
}

/** One line of facts for the resting state - what the field holds, without the full record. */
function restLine(row) {
  const bits = [];
  if (row.tier) bits.push(say('Tier {0}', row.tier));
  const n = (row.effects || []).length;
  if (n) bits.push(n === 1 ? say('1 effect') : say('{0} effects', n));
  if (row.yield) bits.push(row.yield + (row.harvest ? ' ' + say(row.harvest) : ''));
  const v = money(row.value);
  if (v) bits.push(v);
  return bits.join(' - ');
}

/*
  THE INITIALS OF A NAME, for a seed whose picture has not arrived.

  Two letters, because one is not a name and three do not fit a tile. Words first - "Purple Kush" is PK - and
  the first two letters of a single word otherwise. Upper case: this stands in for a picture, not for the name
  written out, and the name is on the facing sheet anyway.
*/
function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter((w) => w);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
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

function renderSheet() {
  const box = $('sheet');
  box.replaceChildren();

  // ---- hovered: the full record of whatever the pointer is on
  if (shown && shown !== ANY) {
    const row = shown;
    const id = recTop(box, row, false, subLine(row));

    // Chunked in script like every other row of things on this page: there is no flex-wrap here, and a strain
    // with eight effects would otherwise run off the sheet and be clipped without a mark to say so. Chunked
    // against the NAME'S column rather than the sheet, because that is where they stand.
    if (row.effects && row.effects.length) {
      const room = recRoom();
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
  const sel = selected();
  const isAny = shown === ANY || !sel;
  const row = isAny ? { name: (view.none && view.none.name) || 'Any' } : sel;

  // Boxed, so it reads as the state of the field rather than as the record of a seed. The frame is empty when
  // nothing is planted, the same way the Any tile is.
  const card = el('div', 'rec-card' + (isAny ? ' any' : ''));
  card.appendChild(el('div', 'rec-head', ownerLine()));
  recTop(card, row, isAny, isAny ? '' : restLine(row), true);
  box.appendChild(card);

  box.appendChild(el('div', 'rec-gap', say('Point at a seed to read it here.')));
}

/*
  "POT 3 IS SET TO", not "SEED IS SET TO".

  The field's own label says what KIND of thing is being chosen, which the player can already see - they are
  looking at a page of seeds. What is worth printing is which of the four pots on the clipboard this page is
  about, and that is the name the station carries in its own configuration, sent as `owner`. A field with no
  owner - several pots selected at once, or a screen that has none - falls back to the label.
*/
function ownerLine() {
  return say('{0} IS SET TO', String(view.owner || view.title || say('This field')).toUpperCase());
}

/** The row the field is set to, or null. Off the whole list, not the filtered one: what a field holds does not
    stop being true because a filter is on. */
function selected() {
  for (const row of view.rows || []) if (row.sel) return row;
  return null;
}

/* ---- the grid -------------------------------------------------------------------------------------------- */

/*
  A click that lands in the list but on nothing says WHAT it landed on.

  The report this picker gets is "I click a seed and nothing happens", and from the outside that has two
  completely different causes: the pointer reached the page and hit the wrong node, or it never reached the page
  at all. Nothing in a screenshot separates them, and neither does the pick handler - it is not called in either
  case. So the list itself listens, and SILENCE now means the pointer never arrived.
*/
$('rows').addEventListener('click', (e) => {
  const on = e && e.target ? String(e.target.className || '') : '';
  // The controls that live INSIDE the list are not strays: the section heads sit in the scroll area with the
  // tiles, so a knob press bubbles to here and was being reported as a click that hit nothing.
  if (on.indexOf('shot-item') >= 0 || on.indexOf('shot-any') >= 0 || on.indexOf('star') >= 0
      || on.indexOf('hide') >= 0 || on.indexOf('knob') >= 0) return;
  s1.call('picker.stray', on || '(unnamed)');
});

/*
  A PRESS IS HELD OPEN UNTIL IT IS LET GO, AND NOTHING REBUILDS UNDER IT.

  uGUI raises a click only when the press and the release land on the SAME GameObject
  (Sideload/Input/Interaction.cs:281). Every rebuild destroys and remakes every tile, so a rebuild between the
  two means the release lands on a different object and NO click is raised at all - not a wrong one, none. The
  page sees nothing, the mod logs nothing, and the player has "clicked a seed and nothing happened".

  So a press on the grid marks the page busy, and the one rebuild that can arrive on its own - late icons -
  waits for the release. Leaving the pressed element clears it too: once the pointer is off it, uGUI will not
  raise that click anyway, so there is nothing left to protect.
*/
let pressed = false;

$('rows').addEventListener('mousedown', () => { pressed = true; });
$('rows').addEventListener('mouseup', () => { pressed = false; iconsCatchUp(); });
$('rows').addEventListener('mouseout', () => { pressed = false; iconsCatchUp(); });

/*
  THE HOVER LABEL.

  WIDTH IS THE CONTENT'S NOW, AND CAPPED. A fixed 148 was wide enough for a long name and far too wide for a
  short one, and on this pad there is a hard edge to respect: the label must never reach the fold. So it is
  estimated from the text - there is nothing to measure before a render - and then clamped to the room that is
  actually left on the side it stands on.

  WHICH SIDE IS DECIDED BY THE COLUMN, not by measuring. The old code took `anchor.rect()` minus `line.rect()`,
  because the difference between two rects inside the same scrolled box cancels the scroll offset a surface
  cannot read. Inside the line there is nothing left to measure at all: the column number says where the tile
  starts, and whether there is room to its right. On the last two columns it flips to the left.

  AT FIVE COLUMNS IT COVERS THE TWO TILES BESIDE IT, stars and all. That is accepted rather than worked around:
  the label answers "which one is this" for the tile under the pointer, and the record on the facing sheet
  carries everything else about it.
*/
const TIP_GAP = 6;
const TIP_MIN = 74;

function tipX(col) {
  return col * (TILE + TILE_GAP);
}

/** How wide the label may be at this column, on the side it will stand. Measured in the line's own room, which
    is the same for every line on the sheet now that a tier group is not set in - see `.line`. */
function tipRoom(col, flip) {
  return flip ? tipX(col) - TIP_GAP : gridRoom() - (tipX(col) + TILE + TIP_GAP);
}

/** Estimated, because nothing can be measured before it is drawn: the hand at 18px runs a little over eight
    pixels a letter, the printed tier about 5.6 - and they stand side by side with a 7px gap between them.

    ROUNDED UP, NOT DOWN. At 7.6 the estimate was a hair under the truth and "Granddaddy Purple Seed" came out
    as "Granddaddy Purple..." on a label with room to spare: too wide only costs paper, too narrow costs the
    word the label exists to say. */
function tipWidth(name, tier) {
  const a = letters(name) * 8.3;
  const b = tier ? String(tier).length * 6.2 + 7 : 0;
  return Math.round(a + b) + 22;
}

/*
  EVERY LINE GETS ONE, HOVERED OR NOT.

  A hover never adds a node and never removes one. That is the rule #69 turned into: the old bubble was CREATED
  on `mouseenter`, which is a structural change, which rebuilt the page, which destroyed and recreated every
  tile, which raised `mouseenter` again for the NEW object under a pointer that had not moved. About ten rounds
  a second with the mouse standing still - and, far worse than the wasted work, uGUI raises a click only when
  the press and the release land on the SAME object, so the tile a player pressed was destroyed several times
  before they let go and no click was ever raised. Nothing appeared in the log either, because there was no
  click to log.

  An empty label is absolutely placed and fully transparent, so it costs no room and draws nothing.

  LAST IN THE LINE, AND THAT IS NOT TIDINESS. There is no z-index in this engine and paint order is document
  order, so a label written before the tiles is painted UNDERNEATH them: the only part of it that showed was
  the seven-pixel gap between two tiles, which reads exactly like a label drawn far too narrow. It is appended
  once the line's tiles are in, which is still a build-time decision and never a hover-time one.

  THE ARROW IS LAST INSIDE THE LABEL, for the same reason: it is the same ink as the body and the half that
  overlaps it has to be painted over it.
*/
function tipNode() {
  const tip = el('div', 'tip');

  // AS TALL AS THE TILE IT POINTS AT, which is a number the stylesheet does not have - see TILE. The slip
  // inside is centred in that height, so the tile's middle, the slip's middle and the arrow are ONE line
  // instead of three. Sitting at the top of the line with a fixed offset, the arrow came out level with the
  // tile's centre but near the BOTTOM edge of a slip that is only thirty pixels tall.
  tip.style.height = TILE + 'px';

  const body = el('div', 'tip-body');
  body.appendChild(el('div', 'tip-name', ''));
  body.appendChild(el('div', 'tip-tier', ''));
  tip.appendChild(body);

  // Half the tile, less half the arrow: the middle of the tile, the middle of the slip, the same number.
  const arrow = el('div', 'tip-arrow');
  arrow.style.top = Math.round(TILE / 2 - 4) + 'px';
  tip.appendChild(arrow);
  return tip;
}

/*
  TEXT AND OFFSETS ON NODES THAT ARE ALREADY THERE. Nothing is created and nothing is removed.

  ONE CLASS WRITE, NOT TWO, AND THERE IS NO FADE.

  The label used to go up in two steps - `up` to give it a box, then `on` a tick later to take it from
  transparent to opaque, so that the declared `transition: opacity` had a frame to run from. It never ran. A
  class change is not a repaint on this surface: it rebuilds the page, the transition runner is cleared at the
  top of every rebuild and only ever driven from the repaint path a `:hover` rule takes. So the second write
  bought no animation at all and cost a second full rebuild of the page - at five hundred seeds, another
  second of frozen screen for every tile the pointer touched.
*/
function fillTip(node, row, col) {
  if (!node) return;

  const name = row.name || row.id;
  // Beside the name rather than under it, so the label is a slip with a word on it: "Purple Kush  T1".
  const tier = row.tier ? 'T' + row.tier : '';

  const body = node.children[0];
  body.children[0].textContent = name;
  body.children[1].textContent = tier;

  const flip = col >= PER_ROW - 2;
  const width = Math.max(TIP_MIN, Math.min(tipWidth(name, tier), tipRoom(col, flip)));

  node.style.width = width + 'px';
  node.style.left = (flip ? tipX(col) - width - TIP_GAP : tipX(col) + TILE + TIP_GAP) + 'px';

  // `up` is what makes the label exist at all - a class write on a node that is already there, see tipNode.
  // The transform is what a previous hide left behind - see hideTip.
  node.style.transform = '';
  setClass(node, 'tip up' + (flip ? ' flip' : ''));
}

/*
  TAKE THE SLIP AWAY WITHOUT REBUILDING THE PAGE.

  `display` is the obvious answer and the wrong one here: it is layout, so a class write costs the whole page
  destroyed and made again - a second of it on a catalogue of several hundred, spent on a label going away.

  A transform is the one write this engine answers with a repaint of the single box that was written
  (Sideload/Css/PaintOnlyProperties.cs), which is what the sheet's opening fold is animated with. Scaled to
  nothing the slip has no width and draws nothing, and `fillTip` clears it again on the way back up.
*/
function hideTip(slot) {
  const at = tipAt[slot];
  if (at && at.node) at.node.style.transform = 'scaleX(0)';
}

/** Square, at vanilla's own 69. What is inside the outline is the tile less its stroke on both sides, and the
    picture is inset from THAT by the shot's own `padding` - 1.1 - which leaves the 60x60 the game draws its
    icon at.

    An `<img>` is drawn inside its CONTENT box (Sideload/Paint/Painter.cs:1200-1208), so the padding places the
    picture exactly where a 60px child of a 62.2px button would have sat.

    ONLY THE HEIGHT IS WRITTEN HERE; the width is the tile's content box, which every tile now shares - the Any
    tile carries the same 3.4px outline as a seed's, because in the game it is the same prefab. See tileNode for
    the one shot that still needs a width of its own. */
function sizeTile(tile, shot) {
  tile.style.width = TILE + 'px';
  tile.style.height = TILE + 'px';
  if (shot) shot.style.height = (TILE - 2 * TILE_INK) + 'px';
}

/** The pen's circle, one per line and scaled to nothing until something on the line is chosen - see choose. */
function ringNode() {
  const ring = img('ring', 'ring.png');
  ring.style.transform = 'scale(0)';
  return ring;
}

/** Keeps the place of a tile on a short last line. */
function holeNode() {
  const hole = el('div', 'tile hole');
  sizeTile(hole, null);
  return hole;
}

/** One tile: the item's own picture, and beside it the star that makes a seed a favourite or the box that puts
    an item on a slot filter. Pointing at it lights the label on its own line, and on the field picker also fills
    the record on the facing sheet. */
function tileNode(row, slot, at) {
  // A SLOT FILTER IS A LIST, NOT A CHOICE, so its tick is not the chooser's `sel` border: the picker stays up
  // while items go on and come off, and a class change rebuilds the whole page. See `markTick`.
  const filter = filtering();
  const tile = el('div', 'tile' + (row.sel && !filter ? ' sel' : ''));

  if (filter && row.sel) tile.style.outline = '2px solid #3c3c3c';

  /*
    ON OR OFF THE LIST, WRITTEN ONCE AND SHARED BY BOTH TARGETS.

    The picture and the tick box are two hit targets on one tile and they do the same thing, because on a grid
    of pictures the picture is what a player aims at - the box in the corner SAYS the state, it is not the only
    way to reach it.

    The answer is the state the GAME ended in, never the one that was asked for: the write goes out through the
    slot's owner and can be refused, and a tick over a filter that did not take it is worse than no tick.
  */
  const toggle = () => {
    if (closing) return;
    const answer = s1.call('picker.pick', row.id);
    if (answer !== 'on' && answer !== 'off') return;
    row.sel = answer === 'on';
    markTick(row.id, row.sel);
    if (row.sel) sound('mark');
  };

  // THE PICTURE IS THE BUTTON. A vial used to be an `<img>` inside a `<button>`, and the two of them are two
  // uGUI boxes at about 0.45ms each on every write to the document - see the rebuild cost at the top of this
  // file. The `<img>` carries the click itself instead: anything the script listens to gets a hit target of
  // its own, button or not (Sideload/Host/WebView.cs:1171), and the sprite is drawn inside the content box,
  // so the picture keeps exactly the pixels it had as a child.
  //
  // `shot-item` carries no style. It exists so a test can aim at a seed: the Any tile is also a `.shot` and is
  // drawn FIRST, so `sideload_click .shot` clears the field instead of choosing anything - which reads exactly
  // like the click being broken, and cost a whole diagnosis round.
  //
  // The src is supplied by the mod at open time, off the LIVE item definition - which is what lets a mod that
  // tints a seed per strain have every vial on the grid look like itself. `icon` is false when the store has
  // none, and then the pen writes the initials rather than the tile drawing an empty box - see `.shot-mark`.
  const pick = row.icon === false
    ? el('button', 'shot shot-item shot-mark', initials(row.name || row.id))
    : img('shot shot-item shot-img', 's1://icon/' + row.id);
  sizeTile(tile, pick);
  // A picture is not stretched to its box the way a button is: the layout runs without Unity, cannot open a
  // PNG, and an image with no width is a box of nothing. A tile carries vanilla's 3.4px outline on both sides.
  if (row.icon !== false) pick.style.width = (TILE - 2 * TILE_INK) + 'px';
  // NOT WHILE THE SHEET IS FOLDING AWAY - the tiles are still on screen and still take a click, and a seed
  // chosen after the player asked to leave is written to the pot exactly as if they had meant it. On a filter
  // that guard is inside `toggle`, on a chooser inside `choose`.
  pick.addEventListener('click', () => {
    if (filter) { toggle(); return; }
    choose(row.id, tile, at);
  });
  // The TILE, not the seed: a favourite is on the page twice and only one of them is under the pointer.
  pick.addEventListener('mouseenter', () => showRecord(row, slot));
  // The slip goes when the pointer does - see leaveRecord.
  pick.addEventListener('mouseleave', () => leaveRecord(slot));
  tile.appendChild(pick);

  if (filter) {
    /*
      THE TICK BOX, IN THE CORNER THE STAR HAS ON A SEED.

      A slot filter has no favourites and no star - a list of allowed items is not a list of liked ones - so
      the corner is free for the one control this mode needs: is this item on the list.

      APPENDED AFTER THE PICTURE. There is no z-index here and paint order is document order, so a box written
      before the vial is painted underneath it.

      BOTH BOXES ARE MADE ONCE AND NEITHER IS EVER ADDED OR REMOVED AGAIN. A click writes one `transform` on
      the mark and one `outline` on the tile, and both are paint-only - see markTick.
    */
    const tick = el('div', 'tick');
    const mark = img('tick-mark', 'tick.png');
    if (!row.sel) mark.style.transform = 'scale(0)';
    tick.appendChild(mark);

    tick.addEventListener('click', toggle);
    // The box stands ON the tile, so drifting five pixels onto it has not left the item - it says so itself
    // rather than letting the picture's own leave take the label away.
    tick.addEventListener('mouseenter', () => showRecord(row, slot));
    tick.addEventListener('mouseleave', () => leaveRecord(slot));

    (tickAt[row.id] || (tickAt[row.id] = [])).push({ tile: tile, mark: mark });
    tile.appendChild(tick);
  } else {
    // The same trade as the vial above: one box, not two. The button was fifteen pixels so that the mark had a
    // target around it, and the picture is still eleven - the four pixels are the image's own `padding` now.
    const star = img('star' + (row.fav ? ' on' : ''), 'star.png');
    // The star stands ON the tile, so drifting five pixels onto it has not left the seed - it says so itself
    // rather than letting the picture's own leave take the slip away.
    star.addEventListener('mouseenter', () => showRecord(row, slot));
    star.addEventListener('mouseleave', () => leaveRecord(slot));
    star.addEventListener('click', () => {
      if (closing) return;
      row.fav = s1.call('picker.fav', row.id) === 'on';
      render();
      if (row.fav) popStar(row.id);
    });
    (starAt[row.id] || (starAt[row.id] = [])).push(star);
    tile.appendChild(star);
  }

  // Only while the Hidden chip is on, and that chip is the seed picker's - see filterChips. A tile is
  // fifty-seven pixels wide and cannot carry two permanent buttons, and hiding things is a tidying-up job
  // rather than something done in passing.
  if (f.hidden && !filter) {
    const hide = el('button', 'hide' + (row.hidden ? ' on' : ''), row.hidden ? 'o' : 'x');
    hide.addEventListener('click', () => {
      row.hidden = s1.call('picker.hide', row.id) === 'on';
      view.hiddenCount = (view.hiddenCount || 0) + (row.hidden ? 1 : -1);
      render();
    });
    tile.appendChild(hide);
  }

  return tile;
}

/*
  A grid of tiles, five to a line. There is no wrapping here, so the lines are made rather than found.

  The FIRST grid drawn takes the Any tile as its first box, which is why the column is counted rather than
  taken from the index: past that tile every seed on the line sits one column further right, and the column is
  what places the hover label.
*/
function grid(box, rows) {
  let line = null;
  let tip = null;
  let ring = null;
  let col = 0;

  // The ring and the label go in once the line's tiles are - see tipNode for why they cannot go in first.
  const close = () => {
    if (!line) return;
    if (ring) line.appendChild(ring);
    line.appendChild(tip);
  };

  const open = () => {
    close();
    line = el('div', 'line');
    tip = tipNode();
    ring = filtering() ? null : ringNode();
    box.appendChild(line);
    col = 0;
  };

  const lead = takeLead();
  if (lead) { open(); line.appendChild(lead.tile); lead.at.ring = ring; col = 1; }

  for (const row of rows) {
    if (!line || col === PER_ROW) open();

    // Numbered as it is built - see `shownAt`. Never from the index: the same seed is drawn in Favourites and
    // again in its tier group, and those two tiles have to be able to answer differently.
    const slot = ++slots;
    line.appendChild(tileNode(row, slot, { ring: ring, col: col }));

    // Where this tile's label is and how it is placed, so a hover can fill it without the grid being rebuilt to
    // find it - see `tipAt`.
    tipAt[slot] = { node: tip, col: col };

    // The line's own label, filled only for the TILE the pointer is on.
    if (view.tips !== false && shown && shown !== ANY && shown.id === row.id && shownAt === slot) {
      fillTip(tip, row, col);
      slipAt = slot;
    }
    col++;
  }

  // The last line is short, and a stretched tile would be a different size from the rest of the grid.
  if (line) {
    while (col < PER_ROW) { line.appendChild(holeNode()); col++; }
    close();
  }
}

/* ---- the sections ---------------------------------------------------------------------------------------- */

/** The label a mod's own category carries, or the one the mod sent for "everything added". */
function tabLabel(key) {
  for (const tab of view.tabs || []) if (tab.id === key) return say(tab.label);
  return say(view.added || 'Added by mods');
}

/** The tier control cycles all three states, so both values it writes have a control that can reach them. */
function tierKnob(head) {
  const label = !tierGroups ? say('No tiers') : tierDesc ? say('Tier down') : say('Tier up');
  const knob = el('button', 'knob' + (tierGroups ? ' on' : ''), label);
  knob.addEventListener('click', () => {
    if (!tierGroups) { tierGroups = true; tierDesc = false; }
    else if (!tierDesc) { tierDesc = true; }
    else { tierGroups = false; tierDesc = false; }
    remember();
    render();
  });
  head.appendChild(knob);
}

/** Orders the tiles inside every group. Independent of the tier control on purpose - both can be set at once. */
function sortKnob(head) {
  const knob = el('button', 'knob' + (sort !== 0 ? ' on' : ''), say(SORTS[sort] || SORTS[0]));
  knob.addEventListener('click', () => {
    sort = (sort + 1) % SORTS.length;
    remember();
    render();
  });
  head.appendChild(knob);
}

/*
  A section head: the name in the hand, the hairline, then whatever orders what is under it, then the count.

  THE HAIRLINE COMES SECOND, NOT LAST. With the knobs pressed up against the label the head read as a title
  with two buttons welded to it and a stroke trailing off to the right. The rule runs from the name to the
  controls, which is what makes the controls belong to the count end of the line rather than to the name.

  THE CONTROLS ARE THE MOD SECTION'S. Favourites and the game's own seeds carry a name, a rule and a number and
  nothing else - there is no tier to order there, and a sort control repeated over every heading is three
  copies of one switch.
*/
function sectionHead(box, name, count, withTier, withSort) {
  const head = el('div', 'section');
  head.appendChild(el('div', 'section-name', name));
  head.appendChild(el('div', 'section-fill'));
  if (withTier) tierKnob(head);
  if (withSort) sortKnob(head);
  head.appendChild(el('div', 'section-count', String(count)));
  box.appendChild(head);
}

/** The tiers actually present in a set of rows, in the order the tier control asks for. */
function tiersOf(rows) {
  const tiers = [];
  for (const row of rows) if (tiers.indexOf(row.tier || 0) < 0) tiers.push(row.tier || 0);
  tiers.sort((a, b) => (tierDesc ? b - a : a - b));
  return tiers;
}

/** One mod's section: its heading, then a group per tier that is actually in the list. */
function modSection(box, key, rows) {
  const tiers = tiersOf(rows);
  sectionHead(box, tabLabel(key), rows.length, tierGroups && tiers.length > 1, true);

  if (!tierGroups) { grid(box, rows); return; }

  for (const tier of tiers) {
    const group = rows.filter((row) => (row.tier || 0) === tier);

    // A tier nobody has reached yet must not announce itself by having an empty heading - and an untagged
    // item has no tier to head at all, so it simply follows the last group.
    // "Tier 1", not "TIER 1": the letter-spacing and the weight are what mark it as printed matter, and full
    // caps on top of both made a sub-heading shout louder than the handwritten section name above it.
    if (tier > 0) {
      const head = el('div', 'tier');
      head.appendChild(el('div', 'tier-name', say('Tier {0}', tier)));
      head.appendChild(el('div', 'tier-fill'));
      head.appendChild(el('div', 'tier-count', String(group.length)));
      box.appendChild(head);
    }

    // Set in with its heading. A tier is a division of the section above it, not a grid of its own.
    grid(box, group);
  }
}

/*
  THE ANY TILE IS A TILE, and it stands in the first line of the grid rather than in a block of its own.

  It used to be a line to itself above every heading - one box and four empty places - which read as a second
  grid over the first and pushed the whole catalogue down by a row. It is the way OUT of the field rather than
  one of the choices, and the first place on the first line says that without spending a line on it.

  Handed to `grid` through this rather than as an argument, because the first grid on the page can be inside a
  mod's tier group, three calls down.
*/
let pendingLead = null;

function takeLead() {
  const one = pendingLead;
  pendingLead = null;
  return one;
}

/** The way out of the field: an empty frame with a cross in it, the way the game draws its own None. */
function anyTile() {
  const at = { ring: null, col: 0 };
  const tile = el('div', 'tile any' + (view.none.sel ? ' sel' : ''));
  const pick = el('button', 'shot shot-any');
  pick.appendChild(el('span', 'shot-cross', 'X'));
  pick.addEventListener('click', () => choose('', tile, at));
  pick.addEventListener('mouseenter', () => showRecord(ANY));
  tile.appendChild(pick);
  sizeTile(tile, pick);
  return { tile: tile, at: at };
}

/* ---- the filter list ------------------------------------------------------------------------------------- */

/** Sections the player has folded shut, by category key. Kept in the page: a fold is a way of looking at the
    list, not a setting, and it must not cost a bridge call. */
const folded = new Set();

/** The classes that actually have something under them in THIS list, in the game's own order first and then
    whatever a mod filed under a heading of its own. Wanted in two places - the fold-all chip and the list - so
    it is worked out from the rows rather than from `view.tabs`, which names every class the save knows. */
function drawnKeys(rows) {
  const keys = [];
  for (const tab of view.tabs || []) if (keys.indexOf(tab.id) < 0) keys.push(tab.id);
  for (const row of rows) if (keys.indexOf(row.tab || '') < 0) keys.push(row.tab || '');
  return keys.filter((key) => rows.some((row) => (row.tab || '') === key));
}

/*
  A CLASS HEADING, AND THE TITLE ITSELF IS THE SWITCH.

  Folding is the thing that makes a list of 138 items usable on one sheet, so it is not tucked into a knob at
  the far end of the line: the name a player is reading is the thing they press. The knob stays as well, and
  it is not a duplicate - it is the only part of the head that SAYS which way the class is, and a heading that
  folds on a click with nothing to show for it in the closed state is a heading that looks broken.

  A FOLD IS A FULL REBUILD and there is no way around that one: the tiles under the heading really do stop
  existing. It is the one gesture on this page that is allowed to cost a render.
*/
function foldHead(box, key, name, count) {
  const shut = folded.has(key);
  const flip = () => {
    if (shut) folded.delete(key); else folded.add(key);
    render();
  };

  const head = el('div', 'section');

  const title = el('button', 'section-name', name);
  title.addEventListener('click', flip);
  head.appendChild(title);

  head.appendChild(el('div', 'section-fill'));

  const knob = el('button', 'knob' + (shut ? '' : ' on'), shut ? say('Show') : say('Hide'));
  knob.addEventListener('click', flip);
  head.appendChild(knob);

  head.appendChild(el('div', 'section-count', String(count)));
  box.appendChild(head);
}

/*
  ONE SECTION PER CLASS, FOLDABLE, AND NO FAVOURITES ROW.

  A star says "I like this seed"; a slot filter says "this shelf accepts this item". They are different
  questions and the second one has no use for the first, so this list has neither a Favourites section nor a
  star on a tile - the corner carries the tick box instead.

  It also means an item is on this page EXACTLY ONCE, where a starred seed on the field picker is drawn twice.
  `tickAt` still keeps a list per id anyway: it costs nothing and it is what stops the two copies disagreeing
  the day something does put one here twice.
*/
function renderFilterRows(box, rows) {
  // A-Z across the whole list, headings and all. The way out for somebody who knows the name of the thing and
  // not which class the game filed it under.
  if (flat) { grid(box, rows.slice().sort(byName)); return; }

  for (const key of drawnKeys(rows)) {
    const group = rows.filter((row) => (row.tab || '') === key);
    foldHead(box, key, tabLabel(key), group.length);
    if (!folded.has(key)) grid(box, group);
  }
}

function renderRows(rows) {
  const box = $('rows');
  box.replaceChildren();

  // The tile numbers are positions in THIS render - see `shownAt`. Reset here, before the first tile is made,
  // so the same list hands the same tile the same number every time it is rebuilt.
  slots = 0;
  tipAt = [];
  slipAt = 0;
  tickAt = {};
  starAt = {};

  pendingLead = view.none ? anyTile() : null;

  if (rows.length === 0) {
    // Still drawn: with everything filtered away, clearing the field is the one thing left to do here.
    if (pendingLead) grid(box, []);
    box.appendChild(el('div', 'empty', query ? say('Nothing matches "{0}".', query) : say('Nothing to pick here.')));
    return;
  }

  // A SLOT FILTER IS A DIFFERENT LIST, so it gets different headings: the game's own categories, in the game's
  // own order, each one foldable. The vanilla/mod split below is right for a seed field, where "Vanilla" is
  // five seeds; over three hundred items it is a heading that groups nothing.
  if (filtering()) { renderFilterRows(box, rows); return; }

  // Favourites first, from both halves - a vanilla seed can be starred too - and they stay in their own section
  // as well, which is what the game's product page does with a starred product.
  const favs = rows.filter((r) => r.fav);
  const vanilla = rows.filter((r) => r.vanilla);
  const modded = rows.filter((r) => !r.vanilla);

  // Headings only where there is something under them, so a filter that empties one half does not leave a label
  // standing over nothing.
  // ONE SECTION PER MOD, not one for "everything a mod added". Two strain catalogues installed at once used to
  // land in the same heap under the same heading; the category each mod registered is the split it asked for.
  const keys = [];
  for (const row of modded) if (keys.indexOf(row.tab || '') < 0) keys.push(row.tab || '');

  // The sort control belongs to a mod's section - see sectionHead. With no mod installed there is no such
  // section, and the switch would have nowhere to live at all, so on that save the game's own seeds carry it.
  const orphanSort = keys.length === 0;

  if (favs.length) {
    sectionHead(box, say('Favorites'), favs.length, false, false);
    grid(box, favs);
  }

  if (vanilla.length) {
    sectionHead(box, say('Vanilla seeds'), vanilla.length, false, orphanSort);
    grid(box, vanilla);
  }

  for (const key of keys) modSection(box, key, modded.filter((row) => (row.tab || '') === key));
}

/* ---- the head -------------------------------------------------------------------------------------------- */

/*
  "SEED" STANDS IN THE MIDDLE OF THE SHEET, and that is not what a row of three flex items does on its own.

  With the title at `flex: 1` between Back and the count, its middle is the middle of what those two LEFT OVER -
  Back is fifty-five pixels and a count is seven, so the word sat twenty-four pixels right of the sheet's middle
  and moved again the moment the count went from "7" to "12 of 723". The design's own head has it centred on the
  sheet, and a title that shifts when a filter is typed is a title nobody can find twice.

  So the narrower end is padded out to the width of the wider one. What is left for the title is then equal on
  both sides, whatever either end says, and its middle is the sheet's.

  MEASURED, NOT ESTIMATED. `rect()` answers for the LAST render, which is exactly right for these two: neither
  is ever rebuilt - the head is markup and a render only writes text into it - so their widths are a frame old
  only in the render where the count's own text changed, and correct in every other. The fallbacks are for the
  very first render, before anything has been laid out at all and every rect reads as zero.
*/
function widthOf(node, fallback) {
  if (!node || typeof node.rect !== 'function') return fallback;
  const box = node.rect();
  const w = box ? Math.round(box.width) : 0;
  return w > 0 ? w : fallback;
}

function centreHead() {
  const back = widthOf($('back'), 56);
  const count = widthOf($('count'), letters($('count').textContent) * 7);

  $('padL').style.width = Math.max(0, count - back) + 'px';
  $('padR').style.width = Math.max(0, back - count) + 'px';
}

/* ---- render ---------------------------------------------------------------------------------------------- */

function render() {
  // A rebuild during the closing fold is a stall of one to twelve frames in the middle of it, and nothing it
  // draws is looked at - the sheet is on its way off the screen. See shut().
  if (closing) return;

  shell();

  // Counted off the sheet the mod measured, before anything is laid out against it. The tile itself is not
  // divided out of anything - it is vanilla's 69 on any sheet.
  PER_ROW = gridCols();

  // The second sheet, and everything that only exists to fill it. On one sheet those nodes are not hidden,
  // they are gone - see soloShell - so this is not a saving, it is the difference between working and throwing.
  const one = solo();
  if (!one) $('pageR').className = 'page right' + (view.paper ? ' bare' : '') + (opened ? '' : ' shut');

  $('title').textContent = say(view.title || 'Select');

  const rows = visible();
  const all = (view.rows || []).length;
  $('count').textContent = rows.length === all ? String(all) : say('{0} of {1}', rows.length, all);
  centreHead();

  renderChips(rows);
  renderRows(rows);

  if (!one) { renderSheet(); renderDock(); }
}

/* ---- the fold -------------------------------------------------------------------------------------------- */

/*
  THE SHEET IS MOVED FRAME BY FRAME FROM SCRIPT, and that is not the first thing that was tried.

  The parts are all here: `transform` renders on this surface (an inline `scaleX(0.35)` folds the sheet on the
  spot), `transform-origin: left center` puts the hinge on the crease, and the engine has a transition runner
  that interpolates scale. What does NOT happen is the tween. Measured with a 2400ms transition declared and a
  screenshot every 130ms: the sheet was folded at rest, and fully open in the first frame after the write. No
  intermediate was ever drawn, on either route into it - a class swap or an inline write.

  So the interpolation is done here instead. Fourteen inline writes of `transform` over 300ms; each one is a
  paint-only property, so each repaints ONE box rather than rebuilding the page, which is what makes this cheap
  enough to do per frame. The easing is the cubic `ease-out` would have drawn.

  It is worth knowing the difference: a transition that does not fire costs nothing and shows nothing, so a page
  can carry one for months and read as if it animates. Only a burst of screenshots says otherwise.
*/
const FLIP_MS = 300;
const FLIP_STEPS = 14;
const FLIP_STEP_MS = Math.round(FLIP_MS / FLIP_STEPS);

/* How wide the sheet was left, 0 shut and 1 open. Read by a fold that starts while another one is running -
   Escape 100ms into the opening fold closes from where the sheet actually is, not from full width. */
let foldAt = 0;

/* At most one fold at a time. Two intervals writing the same transform is not a race that resolves: the
   opening one finishes by CLEARING the transform, which snaps a half-closed sheet back to full width. */
let foldTimer = 0;

/** Step the right sheet through `width(t)`, t running 0..1 over FLIP_STEPS steps, and run `done` after the last
    write. `stepMs` is only ever passed by the slow-motion switch - see shut(). */
function foldSheet(width, done, stepMs) {
  if (foldTimer) { clearInterval(foldTimer); foldTimer = 0; }

  const page = $('pageR');
  if (!page) { done(null); return; }

  let step = 0;
  foldTimer = setInterval(() => {
    step++;
    const t = Math.min(1, step / FLIP_STEPS);
    foldAt = width(t);
    page.style.transform = 'scaleX(' + foldAt.toFixed(3) + ')';
    if (view.paper) s1.call('picker.fold', foldAt.toFixed(3));

    if (t < 1) return;
    clearInterval(foldTimer);
    foldTimer = 0;
    done(page);
  }, stepMs || FLIP_STEP_MS * pace);
}

function flip() {
  sound('page');

  // The same shape `ease-out` draws, worked out here because the engine will not draw it - see above.
  foldSheet((t) => 1 - Math.pow(1 - t, 3), (page) => {
    // CLEARED BY HAND. `#pageR` is markup and not something `render` rebuilds, so an inline transform left on
    // it outlives the effect - and a transform that is still there paints the sheet's CHILDREN through it. Seen
    // by leaving one at 0.75: the dock and the record drew clipped forty pixels short of the sheet's own
    // edge while every rect still answered the full width. `scaleX(1)` is identity and would have looked
    // right, which is exactly why it would have sat there unnoticed until something wrote a different value.
    if (page) page.style.transform = '';
    foldAt = 1;
    opened = true;
    // Pictures that arrived during the fold waited for it; this render is theirs too.
    iconsWaiting = false;
    render();
  });
}

/*
  GOING BACK PLAYS THE FOLD BACKWARDS, AND THE SURFACE WAITS FOR IT.

  `1 - t^3` is the opening curve read from the other end: reversed, an ease-out IS an ease-in, so the sheet
  leaves slowly and snaps shut, which is the same movement seen the other way rather than a second effect that
  merely also takes 300ms.

  The teardown is the C# side's - `picker.back` unmounts the surface and destroys the host - so the page has to
  be the one that waits. It calls back only after the closed frame has been written AND painted; the extra step
  is not politeness, the write and the unmount would otherwise land in the same script turn and the last frame
  of the fold would never reach the screen.

  Escape and right-click arrive as `picker.shut` for the same reason: the mod asks the page to close instead of
  closing under it, and waits for the answer - see SurfacePicker.RequestClose.

  `picker.shut` carrying "slow" stretches the same fold over eight times as long, and it is not a nicety: a
  screenshot through this bridge costs about 600ms, so 300ms of movement cannot be photographed at all and
  "the close animates" would be a claim with no picture under it. `cwshut slow` is how the frames are taken.
*/
function shut(how) {
  if (closing) return;
  closing = true;

  dropHover();

  // "Somebody is here and the fold has started." The mod cannot tell a page that is playing the fold from a
  // page that never heard the event, and the two want opposite waits - a moment more, or none at all. Said
  // before the first frame is drawn, because the answer is what the mod times its patience against.
  s1.call('picker.shutting');

  const stepMs = FLIP_STEP_MS * (how === 'slow' ? 8 : pace);

  // NOTHING TO FOLD ON ONE SHEET, so the picker leaves at once instead of playing 300ms of an effect on a page
  // that has no second sheet to close. The mod is still told first and still waits for this call - see
  // SurfacePicker.RequestClose - because that handshake is what stops the surface being torn down under a page
  // that is still writing to it.
  if (solo()) {
    setTimeout(() => s1.call('picker.back'), stepMs);
    return;
  }

  sound('page');

  // From where the sheet is, not from full width: Escape landing in the middle of the opening fold closes the
  // sheet it can actually see rather than snapping it open first.
  const from = foldAt;
  foldSheet((t) => from * (1 - Math.pow(t, 3)), () => {
    setTimeout(() => s1.call('picker.back'), stepMs);
  }, stepMs);
}

/* ---- wiring ---------------------------------------------------------------------------------------------- */

/*
  ONE RENDER PER BURST OF TYPING, NOT ONE PER LETTER.

  Narrowing seven hundred seeds down to twelve is five keystrokes, and every one of them used to rebuild the
  whole page - including the four on the way there, which nobody was reading. The letter that matters is the
  last one typed, so the render is held back until the typing stops for a moment and then run once, against
  whatever the field says by then.

  Held rather than restarted: a timer that is pushed back on every keystroke never fires while somebody types
  quickly, and a search box that shows nothing until the hands come off the keyboard is worse than a slow one.
  This one guarantees a render every FIND_MS however fast the typing is.
*/
const FIND_MS = 140;
let findTimer = 0;
let findWant = null;

$('find').addEventListener('input', (e) => {
  findWant = e.value || '';
  if (!findTimer) findTimer = setTimeout(findCatchUp, FIND_MS);
});

function findCatchUp() {
  findTimer = 0;

  const q = findWant;
  findWant = null;
  if (q === null || q === query) return;

  query = q;
  render();
}

// Wrapped, not passed: a click hands the listener an event object, and shut() reads its argument.
$('back').addEventListener('click', () => shut());

// Escape and right-click. The mod holds the exit for the length of the fold rather than tearing the surface
// down under it - see shut() and SurfacePicker.RequestClose.
s1.on('picker.shut', shut);

/*
  LATE PICTURES ARE NOT A REASON TO REBUILD THE PAGE.

  `picker.changed` carries the item ids whose pictures have just arrived. Marking the rows is free - it is the
  page's own memory, not the document - and only a row that is ON THE SCREEN right now is worth a rebuild:
  search and the filters live here and the mod cannot see them, so most of what it converts belongs to tiles
  the player has filtered away.

  An empty payload is any other change the mod has no words for, and keeps the old answer: read the view again
  and draw it.
*/
let iconsWaiting = false;

s1.on('picker.changed', (ids) => {
  if (closing) return;

  if (!ids) {
    if (pressed) { iconsWaiting = true; return; }
    load();
    render();
    return;
  }

  const made = {};
  ids.split(',').forEach((id) => { if (id) made[id] = true; });

  let touched = false;
  (view.rows || []).forEach((row) => {
    if (row.icon === false && made[row.id]) { row.icon = true; touched = true; }
  });
  if (!touched) return;

  // The initials are on the screen only for the rows that are showing. Everything else was marked above and
  // draws its picture the next time a filter or a keystroke rebuilds the page anyway.
  if (!visible().some((row) => made[row.id])) return;

  // Not while a seed is being pressed, and not into a fold - both are rebuilds landing where they are felt.
  if (pressed || foldTimer) { iconsWaiting = true; return; }
  render();
});

/** The deferred rebuild from late pictures, once the press or the fold that held it is over. */
function iconsCatchUp() {
  if (!iconsWaiting || pressed || foldTimer || closing) return;
  iconsWaiting = false;
  render();
}

load();

// Before the first render: it takes the second sheet OUT of the document, and everything below is laid out
// against a page that no longer has one.
soloShell();

render();

// One sheet opens with one render. The pad's second sheet opens with the fold, and `flip` renders again when it
// lands - see soloShell for what that costs.
if (!solo()) flip();
