"""Check the seed picker on the real clipboard: one PASS or FAIL per check, screenshots for the parts an eye judges.

Needs a running test slot with Clipwise (Debug), at least one pot in the save.

    python tests/picker_check.py --slot mptest4                 # everything
    python tests/picker_check.py --slot mptest4 --only paper    # one check: paper, chips, views, star, pick, escape, away
"""
import argparse
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
S1 = os.path.normpath(os.path.join(HERE, "..", "..", "Workspace", "tools", "bridge", "s1.py"))
SLOT = None
FAILED = []


def s1(*words):
    done = subprocess.run([sys.executable, S1, "--slot", SLOT, *words], capture_output=True, text=True,
                          encoding="utf-8", errors="replace")
    if done.returncode != 0:
        print("[check] warn: '" + " ".join(words) + "' exited " + str(done.returncode) + ": " + (done.stderr or done.stdout).strip()[:200])
    return done.stdout


def run(command):
    return s1("run", command)


def page(js, tag="cwcheck"):
    """Evaluate an expression in the page and read it back through the log, where console.log lands."""
    stamp = tag + str(int(time.time() * 1000) % 10000000)
    s1("eval", "clipwise", "console.log('" + stamp + "=' + JSON.stringify(" + js + "))")
    time.sleep(0.3)
    found = re.search(re.escape(stamp) + r"=(.*)", s1("log", "--grep", stamp, "-n", "3"))
    return found.group(1).strip() if found else None


def verdict(ok, name, detail=""):
    print(("PASS " if ok else "FAIL ") + name + ((" - " + str(detail)) if detail else ""))
    if not ok:
        FAILED.append(name)


def shot(name):
    print("     shot " + name + ": " + s1("shot").strip())


def is_open():
    return "is not open" not in run("cwicons none")


def open_picker():
    if is_open():
        run("cwshut")
        time.sleep(1)
    log = run("cwfield")
    if "no ItemFieldUI" in log or "no active item field" in log:
        run("cwboard")
        log = run("cwfield")
    time.sleep(1.2)
    return log


def held():
    """What the pot's field holds. Presses the field too, so the picker is up afterwards."""
    found = re.search(r"holds (\S+)", open_picker())
    return found.group(1) if found else None


def check_paper():
    log = open_picker()
    size = re.search(r"second sheet: .*", log)
    verdict("left page" in log, "the picker opens on the pot's field")
    verdict(bool(size), "the second page lies on the game's paper", size.group(0) if size else "")
    verdict(page("view.paper") == "true", "the page draws no paper of its own")
    shot("open")


def check_chips():
    labels = page("filterDefs().map(d => d.label.toLowerCase().replace(/[^a-z]/g, ''))")
    names = re.findall(r'"([a-z]+)"', labels or "")
    double = sorted({n for n in names if names.count(n) > 1})
    verdict(bool(names) and not double, "one chip per effect", str(len(names)) + " chips, double: " + str(double))


def check_sweep():
    """The pointer crosses thirty tiles in a second and a half, then moves slowly from tile to tile."""
    open_picker()
    time.sleep(2)
    for name, step, count in (("fast", 45, 30), ("slow", 250, 8)):
        page("(() => { const rows = view.rows; let n = 0; const t = setInterval(() => { "
             "const r = rows[n %% rows.length]; showRecord(r, 2 + n); n++; if (n >= %d) clearInterval(t); }, %d); "
             "return n; })()" % (count, step))
        print("     " + name + " sweep: " + " ".join(s1("frames", "2").split()))


def check_views():
    """The switch in the head swaps tiles for lines, and the choice is still there after closing."""
    open_picker()
    lines = "document.querySelectorAll('.lane').length"
    before = page(lines)
    s1("click", "clipwise", "#view")
    time.sleep(1)
    after = page(lines)
    verdict(before is not None and (before == "0") != (after == "0"), "the view switches",
            "lines " + str(before) + " -> " + str(after))
    shot("other view")
    run("cwshut")
    time.sleep(1)
    open_picker()
    verdict(page(lines) == after, "the view is kept after closing")
    s1("click", "clipwise", "#view")
    time.sleep(1)
    verdict(page(lines) == before, "the view switches back")


def check_star():
    before = page("view.rows.filter(r => r.fav).length")
    s1("click", "clipwise", ".star")
    time.sleep(1)
    after = page("view.rows.filter(r => r.fav).length")
    verdict(before is not None and before != after, "the star switches", str(before) + " -> " + str(after))
    s1("click", "clipwise", ".star")
    time.sleep(1)


def check_pick():
    was = held()
    run("cwpace 12")
    page("showRecord(view.rows[1], 2)")
    time.sleep(0.8)
    s1("click", "clipwise", ".shot-item")
    time.sleep(1.4)
    shot("circled")
    time.sleep(2.2)
    shot("folding")
    time.sleep(6)
    verdict(not is_open(), "the picker closes itself after the choice")
    run("cwpace 1")
    now = held()
    verdict(now is not None and now != "(none)", "the field holds the choice", str(was) + " -> " + str(now))
    log = s1("log", "--grep", "sound:", "-n", "60")
    for name in ("page", "tick", "mark"):
        verdict("sound: " + name in log, "sound " + name + " played")


def check_escape():
    open_picker()
    run("cwshut")
    time.sleep(1)
    verdict(not is_open(), "Escape folds the picker shut")
    shot("clipboard after closing")


def check_away():
    open_picker()
    run("cwboard")
    time.sleep(0.6)
    verdict(not is_open(), "putting the clipboard away takes the picker with it")


CHECKS = {"paper": check_paper, "chips": check_chips, "sweep": check_sweep, "views": check_views, "star": check_star, "pick": check_pick,
          "escape": check_escape, "away": check_away}


def main():
    global SLOT
    ap = argparse.ArgumentParser()
    ap.add_argument("--slot", required=True)
    ap.add_argument("--only", choices=sorted(CHECKS), nargs="*")
    args = ap.parse_args()
    SLOT = args.slot

    patches = run("cwpatches")
    verdict("all expected targets are patched" in patches, "patches", "" if "all expected" in patches else patches)
    for name, check in CHECKS.items():
        if not args.only or name in args.only:
            print("-- " + name)
            check()

    noise = s1("log", "--grep", r"\[Clipwise\].*(warn|WARN|failed|could not|did not|never)", "-n", "20").strip()
    print("-- log lines that name a fault\n" + (noise or "none"))
    print("FAIL " + ", ".join(FAILED) if FAILED else "PASS all")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(main())
