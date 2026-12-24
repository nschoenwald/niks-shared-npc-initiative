import { ROLLING } from "./const.js";
import { getGroupInitiative, getGroupKey } from "./core.js";

/**
 * Skip dnd5e's roll dialog when the NPC's group already has an initiative, by setting it as a fixed value.
 */
Hooks.on("dnd5e.preConfigureInitiative", (actor, rollConfig) => {
  if (actor.type !== "npc") return;

  // Actor#rollInitiative always rolls in the viewed combat, so values of other combats don't matter.
  // getCombatantsByActor resolves unlinked token actors to their token's combatants.
  const combat = game.combat;
  const combatants = combat?.getCombatantsByActor(actor) ?? [];
  if (combatants.some(c => combat[ROLLING]?.has(c.id))) return;

  // Only when something still needs a value; re-rolling an existing initiative stays a real roll
  const combatant = combatants.find(c => c.initiative === null);
  if (!combatant) return;

  const initiative = getGroupInitiative(combat, getGroupKey(combatant));
  if (initiative !== null) {
    rollConfig.options ??= {};
    rollConfig.options.fixed = initiative;
  }
});
