#!/usr/bin/env python3
# Tap round trip measured from another machine over the real network, without a browser (python3 stdlib only).
# Does what the page script does on a tap of a radio group (Choice): POST /p/<page>/act, then waits for the
# server's patch on the page's live stream (/p/<page>/events). Ends on the value that was selected at the start.
#   ssh <host> python3 - <aui-host:port> <page> <radio-name> <value-a> <value-b> [taps] < scripts/latency-remote.py
# Each tap is a real action: it goes into the action log like a person's tap would.
import http.client, json, re, sys, threading, time, urllib.request

host, page, name, a, b = sys.argv[1:6]
taps = int(sys.argv[6]) if len(sys.argv) > 6 else 10
taps += taps % 2
base = f"http://{host}/p/{page}"
hn, port = host.split(":")
events, cond = [], threading.Condition()


def reader():
    c = http.client.HTTPConnection(hn, int(port), timeout=120)
    c.request("GET", f"/p/{page}/events")
    r = c.getresponse()
    ev = None
    while True:
        line = r.readline()
        if not line:
            return
        line = line.decode().rstrip("\n")
        if line.startswith("event:"):
            ev = line[6:].strip()
        elif line.startswith("data:") and ev in ("patch", "full"):
            d = json.loads(line[5:], strict=False)
            with cond:
                events.append((time.perf_counter(), d.get("v")))
                cond.notify_all()


def html():
    return json.load(urllib.request.urlopen(base + "/html", timeout=20))


j = html()
s = j["html"]
i = s.find(f'name="{name}"')
h = re.search(r'data-aui-change="([^"]+)"', s[s.rfind("data-aui-change=", 0, i) - 1 : i]).group(1)
cur = re.search(rf'name="{name}" value="([^"]+)" checked', s)
cur = cur.group(1) if cur else None
values = [b, a] if cur == a else [a, b]
v = j["v"]
threading.Thread(target=reader, daemon=True).start()
time.sleep(1.0)
act_ms, total_ms = [], []
for k in range(taps):
    val = values[k % 2]
    with cond:
        n0 = len(events)
        v = events[-1][1] if events else v
    t0 = time.perf_counter()
    req = urllib.request.Request(base + "/act", data=json.dumps({"h": h, "v": v, "value": val}).encode(), headers={"content-type": "application/json"})
    res = json.load(urllib.request.urlopen(req, timeout=20))
    t1 = time.perf_counter()
    if not res.get("ok"):
        print("act failed:", res)
        sys.exit(1)
    with cond:
        cond.wait_for(lambda: len(events) > n0, timeout=10)
        t2 = events[n0][0] if len(events) > n0 else None
    act_ms.append((t1 - t0) * 1000)
    if t2:
        total_ms.append((t2 - t0) * 1000)
    time.sleep(0.4)


def q(xs, p):
    xs = sorted(xs)
    return round(xs[min(len(xs) - 1, int(p * len(xs)))]) if xs else float("nan")


print(f"{host} {page} {name}: {len(total_ms)}/{taps} taps")
print(f"  tap -> /act answered     median {q(act_ms, .5)} ms  p90 {q(act_ms, .9)} ms")
print(f"  tap -> patch received    median {q(total_ms, .5)} ms  p90 {q(total_ms, .9)} ms  max {round(max(total_ms)) if total_ms else 'nan'} ms")
