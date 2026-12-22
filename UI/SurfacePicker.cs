using System;
using System.Collections.Generic;
using System.Text;
using Clipwise.Index;
using Clipwise.Model;
using Sideload.Api;
using UnityEngine;

namespace Clipwise.UI
{
    /// <summary>
    /// The seed picker: vanilla's own card, and a narrower second card beside it.
    ///
    /// WHY IT IS NOT uGUI. The screen it replaces was 730 lines building a scrim, a scroll rect, an input field, a
    /// chip bar, tab buttons and a row pool by hand, plus 218 more for a tooltip. As a surface all of that is
    /// markup and a stylesheet - which is also the only sane way to answer "make it look exactly like the vanilla
    /// clipboard", because the answer keeps changing and a stylesheet can follow it.
    ///
    /// Mounted onto the SAME canvas <see cref="Patches.ItemFieldUIPatch"/> already resolves - the game's
    /// <c>ManagementWorldspaceCanvas</c>, which is screen-space-overlay and carries a GraphicRaycaster. Both
    /// matter: a surface on a camera-lit canvas comes out tone-mapped, and without a raycaster nothing in the page
    /// can be clicked.
    /// </summary>
    internal static class SurfacePicker
    {
        internal const string SurfaceId = "clipwise";
        private const string BundlePrefix = "Clipwise.Assets.clipwise";

        /// <summary>Only for a clipboard whose own card cannot be measured - see <see cref="Fit"/>. The size this
        /// page was drawn against before there was a real card to copy.</summary>
        private const float FallbackWidth = 540f;
        private const float FallbackHeight = 620f;

        /// <summary>
        /// Air between the two pages: none.
        ///
        /// The two pages are one pad. The second sheet hangs off the first one's perforated edge, so a gap
        /// between them would be a gap through the middle of a single sheet of paper. The fold itself is drawn
        /// INSIDE both pages - a 20px gradient plus the perforation on the left, a 30px gradient on the right -
        /// which is why nothing is needed between them.
        /// </summary>
        private const float Gutter = 0f;

        /// <summary>
        /// The right page as a share of the left, and a CEILING rather than a target.
        ///
        /// "at max as high and wide as the left side" is the constraint that came back from the test, and equal
        /// IS the ceiling: a pad's second sheet is the same sheet of paper as its first. Applied here - in the
        /// one place that knows how big vanilla's card actually is - rather than in a stylesheet that can only
        /// guess. Height is not scaled at all: both pages are exactly the height of vanilla's own card.
        /// </summary>
        private const float RightShare = 1.0f;

        private const string RecordId = "clipwise-record";
        private const string RecordPrefix = "Clipwise.Assets.record";

        private static SurfaceHandle _surface;

        /// <summary>The record on the second sheet: a small page over the big one, so that new words on it do not
        /// rebuild the list. Null for a slot filter, which has no second sheet.</summary>
        private static SurfaceHandle _record;
        private static GameObject _recordHost;

        /// <summary>What the record shows, as the list's page sent it. Kept because the record's page asks for it
        /// once it is up, which can be after it was sent.</summary>
        private static string _recordText = "";
        private static GameObject _host;
        private static View _view;
        private static Action<ItemDefinition> _onPick;

        /// <summary>Set instead of <see cref="_onPick"/> when the picker builds a list rather than choosing one
        /// thing. Its presence IS the mode: a tile ticks, the picker stays up, and the answer is the state the
        /// item ended in.</summary>
        private static Func<ItemDefinition, bool, bool> _onToggle;

        /// <summary>
        /// ONE SHEET, NOT THE PAD - and it is the view's own mode that says so, read once in <see cref="TryOpen"/>
        /// so that <see cref="Fit"/> and <see cref="ViewJson"/> cannot answer differently.
        ///
        /// A field picker chooses one seed, and the second sheet carries the record of whatever the pointer is
        /// on. A SLOT FILTER is a list built by ticking, over three hundred items on a modded save, and there the
        /// record is the most expensive thing on the page: every write to the document rebuilds the whole page on
        /// this side, so every hover paid for two of them.
        ///
        /// So a filter opens on vanilla's card and nothing else - the same sheet, the same size, no fold to play
        /// and no second page to lay out.
        /// </summary>
        private static bool _single;

        /// <summary>The icon pass that outlives the opening frame - see <see cref="Rest"/>. Held so closing the
        /// picker can stop it.</summary>
        private static object _rest;

        /// <summary>The ceiling on the closing fold - see <see cref="RequestClose"/>. Held so the close it is
        /// waiting for can stop it.</summary>
        private static object _shut;

        /// <summary>The page has been asked to fold shut and has not called back yet.</summary>
        private static bool _closing;

        /// <summary>The page answered <c>picker.shutting</c> - it heard the request and the fold is running.</summary>
        private static bool _acked;

        /// <summary>The pages lie on the game's own paper and draw no background - see <see cref="PaperSheet"/>.</summary>
        private static bool _onPaper;

#if DEBUG
        /// <summary>How much slower than real the page plays its movements. Set by the test kit, because a screenshot
        /// takes longer than the movement it is meant to show.</summary>
        private static float _pace = 1f;

        internal static void SetPace(float pace)
        {
            _pace = Mathf.Clamp(pace, 1f, 20f);
            if (IsOpen && _surface != null) _surface.Emit("picker.pace", _pace.ToString("0.##", Culture));
        }
#else
        private const float _pace = 1f;
#endif

        /// <summary>
        /// How long the page gets to say it heard <c>picker.shut</c> at all.
        ///
        /// It should not need any of it: an emit runs the page's handler on the spot, on this thread
        /// (Sideload/Script/Bridge.cs:177-186), so the answer is normally back before <see cref="RequestClose"/>
        /// returns. The window exists for the page that CANNOT answer - an override folder in Mods\ older than
        /// this feature, a script that threw while building - and for that page it is the whole delay Escape
        /// costs, which is why it is two frames and not a second.
        /// </summary>
        private const float AckSeconds = 0.2f;

        /// <summary>
        /// How long the fold itself may take once the page has answered.
        ///
        /// Generous on purpose. The fold is 300 ms of wall clock but fourteen script ticks, and a tick is a
        /// frame - at ten frames a second it takes 1.4s and nothing is wrong. This ceiling is not a timing
        /// budget; it is there so a page that throws in the middle of the fold still lets go of the screen.
        /// </summary>
        private const float FoldSeconds = 2.5f;

