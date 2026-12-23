"""The creatures of the game, by name. Each module sculpts a few and says how they are painted."""
from importlib import import_module

WHERE = {
    'bodzilla': 'bodzilla', 'squid': 'squid', 'tentacle': 'squid', 'alien': 'alien', 'gull': 'gull', 'whale': 'whale', 'cow': 'cow',
    'marlin': 'fish', 'reeffish': 'fish', 'starfish': 'fish',
}


def creature(name):
    return getattr(import_module(f'creatures.{WHERE[name]}'), name)()
