import sys, os, json, time, subprocess, threading, http.server, socketserver, functools
from playwright.sync_api import sync_playwright

D = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", 8765))

def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=D)
    h.log_message = lambda *a, **k: None
    class S(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
    s = S(("127.0.0.1", PORT), http.server.SimpleHTTPRequestHandler.__class__ and functools.partial(type("H", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a, **k: None}), directory=D))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

def open_page(p, res):
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True,
        args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"])
    pg = b.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
    pg.on("console", lambda m: print("console:", m.text) if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: print("PAGEERROR", e))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html?res={res}")
    pg.wait_for_function("window.READY === true", timeout=120000)
    return b, pg

def main():
    mode = sys.argv[1]
    res = os.environ.get("RES", "0.67")
    serve()
    with sync_playwright() as p:
        b, pg = open_page(p, res)
        if mode == "stills":
            out = os.path.join(D, "stills"); os.makedirs(out, exist_ok=True)
            for t in [float(x) for x in sys.argv[2:]]:
                t0 = time.time(); pg.evaluate(f"window.renderAt({t})")
                pg.screenshot(path=f"{out}/t_{t:06.2f}.jpg", type="jpeg", quality=88)
                print("still", t, round(time.time() - t0, 2), "s")
        else:  # frames: start end step
            s, e, step = int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
            out = os.path.join(D, "frames"); os.makedirs(out, exist_ok=True)
            fps = pg.evaluate("window.FPS")
            t0 = time.time()
            for i in range(s, e, step):
                pg.evaluate(f"window.renderAt({i / fps})")
                pg.screenshot(path=f"{out}/f_{i:05d}.jpg", type="jpeg", quality=90)
                if (i - s) % (step * 10) == 0: print("frame", i, round(time.time() - t0, 1), "s", flush=True)
        b.close()

main()
