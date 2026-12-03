"""Local story CSV workspace. Python standard library only."""
from pathlib import Path
from http.client import HTTPConnection, HTTPException
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread, Lock
import argparse, csv, io, json, shutil, webbrowser, hashlib, secrets

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parents[2] / 'Doc/世界书设定相关/凡界剧情.csv'
WORK = ROOT / 'data/剧情设计.csv'
LIMIT = 10 * 1024 * 1024
EXPORT_PROTOCOL = 'overwrite-csv-v2'
EXPORT_BINDING = None
SAVE_LOCK = Lock()

def choose_export_target():
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.wm_attributes('-topmost', 1)
        root.lift()
        root.focus_force()
        try:
            return filedialog.askopenfilename(
                parent=root,
                title='选择要覆盖的原 CSV（绑定后直接覆盖）',
                initialdir=str(SOURCE.parent.resolve()) if SOURCE.parent.exists() else None,
                initialfile=SOURCE.name if SOURCE.exists() else None,
                filetypes=[('CSV', '*.csv')]
            )
        finally:
            root.destroy()
    except Exception as e:
        print(f"choose_export_target error: {e}", flush=True)
        return ''

def validate_csv(text):
    records = list(csv.reader(io.StringIO(text), strict=True))
    if not records or not {'剧情编号','剧情名称','节点编号','节点类型'}.issubset(records[0]): raise ValueError('缺少必要表头')
    if len(set(records[0])) != len(records[0]) or any(not h for h in records[0]): raise ValueError('表头为空或重复')
    if any(len(r) != len(records[0]) for r in records[1:]): raise ValueError('记录列数不一致')

