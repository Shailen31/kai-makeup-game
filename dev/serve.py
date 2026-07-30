"""Dev server that refuses to let the browser cache anything.

`python -m http.server` sends no Cache-Control, so browsers fall back to heuristic
freshness and will happily reuse a stale ES module across a page reload — which looks
exactly like a fix not having been applied. Every response here is no-store.
"""
import argparse
import http.server
import socket


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):          # one line per request, without the noise
        if '200' not in fmt % args:
            super().log_message(fmt, *args)


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8080)
    ap.add_argument('--dir', default='.')
    a = ap.parse_args()

    handler = lambda *args, **kw: NoCache(*args, directory=a.dir, **kw)
    ip = lan_ip()
    print(f'\n  Kairo\'s Make up Extravaganza — no-cache dev server')
    print(f'  this machine : http://localhost:{a.port}')
    if ip:
        print(f'  your phone   : http://{ip}:{a.port}')
    print('  Ctrl+C to stop\n')
    http.server.ThreadingHTTPServer(('0.0.0.0', a.port), handler).serve_forever()
