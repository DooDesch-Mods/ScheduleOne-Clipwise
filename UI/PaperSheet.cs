using System;

namespace Clipwise.UI
{
    /// <summary>
    /// The paper under the picker, which is the game's own.
    ///
    /// The clipboard's sheet is a mesh, <c>Paper</c>, lit by the clipboard's lamp, and the game writes its screens
    /// onto a canvas in front of it. The picker does the same: its pages are drawn without a background, the config
    /// screen behind them is switched off for as long as the picker is up, and the second page gets a copy of the
    /// same mesh beside the first, hinged on the crease.
    /// </summary>
    internal static class PaperSheet
    {
        /// <summary>How far behind the page the copied sheet's face lies, in canvas units (a millimetre each): far
        /// enough not to fight the page for depth, and still in front of the board's rim.</summary>
        private const float Behind = 0.4f;

        private static CanvasGroup _screen;
        private static GameObject _fold;

        /// <summary>
        /// Lay the paper out under <paramref name="surface"/>. False means the page has to draw its own background:
        /// the picker is not on the clipboard, or the game's sheet is not where it is expected.
        /// </summary>
        /// <param name="crease">Where the second page starts, from the surface's left edge.</param>
        /// <param name="second">Whether there is a second page to lay paper under.</param>
        internal static bool Show(RectTransform surface, float crease, bool second)
        {
            Hide();

            try
            {
                ManagementClipboard board = Singleton<ManagementClipboard>.InstanceExists ? Singleton<ManagementClipboard>.Instance : null;
                if (board == null || !surface.IsChildOf(board.ClipboardTransform))
                {
                    Core.LogDebug("[Clipwise] the picker is not on the clipboard, so it draws its own paper.");
                    return false;
                }

                MeshRenderer paper = Paper(board.ClipboardTransform);
                if (paper == null)
                {
                    Core.WarnThrottled("paper-missing", "Clipwise: the clipboard has no 'Paper' mesh, so the picker draws its own paper.");
                    return false;
                }

                if (second) Copy(paper, surface, crease);

                ClipboardScreen main = Singleton<ManagementInterface>.Instance.MainScreen;
                _screen = main.Container.GetComponent<CanvasGroup>();
                if (_screen == null) _screen = main.Container.gameObject.AddComponent<CanvasGroup>();
                _screen.alpha = 0f;
                _screen.blocksRaycasts = false;
                return true;
            }
            catch (Exception e)
            {
                Core.WarnThrottled("paper-failed", "Clipwise: the game's paper could not be used, the picker draws its own: " + e.Message);
                Hide();
                return false;
            }
        }

        /// <summary>How far the second sheet is open, 0 shut and 1 open. Called for every step of the page's fold.</summary>
        internal static void Fold(float open)
        {
            if (_fold == null) return;
            bool there = open > 0.001f;
            if (_fold.activeSelf != there) _fold.SetActive(there);
            if (there) _fold.transform.localScale = new Vector3(Mathf.Clamp01(open), 1f, 1f);
        }

        /// <summary>Take the copy away and give the clipboard its own screen back.</summary>
        internal static void Hide()
        {
            if (_fold != null) UnityEngine.Object.Destroy(_fold);
            _fold = null;

            if (_screen != null)
            {
                _screen.alpha = 1f;
                _screen.blocksRaycasts = true;
            }
            _screen = null;
        }

        private static MeshRenderer Paper(Transform clipboard)
        {
            var all = clipboard.GetComponentsInChildren<MeshRenderer>(true);
            for (int i = 0; i < all.Length; i++)
                if (all[i] != null && all[i].gameObject.name == "Paper") return all[i];
            return null;
        }

        private static void Copy(MeshRenderer paper, RectTransform surface, float crease)
        {
            Rect page = surface.rect;

            // The hinge: on the crease, turned like the canvas, so scaling its x folds the sheet onto the crease.
            _fold = new GameObject("CW_Paper");
            Transform hinge = _fold.transform;
            hinge.SetParent(surface.parent, false);
            hinge.position = surface.TransformPoint(new Vector3(page.xMin + crease, page.center.y, 0f));
            hinge.rotation = surface.rotation;

            Mesh mesh = paper.GetComponent<MeshFilter>().sharedMesh;
            var sheet = new GameObject("Sheet");
            sheet.layer = paper.gameObject.layer;
            sheet.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = sheet.AddComponent<MeshRenderer>();
            renderer.sharedMaterials = paper.sharedMaterials;
            renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;

            // First exactly onto the original, then carried over to the hinge with its place in the world kept.
            sheet.transform.SetParent(paper.transform.parent, false);
            sheet.transform.localPosition = paper.transform.localPosition;
            sheet.transform.localRotation = paper.transform.localRotation;
            sheet.transform.localScale = paper.transform.localScale;
            sheet.transform.SetParent(hinge, true);

            Bounds box = mesh.bounds;
            var min = new Vector3(float.MaxValue, float.MaxValue, float.MaxValue);
            var max = new Vector3(float.MinValue, float.MinValue, float.MinValue);
            for (int i = 0; i < 8; i++)
            {
                var corner = new Vector3((i & 1) == 0 ? box.min.x : box.max.x,
                                         (i & 2) == 0 ? box.min.y : box.max.y,
                                         (i & 4) == 0 ? box.min.z : box.max.z);
                Vector3 at = hinge.InverseTransformPoint(sheet.transform.TransformPoint(corner));
                min = Vector3.Min(min, at);
                max = Vector3.Max(max, at);
            }

            // Its left edge onto the crease, its face just behind the page. A canvas looks along +z, so the face is
            // the smallest z.
            sheet.transform.localPosition += new Vector3(-min.x, 0f, Behind - min.z);

            Core.LogDebug("[Clipwise] second sheet: " + (max.x - min.x).ToString("0") + "x" + (max.y - min.y).ToString("0")
                          + ", the game's own ends " + max.x.ToString("0.0") + " past the crease and lies " + min.z.ToString("0.0")
                          + " behind the page.");
            Fold(0f);
        }
    }
}
