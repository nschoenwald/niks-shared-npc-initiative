import { MODULE, log, ROLLING, ROLL_QUEUE, cachedSettings, wrapMethod } from "./const.js";

/**
 * Whether shared initiative is disabled for a combat.
 * @param {Combat} combat
 * @returns {boolean}
 */
export function isDisabled(combat) {
  return combat.getFlag(MODULE, 'disabled') ?? false;
}

/**
 * The key of the group a combatant shares initiative with, or null if it doesn't share (player characters, members of
 * core combatant groups, placeholders without an actor, combats with the toggle off).
 * Read through dnd5e's method, so other modules' wrappers of it apply here too. Nik's DnD5e Tweaks, for example, uses
 * one to keep summons that follow their summoner apart from independent copies of the same creature.
 * @param {Combatant} combatant
 * @returns {string|null}
 */
export function getGroupKey(combatant) {
  if (!combatant.combat || isDisabled(combatant.combat)) return null;
  if (combatant.group || combatant.actor?.type !== 'npc') return null;
  return combatant.getInitiativeGroupingKey() ?? null;
}

/**
 * The initiative of a group. Members can differ after a manual edit: the most common value counts, so a single
 * creature that was moved doesn't decide for the others. In a tie, the first value found wins.
 * @param {Combat} combat
 * @param {string|null} key - The group key, see getGroupKey.
 * @returns {number|null}
 */
export function getGroupInitiative(combat, key) {
  if (!key) return null;
  const counts = new Map();
  for (const c of combat.combatants) {
    if (!Number.isFinite(c.initiative) || getGroupKey(c) !== key) continue;
    counts.set(c.initiative, (counts.get(c.initiative) ?? 0) + 1);
  }
  let best = null;
  for (const [value, count] of counts) {
    if (best === null || count > counts.get(best)) best = value;
  }
  return best;
}

/**
 * Replacement for Combatant5e#getInitiativeGroupingKey. dnd5e builds a complete roll for it just to compare formulas,
 * and always groups by base actor. This key follows the "Group NPCs By" setting and costs nothing.
 * midi-qol's initiative reroll each round reads it as well.
 * @this {Combatant}
 * @param {Function} original
 * @param {...any} args
 * @returns {string|null}
 */
function initiativeGroupingKey(original, ...args) {
  // Core combatant groups share the group's own initiative, whatever the toggle says
  if (this.group) return original(...args);
  if (this.combat && isDisabled(this.combat)) return null;
  if (this.actor?.type !== 'npc') return original(...args);
  // Being rolled right now: without a key, dnd5e rolls instead of copying a value the group already has
  if (this.combat?.[ROLLING]?.has(this.id)) return null;

  const actorId = this.actorId;
  if (!actorId) return null;
  switch (cachedSettings.groupBy) {
    case 'name': return `name:${this.name}`;
    case 'initiative': return `${actorId}:${this.actor.system.attributes?.init?.total ?? ''}`;
    default: return actorId;
  }
}

/**
 * Roll once per group and give the result to the whole group.
 * @param {Combat} combat
 * @param {(ids: string[], options: object) => Promise<Combat>} wrapped
 * @param {string[]} ids - The requested combatants.
 * @param {Set<string>} rerolls - Those that already had a value when the roll was requested.
 * @param {object} options - Options of Combat#rollInitiative.
 * @returns {Promise<Combat>}
 */
