// The host's prompt manager and macro registry belong to the parent realm.
// Install on this instance only, and restore its previous method on unload.
const doc = window.parent.document;
const module = doc.createElement('script');
module.type = 'module';
const owner = 'bengexiuxian-macros-' + getScriptId();
module.id = owner;
const prior = doc.getElementById(owner);
prior?.dispatchEvent(new Event('dispose'));
prior?.remove();
module.textContent = `
import { promptManager, oai_settings } from './scripts/openai.js';
import { power_user } from './scripts/power-user.js';
import { macros } from './scripts/macros/macro-system.js';
const owner = document.getElementById(${JSON.stringify(owner)});
import { eventSource, event_types } from './scripts/events.js';
function install() {
  if (!owner?.isConnected || !promptManager) return;
  const manager = promptManager;
  const previous = manager.preparePrompt;
  const prepare = function(prompt, original = null) {
    if (!owner.isConnected || power_user.experimental_macro_engine
        || oai_settings.extensions?.cultivation_card?.id !== 'bengexiuxian'
        || !prompt.content || prompt.system_prompt || prompt.marker
        || !oai_settings.prompts.some(p => p.identifier === prompt.identifier && p.content === prompt.content)) {
      return previous.call(this, prompt, original);
    }
    const copy = previous.call(this, { ...prompt, content: '' }, original);
    const group = this.getActiveGroupCharacters();
    const env = macros.envBuilder.buildFromRawEnv({
      content: prompt.content, original, groupOverride: group.length ? group.join(', ') : null,
      replaceCharacterCard: true, dynamicMacros: {}, postProcessFn: text => text,
    });
    copy.content = macros.engine.evaluate(prompt.content, env);
    return copy;
  };
  manager.preparePrompt = prepare;
  owner.addEventListener('dispose', () => {
    if (manager.preparePrompt === prepare) manager.preparePrompt = previous;
  }, { once: true });
}
if (promptManager) install();
else if (owner) {
  eventSource.once(event_types.APP_READY, install);
  owner.addEventListener('dispose', () => eventSource.removeListener(event_types.APP_READY, install), { once: true });
}`;
doc.head.append(module);
window.addEventListener('pagehide', () => {
  module.dispatchEvent(new Event('dispose'));
  module.remove();
}, { once: true });