        /// <summary>The same ceiling for the slow-motion fold the debug console asks for - eight times as long a
        /// fold cannot share a ceiling with the real one, or the picture being taken is of this guard firing.</summary>
        private const float SlowFoldSeconds = 8f;

        /// <summary>Which of the two the fold now running gets. Set by <see cref="RequestClose"/>.</summary>
        private static float _foldCeiling = FoldSeconds;

        /// <summary>The measured spread, in CSS pixels, so the page can lay itself out without having to measure a
        /// viewport it cannot see. Written by <see cref="Fit"/> and sent with the view.</summary>
        private static float _pageW = FallbackWidth;
        private static float _pageH = FallbackHeight;
        private static float _pageRW = FallbackRight;
        private static float _spreadW = FallbackSpread;

        /// <summary>The fallback spread: the same arithmetic <see cref="Fit"/> does, on the fallback page.</summary>
        private const float FallbackRight = FallbackWidth;                // RightShare is 1
        private const float FallbackSpread = FallbackWidth * 2f;          // + Gutter, which is 0

        internal static bool IsOpen => _host != null;

        internal static int RowCount => _view != null ? _view.Rows.Count : 0;

        /// <summary>How many records the second sheet has drawn since the game started.</summary>
        internal static int RecordsShown { get; private set; }

        /// <summary>
        /// Show the picker over the clipboard. False means nothing was mounted and the caller must let the vanilla
        /// grid run - never leave the clipboard half-functional because an experiment did not come up.
        /// </summary>
        internal static bool TryOpen(Transform canvasRoot, View view, Action<ItemDefinition> onPick)
            => TryOpen(canvasRoot, view, onPick, null);

        /// <summary>
        /// Show the picker as a LIST BUILDER rather than a chooser: a tile is ticked and untied, the picker stays
        /// up, and the caller answers with the state the item ended in.
        ///
        /// This is the shape a slot filter needs. Vanilla's own grid already works this way - hold shift and it
        /// stays open (ScheduleOne.UI.Items/FilterConfigPanel.cs:423-431) - because a whitelist is almost never
        /// one item. A picker that closed on the first tile would make a five-item filter five trips through the
        /// Add button.
        ///
        /// The callback RETURNS the state rather than being told it. The filter is the game's, the write can be
        /// refused, and a tick that says "on" over a filter that did not take it is worse than no tick at all.
        /// </summary>
        internal static bool TryOpen(Transform canvasRoot, View view, Func<ItemDefinition, bool, bool> onToggle)
            => TryOpen(canvasRoot, view, null, onToggle);

        private static bool TryOpen(Transform canvasRoot, View view, Action<ItemDefinition> onPick,
                                    Func<ItemDefinition, bool, bool> onToggle)
        {
            // Each guard answers separately: without that, a picker that never appeared is one silent `false`
            // and the reader cannot tell which of the three stopped it.
            if (canvasRoot == null || view == null || (onPick == null && onToggle == null))
            {
                Core.WarnThrottled("picker-open-args",
                    "Clipwise: the picker was asked to open with no canvas, no view or no callback.");
                return false;
            }
            if (view.Rows.Count == 0)
            {
                Core.WarnThrottled("picker-open-empty",
                    "Clipwise: the picker was asked to open on a list with no rows in it.");
                return false;
            }
            if (!Surfaces.Available)
            {
                Core.WarnThrottled("picker-open-sideload",
                    "Clipwise: Sideload is not available, so the picker cannot be drawn and vanilla's own list stays.");
                return false;
            }

            try
            {
                Close();

                _view = view;
                _onPick = onPick;
                _onToggle = onToggle;
                _single = string.Equals(view.Mode, "filter", StringComparison.Ordinal);

                // AddComponent rather than the (string, params Type[]) constructor: under IL2CPP that overload
                // wants an Il2CppReferenceArray<Il2CppSystem.Type> and a managed Type will not convert.
                _host = new GameObject("CW_Surface");
                var rect = _host.AddComponent<RectTransform>();

                float design = Fit(rect, canvasRoot);
                _host.transform.SetAsLastSibling();
                _onPaper = PaperSheet.Show(rect, _pageW, !_single);

                if (!_single) MountRecord(rect);

                // Named, because the signature takes designShortSide BEFORE the assembly and swapping them is a
                // silent mismatch rather than a compile error. Mount always hands a handle back, even when the
                // host is absent - IsMounted is the question that has an answer.
                _surface = Surfaces.Mount(rect, SurfaceId, BundlePrefix,
                                          designShortSide: design,
                                          hostAssembly: typeof(SurfacePicker).Assembly);

                _surface.OnCall("picker.view", _ => ViewJson(_view))
                        .OnCall("picker.pick", Pick)
                        .OnCall("picker.choose", Choose)
                        .OnCall("picker.sound", name => PickerSounds.Play(name) ? "ok" : "error")
                        .OnCall("picker.fold", Fold)
                        .OnCall("picker.record", Record)
                        .OnCall("picker.fav", Fav)
                        .OnCall("picker.hide", Hide)
                        .OnCall("picker.state", State)
                        // See the listener in app.js: this fires only when a click reached the page and was taken
                        // by something that is not a tile. No line at all after a click on a seed means the
                        // pointer never got here, which is the other half of the same question.
                        .OnCall("picker.stray", on =>
                        {
                            Core.Log.Msg("[Clipwise] a click in the list was taken by '" + on + "', not by a tile.");
                            return "ok";
                        })
                        // The only way out that does not choose something. A surface has no back gesture - right
                        // click and Escape belong to the phone - so without this the picker can be opened and
                        // never left except by picking, which is not a choice the player asked to be given.
                        .OnCall("picker.back", _ => { Close(); return "ok"; })
                        // The page saying it heard picker.shut and has started the fold - see RequestClose.
                        .OnCall("picker.shutting", _ => { _acked = true; return "ok"; });

                if (!Surfaces.IsMounted(SurfaceId))
                {
                    Core.Log.Error("Clipwise: the surface did not mount, so the picker is closed again and vanilla's own list stays.");
                    Close();
                    return false;
                }

                // The wheel is eaten by the crosshair otherwise - see CrosshairGuard for what the probe reported.
                CrosshairGuard.Mute();

                // After the mount, because the page asks for its pictures as soon as it builds and the store has
                // to have them by then. Cached across opens, so this is only slow the first time.
                SurfaceIcons.Supply(_surface, view, SurfaceIcons.OpenBudgetMs, announce: true, out bool more);

                // AND THE REST OF THEM WHILE THE PICKER IS UP. What one frame can pay for was the ceiling on how
                // many pictures a save could have at all, and the rows are ordered with the game's own first, so
                // the tiles that lost theirs were always a mod's - see SurfaceIcons.OpenBudgetMs.
                if (more) _rest = MelonLoader.MelonCoroutines.Start(Rest());

                return true;
            }
            catch (Exception e)
            {
                Core.Log.Warning("[Clipwise] surface picker failed to open: " + e.Message);
                Close();
                return false;
            }
        }