async function rollGroups(combat, wrapped, ids, rerolls, options) {
  const toRoll = new Set();
  /** @type {Map<string, Combatant[]>} Requested members by group */
  const requested = new Map();
  for (const id of ids) {
    const combatant = combat.combatants.get(id);
    if (!combatant) continue; // Deleted while waiting for an earlier roll
    const key = getGroupKey(combatant);
    if (!key) {
      toRoll.add(id);
      continue;
    }
    // Got its value from an earlier roll of the group while waiting: that's not a re-roll
    if (Number.isFinite(combatant.initiative) && !rerolls.has(id)) continue;
    if (!requested.has(key)) requested.set(key, []);
    requested.get(key).push(combatant);
  }

  // Pick who rolls. It has to be a requested member, since a choice from the roll dialog is stored on its actor.
  // A visible one is preferred: the message of a hidden combatant only goes to the GM.
  const groups = [];
  const rollers = new Set();
  for (const [key, members] of requested) {
    const reroll = members.some(c => rerolls.has(c.id));
    const value = reroll ? null : getGroupInitiative(combat, key);
    const roller = value === null ? (members.find(c => !c.hidden) ?? members[0]) : null;
    if (roller) {
      toRoll.add(roller.id);
      rollers.add(roller.id);
    }
    const receivers = combat.combatants.filter(c => c !== roller && c.isOwner
      && (reroll || !Number.isFinite(c.initiative)) && getGroupKey(c) === key);
    groups.push({ key, value, roller, receivers });
  }

  combat[ROLLING] = rollers;
  let result;
  try {
    // Called even when nothing is left to roll, so other modules' wrappers always run
    result = await wrapped(ids.filter(id => toRoll.has(id)), options);
  } finally {
    delete combat[ROLLING];
  }

  const updates = [];
  const recover = [];
  for (const { key, value, roller, receivers } of groups) {
    const initiative = roller ? roller.initiative : value;
    if (!Number.isFinite(initiative)) continue; // Another module prevented the roll
    log(`${roller ? 'Rolled' : 'Using'} initiative ${initiative} for group ${key}`);
    for (const c of receivers) {
      if (!combat.combatants.has(c.id)) continue;
      if (ids.includes(c.id) || !Number.isFinite(c.initiative)) recover.push(c.id);
      if (c.initiative !== initiative) updates.push({ _id: c.id, initiative });
    }
  }
  if (updates.length) {
    const updateOptions = { turnEvents: false };
    if (options.updateTurn === false) updateOptions.combatTurn = combat.turn;
    await combat.updateEmbeddedDocuments('Combatant', updates, updateOptions);
  }
  // dnd5e recovers uses "on initiative" only for the combatants it rolled itself
  for (const id of recover) {
    const combatant = combat.combatants.get(id);
    if (combatant) await combat._recoverUses?.({ initiative: combatant });
  }
  return result;
}

/**
 * Wrapper for Combat#rollInitiative, which every initiative roll goes through (tracker, sheet, Roll All, Roll NPCs).
 * @this {Combat}
 * @param {Function} wrapped
 * @param {string|string[]} ids
 * @param {object} [options]
 * @returns {Promise<Combat>}
 */
function rollInitiative(wrapped, ids, options = {}) {
  const requested = Array.from(new Set(typeof ids === 'string' ? [ids] : ids));
  const combatants = requested.map(id => this.combatants.get(id)).filter(c => c);
  if (isDisabled(this) || !combatants.some(c => getGroupKey(c))) return wrapped(ids, options);

  // One roll at a time per combat: when several members are rolled at once, the later ones take the first result
  const rerolls = new Set(combatants.filter(c => Number.isFinite(c.initiative)).map(c => c.id));
  const roll = () => rollGroups(this, wrapped, requested, rerolls, options);
  const result = (this[ROLL_QUEUE] ?? Promise.resolve()).then(roll);
  this[ROLL_QUEUE] = result.catch(() => {}); // The caller gets the error, the next roll starts fresh
  return result;
}

/**
 * Patch the initiative methods. Called from the module's init hook, after settings are registered.
 */
export function patchInitiative() {
  wrapMethod('CONFIG.Combat.documentClass.prototype.rollInitiative', rollInitiative);
  // OVERRIDE runs innermost, so other modules' wrappers of the key still apply on top of it
  wrapMethod('CONFIG.Combatant.documentClass.prototype.getInitiativeGroupingKey', initiativeGroupingKey, 'OVERRIDE');
}

// Start new combats with grouping on or off, according to the "Enabled for New Combats" setting
Hooks.on('preCreateCombat', (combat) => {
  if (game.settings.get(MODULE, 'enabledByDefault')) return;
  if (combat.getFlag(MODULE, 'disabled') !== undefined) return;
  combat.updateSource({ [`flags.${MODULE}.disabled`]: true });
});

// Automatically apply initiative to new combatants if enabled
Hooks.on('preCreateCombatant', (combatant) => {
  if (!game.settings.get(MODULE, 'applyInitiativeToNewCombatant')) return;
  if (!combatant.combat || Number.isFinite(combatant.initiative)) return;

  const initiative = getGroupInitiative(combatant.combat, getGroupKey(combatant));
  if (initiative !== null) {
    log(`Automatically applying initiative ${initiative} to new combatant ${combatant.name}`);
    combatant.updateSource({ initiative });
  }
});
