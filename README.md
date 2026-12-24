# Nik's Shared NPC Initiative

[![Latest Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-shared-npc-initiative/latest/module.zip?label=latest%20downloads)](https://github.com/nschoenwald/niks-shared-npc-initiative/releases/latest)
[![Total Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-shared-npc-initiative/module.zip?label=total%20downloads)](https://github.com/nschoenwald/niks-shared-npc-initiative/releases)

A Foundry VTT module that ensures NPCs of the same type share the same initiative value in combat.

Thanks to TPNils for his excellent work on the "Shared NPC Initiative" module, which was the basis for this module.
https://foundryvtt.com/packages/shared-npc-initiative

I fixed some bugs, improved styling and added new functionality.

---

## Compatibility
- **Foundry VTT**: Version 14.371 or newer
- **Systems**: **DnD5e 6.1.2 or newer**
- **Optional**: [libWrapper](https://foundryvtt.com/packages/lib-wrapper), used automatically when active
---

## Features

### Group NPC Initiative
- **Dynamic Grouping**: All NPCs derived from the same Sidebar Actor (identified by `actorId`) automatically share their initiative. Members of Foundry's own combatant groups keep the initiative of that group. Grouping can alternatively split by initiative bonus or group by combatant name (see **Group NPCs By**).
- **Roll Once**: Rolling initiative for one NPC in the group applies that score to all other NPCs of the same type in the same combat that don't have a value yet. Players only change NPCs they own.
- **Re-Rolling**: Re-rolling one NPC makes a new roll and gives it to the whole group.
- **Moving a Single NPC**: Typing a value into the combat tracker only changes that one NPC. NPCs that join later take the value most of the group has.
- **One Message per Group**: A group rolled together posts a single chat message (and a single Dice So Nice animation) instead of one identical message per NPC. NPCs that take over an existing value don't post a message. If several NPCs are rolled together, a visible one rolls for the group, so players see the message even if other members are hidden.
- **Seamless Dialog Bypassing**: When rolling an individual NPC whose group already has an initiative value, DnD5e's roll configuration dialog is automatically bypassed with the group's score.

### Auto-Apply to New Combatants
- **Seamless Integration**: When a new NPC is added to an ongoing combat, they automatically inherit the group's current initiative.
- **Configurable**: This behavior can be toggled via a world setting (enabled by default).

### Combat Tracker Controls
- **Toggle per Combat**: A "Group NPC Initiative" toggle is added directly to the Combat Tracker header, allowing GMs to enable or disable grouping for specific encounters on the fly. Whether new combats start with it on or off is configurable.
- **DnD5e Coordination**: Disabling the toggle on a combat automatically disables DnD5e's native initiative grouping for that encounter as well.

### DnD5e's own "Roll Once per Creature" vs. this module
DnD5e has its own system setting that rolls once for identical tokens. While this module's toggle is on, NPCs follow this module's grouping, whether the DnD5e setting is on or off. The differences:
- **DnD5e** groups tokens with the same base actor *and* the same roll formula, and only before the combat has started.
- **This module** groups according to **Group NPCs By**, at any time during combat, and also hands the group's value to NPCs that join later.

Switching this module's toggle off for a combat also switches DnD5e's grouping off for that combat.

## Settings
- **Enabled for New Combats**: (World, Boolean, default: true) Whether the "Group NPC Initiative" toggle starts switched on for newly created combats.
- **Group NPCs By**: (World, Choice, default: Base actor) Which NPCs share initiative: *Base actor*, *Base actor and initiative bonus*, or *Combatant name*.
- **Apply Initiative to New Combatant**: (World, Boolean, default: true) Automatically apply the current initiative of other combatants of the same actor type to any new combatant added to the combat tracker.
- **Enable Debug Logging**: (World, Boolean, default: false) Output diagnostic logs to the developer console.

## How it Works
The module works by:
1. Giving every NPC a group key built from the **Group NPCs By** setting: the `actorId` (linking unlinked tokens to their base actor), optionally combined with `system.attributes.init.total`, or the combatant name. The key replaces the one of DnD5e's `Combatant5e#getInitiativeGroupingKey`, so the system (and modules like Midi QOL that re-roll initiative each round) use the same groups.
2. Wrapping `Combat#rollInitiative`, which every initiative roll goes through. One requested member rolls for each group, and the result is written to the other members. If the group already has a value, it is used without rolling. Rolls of the same combat run one after another, so NPCs rolled at the same time still share one result.
3. Setting a fixed value in the `dnd5e.preConfigureInitiative` hook to skip the roll dialog when the group already has an initiative.
4. Hooking into `preCreateCombatant` to inject the group's initiative into newly added combatants before creation (combatants created with an initiative already set keep it).
5. Adding an ApplicationV2-compatible UI toggle to the `CombatTracker` to store a `disabled` flag on the `Combat` document (pre-set in `preCreateCombat` when **Enabled for New Combats** is off).
6. Registering the method changes through libWrapper when it is active, and changing the prototype directly otherwise.

---
**Author**: nikolai.sw

---

## Languages

🇬🇧 English · 🇩🇪 Deutsch · 🇫🇷 Français (thanks Kameleau)

Translations into other languages by native speakers are welcome as an issue or pull request.

---

## Modules by Nik

All modules by Nik, with what they do: **[nschoenwald.github.io](https://nschoenwald.github.io/)**
