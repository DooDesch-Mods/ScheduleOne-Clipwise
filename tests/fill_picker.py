"""Fill the seed picker with bred strains, or open it on the nearest pot.

Needs a running test slot with Clipwise (Debug) and BreedToSeed (Debug). Discovers strains with the game's own
`setdiscovered` and saves. Breed to Seed files its known strains when the game starts, so the slot has to be started
again (session.ps1 -Template none) before they are in the picker. `--open` opens the clipboard with `cwboard`, presses
the seed field with `cwfield` and takes a screenshot.

    python tests/fill_picker.py --slot mptest4 --count 36      # discover and save
    python tests/fill_picker.py --slot mptest4 --open          # only open
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
S1 = os.path.normpath(os.path.join(HERE, "..", "..", "Workspace", "tools", "bridge", "s1.py"))
PORTS = {"mptest": 6136, "mptest2": 6137, "mptest3": 6138, "mptest4": 6139, "mptest5": 6160, "mptest6": 6163}


def s1(slot, *words):
    done = subprocess.run([sys.executable, S1, "--slot", slot, *words], capture_output=True, text=True,
                          encoding="utf-8", errors="replace")
    if done.returncode != 0:
        print("[fill] warn: '" + " ".join(words) + "' exited " + str(done.returncode) + ": " + done.stderr.strip())
    return done.stdout


def bridge(slot, command, args=None):
    body = json.dumps({"command": command, "args": args or {}, "timeoutMs": 20000}).encode()
    req = urllib.request.Request("http://127.0.0.1:%d/command" % PORTS[slot], data=body,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as answer:
        text = answer.read().decode("utf-8", "replace")
    print("[fill] " + command + ": " + text[:160])


def discover(slot, count):
    ids = re.findall(r"id=(b2s_\w+)", s1(slot, "run", "b2sdump"))[:count]
    if not ids:
        print("FAIL no strain ids from b2sdump - is BreedToSeed (Debug) in the slot?")
        return False
    for one in ids:
        s1(slot, "console", "setdiscovered " + one)
    bridge(slot, "save_now")
    print("PASS " + str(len(ids)) + " strains discovered and saved - start the slot again, then run --open")
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--slot", required=True, choices=sorted(PORTS))
    ap.add_argument("--count", type=int, default=36)
    ap.add_argument("--open", action="store_true")
    args = ap.parse_args()

    if not args.open:
        return 0 if discover(args.slot, args.count) else 1

    s1(args.slot, "run", "cwboard")
    log = s1(args.slot, "run", "cwfield")
    page = re.search(r"left page .*", log)
    print(("PASS " + page.group(0)) if page else "FAIL the picker did not open:\n" + log)
    time.sleep(1.5)
    print(s1(args.slot, "shot").strip())
    return 0 if page else 1


if __name__ == "__main__":
    sys.exit(main())
