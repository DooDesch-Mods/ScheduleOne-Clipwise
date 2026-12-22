using Clipwise.UI;
using HarmonyLib;

namespace Clipwise.Patches
{
    /// <summary>
    /// Makes Escape (and right-click) close the picker without also closing the clipboard behind it.
    ///
    /// Vanilla dispatches one exit through a priority-ordered listener list, and <c>ClipboardScreen</c> claims it at
    /// priority 10. Registering another listener would mean handing the game an IL2CPP delegate; swallowing the
    /// dispatch for the one frame the picker is open achieves the same thing in managed code only, and no listener
    /// can act on an exit the player meant for the picker.
    /// </summary>
    [HarmonyPatch(typeof(GameInput), "Exit")]
    internal static class ExitPatch
    {
        [HarmonyPrefix]
        private static bool Prefix()
        {
            if (!SurfacePicker.IsOpen) return true;

            // Asked, not taken: the page plays the fold backwards and closes itself when it lands. A second
            // Escape during the fold closes it at once - see SurfacePicker.RequestClose.
            SurfacePicker.RequestClose();
            return false;
        }
    }

    /// <summary>
    /// The clipboard put away with the picker still up takes the picker with it. Without this the page stays mounted
    /// on a clipboard nobody holds, and the next Escape is spent on closing it unseen.
    /// </summary>
    [HarmonyPatch(typeof(ManagementInterface), nameof(ManagementInterface.Close))]
    internal static class ClipboardClosePatch
    {
        [HarmonyPostfix]
        private static void Postfix()
        {
            if (!SurfacePicker.IsOpen) return;
            Core.LogDebug("[Clipwise] the clipboard was put away, closing the picker with it.");
            SurfacePicker.Close();
        }
    }
}
