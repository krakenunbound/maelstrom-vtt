"""List pack-defined games without inflating a collection's books or media."""

import json
import sys
import zipfile


def discover(files):
    names = []
    for path in files:
        try:
            with zipfile.ZipFile(path) as book:
                if "game.json" not in book.namelist():
                    continue
                game = json.loads(book.read("game.json"))
                name = game["name"]
                if isinstance(name, str) and name.strip() and name not in names:
                    names.append(name)
        except (OSError, ValueError, TypeError, KeyError, RuntimeError, zipfile.BadZipFile) as exc:
            print(f"Discovery warning: cannot read {path}: {exc}", file=sys.stderr)
    return names


if __name__ == "__main__":
    print(json.dumps(discover(json.load(sys.stdin))))
