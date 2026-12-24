export const MODULE = `niks-shared-npc-initiative`;
/** On a Combat while it rolls: the Set of combatant ids that roll for their group. */
export const ROLLING = Symbol(`${MODULE} rolling`);
/** On a Combat: promise that resolves once its last requested roll is done. */
export const ROLL_QUEUE = Symbol(`${MODULE} rollQueue`);

/**
 * Settings read on hot paths, kept in sync by the settings' onChange handlers.
 * @type {{debug: boolean, groupBy: "actor"|"initiative"|"name"}}
 */
export const cachedSettings = {
  debug: false,
  groupBy: 'actor'
};

/**
 * Log a message to the console if debug logging is enabled.
 * @param {string} message - The message to log.
 * @param {boolean} [force=false] - If true, log the message even if debug is disabled.
 */
export function log(message, force = false) {
  if (force || cachedSettings.debug) {
    console.log(`${MODULE} | ${message}`);
  }
}

/**
 * Wrap a method, through libWrapper when it is active, otherwise by replacing it directly.
 * @param {string} target - Path of the method from globalThis, e.g. "CONFIG.Combatant.documentClass.prototype.foo".
 * @param {(wrapped: Function, ...args: any[]) => any} wrapper - Called with the original method bound to `this`.
 * @param {"WRAPPER"|"MIXED"|"OVERRIDE"} [type="MIXED"] - libWrapper type. An OVERRIDE gets the original method too.
 */
export function wrapMethod(target, wrapper, type = 'MIXED') {
  if (globalThis.libWrapper) {
    libWrapper.register(MODULE, target, wrapper, type, { chain: true });
    return;
  }
  const path = target.split('.');
  const name = path.pop();
  const owner = foundry.utils.getProperty(globalThis, path.join('.'));
  const original = owner[name];
  owner[name] = function(...args) {
    return wrapper.call(this, original.bind(this), ...args);
  };
}
