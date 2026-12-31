"""Makes the sounds of the original games and the music for the browser.

Usage: python3 scripts/make-sounds.py ../rescueblade-recomp
Needs ffmpeg with libmp3lame, and a checkout of rescueblade-recomp: it takes
the restored recordings (web/public/audio/clean, made there by clean_sounds.py),
the rotor loops (make_rotor_sound.py) and the music (make_level_music.py).
Writes public/sounds and public/music.

One-shot sounds become MP3. Those that go round without a pause stay lossless,
as FLAC: an MP3 has a little silence at both ends, which would be heard as a gap.
The music is longer than its loop, so there the silence never plays (see LOOPS
in src/audio/music.ts).
"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOUNDS = {
    'abducted': 'b095-ufo-ab-1.flac',
    'bad-idea': 'b076-rbbt-t-1.flac',
    'bell': 'b026-buoybe-1.flac',
    'bonk-1': 'b080-bo6775-1.flac',
    'bonk-2': 'b081-bod290-1.flac',
    'bonk-3': 'b082-bobb3f-1.flac',
    'claw-back': 'r077-ca5961-1.flac',
    'claw-steal': 'r076-ca1fe5-1.flac',
    'coconut': 'b071-fireco-1.flac',
    'crash': 'r084-cacae3-1.flac',
    'crumpus': 'b032-crumpus.flac',
    'dome-break': 'b092-ufo-do-2.flac',
    'dome-donk': 'b091-ufo-do-3.flac',
    'dug-out': 'r009-surviv-1.flac',
    'eaten': 'b017-eatenb-1.flac',
    'enemy-plop': 'r081-enemy-1.flac',
    'engine': '../hh65-rotor.wav',
    'exhale': 'b085-bodexhale.flac',
    'explosion': 'b088-missil-1.flac',
    'flames': 'b014-flames-1.flac',
    'flee': 'r086-caf766-1.flac',
    'fuel-low': 'b013-fuelou-2.flac',
    'gargle-1': 'b086-bofdb0-1.flac',
    'gargle-2': 'b087-bo6a70-1.flac',
    'get-fuel': 'b019-getfue-1.flac',
    'get-tools': 'b018-gettoo-1.flac',
    'get-treasure': 'b016-gettre-2.flac',
    'grab-fuel': 'b010-cof5e4-1.flac',
    'grab-gull': 'b029-grabgull.flac',
    'grab-treasure': 'b015-aaarrr-2.flac',
    'gun-charge': 'b093-ufo-gu-1.flac',
    'gun-fire': 'b094-ufo-gu-2.flac',
    'guy-down-1': 'b057-down2.flac',
    'guy-down-2': 'b058-down3.flac',
    'guy-down-3': 'b059-caf787-1.flac',
    'guy-down-4': 'b060-caac78-1.flac',
    'guy-down-5': 'b061-cabb5c-1.flac',
    'guy-down-6': 'b062-cae629-1.flac',
    'guy-down-7': 'b063-ca3e68-1.flac',
    'guy-free': 'r085-caf061-1.flac',
    'guy-splash': 'b006-kersplash.flac',
    'guy-up-1': 'b064-up1.flac',
    'guy-up-2': 'b065-ca98c0-1.flac',
    'guy-up-3': 'b066-ca6dd1-1.flac',
    'guy-up-4': 'b067-ca95a5-1.flac',
    'guy-up-5': 'b068-ca9eb4-1.flac',
    'guy-up-6': 'b069-up6.flac',
    'guy-up-7': 'b070-up7.flac',
    'heave': 'b039-heavep-1.flac',
    'heave-out': 'b040-heavep-3.flac',
    'help-me': 'r082-helpme.flac',
    'hit': 'b027-copterhit.flac',
    'hit-gull': 'b028-hitgull.flac',
    'hose': 'b033-hose-001.flac',
    'inhale': 'b084-bodzillainhale.flac',
    'missile-1': 'r078-ca15d3-1.flac',
    'missile-2': 'r080-missil-2.flac',
    'missile-hit': 'b088-missil-1.flac',
    'mission-complete': 'b023-missio-2.flac',
    'mission-failed': 'b024-missio-1.flac',
    'mouth-shut': 'b078-bodzil-2.flac',
    'oof-1': 'b002-oof.flac',
    'oof-2': 'b046-ca83f3-1.flac',
    'oof-3': 'b047-ca93f7-1.flac',
    'oof-4': 'b048-ca93fb-1.flac',
    'open-wide': 'b077-bodzil-1.flac',
    'ouch-1': 'b034-caac6f-1.flac',
    'ouch-2': 'b035-caa07f-1.flac',
    'ouch-3': 'b036-caa47f-1.flac',
    'ouch-4': 'b037-caa87f-1.flac',
    'points': 'b008-getpoints.flac',
    'refuel': 'b012-copter-4.flac',
    'seaking': '../seaking-rotor.wav',
    'slap-1': 'b011-ca7ccd-1.flac',
    'slap-2': 'b075-ca70dd-1.flac',
    'snap': 'b099-submar-3.flac',
    'spit-out': 'b079-bo0615-1.flac',
    'splash': 'b010-cof5e4-1.flac',
    'steam': 'b042-steam-1.flac',
    'storm-wind': 'b030-wind-000.flac',
    'sub-engine': 'b098-submar-2.flac',
    'taunt': 'r087-caace4-1.flac',
    'thunder': 'b031-thunde-1.flac',
    'ufo-seen': 'b096-ufo-pr-1.flac',
    'unscrew': 'b043-warhea-2.flac',
    'unscrewed': 'b044-warhea-3.flac',
    'valve-shut': 'b041-steamv-1.flac',
    'whale': 'b074-whalec-1.flac',
    'winch-down': 'b020-winchd-2.flac',
    'winch-up': 'b020-winchd-2.flac',
    'zap': 'b038-transf-1.flac',
}
LOOPED = {'engine', 'seaking', 'sub-engine', 'hose', 'flames', 'steam', 'zap', 'unscrew'}
MUSIC = [
    'menu-theme', 'helipads', 'cable-guy', 'palm-fires', 'oil-rig', 'storm-force', 'meltdown', 'ice-station', 'sub-zero', 'volcano',
    'tornado', 'aliens', 'monsters', 'sunken-treasure',
]


def encode(job):
    src, out, args = job
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-map_metadata', '-1', *args, str(out)], check=True)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    audio = Path(sys.argv[1]) / 'web' / 'public' / 'audio'
    jobs = []
    for name, src in SOUNDS.items():
        kind = ('flac', ['-compression_level', '12']) if name in LOOPED else ('mp3', ['-codec:a', 'libmp3lame', '-b:a', '64k'])
        jobs.append((audio / 'clean' / src, ROOT / 'public' / 'sounds' / f'{name}.{kind[0]}', kind[1]))
    for name in MUSIC:
        jobs.append((audio / f'{name}.mp3', ROOT / 'public' / 'music' / f'{name}.mp3', ['-codec:a', 'libmp3lame', '-b:a', '112k']))
    for _, out, _ in jobs:
        out.parent.mkdir(exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(encode, jobs))
    print(f'{len(jobs)} files')


if __name__ == '__main__':
    main()