        /// <summary>
        /// Put the host exactly where the game's own selection card sits, and answer the width the page should be
        /// authored for.
        ///
        /// NOT a guess at a size. The first version anchored a fixed 540x620 to the middle of the root canvas, and
        /// on a real clipboard it hung over the top and bottom edges of the board - the card it replaces is inset
        /// inside the clipboard, not the size of it. `ItemSelector` is that card
        /// (`ManagementInterface.ItemSelectorScreen`, ScheduleOne.UI.Management/ItemFieldUI.cs:96), so its own
        /// RectTransform is the answer to both questions at once: where to sit, and how wide the page is.
        ///
        /// Parented to the card's PARENT rather than to the canvas root, because an anchored position means
        /// nothing without the parent it is anchored in. Falls back to the old fixed rect when the card cannot be
        /// found, which is a picker in the wrong place rather than no picker at all.
        /// </summary>
        private static float Fit(RectTransform rect, Transform canvasRoot)
        {
            rect.SetParent(canvasRoot, false);
            rect.anchorMin = new Vector2(0.5f, 0.5f);
            rect.anchorMax = new Vector2(0.5f, 0.5f);
            rect.pivot = new Vector2(0.5f, 0.5f);
            rect.anchoredPosition = Vector2.zero;

            // WRITTEN BEFORE THE MEASURING, not after it. These statics outlive one open and every failure below
            // returns early - without this, a picker that could not find the card would send the page the sizes
            // of the last one that could.
            _pageW = FallbackWidth;
            _pageH = FallbackHeight;
            _pageRW = _single ? 0f : FallbackRight;
            _spreadW = _single ? FallbackWidth : FallbackSpread;

            rect.sizeDelta = new Vector2(_spreadW, FallbackHeight);

            try
            {
                ManagementInterface mi = Singleton<ManagementInterface>.Instance;
                ItemSelector screen = mi != null ? mi.ItemSelectorScreen : null;
                RectTransform card = screen != null ? screen.GetComponent<RectTransform>() : null;

                if (card == null || card.parent == null)
                {
                    Core.Log.Warning("[Clipwise] no ItemSelector card to sit in - using " + _spreadW + "x" + FallbackHeight + ".");
                    return Mathf.Min(_spreadW, FallbackHeight);
                }

                // GetComponent, NOT `as`. Under IL2CPP a cast on the interop object handed back by .parent
                // returns null even when the object is a RectTransform - so this test failed every time, on
                // every machine, and the picker was ALWAYS drawn at the fallback size. That is the whole of
                // "the card extends past the clipboard": 540 wide over a 420-wide clipboard, reported three
                // times and answered three times by changing which object gets measured, when the measuring
                // never ran at all.
                RectTransform holder = card.parent != null ? card.parent.GetComponent<RectTransform>() : null;
                if (holder == null)
                {
                    Core.Log.Warning("[Clipwise] the ItemSelector has no RectTransform parent - using the fallback size.");
                    return Mathf.Min(_spreadW, FallbackHeight);
                }

                // NOT a check on the card: the game activates the selector screen in the very call this patch
                // replaces, so at this moment it is off by definition. Its rect is set from anchors and offsets
                // and reads correctly anyway. The HOLDER is the one that has to be on screen, because that is
                // what the page is parented into.
                if (!holder.gameObject.activeInHierarchy)
                {
                    Core.Log.Warning("[Clipwise] the clipboard is not on screen - using the fallback size.");
                    return Mathf.Min(_spreadW, FallbackHeight);
                }

                // THE HOLDER FOR PLACE, THE PAPER FOR SIZE, and every part of that was learned from a
                // screenshot.
                //
                // Copying the card's anchors AND its anchoredPosition put the page beside the clipboard: a
                // position means nothing without the anchors it was measured against, and the card carries a
                // layout of its own that this object does not have. Filling the holder instead put it in the
                // right place and made it too big - the holder is the screen area, the card is the sheet inside
                // it. So: centred in the holder, at the card's own size.
                // The screen's own rect is the whole clipboard, edge to edge - taking it covered the wooden
                // frame that vanilla leaves showing. The paper inside it is what the player calls the card, and
                // the option grid is a child of that paper, so its PARENT is the thing to measure.
                RectTransform paper = card;
                try
                {
                    RectTransform grid = screen.OptionContainer;
                    RectTransform inner = grid != null && grid.parent != null ? grid.parent.GetComponent<RectTransform>() : null;
                    if (inner != null && inner != card) paper = inner;
                }
                catch (Exception e)
                {
                    Core.WarnThrottled("picker-inner-paper",
                        "Clipwise: the card's inner paper could not be measured, so the sheet is sized off the whole card and may cover vanilla's wooden frame: " + e.Message);
                }

                Vector2 size = paper.rect.size;
                if (size.x < 1f || size.y < 1f) size = new Vector2(FallbackWidth, FallbackHeight);

                // TWO PAGES, AND THE SURFACE HAS TO CARRY BOTH. The left one is exactly vanilla's card, because
                // that is where it is drawn and how it goes on looking like the page it replaces. The right one
                // is the same sheet again - see RightShare - hanging off the perforated edge and past the board.
                float pageW = size.x;
                float pageH = size.y;

                // NO SECOND SHEET FOR A SLOT FILTER - see _single. A width of zero is what the page itself tests,
                // so one number decides the geometry and the page never has to re-derive it from the mode.
                float pageRW = _single ? 0f : Mathf.Round(pageW * RightShare);

                // The ceiling, enforced rather than assumed: "at most as high and as wide as the left". Equal is
                // the ceiling, not a violation of it, and this is what makes that a fact instead of an intention.
                pageRW = Mathf.Min(pageRW, pageW);

                // Exactly twice the card with the constants above (Gutter 0, RightShare 1), and exactly ONE card
                // with no second sheet - the gutter goes with the sheet it separated. Written as the sum anyway,
                // because the sum is the thing that stays true if either constant is ever changed.
                float wanted = _single ? pageW : pageW + Gutter + pageRW;

                // NOT CLAMPED TO THE CANVAS, and that took two measurements to accept.
                //
                // The clipboard is not drawn on a screen-sized canvas with the card inset into it. `ManagementCanvas`
                // IS the card: 420x600, the same rect as the paper, with the Mask inside it at the same size. So
                // every candidate for "how much room is there" answers 420, and clamping to any of them produced a
                // page 151 pixels wide with 26-pixel tiles on it - correct arithmetic against the wrong box.
                //
                // A Canvas does not clip (only the Mask does, and this is out of it), so a rect wider than the
                // canvas simply draws wider.
                RectTransform canvasRect = canvasRoot.GetComponent<RectTransform>();
                Core.LogDebug("[Clipwise] canvas '" + canvasRoot.name + "' rect "
                              + (canvasRect != null ? canvasRect.rect.size.ToString() : "?")
                              + ", scale " + canvasRoot.localScale + ".");

                _pageW = pageW;
                _pageH = pageH;
                _pageRW = pageRW;
                _spreadW = wanted;

                // PLACED AGAINST THE HOLDER, THEN LIFTED OUT OF IT.
                //
                // The holder is where vanilla's card sits, so it is the only thing that answers "where on the
                // screen does this belong". It is also a Mask exactly one card wide, and a wider surface
                // parented into it is cut off - uGUI does not clip by default, but a RectMask2D above you very
                // much does.
                //
                // So: sized and centred under the holder, then re-parented to the canvas with
                // worldPositionStays, which keeps the pixels exactly where they were and leaves the mask behind.
                rect.SetParent(holder, false);
                rect.anchorMin = new Vector2(0.5f, 0.5f);
                rect.anchorMax = new Vector2(0.5f, 0.5f);
                rect.pivot = new Vector2(0.5f, 0.5f);
                rect.anchoredPosition = Vector2.zero;
                rect.sizeDelta = new Vector2(wanted, pageH);
                rect.localScale = Vector3.one;
                rect.localRotation = Quaternion.identity;

                rect.SetParent(canvasRoot, true);

                // And slid right, so it is the LEFT CARD that lands on vanilla's card rather than the middle of
                // the pair. That is what makes the second card look like it opened out beside the clipboard the
                // player was already looking at, instead of the whole picker jumping sideways.
                rect.anchoredPosition += new Vector2(wanted * 0.5f - pageW * 0.5f, 0f);

                // THE TWO PAGE SIZES, SAID OUT LOUD. The rule they have to satisfy is "the right one is at most
                // as high and as wide as the left", and a rule nobody can read off a screenshot is a rule that
                // gets broken by the next change to the arithmetic.
                Core.Log.Msg("[Clipwise] left page " + pageW.ToString("0") + "x" + pageH.ToString("0")
                             + (_single
                                 ? ", no right page (one sheet: slot filter)"
                                 : ", right page " + pageRW.ToString("0") + "x" + pageH.ToString("0")
                                   + " (no wider: " + (pageRW <= pageW) + ", no taller: same height by construction)")
                             + ", surface " + wanted.ToString("0") + "x" + pageH.ToString("0")
                             + " from '" + paper.name + "', centred in '"
                             + holder.name + "' (" + holder.rect.width.ToString("0") + "x"
                             + holder.rect.height.ToString("0") + ").");

                // THE SHORT SIDE, whichever it is. The host scales the page by
                // `min(hostWidth, hostHeight) / designShortSide`, so handing it the smaller of the two is what
                // keeps the scale at exactly 1 and the page authored in real pixels. Passing the width - which is
                // what a one-page picker did, because the page WAS the short side - would scale the whole spread
                // by about a half the moment it got wider than it is tall.
                return Mathf.Min(wanted, pageH);
            }
            catch (Exception e)
            {
                Core.Log.Warning("[Clipwise] could not place the surface: " + e.Message);
                return Mathf.Min(FallbackSpread, FallbackHeight);
            }
        }

