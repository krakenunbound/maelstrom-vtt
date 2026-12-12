# Chapter 5: Pack Dice and Character Creation

Try **Tide Study**, a small game about surveying the coast. It gives the GM and players the same sheet, two ways to create a character, and a skill check you can verify with pencil and paper. The example exercises character creation and dice only. It includes one page and a table, with no combat rules.

## Start with the book

For a real game, find the creation steps, common rolls and exceptions in the correct edition. Record their page numbers. List the dice players reach for, what each roll means and which values should appear on a new sheet. A random table might call for a die you rarely need on the tray.

| What the rule says | Where to put it |
|---|---|
| Keep two six-sided dice on the table | `"tray": ["d6", "d6"]` inside `dice`. Each entry takes one slot. |
| Add the two faces | Use `2d6` in a roll formula. The tray itself does no arithmetic. |
| Read the first face as tens and the second as units | Use `d66`. A 3 and a 5 give 35. With `2d6` they give 8. |
| Test a percentage | Use `1d100` with `mode: "roll-under"` and the appropriate target. |
| Offer a guided start alongside hand entry | Keep `blank: true` and supply `wizard.steps`. Put shared starting values in `defaults`. |

## Make the three files

Create a folder called `tide-study`. Save each example as plain UTF-8 JSON at the top level. Keep the output folder separate.

### kraken-pack.json

The outer pack uses format 3. Its `ruleset` must match the game's `name` exactly. Other books for this game use that same name and omit the game definition.

```json
{
  "format": "kraken-pack", "version": 3, "kind": "rules",
  "name": "Tide Almanac", "title": "Tide Almanac",
  "ruleset": "Tide Study", "forPlayers": true
}
```

### records.json

The page and contents entry make **Getting started** readable in **Books**. For a non-adventure pack, a readable book enables the **Players** checkbox in **Modules**. A table alone does not. The table's single result covers every possible roll.

```json
[
  {
    "id": "tide:index", "type": "refindex", "name": "refmanualindex",
    "source": "Tide Almanac", "visibility": "all",
    "data": {
      "fgPath": "reference.refmanualindex@Tide Almanac",
      "chapters": {
        "coast": {
          "name": "Coast",
          "subchapters": {
            "survey": {
              "name": "Surveyors",
              "refpages": {
                "intro": {
                  "name": "Getting started",
                  "listlink": {
                    "class": "reference_manualtextwide",
                    "recordname": "reference.refmanualdata.intro@Tide Almanac"
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  {
    "id": "tide:intro", "type": "refpage", "name": "Getting started",
    "source": "Tide Almanac", "visibility": "all",
    "data": {
      "name": "Getting started",
      "fgPath": "reference.refmanualdata.intro@Tide Almanac",
      "blocks": {
        "intro": {
          "blocktype": "singletext", "order": 1,
          "text": "<p>Roll Survey at or below its rating.</p><linklist><link class=\"tables\" recordname=\"tables.tide@Tide Almanac\">Tides</link></linklist>"
        }
      }
    }
  },
  {
    "id": "tide:tables.tide", "type": "tables", "name": "Tides",
    "source": "Tide Almanac", "visibility": "all",
    "data": {
      "fgPath": "tables.tide@Tide Almanac", "dice": "1d6",
      "tablerows": {
        "first": {
          "fromrange": 1, "torange": 6,
          "results": { "text": { "result": "Low tide" } }
        }
      }
    }
  }
]
```

### game.json

The game definition uses version 2. The score on the sheet and the score in the wizard share the key `balance`. Every character starts with Survey at 45%. The sheet calculates Reach as twice Balance.

