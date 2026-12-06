// Open-game, SRD, and third-party license attributions bundled with Maelstrom VTT.
// Single source of truth rendered inside Settings -> Licenses and the Start Screen
// Licenses dialog, mirroring THIRD-PARTY-LICENSES.md and games/*/LICENSE.md.

export const APP_LICENSE = {
  title: "Maelstrom VTT Software",
  license: "PolyForm Shield 1.0.0",
  url: "https://polyformproject.org/licenses/shield/1.0.0/",
  summary:
    "Maelstrom VTT's application code, rules engines, user interface, and original worlds (including Descending Darkness and Apeira Astra) are licensed under the PolyForm Shield License 1.0.0. Open-licensed System Reference Document (SRD) game books bundled with Maelstrom VTT remain under their respective open licenses below.",
};

export const NON_AFFILIATION_NOTICE =
  "Maelstrom VTT is an independent virtual tabletop. It is not affiliated with, endorsed, sponsored, or specifically approved by Wizards of the Coast LLC, Troll Lord Games, Evil Hat Productions LLC, One Seven Design, Tomkin Press, Mongoose Publishing, or any other publisher. All trademarks, product names, and logos are the property of their respective owners.";

export const OPEN_GAME_LICENSES = [
  {
    id: "srd-5e",
    title: "System Reference Document 5.2.1 (5E)",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/legalcode",
    sourceUrl: "https://www.dndbeyond.com/srd",
    books: ["SRD 5.2.1 Player's Rules", "SRD 5.2.1 Creatures", "SRD 5.2.1 Magic Items"],
    attributions: [
      'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.',
    ],
    notes:
      "Only official SRD 5.2.1 text is bundled. No non-SRD Dungeons & Dragons product identity, settings, monsters, subclasses, or Wizards of the Coast artwork is included. The CC BY 4.0 license applies to the bundled SRD 5.2.1 book content; Maelstrom VTT's software remains under PolyForm Shield 1.0.0.",
  },
  {
    id: "basic-fantasy",
    title: "Basic Fantasy Role-Playing Game (4th Edition)",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://www.basicfantasy.org",
    books: ["Basic Fantasy Player's Handbook", "Basic Fantasy Game Master's Guide", "The Mill at Hob's Ford"],
    attributions: [
      "Basic Fantasy Role-Playing Game, 4th Edition, Copyright © 2006–2023 Chris Gonnerman, https://www.basicfantasy.org, licensed under the Creative Commons Attribution-ShareAlike 4.0 International License (https://creativecommons.org/licenses/by-sa/4.0/).",
    ],
    notes:
      "Adapted into Maelstrom VTT reference pages and records from Release 128 Markdown; third-party book artwork is excluded. The bundled Basic Fantasy books and starter adventure are shared under CC BY-SA 4.0.",
  },
  {
    id: "cairn",
    title: "Cairn Second Edition & CAS-1: Trouble in Twin Lakes",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://cairnrpg.com",
    books: ["Cairn Player's Guide", "Cairn Warden's Guide", "Trouble in Twin Lakes"],
    attributions: [
      "Cairn Second Edition by Yochai Gal (https://cairnrpg.com), licensed under the Creative Commons Attribution-ShareAlike 4.0 International License (https://creativecommons.org/licenses/by-sa/4.0/).",
      "CAS-1: Trouble in Twin Lakes by Yochai Gal (editing by Derek B. and Yossi Krausz), licensed under CC BY-SA 4.0.",
    ],
    notes:
      "Adapted into Maelstrom VTT reference pages, rollable tables, and records from the official Cairn Markdown text; Cairn Press artwork is excluded. The bundled Cairn books and included battle maps are shared under CC BY-SA 4.0.",
  },
  {
    id: "fate",
    title: "Fate Core System, Fate Accelerated & Fate Toolkits",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    sourceUrl: "https://www.faterpg.com/",
    books: ["Fate Core System", "Fate Accelerated Edition", "Fate Toolkit and Adversaries"],
    attributions: [
      "This work is based on Fate Core System and Fate Accelerated Edition (found at http://www.faterpg.com/), products of Evil Hat Productions, LLC, developed, authored, and edited by Leonard Balsera, Brian Engard, Jeremy Keller, Ryan Macklin, Mike Olson, Clark Valentine, Amanda Valentine, Fred Hicks, and Rob Donoghue, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).",
      "This work is based on the Fate System Toolkit (found at http://www.faterpg.com/), a product of Evil Hat Productions, LLC, developed, authored, and edited by Robert Donoghue, Brian Engard, Brennan Taylor, Mike Olson, Mark Diaz Truman, Fred Hicks, and Matthew Gandy, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).",
      "This work is based on the Fate Adversary Toolkit SRD (found at http://www.faterpg.com/), a product of Evil Hat Productions, LLC, developed, authored, and edited by Brian Engard, Lara Turner, Joshua Yearsley, and Anna Meade, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).",
      "Fate™ is a trademark of Evil Hat Productions, LLC.",
    ],
    notes:
      "Adapted from Evil Hat Productions' official CC-BY SRD files. No Fate logo or Evil Hat artwork is included.",
  },
  {
    id: "forged-dark",
    title: "Forged in the Dark (Blades in the Dark SRD)",
    license: "CC BY 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/",
    sourceUrl: "https://bladesinthedark.com/licensing",
    books: ["Forged in the Dark Scoundrel's Handbook", "Forged in the Dark Game Master's Guide", "The Brine Street Job"],
    attributions: [
      "This work is based on Blades in the Dark (found at http://www.bladesinthedark.com/), product of One Seven Design, developed and authored by John Harper, and licensed for our use under the Creative Commons Attribution 3.0 Unported license (http://creativecommons.org/licenses/by/3.0/).",
    ],
    notes:
      "Adapted from the Blades in the Dark SRD with original setting, playbooks, crews, and starter score created for Maelstrom VTT. No One Seven Design logos or artwork are included.",
  },
  {
    id: "ironsworn",
    title: "Ironsworn, Ironsworn: Delve & Ironsworn: Starforged",
    license: "CC BY 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    sourceUrl: "https://www.ironswornrpg.com/",
    books: ["Ironsworn Reference", "Ironsworn Foes and Sites", "The Cinder Barrow", "Starforged Reference", "Starforged Foes", "The Silent Hulk"],
    attributions: [
      "This work is based on Ironsworn, Ironsworn: Delve and Ironsworn: Starforged, created by Shawn Tomkin, and licensed for our use under the Creative Commons Attribution 4.0 International license (https://creativecommons.org/licenses/by/4.0/).",
      "Structured SRD data sourced from Datasworn (https://github.com/rsek/datasworn, MIT License), filtered strictly to CC BY 4.0 content only (all CC BY-NC-SA content is excluded).",
    ],
    notes:
      "Unofficial adaptation compatible with Ironsworn and Ironsworn: Starforged. No Tomkin Press artwork, icons, or trade dress are included.",
  },
];

export const SOFTWARE_AND_FONTS = [
  { name: "Cinzel & Noto Fonts (@fontsource)", license: "SIL Open Font License 1.1", detail: "Display and script typography bundled offline." },
  { name: "Electron, React, Three.js, cannon-es, ws, fflate, Fengari", license: "MIT License", detail: "Desktop shell, UI, 3D dice physics and rendering, networking, and compression." },
  { name: "Sharp / libvips", license: "Apache-2.0 / LGPL-3.0", detail: "Local image optimization and thumbnail generation." },
];
