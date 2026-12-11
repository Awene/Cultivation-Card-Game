"""Test the request handler directly with disposable files; no sockets or browser."""
import importlib.util
import io
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

spec = importlib.util.spec_from_file_location('plot_server', Path(__file__).with_name('server.py'))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class ServerTest(unittest.TestCase):
    def request(self, path, text=None, origin=None, token=None):
        handler=mod.Handler.__new__(mod.Handler)
        handler.path=path
        handler.server=SimpleNamespace(server_port=8768)
        body=(text or '').encode('utf-8')
        handler.headers={'Host':'127.0.0.1:8768','Content-Type':'text/csv;charset=utf-8','Content-Length':str(len(body))}
        if origin: handler.headers['Origin']=origin
        if token: handler.headers['X-Export-Token']=token
        handler.rfile=io.BytesIO(body)
        handler.wfile=io.BytesIO()
        handler.status=None
        handler.send_response=lambda status:setattr(handler,'status',status)
        handler.send_header=lambda *args:None
        handler.end_headers=lambda:None
        if text is None: handler.do_GET()
        else: handler.do_POST()
        return handler.status,handler.wfile.getvalue().decode('utf-8')

    def test_export_binding_and_conflict(self):
        with tempfile.TemporaryDirectory(prefix='plot-test-',dir=Path(__file__).parent) as temp:
            target=Path(temp)/'original.csv'
            csv='剧情编号,剧情名称,节点编号,节点类型\r\nS,原稿,N,开始\r\n'
            target.write_text(csv,encoding='utf-8-sig')
            old_picker,old_binding,old_work=mod.choose_export_target,mod.EXPORT_BINDING,mod.WORK
            try:
                mod.choose_export_target=lambda: ''
                origin='http://127.0.0.1:8768'
                self.assertTrue(json.loads(self.request('/api/bind-export','{}',origin)[1])['cancelled'])
                mod.choose_export_target=lambda: str(target)
                self.assertEqual(self.request('/api/bind-export','{}','https://other.example')[0],403)
                status,data=self.request('/api/bind-export','{}',origin)
                self.assertEqual(status,200)
                binding=json.loads(data)
                self.assertFalse(binding['isWorkFile'])
                token=binding['token']
                updated=csv.replace('原稿','修订')
                self.assertEqual(self.request('/api/export',updated,origin,'bad')[0],409)
                self.assertEqual(self.request('/api/export','bad',origin,token)[0],400)
                self.assertEqual(self.request('/api/export',updated,origin,token)[0],200)
                self.assertEqual(target.read_text(encoding='utf-8-sig').strip(),updated.strip().replace('\r\n','\n'))
                self.assertIn('原稿',target.with_suffix('.bak.csv').read_text(encoding='utf-8-sig'))
                self.assertEqual(self.request('/api/export',updated.replace('修订','再修订'),origin,token)[0],200)
                target.write_text(csv.replace('原稿','外部修改'),encoding='utf-8-sig')
                self.assertEqual(self.request('/api/export',updated,origin,token)[0],409)
                self.assertIn('外部修改',target.read_text(encoding='utf-8-sig'))
                mod.WORK=target
                status,data=self.request('/api/bind-export','{}',origin)
                self.assertEqual(status,200)
                binding=json.loads(data)
                self.assertTrue(binding['isWorkFile'])
                self.assertEqual(self.request('/api/export',updated,origin,binding['token'])[0],200)
                self.assertIn('外部修改',target.with_suffix('.bak.csv').read_text(encoding='utf-8-sig'))
            finally:
                mod.choose_export_target,mod.EXPORT_BINDING,mod.WORK=old_picker,old_binding,old_work

    def test_persistence_and_guards(self):
        with tempfile.TemporaryDirectory(prefix='plot-test-',dir=Path(__file__).parent) as temp:
            original_work=mod.WORK
            original_source=mod.SOURCE
            mod.WORK=Path(temp)/'data/剧情设计.csv'
            before_source=original_source.read_bytes()
            try:
                status,data=self.request('/api/work')
                self.assertEqual(status,200)
                self.assertEqual(json.loads(data)['name'],'凡界剧情.csv')
                csv='\ufeff剧情编号,剧情名称,节点编号,节点类型,节点批注\r\nS,测试,N,开始,"保留批注\n继续修改"\r\n'
                self.assertEqual(self.request('/api/save',csv)[0],200)
                saved=json.loads(self.request('/api/work')[1])
                self.assertIn('保留批注\n继续修改',saved['csv'].replace('\r\n','\n'))
                self.assertEqual(self.request('/api/save',csv.replace('继续修改','再次修改'))[0],200)
                self.assertIn('继续修改',mod.WORK.with_suffix('.bak.csv').read_text(encoding='utf-8-sig'))
                before=mod.WORK.read_bytes()
                self.assertEqual(self.request('/api/save',csv,'https://unrelated.example')[0],403)
                self.assertEqual(self.request('/api/save','bad,data\n1,2')[0],400)
                self.assertEqual(mod.WORK.read_bytes(),before)
                self.assertEqual(original_source.read_bytes(),before_source)
                self.assertEqual(self.request('/data/work.csv')[0],404)
                self.assertEqual(mod.Handler.guess_type(None,'app.mjs'),'text/javascript')
            finally: mod.WORK=original_work

if __name__=='__main__': unittest.main()
