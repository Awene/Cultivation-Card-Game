// 用本机已安装插件的真实实现作测试；仅替换其外部正则/宏处理为恒等函数。
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import vm from 'node:vm';
const require=createRequire(resolve('../tavern_helper_template-main/package.json'));
const ts=require('typescript');
export const pluginSourcePath=process.env.EJS_PLUGIN_CHAT_SOURCE || 'D:/application/Tavern/SillyTavern-1.16.0/data/default-user/extensions/ST-Prompt-Template/src/function/chat.ts';
const source=readFileSync(pluginSourcePath,'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
  .replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'');
const program=new vm.Script(js+'\n({getChatMessages,getChatMessage});');
export function chatRuntime(messages=[]){
  const chat=messages.map((m,i)=>typeof m==='string'?{mes:m,is_user:i%2===0,is_system:false,name:'测试'}:m);
  return program.runInNewContext({chat,substituteParams:s=>s,getRegexedString:s=>s,regex_placement:{USER_INPUT:1,AI_OUTPUT:2}});
}

// 使用插件的装饰器解析器，在 EJS 正文之前执行 @@if（与世界书扫描顺序一致）。
const lorePath = pluginSourcePath.replace('function/chat.ts', 'function/worldinfo.ts');
const loreFile = ts.createSourceFile(lorePath, readFileSync(lorePath, 'utf8'), ts.ScriptTarget.Latest, true);
const parserSource = loreFile.statements.filter(node =>
  ts.isFunctionDeclaration(node) && node.name?.text === 'parseDecorators'
  || ts.isVariableStatement(node) && node.declarationList.declarations.some(d => d.name.getText() === 'KNOWN_DECORATORS'),
).map(node => node.getText()).join('\n').replace('export function', 'function');
const parseDecorators = vm.runInNewContext(ts.transpileModule(parserSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText + '\nparseDecorators;');
export function activeEntrySource(engine, source, env) {
  const [decorators, body] = parseDecorators(source);
  const condition = decorators.find(line => line.startsWith('@@if '));
  return !condition || engine.render(`<%- !!(${condition.slice(5)}) %>`, env) === 'true' ? body : '';
}
