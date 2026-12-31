import { Island, Isle } from './island';
import type { IsleDef, LevelDef } from './level';

/**
 * Remake: an open map of several isles. Each isle is an Island of its own,
 * worked out round its own middle; this one gathers what stands on them, in
 * the coordinates of the map, and answers for the land under any point. To the
 * rest of the game it is one more island.
 */

/** Depth of the open sea between the isles, as round every island. */
const DEEP = -150;
/** Past the coast the bottom is this far out at its deepest (see Island.rawHeight). */
const SLOPE = 480;

/** Frame of the oil rig: its deck, and where on it the helipad stands (over the quarters). */
export const RIG = { deck: 118, half: 62, pad: [30, 26], padTop: 150, padRadius: 40 } as const;

/** Isles never change, and planting one takes a moment: they are made once. */
const lands = new Map<IsleDef, Island>();

function landOf(level: LevelDef, isle: IsleDef, i: number): Island {
  let land = lands.get(isle);
  if (!land) {
    // Only what makes the land: none of the rules of the mission.
    const { id, number, goal, startDamage, completeText, briefingHint, medals, missionText, timeBonus, copterStageX } = level;
    land = new Island({
      ...{ id, number, goal, startDamage, completeText, briefingHint, medals, missionText, timeBonus, copterStageX },
      name: isle.name,
      testProps: false,
      bonusSurvivors: false,
      mapPickups: false,
      buoyStageX: [],
      seed: i * 17,
      ...isle.land,
      map: isle.map,
    });
    lands.set(isle, land);
  }
  return land;
}

export class Archipelago extends Island {
  private readonly parts: Isle[];
  /** Past this distance from its middle there is only deep water round an isle, squared. */
  private readonly shores: number[];

  constructor(level: LevelDef) {
    super(level);
    this.parts = level.isles!.map((def, i) => ({ name: def.name, x: def.x, z: def.z, land: landOf(level, def, i) }));
    this.shores = this.parts.map((p) => (p.land.radius * 1.06 + SLOPE) ** 2);
    this.parts.forEach(({ x, z, land }, i) => {
      const def = level.isles![i];
      const at = <T extends { x: number; z: number }>(o: T): T => ({ ...o, x: o.x + x, z: o.z + z });
      this.helipads.push(...land.helipads.map((p) => ({ ...at(p), tile: i * 100 + p.tile, isBase: !!def.base && p.isBase })));
      this.obstacles.push(...land.obstacles.map(at));
      this.scenery.push(...land.scenery.map(at));
      this.pickups.push(...land.pickups.map(at));
      this.gulls.push(...land.gulls.map((g) => ({ ...g, cx: g.cx + x, cz: g.cz + z })));
      if (i === 0) Object.assign(this.start, at(land.start));
    });
    if (level.rig) this.placeRig(level.rig);
  }

  private placeRig({ x, z, angle }: NonNullable<LevelDef['rig']>): void {
    const { deck, half } = RIG;
    this.obstacles.push({ kind: 'oilrig', x, z, halfWidth: half, halfDepth: half, angle, base: -60, top: deck });
    const [dx, dz] = this.onRig(-28, -28);
    this.obstacles.push({ kind: 'rigPart', x: dx, z: dz, halfWidth: 13, halfDepth: 13, angle, base: deck, top: deck + 100 });
    const [qx, qz] = this.onRig(RIG.pad[0], RIG.pad[1]);
    this.obstacles.push({ kind: 'rigPart', x: qx, z: qz, halfWidth: 29, halfDepth: 31, angle, base: deck, top: deck + 27 });
    this.helipads.push({ tile: -2, isBase: false, x: qx, z: qz, top: RIG.padTop, radius: RIG.padRadius, ship: true });
  }

  /** World (x, z) of a point of the rig's deck. */
  onRig(along: number, across: number): [number, number] {
    const { x, z, angle } = this.level.rig!;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [x + along * c - across * s, z + along * s + across * c];
  }

  override get isles(): readonly Isle[] {
    return this.parts;
  }

  /** The isle at (x, z), its shallows included, or null out at sea. */
  isleAt(x: number, z: number): Isle | null {
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < this.shores[i]) return p;
    }
    return null;
  }

  override rawHeight(x: number, z: number): number {
    const p = this.isleAt(x, z);
    return p ? p.land.rawHeight(x - p.x, z - p.z) : DEEP;
  }

  override terrainHeight(x: number, z: number): number {
    const p = this.isleAt(x, z);
    return p ? p.land.terrainHeight(x - p.x, z - p.z) : DEEP;
  }
}

/** What the ground is like at a point: that of the isle there. */
export function themeAt(island: Island, x: number, z: number): LevelDef['theme'] {
  if (!(island instanceof Archipelago)) return island.level.theme;
  return island.isleAt(x, z)?.land.level.theme;
}

export const makeIsland = (level: LevelDef): Island => (level.isles ? new Archipelago(level) : new Island(level));