        /// <summary>
        /// Convert the icons the opening frame could not pay for, a few milliseconds per frame, and tell the page
        /// ONCE when they have all arrived.
        ///
        /// ONE MESSAGE, AT THE END, AND IT NAMES WHAT ARRIVED. `picker.changed` makes the page rebuild itself,
        /// and a rebuild destroys every tile - which is how #69 stopped clicks being raised at all: press and
        /// release land on two different GameObjects and uGUI raises no click at all. One message a second after
        /// the clipboard opens is a risk worth the pictures; one per frame is the bug back.
        ///
        /// "Something came of it" was too broad a reason to send it. This loop walks every row the mod knows
        /// about, while the search and the filters live in the page - so a player who opens a cold catalogue and
        /// immediately searches for one cached vanilla seed had every remaining picture made for a tile that is
        /// not on the screen, and got the one visible tile destroyed and remade for none of them. The ids go with
        /// the message and the page rebuilds only if one of them is actually on the page.
        ///
        /// On the second open there is nothing left to convert, so nothing is emitted and nothing rebuilds.
        /// </summary>
        private static System.Collections.IEnumerator Rest()
        {
            var arrived = new List<string>();

            // Never in the frame the picker opened: that frame has already spent its budget, and the page has not
            // drawn once yet.
            yield return null;

            bool more = true;
            while (more && IsOpen && _surface != null && _view != null)
            {
                SurfaceIcons.Supply(_surface, _view, SurfaceIcons.FrameBudgetMs, announce: false, out more, arrived);
                yield return null;
            }

            _rest = null;
            if (arrived.Count == 0 || !IsOpen || _surface == null) yield break;

            Core.LogDebug("[Clipwise] icons: " + arrived.Count + " more made after the open - telling the page.");
            AnnounceIcons(string.Join(",", arrived.ToArray()));
        }

        /// <summary>
        /// Tell the page that these item ids now have a picture. The page decides what it costs: a row it is not
        /// showing is marked and nothing is drawn - see the <c>picker.changed</c> listener in app.js.
        ///
        /// One method rather than an <c>Emit</c> at each call site, because the debug console drives this too and
        /// a test that goes down a different road than the coroutine proves the road, not the feature.
        /// </summary>
        internal static void AnnounceIcons(string itemIdsCsv)
        {
            if (_surface == null || !IsOpen) return;
            _surface.Emit("picker.changed", itemIdsCsv ?? "");
        }

