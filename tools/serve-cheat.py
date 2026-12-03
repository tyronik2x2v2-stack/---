import http.server, socketserver, os, urllib.parse

ROOT = '/home/user/---'
CHEAT = 'cheat-0.28.4.html'


class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = urllib.parse.urlparse(path).path
        if p in ('/', '/index.html', '/cheat', '/cheat/'):
            return os.path.join(ROOT, CHEAT)
        return super().translate_path(path)

    def end_headers(self):
        # чтобы браузер точно открывал страницу, а не скачивал/показывал текст
        if self.path.split('?')[0] in ('/', '/index.html', '/cheat', '/cheat/') or self.path.endswith('.html'):
            self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a):
        pass


os.chdir(ROOT)
socketserver.TCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(('0.0.0.0', 8000), H) as httpd:
    httpd.serve_forever()
