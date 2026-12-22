#if SNITCH
using Clipwise.UI;
using Snitch.Api;

namespace Clipwise.Profiling
{
    /// <summary>
    /// The mod's panel in the Snitch profiler. The host finds SnitchProbe.Register() by name. Debug builds only: a
    /// Release DLL contains no Snitch types.
    /// </summary>
    internal static class SnitchProbe
    {
        public static void Register()
        {
            Panel p = Profiler.RegisterPanel("Clipwise", "Clipwise (seed picker)");
            p.Text(() => "picker " + (SurfacePicker.IsOpen ? "open" : "closed"));
            p.Counter("Rows", () => SurfacePicker.RowCount, "");
            p.Counter("Records shown", () => SurfacePicker.RecordsShown, "");
            p.Log();
        }
    }
}
#endif