        /// <summary>
        /// Ask the page to fold the sheet shut, and close when it says it is done.
        ///
        /// Escape and right-click used to reach <see cref="Close"/> directly, and that is why the picker folded
        /// open on the way in and simply vanished on the way out. The fold is script on the page - an inline
        /// write of a paint-only property is the only thing that animates on this surface at all - so the page
        /// owns the movement and the teardown has to wait for it.
        ///
        /// IT WAITS IN TWO STAGES, because "the page is playing the fold" and "the page never heard me" want
        /// opposite waits and look identical from here. The page answers <c>picker.shutting</c> the moment it
        /// starts, so silence for <see cref="AckSeconds"/> means nobody is listening and the picker closes at
        /// once - Escape must never be a key that does nothing. After an answer it gets
        /// <see cref="FoldSeconds"/>, which is long enough that a bad frame rate is not mistaken for a fault.
        ///
        /// The page that cannot answer is not hypothetical: an override folder left in Mods\ shadows the page
        /// this mod ships and can be any age.
        /// </summary>
        /// <param name="how">Empty for the real thing. "slow" stretches the fold so it can be photographed - the
        /// only way this animation can be looked at at all, since a screenshot costs twice what it lasts.</param>
        internal static void RequestClose(string how = "")
        {
            if (!IsOpen) return;

            // Already folding: pressing Escape again means now.
            if (_closing || _surface == null) { Close(); return; }

            _closing = true;
            _acked = false;
            _foldCeiling = string.Equals(how, "slow", StringComparison.Ordinal) ? SlowFoldSeconds : FoldSeconds;

            try { _surface.Emit("picker.shut", how ?? ""); }
            catch (Exception e)
            {
                Core.Log.Warning("[Clipwise] the picker could not be told to close: " + e.Message);
                Close();
                return;
            }

            _shut = MelonLoader.MelonCoroutines.Start(ShutGuard());
        }

        /// <summary>The ceiling on the closing fold. Counted in unscaled time with nothing but
        /// <c>yield return null</c>, so it depends neither on the game's clock nor on a yield instruction the
        /// IL2CPP support module has to understand.</summary>
        private static System.Collections.IEnumerator ShutGuard()
        {
            float waited = 0f;
            while (!_acked && waited < AckSeconds)
            {
                if (!_closing || !IsOpen) { _shut = null; yield break; }
                waited += UnityEngine.Time.unscaledDeltaTime;
                yield return null;
            }

            if (!_acked)
            {
                _shut = null;
                if (!IsOpen) yield break;

                Core.Log.Warning("[Clipwise] the picker did not answer picker.shut - closing it without the fold."
                                 + " An override folder in Mods\\clipwise\\ older than this build does that.");
                Close();
                yield break;
            }

            waited = 0f;
            while (waited < _foldCeiling * _pace)
            {
                if (!_closing || !IsOpen) { _shut = null; yield break; }
                waited += UnityEngine.Time.unscaledDeltaTime;
                yield return null;
            }

            _shut = null;
            if (!IsOpen) yield break;

            Core.Log.Warning("[Clipwise] the picker started the closing fold and never finished it ("
                             + _foldCeiling + "s) - taking it down.");
            Close();
        }

        internal static void Close()
        {
            _closing = false;
            _acked = false;

            // Stopped rather than left to run out: it exists only to close a picker that is already gone.
            if (_shut != null)
            {
                try { MelonLoader.MelonCoroutines.Stop(_shut); }
                catch (Exception e) { Core.Log.Warning("[Clipwise] the close guard would not stop: " + e.Message); }
                _shut = null;
            }

            // Stopped rather than left to notice: it holds the surface handle, and the next open starts its own.
            if (_rest != null)
            {
                try { MelonLoader.MelonCoroutines.Stop(_rest); }
                catch (Exception e) { Core.Log.Warning("[Clipwise] the icon pass would not stop: " + e.Message); }
                _rest = null;
            }

            // First, and outside the try: the crosshair belongs to the game, and an unmount that throws must not
            // leave it changed.
            CrosshairGuard.Restore();

            try { PaperSheet.Hide(); }
            catch (Exception e) { Core.Log.Warning("[Clipwise] the clipboard's own screen could not be brought back: " + e.Message); }
            _onPaper = false;

            try
            {
                if (_record != null || _recordHost != null) Surfaces.Unmount(RecordId);
                if (_recordHost != null) UnityEngine.Object.Destroy(_recordHost);
                if (_surface != null || _host != null) Surfaces.Unmount(SurfaceId);
                if (_host != null) UnityEngine.Object.Destroy(_host);
            }
            catch (Exception e) { Core.Log.Warning("[Clipwise] surface picker failed to close: " + e.Message); }

            _record = null;
            _recordHost = null;
            _recordText = "";
            _surface = null;
            _host = null;
            _view = null;
            _onPick = null;
            _onToggle = null;
            _single = false;
        }

        /// <summary>One step of the page's fold, so the paper under the second page moves with it.</summary>
        private static string Fold(string open)
        {
            if (!float.TryParse(open, System.Globalization.NumberStyles.Float, Culture, out float width))
            {
                Core.WarnThrottled("picker-fold", "Clipwise: the page sent a fold of '" + open + "', which is not a number.");
                return "error";
            }
            PaperSheet.Fold(width);
            _record?.Emit("record.fold", open);
            return "ok";
        }

        /// <summary>
        /// Lay the record's page over the second sheet. After the list's page in the hierarchy, so it is drawn on top.
        /// </summary>
        private static void MountRecord(RectTransform spread)
        {
            _recordText = "";
            _recordHost = new GameObject("CW_Record");
            var rect = _recordHost.AddComponent<RectTransform>();
            rect.SetParent(spread.parent, false);
            rect.anchorMin = spread.anchorMin;
            rect.anchorMax = spread.anchorMax;
            rect.pivot = spread.pivot;
            rect.localRotation = spread.localRotation;
            rect.localScale = spread.localScale;
            rect.sizeDelta = new Vector2(_pageRW, _pageH);
            rect.anchoredPosition3D = spread.anchoredPosition3D + new Vector3((_spreadW - _pageRW) * 0.5f, 0f, 0f);
            _recordHost.transform.SetAsLastSibling();

            _record = Surfaces.Mount(rect, RecordId, RecordPrefix,
                                     designShortSide: Mathf.Min(_pageRW, _pageH),
                                     hostAssembly: typeof(SurfacePicker).Assembly);
            _record.OnCall("record.get", _ => _recordText);

            if (!Surfaces.IsMounted(RecordId))
                Core.Log.Error("Clipwise: the record's page did not mount, so the second sheet stays empty.");
        }