def write_csv(target, text):
    with SAVE_LOCK:
        target.parent.mkdir(exist_ok=True)
        tmp = target.with_suffix('.tmp')
        try:
            tmp.write_text('\ufeff' + text, encoding='utf-8', newline='')
            if target.exists(): shutil.copy2(target, target.with_suffix('.bak.csv'))
            tmp.replace(target)
        finally:
            if tmp.exists(): tmp.unlink()

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Keep the editor's HTML, modules and styles current after local edits.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def guess_type(self, path):
        if str(path).endswith('.mjs'): return 'text/javascript'
        return super().guess_type(path)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def valid_host(self):
        return self.headers.get('Host') in (f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}')

    def reply(self, status, body, kind='text/plain; charset=utf-8'):
        data = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.valid_host():
            return self.reply(403, '仅允许本机访问')
        if self.path == '/api/status':
            return self.reply(200, json.dumps({'exportProtocol': EXPORT_PROTOCOL}), 'application/json')
        if self.path == '/api/source':
            if not SOURCE.exists(): return self.reply(404, '找不到凡界剧情.csv，请手动导入')
            return self.reply(200, SOURCE.read_text(encoding='utf-8-sig'), 'text/csv; charset=utf-8')
        if self.path == '/api/work':
            target = WORK if WORK.exists() else SOURCE
            if not target.exists(): return self.reply(404, '尚无工作文件或示例，请导入 CSV')
            return self.reply(200, json.dumps({'name': target.name, 'csv': target.read_text(encoding='utf-8-sig')}, ensure_ascii=False), 'application/json; charset=utf-8')
        if self.path == '/api/export-targets':
            targets = []
            if SOURCE.exists():
                targets.append({'name': '设定源表 (推荐覆盖)', 'path': str(SOURCE.resolve()), 'rel': 'Doc/世界书设定相关/凡界剧情.csv', 'isDefault': True})
            if WORK.exists():
                targets.append({'name': '工坊工作文件', 'path': str(WORK.resolve()), 'rel': 'tools/.../data/剧情设计.csv', 'isWork': True})
            return self.reply(200, json.dumps(targets, ensure_ascii=False), 'application/json; charset=utf-8')
        # Only serve UI assets, not work files, backups, source, or arbitrary paths.
        if self.path.split('?')[0] not in ('/', '/index.html', '/app.mjs', '/core.mjs', '/style.css'):
            return self.reply(404, '未找到')
        super().do_GET()

    def do_POST(self):
        global EXPORT_BINDING
        if self.path not in ('/api/save', '/api/bind-export', '/api/export') or not self.valid_host(): return self.reply(403, '不允许的请求')
        origin = self.headers.get('Origin')
        if origin and origin not in (f'http://127.0.0.1:{self.server.server_port}', f'http://localhost:{self.server.server_port}'):
            return self.reply(403, '只接受本工具页面的保存请求')
        if self.path == '/api/bind-export':
            if not origin: return self.reply(403, '请从工具页面绑定原文件')
            try:
                target_str = None
                size = int(self.headers.get('Content-Length', '0'))
                if size > 0:
                    raw_body = self.rfile.read(size).decode('utf-8')
                    try:
                        req_data = json.loads(raw_body)
                        if isinstance(req_data, dict) and req_data.get('path'):
                            target_str = req_data['path']
                    except Exception:
                        pass
                if target_str:
                    target = Path(target_str).resolve()
                    if not target.is_absolute():
                        target = (ROOT.parents[2] / target_str).resolve()
                else:
                    selected = choose_export_target()
                    if not selected: return self.reply(200, json.dumps({'cancelled': True}), 'application/json')
                    target = Path(selected).resolve()
                if target.suffix.lower() != '.csv': raise ValueError('请选择 CSV 文件')
                if not target.exists(): raise ValueError(f'目标文件不存在：{target}')
                raw = target.read_bytes()
                if len(raw) > LIMIT: raise ValueError('文件超过 10 MB')
                validate_csv(raw.decode('utf-8-sig'))
                EXPORT_BINDING = {'path': target, 'token': secrets.token_urlsafe(32), 'digest': hashlib.sha256(raw).hexdigest()}
                return self.reply(200, json.dumps({
                    'path': str(target), 'token': EXPORT_BINDING['token'], 'isWorkFile': target == WORK.resolve(),
                }, ensure_ascii=False), 'application/json; charset=utf-8')
            except Exception as e:
                return self.reply(400, '绑定失败：' + str(e))
        if not self.headers.get('Content-Type', '').startswith('text/csv'): return self.reply(415, '需要 CSV 内容')
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if size <= 0 or size > LIMIT: return self.reply(413, '文件为空或超过 10 MB')
            text = self.rfile.read(size).decode('utf-8-sig')
            validate_csv(text)
            if self.path == '/api/export':
                binding = EXPORT_BINDING
                if not binding or not secrets.compare_digest(self.headers.get('X-Export-Token', ''), binding['token']):
                    return self.reply(409, '原文件绑定已失效，请重新绑定')
                target = binding['path']
                if not target.exists() or hashlib.sha256(target.read_bytes()).hexdigest() != binding['digest']:
                    return self.reply(409, '原文件已被其他程序修改或移动，请核对后重新绑定，未覆盖')
                write_csv(target, text)
                binding['digest'] = hashlib.sha256(target.read_bytes()).hexdigest()
                return self.reply(200, '已覆盖原文件：' + str(target))
            write_csv(WORK, text)
            return self.reply(200, '已保存')
        except (UnicodeError, ValueError, csv.Error) as e:
            return self.reply(400, 'CSV 无效：' + str(e))
        except OSError as e:
            return self.reply(500, '文件保存失败：' + str(e))

def check_startup(port, open_browser):
    connection = HTTPConnection('127.0.0.1', port, timeout=3)
    try:
        connection.request('GET', '/api/status')
        response = connection.getresponse()
        if response.status != 200 or json.loads(response.read()).get('exportProtocol') != EXPORT_PROTOCOL:
            raise ValueError('unexpected response from /api/status')
        connection.request('GET', '/')
        response = connection.getresponse()
        if response.status != 200 or '剧情工坊'.encode('utf-8') not in response.read():
            raise ValueError('editor page did not load')
    except (OSError, HTTPException, ValueError) as error:
        print(f'Local HTTP check FAILED: {error}', flush=True)
        print('The listener is still running. This environment could not verify access to it.', flush=True)
        return
    finally:
        connection.close()
    print('Local HTTP check OK: status endpoint and editor page responded.', flush=True)
    if open_browser:
        webbrowser.open(f'http://127.0.0.1:{port}/')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8768)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    except OSError as error:
        print(f'Could not listen on 127.0.0.1:{args.port}: {error}', flush=True)
        raise SystemExit(1)
    # Threading server handles concurrent browser requests; SAVE_LOCK serializes file writes.
    print(f'Plot designer: http://127.0.0.1:{server.server_port}/', flush=True)
    print('Ctrl+C to stop. Work saves go to data/. Export overwrites only the CSV selected by the author.', flush=True)
    Thread(target=check_startup, args=(server.server_port, args.open), daemon=True).start()
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
