import { AUTOROTATION, MISSION } from './constants';
import type { Game, GameEvent } from './game';
import type { CallKind } from './missions/calls';
import type { SurpriseKind } from './surprises';

/**
 * Remake: Rescue Control on the radio. It says who is calling and where to go,
 * when to come home, what has just gone wrong, and passes the time now and
 * then. One line at a time: what is urgent cuts in, the small talk waits.
 */
export interface RadioLine {
  text: string;
  /** 2 urgent, 1 about the mission, 0 small talk. */
  weight: 0 | 1 | 2;
}

export const RADIO = {
  /** A line stays for this long plus so much a letter, in ticks. */
  hold: 55,
  perLetter: 1.7,
  /** Silence after a line, and before small talk. */
  gap: 24,
  quiet: 34 * 30,
  /** The same kind of call is not repeated sooner than this. */
  again: 25 * 30,
} as const;

/** The first call of each mission: who needs help, and where. */
const CALL: Record<string, string[]> = {
  rb1: ['Rescue Control to RescueBlade: inspection day. Ring the three buoys, touch every pad, and be back for lunch.'],
  rb2: ['Rescue Control here. The mechanics want their toolbox and the pilots want their fuel. Send the cable guy shopping.'],
  rb3: ['Mayday from the forest ranger: palm trees on fire all around the island. Fill the tank and get spraying!'],
  rb4: ['Mayday from the oil rig: the crew is in the life rafts. Follow the arrow out to sea.'],
  rb5: ['Mayday, mayday! A ship is aground in the storm with people on deck. Get out there, and hold on tight.'],
  rb6: ['The power plant is calling: workers on the roofs, and three fuel rods getting hot. Mind the transformers.'],
  rb7: ['The research station has gone quiet. Three people are under the snow, so blow gently.'],
  rb8: ['A submarine has surfaced in the ice with a cargo nobody wants. Ship to RescueBlade: our hold is open.'],
  rb9: ['They have taken the cable guy! After that black helicopter, RescueBlade!'],
};

const SURPRISE_CALL: Record<SurpriseKind, string[]> = {
  wind: ['Weather warning: the wind is turning, and picking up. Watch your drift.', 'The windsock has just torn itself off the pole. Hold on up there.'],
  drift: ['A life raft has slipped its anchor and is drifting away. Get to it before it is gone!', 'One of the rafts is adrift! Follow the arrow, it is on the move.'],
  sinking: ['The wreck is taking on water! She is going down with people on deck.', 'She is sinking! Get them off that ship first.'],
  engine: ['Your engine is missing beats, we can hear it from here. Keep some height, or land on a pad and we will fix it.', 'Rough engine, RescueBlade? Any helipad will do, the mechanics are quick.'],
};

const SURPRISE_OVER: Partial<Record<SurpriseKind, string>> = {
  wind: 'The wind is easing off. Good flying.',
  engine: 'That engine sounds healthy again.',
  sinking: 'She is gone. Anyone left is afloat in a life jacket: fish them out.',
};

const CALLS: Record<CallKind, string[]> = {
  land: ['Somebody is waving at us from the hills. Pick them up, please.', 'A hiker is lost on the island and very sorry about it.', 'One stranded birdwatcher. The birds are fine.'],
  sea: ['Swimmer in trouble off the coast. Get the cable guy wet.', 'Somebody is drifting out on the current. Bring them back.', 'A surfer has lost the board, and the shore.'],
  group: ['A boat has gone down! The crew is in the water, all of them.', 'Mayday from a fishing boat. Too late for the boat, not for the crew.'],
  injured: ['Somebody is hurt and needs the doctor. Do not hang about.', 'Medical emergency on the island. Look for the red cross.'],
  rig: ['The oil rig wants a crew taken ashore. They wait next to the derrick.'],
  fire: ['A palm tree is on fire. Hold the winch key and give it a shower.', 'Smoke on the island! Get some water on it.', 'The barbecue has got out of hand. Bring the hose.'],
};

/** On duty in the archipelago: the same, with the place it comes from. */
const ISLE_CALLS: Record<CallKind, string[]> = {
  land: ['Somebody is stranded on {}. Pick them up, please.', '{} calling: a hiker is lost, and very sorry about it.', 'One stranded birdwatcher on {}. The birds are fine.'],
  sea: ['Swimmer in trouble off {}. Get the cable guy wet.', 'A surfer has lost the board, and the shore. Last seen off {}.', 'Somebody is drifting out from {}. Bring them back.'],
  group: ['A boat has gone down off {}! The crew is in the water, all of them.', 'Mayday from a fishing boat near {}. Too late for the boat, not for the crew.'],
  injured: ['Somebody is hurt on {} and needs the doctor. Do not hang about.', 'Medical emergency on {}. Look for the red cross.'],
  rig: ['{} calling: some of our people are on deck and want to go home.', 'A crew wants to be taken off {}. They wait next to the derrick.'],
  fire: ['Fire on {}! Hold the winch key and give it a shower.', 'Smoke over {}. Get some water on it.', 'The barbecue on {} has got out of hand. Bring the hose.'],
};

const MISSED = ['We were too late for that one.', 'That one could not wait any longer. The boat is going out instead.', 'Another crew had to take that call.'];

const SMALL_TALK = [
  'The coffee at the base is ready. It has been ready since Tuesday.',
  'If you see a seagull with a sandwich, that is my sandwich.',
  'The cable guy asks if he may choose the music today. We said no.',
  'Tower to everyone: whoever parked on pad one, your lights are on.',
  'Our new recruit asked where the brake is. We said: B.',
  'Lovely day for it. Somebody has to say it.',
  'The mechanics have painted a line where you usually land. It is not on the pad.',
  'Reminder: the winch is for people, not for fishing. Mostly.',
  'We are keeping count of the scratches. For science.',
  'The lighthouse keeper says hello. He says it every ten seconds.',
];