        /// <summary>The list's page saying what the record shows: the item id, a line break, and the rest as JSON.</summary>
        private static string Record(string text)
        {
            if (_record == null || string.IsNullOrEmpty(text)) return "error";

            int end = text.IndexOf('\n');
            if (end > 0) SurfaceIcons.SupplyRecord(_record, _view, text.Substring(0, end));

            _recordText = text;
            _record.Emit("record.show", text);
            RecordsShown++;
            return "ok";
        }

        /// <summary>
        /// One item id in, written to the field at once, and the picker left up for the page to circle the choice and
        /// fold shut. The page closes it with <c>picker.back</c>; <see cref="ShutGuard"/> does if it never calls.
        ///
        /// Written before the movement and not after it, so Escape in the middle of it cannot lose the choice.
        /// </summary>
        private static string Choose(string itemId)
        {
            if (_view == null || _onPick == null || _closing)
            {
                Core.LogDebug("[Clipwise] a choice was ignored: " + (_closing ? "the picker is closing." : "nothing to write it to."));
                return "error";
            }

            ItemDefinition item = null;
            bool known = string.IsNullOrEmpty(itemId) && _view.NoneRow != null;
            for (int i = 0; !known && i < _view.Rows.Count; i++)
            {
                if (!string.Equals(_view.Rows[i].ItemId, itemId ?? string.Empty, StringComparison.Ordinal)) continue;
                item = _view.Rows[i].Item;
                known = true;
            }
            if (!known)
            {
                Core.Log.Warning("[Clipwise] the page chose '" + itemId + "', which is not on the list.");
                return "error";
            }

            Core.LogDebug("[Clipwise] chose: '" + itemId + "'");
            _onPick(item);

            _closing = true;
            _acked = true;
            _foldCeiling = FoldSeconds;
            _shut = MelonLoader.MelonCoroutines.Start(ShutGuard());
            return "ok";
        }

        /// <summary>
        /// One item id in, the same write-back the game's own grid performs, and the picker closed on the spot. The
        /// empty id is the None/Any line and is a real answer rather than a miss, so it is matched before the lookup.
        ///
        /// On a slot filter this ticks instead. A chooser's page calls <see cref="Choose"/>; this path stays for an
        /// older page in the override folder.
        /// </summary>
        private static string Pick(string itemId)
        {
            if (_view == null) return "error";
            if (_onToggle != null) return Toggle(itemId);
            if (_onPick == null) return "error";

            // What arrived, before anything is decided about it. The picker writes back through a callback the
            // caller owns, so from the outside a pick that chose nothing and a pick that never happened look the
            // same - and "the click does nothing" is the report this mod gets most often.
            Core.LogDebug("[Clipwise] pick: '" + (itemId ?? "(null)") + "'");

            // The None/Any line is not in Rows and its id is empty, so it has to be matched before the lookup or
            // a pot set to "Any" could never be set back to it. Vanilla keeps the same option as the X tile.
            if (string.IsNullOrEmpty(itemId) && _view.NoneRow != null)
            {
                Action<ItemDefinition> none = _onPick;
                Close();
                none(null);
                return "ok";
            }

            foreach (Row row in _view.Rows)
            {
                if (!string.Equals(row.ItemId, itemId ?? string.Empty, StringComparison.Ordinal)) continue;
                Action<ItemDefinition> handler = _onPick;
                ItemDefinition item = row.Item;
                Close();
                handler(item);
                return "ok";
            }

            return "error";
        }

        /// <summary>
        /// Tick or untick one row without closing the picker, and answer the state it ended in.
        ///
        /// The row's own <c>Selected</c> is written from the ANSWER, never from what was asked for: the caller
        /// owns the filter and may decline. Keeping the two in step is what makes a second click on the same tile
        /// take the item off again rather than add it twice.
        /// </summary>
        private static string Toggle(string itemId)
        {
            Core.LogDebug("[Clipwise] toggle: '" + (itemId ?? "(null)") + "'");

            foreach (Row row in _view.Rows)
            {
                if (!string.Equals(row.ItemId, itemId ?? string.Empty, StringComparison.Ordinal)) continue;

                bool now;
                try { now = _onToggle(row.Item, !row.Selected); }
                catch (Exception e)
                {
                    Core.Log.Warning("[Clipwise] the filter refused the item: " + e.Message);
                    return "error";
                }

                row.Selected = now;
                return now ? "on" : "off";
            }

            return "error";
        }

        /// <summary>
        /// Star or unstar one item, and answer the state it ended in so the page does not have to guess.
        ///
        /// Written through <see cref="Prefs.UserPrefs"/> rather than kept in the page: a favourite is the player's,
        /// not this picker's, and the uGUI card and this surface have to agree about it the moment either changes.
        /// </summary>
        private static string Fav(string itemId)
        {
            if (string.IsNullOrEmpty(itemId)) return "error";
            Prefs.UserPrefs.ToggleFavourite(itemId);
            return Prefs.UserPrefs.IsFavourite(itemId) ? "on" : "off";
        }

        /// <summary>Hide or unhide one item, answering the state it ended in. Hidden entries drop out of the
        /// list until the page asks for them back.</summary>
        private static string Hide(string itemId)
        {
            if (string.IsNullOrEmpty(itemId)) return "error";
            Prefs.UserPrefs.ToggleHidden(itemId);
            return Prefs.UserPrefs.IsHidden(itemId) ? "on" : "off";
        }

        /// <summary>
        /// The view settings that outlive one open: <c>sort|favourites|discovered|tierGroups|tierDescending</c>.
        ///
        /// Kept on the C# side because they are the player's and not this page's - the first three were persisted
        /// before this picker existed, and a player who set "sort by yield" last week should not have to set it
        /// again because the screen was rebuilt in a different technology.
        ///
        /// THE SHORT FORM IS STILL ACCEPTED. Three fields is what every build before the tier groups sent, and
        /// the page is a file on disk that a player can be running an older copy of (see the hot-reload override
        /// folder). Missing fields keep whatever is stored rather than resetting it to a default.
        /// </summary>
        private static string State(string arg)
        {
            string[] parts = (arg ?? string.Empty).Split('|');
            if (parts.Length < 3) return "error";

            if (int.TryParse(parts[0], out int sort)) Prefs.UserPrefs.SortMode = sort;
            Prefs.UserPrefs.OnlyFavourites = parts[1] == "1";
            Prefs.UserPrefs.OnlyDiscovered = parts[2] == "1";
            if (parts.Length > 3) Prefs.UserPrefs.TierGroups = parts[3] == "1";
            if (parts.Length > 4) Prefs.UserPrefs.TierDescending = parts[4] == "1";
            if (parts.Length > 5) Prefs.UserPrefs.ListView = parts[5] == "1";
            Prefs.UserPrefs.Flush();
            return "ok";
        }

