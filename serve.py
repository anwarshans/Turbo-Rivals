from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import socket
import sys


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, format, *args):
        pass


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return '127.0.0.1'


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
lan_ip = get_lan_ip()
print(f'Turbo Rivals server running:')
print(f'  Local:  http://localhost:{port}')
print(f'  Mobile: http://{lan_ip}:{port}  (same Wi-Fi)')
ThreadingHTTPServer(('0.0.0.0', port), NoCacheHandler).serve_forever()
