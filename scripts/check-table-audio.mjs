import assert from "node:assert/strict";
import { createTableAudio } from "../electron/table/audio.cjs";

let scene = null;
const gm = [], seats = [], changes = [];
const open = saved => createTableAudio({
  saved, currentScene: () => scene, sounds: null,
  sendToGM: msg => gm.push(msg), broadcast: msg => seats.push(msg),
  onChange: kind => changes.push(kind),
});

const audio = open({});
assert.throws(() => audio.sceneSound("keep"), /No scene/);
scene = { id: "port" };
audio.playAct({ music: { id: "music/sea", volume: 0.3, repeat: "off" }, ambience: [{ id: "waves", volume: 0.2 }] });
audio.music("pause");
audio.ambience("pause");
audio.sceneSound("keep");
assert.equal(gm.at(-1).kept.music.paused, true);
assert.equal(gm.at(-1).sceneId, "port");
const saved = JSON.parse(JSON.stringify(audio.save()));
assert.equal("elapsed" in saved.sound.music, false);
assert.deepEqual(Object.keys(saved).sort(), ["sceneSounds", "sound"]);

const reopened = open(saved);
assert.equal(reopened.soundscape().music.elapsed, saved.sound.music.pausedAt);
scene = { id: "cave" };
reopened.openScene(scene.id);
assert.equal(gm.at(-1).kept, null);
assert.equal(reopened.soundscape().music.paused, true);
const count = seats.length;
reopened.playAct({ keepAudio: true, music: { id: "music/skip" } });
assert.equal(seats.length, count);
reopened.playAct({ music: { id: "music/cave", volume: 0.7 } });
assert.equal(reopened.soundscape().ambience[0].id, "waves");
reopened.sceneSound("keep");

scene = { id: "port" };
reopened.openScene(scene.id);
const restored = seats.at(-1).soundscape;
assert.equal(restored.music.id, "music/sea");
assert.equal(restored.music.repeat, false);
assert.equal(restored.music.volume, 0.3);
assert.ok(!restored.music.paused && !restored.ambiencePaused);
assert.equal(audio.soundscape().music.paused, true);
assert.equal(gm.at(-1).sceneId, "port");
assert.ok(seats.every(msg => msg.type === "soundscape" && !("kept" in msg)));
reopened.sceneSound("clear");
assert.deepEqual(Object.keys(reopened.save().sceneSounds), ["cave"]);
assert.deepEqual(Object.keys(audio.save().sceneSounds), ["port"]);
assert.equal(changes.at(-1), "table");
console.log("TABLE_AUDIO_OK saved playback, isolated tables, scene changes, theater and GM-only notifications");