        // ---- the wire ---------------------------------------------------------------------------------------

        /// <summary>
        /// The whole picker as one JSON object: a title, the tabs, and every row with the tab it belongs to.
        ///
        /// Sent whole rather than paged because the page filters and searches on its own - a keystroke must not
        /// cost a bridge call - and the biggest real list is a few hundred rows of two short strings.
        /// </summary>
        private static string ViewJson(View view)
        {
            if (view == null) return "";

            var sb = new StringBuilder(1024);
            sb.Append("{\"title\":").Append(Quote(view.Title))
              // What the field belongs to - "Pot 3" - so the resting page can say which pot it is about rather
              // than repeating the word the player is already looking at a page of.
              .Append(",\"owner\":").Append(Quote(view.Owner))
              // "" for a field on the clipboard, "filter" for a slot filter's item list. The page draws one
              // section per game category in that mode - "Vanilla" over three hundred items is a heading that
              // groups nothing - and every heading there can be folded shut.
              .Append(",\"mode\":").Append(Quote(view.Mode));

            // THE TWO CARD SIZES, MEASURED IN C# AND SENT. The page cannot ask how big it is: a surface answers
            // layout coordinates and nothing about the viewport, so a script that wants two cards side by side
            // has to be told how wide each of them is. These are the numbers `Fit` just measured, in the same CSS
            // pixels the page is authored in - and `pageRW` already carries the ceiling, so the stylesheet never
            // has to decide how big "at most as wide as the left" is.
            sb.Append(",\"w\":").Append(_spreadW.ToString("0.##", Culture))
              .Append(",\"h\":").Append(_pageH.ToString("0.##", Culture))
              .Append(",\"pageW\":").Append(_pageW.ToString("0.##", Culture))
              .Append(",\"pageRW\":").Append(_pageRW.ToString("0.##", Culture))
              .Append(",\"gap\":").Append(Gutter.ToString("0.##", Culture))
              .Append(",\"paper\":").Append(_onPaper ? "true" : "false")
              .Append(",\"pace\":").Append(_pace.ToString("0.##", Culture));

            // The heading over everything a mod added, taken from the category its own rows are in. Worked out
            // here rather than in the page: a category key is namespaced (`clipwise:vanilla`), and the page
            // guessing at that shape printed the game's own seeds under the heading "VANILLA" twice.
            sb.Append(",\"added\":").Append(Quote(AddedLabel(view)));

            // The three settings that outlive one open, so the page opens the way the player left it.
            sb.Append(",\"sort\":").Append(Prefs.UserPrefs.SortMode)
              .Append(",\"onlyFav\":").Append(Prefs.UserPrefs.OnlyFavourites ? "true" : "false")
              .Append(",\"onlyDisc\":").Append(Prefs.UserPrefs.OnlyDiscovered ? "true" : "false")
              // The tier groups inside a mod's section, and which way round they run. A second level of sorting
              // rather than a mode of the first: a player can ask for tier 5 at the top AND A-Z inside it.
              .Append(",\"group\":").Append(Prefs.UserPrefs.TierGroups ? "true" : "false")
              .Append(",\"dir\":").Append(Prefs.UserPrefs.TierDescending ? "true" : "false")
              .Append(",\"list\":").Append(Prefs.UserPrefs.ListView ? "true" : "false")
              .Append(",\"hiddenCount\":").Append(Prefs.UserPrefs.HiddenCount)
              // The tooltip preference outlived the card it was written for: the bubble beside a tile is the
              // same thing in the same place, so the same switch turns it off.
              .Append(",\"tips\":").Append(Config.Preferences.Tooltips ? "true" : "false");

            // One chip per tag a mod declared. `clipwise:` tags are the host's own bookkeeping - "is this modded",
            // "is this discovered" - and each already has a chip or a section of its own.
            sb.Append(",\"tags\":[");
            bool firstTag = true;
            foreach (string tag in view.Tags)
            {
                if (string.IsNullOrEmpty(tag) || tag.StartsWith("clipwise:", StringComparison.Ordinal)) continue;
                if (!firstTag) sb.Append(',');
                firstTag = false;
                sb.Append("{\"id\":").Append(Quote(tag))
                  .Append(",\"label\":").Append(Quote(Catalog.TagLabel(tag))).Append('}');
            }
            sb.Append(']');

            sb.Append(",\"tabs\":[");
            for (int i = 0; i < view.Categories.Count; i++)
            {
                CategoryDef category = view.Categories[i];
                if (i > 0) sb.Append(',');
                sb.Append("{\"id\":").Append(Quote(category.Key))
                  .Append(",\"label\":").Append(Quote(category.Label)).Append('}');
            }
            sb.Append(']');

            // "Any" or "None", when the field allows it. Sent apart from the rows because it belongs at the top
            // whatever is being searched or sorted - it is the way out, not one of the choices.
            sb.Append(",\"none\":");
            if (view.NoneRow != null)
                sb.Append("{\"name\":").Append(Quote(view.NoneRow.Title))
                  .Append(",\"sel\":").Append(view.NoneRow.Selected ? "true" : "false").Append('}');
            else
                sb.Append("null");

            sb.Append(",\"rows\":[");
            bool first = true;
            foreach (Row row in view.Rows)
            {
                if (!first) sb.Append(',');
                first = false;
                sb.Append("{\"id\":").Append(Quote(row.ItemId))
                  .Append(",\"name\":").Append(Quote(row.Title))
                  .Append(",\"tab\":").Append(Quote(row.CategoryKey))
                  // What the registering mod wrote about this item - for a bred strain, the pair it came from.
                  .Append(",\"note\":").Append(Quote(row.Description))
                  // The page draws the game's own seeds and everything a mod added under separate headings, which
                  // is the one split a player actually thinks in.
                  .Append(",\"vanilla\":").Append(row.Facts != null && !row.Facts.IsModded ? "true" : "false")
                  // Tier, or 0. Read off the tag rather than asked of the mod: a tag is what every mod already
                  // sends, so sorting by tier costs nothing to support and works for the next one too.
                  .Append(",\"tier\":").Append(TierOf(row))
                  // Whether there IS a picture for this row. A tile draws one or the other, never an <img> that
                  // resolves to nothing: ten of nineteen tiles came out as blank grey boxes on a save whose
                  // strain catalogue had registered its seeds but not yet dressed them.
                  .Append(",\"icon\":").Append(SurfaceIcons.Has(row.ItemId) ? "true" : "false")
                  .Append(",\"fav\":").Append(Prefs.UserPrefs.IsFavourite(row.ItemId) ? "true" : "false")
                  .Append(",\"sel\":").Append(row.Selected ? "true" : "false")
                  // What the hover bubble says beyond the name and the pair. Sent with the row rather than
                  // fetched on hover: a bubble that has to ask before it can appear arrives after the pointer
                  // has moved on.
                  .Append(",\"effects\":").Append(Effects(row))
                  .Append(",\"hidden\":").Append(Prefs.UserPrefs.IsHidden(row.ItemId) ? "true" : "false")
                  // Tri-state on purpose: an item that reports nothing about discovery is not the same as one
                  // that reports "not discovered", and the filter must not swallow the first kind.
                  .Append(",\"disc\":").Append(row.Facts?.Discovered == false ? "false" : "true")
                  // What the sort modes read. Sent rather than asked for, because a sort must not cost a call
                  // per comparison.
                  .Append(",\"yield\":").Append((row.Facts?.BaseYield ?? 0).ToString(Culture))
                  .Append(",\"growth\":").Append(Growth(row).ToString(Culture))
                  .Append(",\"value\":").Append((row.Facts?.MarketValue ?? 0f).ToString("0.##", Culture))
                  .Append(",\"tags\":").Append(Tags(row))
                  // The rest of what the game itself knows about this item. Sent because the detail card shows
                  // one line per fact that HAS a value and leaves the row out otherwise - a card that promises a
                  // field and shows nothing under it is worse than a shorter card.
                  .Append(",\"product\":").Append(Quote(row.Facts?.ProductName))
                  .Append(",\"drug\":").Append(Quote(row.Facts?.DrugType))
                  .Append(",\"buy\":").Append((row.Facts?.PurchasePrice ?? 0f).ToString("0.##", Culture))
                  .Append(",\"harvest\":").Append(Quote(row.Facts?.HarvestTarget))
                  // Which mod filed this entry, or null when only the classifier placed it. The card names it so
                  // a player can see where a strain came from without opening the mod list.
                  .Append(",\"source\":").Append(Quote(row.Source))
                  // What the registering mod itself wants on the card, asked NOW rather than remembered - the
                  // one fact that needs it is a player's own name, which they can change at any desk.
                  .Append(",\"facts\":").Append(ExtraFacts(row))
                  .Append('}');
            }
            sb.Append("]}");

            return sb.ToString();
        }

