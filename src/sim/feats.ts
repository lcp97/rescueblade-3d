import type { Game, GameEvent } from './game';

/**
 * The deeds that earn the secret skins. SPOILERS: the game never tells the
 * player what they are, only what they did once they have done it. Keep them
 * out of the README, the changelog and the game's texts.
 */
export const FEATS = {
  /** Level 5 in this many ticks (4:30): gold allows 6:15. */
  stormTicks: 8100,
  /** Gulls caught alive in one mission without hitting any. */
  gulls: 4,
  /** An engine-out landing counts when the glide began at least this high above the ground, in px. */
  glideFrom: 100,
  /** Slaps from the whale in one mission. */
  slaps: 3,
} as const;

/** How each secret skin was earned, told once it is. */
export const FEAT_TEXT: Record<string, string> = {
  thunder: 'You brought all twelve survivors out of the storm in four and a half minutes.',
  seagull: 'You caught four seagulls in one mission and did not hurt a feather.',
  phantom: 'You glided down to a helipad with a dead engine, without a scratch, and finished the mission.',
  orca: 'You let the whale slap the cable guy three times, and still finished the job.',
  blackout: 'You wore out the black helicopter and it never touched you.',
  gold: 'You have the gold medal on all nine levels.',
};

/** Watches one mission from take-off to the end. */
export class FeatTracker {
  private slaps = 0;
  /** Damage when the glide with a dead engine began, or null. */
  private glide: number | null = null;
  private glided = false;

  /** After every tick, with what happened in it. */
  watch(g: Game, events: readonly GameEvent[]): void {
    // A landing at the base may end the mission in this very tick: that one counts too.
    if ((g.mission !== 'running' && g.mission !== 'complete') || g.mode !== 'mission') return;
    for (const e of events) if (e.type === 'whaleSlap') this.slaps++;
    const c = g.copter;
    if (c.contact === 'none') {
      if (c.fuel > 0) this.glide = null;
      else if (this.glide === null && c.y - 16 - c.groundY >= FEATS.glideFrom) this.glide = c.damage;
    } else {
      if (this.glide !== null && c.pad >= 0 && c.damage <= this.glide) this.glided = true;
      this.glide = null;
    }
  }

  /** The secret skins a completed mission earns. `golds` counts the levels with a gold medal, this flight included. */
  earned(g: Game, golds: number): string[] {
    if (g.mission !== 'complete' || g.mode !== 'mission') return [];
    const out: string[] = [];
    const { stats } = g;
    if (g.level.number === 5 && stats.ticks <= FEATS.stormTicks) out.push('thunder');
    if (stats.gullsCaught >= FEATS.gulls && stats.gullsHit === 0) out.push('seagull');
    if (this.glided) out.push('phantom');
    if (this.slaps >= FEATS.slaps) out.push('orca');
    if (g.level.number === 9 && stats.damageTaken === 0) out.push('blackout');
    if (golds >= 9) out.push('gold');
    return out;
  }
}
