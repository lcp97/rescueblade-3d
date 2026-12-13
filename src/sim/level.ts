import { TILE_WIDTH } from './constants';

/** Tile types as Copter.ls reads them on contact. */
export enum TileType {
  Sea = 0,
  Ground = 1,
  Shallows = 2,
  Shore = 3,
  Helipad = 4,
}

/** Scenery ids from the third row of a map (QuadTileNear.ls). */
export enum Scenery {
  None = 0,
  HqLeft = 1,
  HqRight = 2,
  Palm = 3,
}

export interface LevelMap {
  types: number[];
  heights: number[];
  scenery: number[];
}

export interface LevelDef {
  id: string;
  name: string;
  /** Original "Maps" cast text: three comma separated rows of equal length. */
  map: LevelMap;
  /** Mission text shown at the start (Mission.ls). */
  missionText: string;
  timeBonus: number;
  /** Stage x of the bell buoys in the level's score frame. */
  buoyStageX: number[];
  /** Stage x of the copter sprite in the same frame. */
  copterStageX: number;
}

/** Parses the original map text. Throws when the three rows differ in length. */
export function parseMap(text: string): LevelMap {
  const rows = text
    .trim()
    .split(/\s+/)
    .map((row) => row.split(',').map((v) => parseInt(v, 10)));
  if (rows.length < 3) throw new Error(`Map needs 3 rows, got ${rows.length}`);
  const [types, heights, scenery] = rows;
  if (types.length !== heights.length || heights.length !== scenery.length) {
    throw new Error('List mismatch in map rows');
  }
  return { types, heights, scenery };
}

/** Index (0-based) of the base helipad: the middle tile, as in Mission.ls. */
export function baseTileIndex(map: LevelMap): number {
  return map.types.length / 2 - 1;
}

/**
 * Position along the strip, in tiles (0-based, fractional), of a sprite that
 * starts at stage x `stageX` while the copter starts at `copterStageX`.
 *
 * Copter.ls starts the copter at mapXPos = 256 - 64 - Xpos + count/2 * 128 and
 * the map scrolls under it, so a sprite placed dx pixels to the right of the
 * copter is dx pixels further along the strip.
 */
export function stripPosition(def: LevelDef, stageX: number): number {
  const count = def.map.types.length;
  const copterMapX = 256 - 64 - def.copterStageX + (count / 2) * TILE_WIDTH;
  const mapX = copterMapX + (stageX - def.copterStageX);
  const loop = count * TILE_WIDTH;
  return (((mapX % loop) + loop) % loop) / TILE_WIDTH;
}

/** Level 1 map, identical to extracted/rescueblade/assets/texts/6_001__Level1.txt. */
export const LEVEL1_MAP_TEXT = `0,0,3,4,2,0,0,3,1,1,1,1,1,1,1,5,4,1,1,1,1,1,1,4,2,0,0,0,3,1,1,2,0,0
0,0,0,0,0,0,0,0,0,-20,25,40,50,20,0,0,0,0,10,30,40,40,30,0,0,0,0,0,0,0,10,20,0,0
0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,0,0`;

export const LEVEL1: LevelDef = {
  id: 'rb1',
  name: 'RescueBlade - Level 1',
  map: parseMap(LEVEL1_MAP_TEXT),
  missionText: 'Touch down on every HeliPad\nand ring each Bell Buoy.',
  timeBonus: 2200,
  // score.json, frame 20, sprites 57-59 (Bell Buoy behavior) and sprite 4 (Copter).
  buoyStageX: [1600, 2300, 2600],
  copterStageX: 257,
};