        /// <summary>Numbers on the wire are read by a JSON parser, not by a person, so they are written the way
        /// that parser expects whatever the machine's locale has to say about decimal points.</summary>
        private static readonly System.Globalization.CultureInfo Culture = System.Globalization.CultureInfo.InvariantCulture;

        /// <summary>Growth time in hours, with "no plant" sorting last rather than first - an additive must not
        /// lead a "fastest" list just because it has no growth time at all.</summary>
        private static int Growth(Row row)
        {
            int hours = row?.Facts?.GrowthTimeHours ?? 0;
            return hours > 0 ? hours : int.MaxValue;
        }

        /// <summary>The tags a mod put on this item, as a JSON array. The host's own bookkeeping tags are left
        /// out for the same reason they get no chip.</summary>
        private static string Tags(Row row)
        {
            if (row?.Tags == null || row.Tags.Count == 0) return "[]";

            var sb = new StringBuilder(64);
            sb.Append('[');
            bool first = true;
            foreach (string tag in row.Tags)
            {
                if (string.IsNullOrEmpty(tag) || tag.StartsWith("clipwise:", StringComparison.Ordinal)) continue;
                if (!first) sb.Append(',');
                first = false;
                sb.Append(Quote(tag));
            }
            return sb.Append(']').ToString();
        }

        /// <summary>The rows the registering mod supplied for this item, as a JSON array of label/value pairs,
        /// or <c>[]</c>. See <see cref="Catalog.Facts"/> for why they are asked rather than stored.</summary>
        private static string ExtraFacts(Row row)
        {
            var rows = Catalog.Facts(row?.Source, row?.ItemId);
            if (rows.Count == 0) return "[]";

            var sb = new StringBuilder(64);
            sb.Append('[');
            for (int i = 0; i < rows.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append("{\"k\":").Append(Quote(rows[i].Key))
                  .Append(",\"v\":").Append(Quote(rows[i].Value)).Append('}');
            }
            return sb.Append(']').ToString();
        }

        /// <summary>This item's effects as a JSON array, or <c>[]</c>.</summary>
        private static string Effects(Row row)
        {
            var list = row?.Facts?.Effects;
            if (list == null || list.Count == 0) return "[]";

            var sb = new StringBuilder(64);
            sb.Append('[');
            for (int i = 0; i < list.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append(Quote(list[i]));
            }
            return sb.Append(']').ToString();
        }

        /// <summary>
        /// What to call the half of the list a mod contributed - its own category's label, or a plain fallback
        /// when every row is the game's.
        /// </summary>
        private static string AddedLabel(View view)
        {
            foreach (Row row in view.Rows)
            {
                if (row.Facts == null || !row.Facts.IsModded) continue;
                CategoryDef category = Catalog.GetCategory(row.CategoryKey);
                if (category != null && !string.IsNullOrEmpty(category.Label)) return category.Label;
            }

            return "Added by mods";
        }

        /// <summary>
        /// The number in a <c>...:tier/N</c> tag, or 0 when the item carries none.
        ///
        /// By convention rather than by contract - there is no tier field in the API - and that is on purpose:
        /// every mod already sends tags, so the sort works for any of them without a new call to adopt.
        /// </summary>
        private static int TierOf(Row row)
        {
            if (row?.Tags == null) return 0;

            foreach (string tag in row.Tags)
            {
                if (tag == null) continue;
                int cut = tag.IndexOf(":tier/", StringComparison.Ordinal);
                if (cut < 0) continue;
                if (int.TryParse(tag.Substring(cut + 6), out int tier)) return tier;
            }

            return 0;
        }

        /// <summary>A JSON string, or <c>null</c>. Only the five escapes JSON requires plus control characters -
        /// item titles are game text, not arbitrary input, but a stray quote would still break the parse.</summary>
        private static string Quote(string value)
        {
            if (value == null) return "null";

            var sb = new StringBuilder(value.Length + 2);
            sb.Append('"');
            foreach (char c in value)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
            return sb.ToString();
        }
    }
}