const pick = <T>(list: readonly T[], rand: () => number): T => list[Math.floor(rand() * list.length) % list.length];

export class Radio {
  /** The line on the air, or null. */
  line: RadioLine | null = null;
  /** Counts the lines, so that the same text twice still shows as new. */
  count = 0;
  private until = 0;
  private quietSince = 0;
  private queue: RadioLine[] = [];
  private readonly said = new Map<string, number>();
  private readonly talk: string[];

  constructor(private readonly g: Game, private readonly rand: () => number = Math.random) {
    this.talk = [...SMALL_TALK];
  }

  /** After every tick, with what happened in it. */
  step(events: readonly GameEvent[]): void {
    const { g } = this;
    if (g.mode !== 'mission') return;
    const t = g.tick;
    for (const e of events) this.hear(e);
    if (g.mission === 'running') this.watch();
    if (this.line && t >= this.until) {
      this.line = null;
      this.quietSince = t;
    }
    const next = this.queue[0];
    if (next && (!this.line ? t >= this.quietSince + RADIO.gap || next.weight === 2 : next.weight > this.line.weight)) {
      this.queue.shift();
      this.line = next;
      this.count++;
      this.until = t + RADIO.hold + next.text.length * RADIO.perLetter;
    }
    if (!this.line && !this.queue.length && g.mission === 'running' && t - this.quietSince > RADIO.quiet && this.talk.length) {
      this.say('talk', 0, this.talk.splice(Math.floor(this.rand() * this.talk.length), 1)[0]);
    }
  }

  /** Puts a line in the queue; the same `key` again only after a while (or never, with `once`). */
  private say(key: string, weight: RadioLine['weight'], text: string | undefined, once = false): void {
    const last = this.said.get(key);
    if (!text || (last !== undefined && (once || this.g.tick - last < RADIO.again))) return;
    this.said.set(key, this.g.tick);
    if (weight === 2) this.queue = this.queue.filter((l) => l.weight === 2);
    if (this.queue.length < 3) this.queue.push({ text, weight });
  }

  private hear(e: GameEvent): void {
    const { g } = this;
    switch (e.type) {
      case 'start':
        this.say('call', 1, pick(CALL[g.level.id] ?? [g.level.call ?? ''], this.rand), true);
        if (g.survivors.some((s) => s.injury)) this.say('hurt', 1, 'Some of them are hurt and getting worse: look for the red crosses, and take those first.', true);
        break;
      case 'say':
        this.say(e.text, e.weight, e.text, true);
        break;
      case 'call':
        // The call of the shift itself comes first.
        this.say(`call ${e.number}`, 1, e.place ? pick(ISLE_CALLS[e.kind], this.rand).replace('{}', e.place) : pick(CALLS[e.kind], this.rand));
        break;
      case 'callMissed':
        this.say(`missed ${e.left}`, 2, e.left > 1 ? pick(MISSED, this.rand) : e.left === 1 ? 'Too late again. One more missed call and we send you home.' : undefined);
        break;
      case 'surprise':
        this.say(`surprise ${e.kind}`, 2, pick(SURPRISE_CALL[e.kind], this.rand));
        break;
      case 'surpriseOver':
        this.say(`over ${e.kind}`, 1, SURPRISE_OVER[e.kind]);
        break;
      case 'fainted':
        this.say('fainted', 2, 'We have lost contact with one of the injured. They have fainted: they will need longer to strap in.');
        break;
      case 'injuredHome':
        this.say('injured home', 1, pick(['The doctor has them. Just in time, well done.', 'Straight to the infirmary. That was good work.'], this.rand));
        break;
      case 'gullHit':
        this.say('gull', 1, 'That was a protected species, RescueBlade.');
        break;
      case 'trafficHit':
        break;
      case 'warheadStolen':
        this.say('stolen', 2, 'It has our warhead! Chase it, and send the cable guy to take it back.');
        break;
      case 'complete':
        if (g.level.endless) {
          this.say('complete', 2, 'That is enough for one day, RescueBlade. Come in and put your feet up.', true);
          break;
        }
        this.say('complete', 2, pick(['Mission complete. Come in, the kettle is on.', 'That is everyone. Outstanding work, RescueBlade.', 'All done! Drinks are on the cable guy.'], this.rand), true);
        break;
      default:
        break;
    }
  }

  /** Things that are said because of how the flight stands. */
  private watch(): void {
    const { g } = this;
    const c = g.copter;
    if (c.fuel < MISSION.lowFuelPercent && c.fuel > 0) this.say('fuel', 2, pick(['You are low on fuel. Any helipad will fill you up.', 'Fuel, RescueBlade! Get to a pad while the rotor still turns.'], this.rand));
    if (c.fuel <= 0 && c.contact === 'none' && c.y - c.groundY > 60) this.say('dry', 2, `Engine out! Nose down, keep the rotor above ${Math.round(AUTOROTATION.minRotor * 100)}%, and flare at the last moment.`);
    if (c.damage > MISSION.highDamagePercent) this.say('damage', 2, 'You are coming apart up there. Take it slowly.');
    if (g.cabinFree <= 0 && g.survivors.some((s) => s.state === 'aboard')) this.say('full', 1, 'Cabin is full. Bring them home to the orange pad.');
    if (g.gale().strength > 0.5) this.say('gale', 1, 'That is the edge of our map, RescueBlade. Turn around.');
    if (g.goalsDone && g.padsToVisit.length > 0) this.say('home', 1, 'That was the last one. Come home, the orange pad is yours.', true);
  }
}