```json
{
  "format": "maelstrom-game", "version": 2, "profile": "custom",
  "id": "tidestudy", "name": "Tide Study", "blank": true,
  "dice": { "tray": ["d6", "d6", "d4", "d100"] },
  "manualDie": "1d100", "manualKinds": ["skill"],
  "defaults": {
    "abilities": { "balance": { "score": 0 } },
    "skills": { "survey": { "name": "Survey", "rating": 45 } }
  },
  "derive": [{ "set": "reach", "expr": "abilities.balance.score * 2" }],
  "rolls": {
    "skill": {
      "sourcePath": "skills", "die": "1d100", "mode": "roll-under",
      "target": "row.rating", "label": "{row.name}", "tag": "SKILL"
    }
  },
  "sheet": {
    "level": "arrange", "className": "sheet-5e", "header": { "identity": [] },
    "tabs": [
      {
        "id": "main", "label": "Attributes",
        "parts": [
          {
            "part": "statBlock", "label": "Attributes",
            "hook": "ability", "plain": true,
            "rows": [{ "key": "balance", "label": "Balance" }],
            "columns": [{
              "label": "Score", "path": "abilities.{key}.score",
              "field": { "kind": "number", "label": "{key} score" }
            }]
          },
          {
            "part": "derived", "className": "five-vitals",
            "boxes": [{ "label": "Reach", "path": "reach" }]
          }
        ]
      },
      {
        "id": "skills", "label": "Skills", "page": "panel",
        "parts": [{
          "part": "skills", "path": "skills", "hook": "skill", "name": "name",
          "field": { "path": "rating", "kind": "number", "label": "{name} rating" },
          "roll": {
            "action": { "roll": "skill", "keyAs": "skill" },
            "hook": "roll-skill", "label": "{rating}%", "aria": "Roll {name}"
          }
        }]
      }
    ]
  },
  "wizard": {
    "title": "Coastal surveyor",
    "steps": [
      {
        "id": "identity", "title": "Identity",
        "parts": [{
          "kind": "text", "into": "name", "label": "Name",
          "aria": "Character name", "placeholder": "Character name",
          "free": { "aria": "Character name", "placeholder": "Character name" }
        }]
      },
      {
        "id": "attributes", "title": "Attributes",
        "parts": [{
          "kind": "roll-stats", "into": "abilities", "hook": "roll-attributes",
          "formula": "2d6", "button": "Roll attributes",
          "label": "{label} ({formula})",
          "stats": [{ "key": "balance", "label": "Balance", "short": "Bal" }],
          "bonusRoll": { "min": 9, "max": 11, "formula": "1d4" }
        }]
      }
    ]
  }
}
```

## Build and load

Run these commands from the MVTT source folder with `tide-study` inside it. The output goes into a separate test folder.

```sh
npm run kpack:make -- "./tide-study" --out "./test-packs"
npm run kpack:check -- "./test-packs/Tide Study/Tide Almanac.kpack"
npm run pack-lists -- "./test-packs/Tide Study/Tide Almanac.kpack"
```

Copy `Tide Almanac.kpack` to the test host's `Packs/Tide Study` folder. Refresh the library or restart MVTT. Create a **Tide Study** campaign. Open **Modules**, activate **Tide Almanac** and allow **Players** to use it. Open **Books > Tide Almanac** and read **Getting started**. The GM can find **Tides** in **Tables**. Players can follow the **Tides** link on the book page. The missing cover warning is expected for this three-file exercise.

## Check the results at the table

1. **Count the dice.** In **Settings > Dice > Table & Display Rules**, select **Match Tide Study**. The tray should show d6, d6, d4, d100 in order. Click both d6s and press **Roll**. The sum must be 2 through 12.
2. **Build by hand.** Open **Characters > Blank sheet**. Set Balance to 7. Reach should become 14. Survey starts at 45%. No creation roll should appear in chat.
3. **Try the wizard.** Choose **Character Wizard**, name the surveyor and roll attributes. Initial totals of 9, 10 or 11 earn exactly one extra d4. An 8 or a 12 earns none. A 9 followed by a 1 ends at 10. Finish and compare Balance and Reach with chat.
4. **Check both sides of a target.** Enable **Type in my own dice** in Settings. On the Skills tab, roll Survey and enter 48. It should fail. Change the rating to 50 and try 48 again. It should succeed. Restore your usual dice setting.
5. **Join as a player.** Check both creation options and the tray. Follow **Books > Tide Almanac > Getting started > Tides** and roll **Low tide**. Leave it open. Have the GM withdraw player access, then try again. A stale window must produce no new result. Restore access and reopen the table. Repeat with the book inactive for the GM.
6. **Reopen the campaign.** Confirm both characters kept their scores. Repeat the checks after rebuilding a pack, using the new file on a fresh test table.

## When something fails

Check the exact file installed, game name, active books, sharing and campaign dice setting first. Compare the source rule with the JSON and then with the observed roll. A wrong value or missing step belongs in the pack. If the conversion instructions led to it, fix those instructions and retest.

If a small valid example still fails, keep the pack, MVTT version, steps, expected result and actual result. Report the shared behavior separately. If the format cannot express the rule, describe what still needs manual play. Keep the conversion independent of MVTT source changes.
