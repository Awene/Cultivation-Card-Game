import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';

function contents(preset) {
  const scripts = preset.extensions?.tavern_helper?.scripts ?? [];
  return [...preset.prompts, ...scripts.flatMap(s => s.type === 'folder' ? s.scripts : [s])];
}

function filePath(dir, name) {
  const path = resolve(dir, name);
  const rel = relative(dir, path);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw Error('预设正文路径越界：' + name);
  return path;
}

function atomicWrite(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

export function materialize(dir, index) {
  const preset = structuredClone(index.原生预设);
  for (const item of contents(preset)) {
    if (!item.本地正文) continue;
    item.content = readFileSync(filePath(dir, item.本地正文), 'utf8').replace(/\r\n/g, '\n');
    delete item.本地正文;
  }
  const ids = new Set(preset.prompts.map(p => p.identifier));
  if (ids.size !== preset.prompts.length) throw Error('预设存在重复的条目标识');
  for (const { order } of preset.prompt_order) {
    const list = order.map(p => p.identifier);
    if (new Set(list).size !== list.length || list.some(id => !ids.has(id))) throw Error('预设排序包含重复或失效的条目');
  }
  return preset;
}

export function sourcePaths(dir, index) {
  return contents(index.原生预设).filter(p => p.本地正文).map(p => dirname(filePath(dir, p.本地正文)));
}

// Use the native preset endpoint: the Helper synchronization schema omits native
// chat-completion settings and replaces prompt UUIDs used by the Prime assistant.
async function client() {
  const base = new URL(process.env.TAVERN_URL || 'http://127.0.0.1:8000/');
  const token = await fetch(new URL('csrf-token', base), { signal: AbortSignal.timeout(8000) });
  if (!token.ok) throw Error('酒馆连接失败：HTTP ' + token.status);
  const cookie = token.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ');
  const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': (await token.json()).token, Cookie: cookie };
  return async (path, body) => {
    const res = await fetch(new URL(path, base), { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw Error('酒馆预设接口 ' + path + ' 返回 HTTP ' + res.status);
    return res.json();
  };
}

async function readRemote(post, name) {
  const data = await post('api/settings/get', {});
  const index = data.openai_setting_names.indexOf(name);
  if (index < 0) return null;
  const preset = data.openai_settings[index];
  return typeof preset === 'string' ? JSON.parse(preset) : preset;
}

function checkEntries(local, remote, force) {
  if (force) return;
  const ids = p => JSON.stringify(p.prompts.map(x => [x.identifier, x.name]).sort());
  if (!remote || ids(local) !== ids(remote)) throw Error('目标不存在或条目清单有变化，确认后可用 -f 同步。');
}

export async function pushNative(name, preset, force) {
  const post = await client();
  if (!force) checkEntries(preset, await readRemote(post, name), false);
  const saved = await post('api/presets/save', { apiId: 'openai', name, preset });
  if (saved.name !== name) throw Error('酒馆返回的预设名与目标不一致');
}

export async function pullNative(sync, index, options, yaml) {
  const remote = await readRemote(await client(), sync.name);
  if (!remote) throw Error('酒馆缺少预设：' + sync.name);
  checkEntries(index.原生预设, remote, options.should_force);
  const previous = new Map(contents(index.原生预设).map(x => [x.identifier ?? x.id, x.本地正文]));
  for (const item of contents(remote)) {
    const id = item.identifier ?? item.id;
    let path = previous.get(id);
    if (!path && options.should_split && item.content) {
      const folder = item.identifier ? '条目' : '脚本';
      path = folder + '/' + String(id).replace(/[^a-z0-9_-]/gi, '_') + (item.identifier ? '.txt' : '.js');
    }
    if (!path || typeof item.content !== 'string') continue;
    atomicWrite(filePath(sync.dir, path), item.content);
    delete item.content;
    item.本地正文 = path;
  }
  atomicWrite(sync.file, yaml.stringify({ 原生预设: remote }, { lineWidth: 0 }));
}
