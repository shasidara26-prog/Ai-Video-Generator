import { timedCues } from "@video/planner";
import test from "node:test";
import assert from "node:assert/strict";
import { brief, occurrences, validate, table } from "@video/planner";
import { examples } from "../fixtures/examples.ts";
import { spawnSync } from "node:child_process";
import {
  unlinkSync,
  existsSync,
  readdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
for (const [name, { input, plan }] of Object.entries(examples)) {
  test(name, () => {
    const r = validate(input, plan);
    if (name === "broken") {
      assert.match(
        r.errors.join(" "),
        /light unsupported component.*circuit missing phrase/,
      );
    } else {
      assert.deepEqual(r.errors, []);
      assert.ok(r.review.some((x) => x.includes("no evidence")));
      assert.ok(table(plan).includes(plan.storyboard[0].before));
    }
  });
}
test("reject malformed plans, duplicate IDs, invented evidence, wrong actions", () => {
  const { input, plan } = structuredClone(examples.solar);
  assert.ok(validate(input, {}).errors.length);
  plan.script.scenes[1].id = "roof";
  plan.script.claims[0].sourceIds.push("fabricated");
  plan.storyboard[0].cues[0].action = "run";
  const errors = validate(input, plan).errors.join(" ");
  for (const text of [
    "unknown evidence",
    "Duplicate scene",
    "unsupported action",
  ])
    assert.ok(errors.includes(text));
  assert.equal(brief.safeParse({ topic: " ", duration: 15 }).success, false);
});
test("match whole phrases and repeated occurrences", () => {
  assert.equal(occurrences("Gas, gas, gasoline", "gas"), 2);
  assert.equal(occurrences("Blue-light scatters", "blue light"), 1);
  assert.equal(occurrences("Blue-light scatters", "!"), 0);
});
function setupDraft() {
  const cwd = mkdtempSync(join(tmpdir(), "plan-test-"));
  const mock = join(cwd, "mock.mjs");
  writeFileSync(
    mock,
    `globalThis.fetch=async(url,opts)=>{
 if(!url.startsWith('https://api.elevenlabs.io/'))throw Error('unexpected API')
 const {text}=JSON.parse(opts.body)
 if(process.env.MOCK_MODE==='bad')return Response.json({audio_base64:'YQ==',alignment:{characters:[...text],character_start_times_seconds:[0],character_end_times_seconds:[1]}})
 if(process.env.MOCK_MODE==='network')throw Error('transport failed')
 return Response.json({audio_base64:'YQ==',alignment:{characters:[...text],character_start_times_seconds:[...text].map((_,i)=>i/10),character_end_times_seconds:[...text].map((_,i)=>(i+1)/10)}})
 }`,
  );
  const env = { ELEVENLABS_API_KEY: "mock", MOCK_MODE: "" };
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      ["--import", mock, resolve("apps/cli/main.ts"), ...args],
      { cwd, encoding: "utf8", env },
    );
  const result = run("--fixture", "internet");
  assert.equal(result.status, 0, result.stderr);
  const [id] = readdirSync(join(cwd, "outputs"));
  const dir = join(cwd, "outputs", id);
  const { approval } = JSON.parse(
    readFileSync(join(dir, "report.json"), "utf8"),
  );
  const speech = () => run("--narrate", id, "--approve", approval);
  const audio = () => JSON.parse(readFileSync(join(dir, "audio.json"), "utf8"));
  return {
    run,
    dir,
    id,
    speech,
    env,
    audio,
    cache: join(cwd, "outputs", "audio-cache"),
  };
}

for (const missing of ["script", "storyboard"]) {
  test("protect manual edits when missing " + missing, () => {
    const { dir, run } = setupDraft();
    const kept = join(
      dir,
      missing === "script" ? "storyboard.json" : "script.json",
    );
    const edited = readFileSync(kept, "utf8") + "  ";
    writeFileSync(kept, edited);
    const lost = join(dir, missing + ".json");
    unlinkSync(lost);
    const result = run("--fixture", "internet");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Incomplete draft/);
    assert.equal(readFileSync(kept, "utf8"), edited);
    assert.equal(existsSync(lost), false);
  });
}

test("malformed speech can be retried and legacy invalid entries are replaced", () => {
  const { speech, cache, env, audio } = setupDraft();
  env.MOCK_MODE = "bad";
  assert.equal(speech().status, 1);
  assert.deepEqual(readdirSync(cache), []);
  env.MOCK_MODE = "";
  assert.equal(speech().status, 0);
  const path = join(cache, readdirSync(cache)[0]);
  writeFileSync(path, "{}");
  assert.equal(speech().status, 0);
  assert.ok(existsSync(path + ".invalid"));
  assert.equal(
    audio().items.filter((item: { reused: boolean }) => !item.reused).length,
    1,
  );
});
test("ambiguous network failures preserve the duplicate billing guard", () => {
  const { speech, cache, env } = setupDraft();
  env.MOCK_MODE = "network";
  assert.equal(speech().status, 1);
  assert.match(readdirSync(cache)[0], /\.pending$/);
  env.MOCK_MODE = "";
  assert.match(speech().stderr, /EEXIST/);
});
test("review keeps unchanged audio and invalidates modified drafts", () => {
  const { speech, run, id, dir, audio } = setupDraft();
  assert.equal(speech().status, 0);
  assert.equal(run("--review", id).status, 0);
  assert.equal(audio().complete, true);
  const file = join(dir, "script.json");
  const script = JSON.parse(readFileSync(file, "utf8"));
  script.scenes[0].narration += " Changed.";
  writeFileSync(file, JSON.stringify(script));
  assert.equal(run("--review", id).status, 0);
  assert.equal(audio().complete, false);
  assert.equal(audio().stale, true);
});
test("CLI requires matching approval and reuses completed speech", () => {
  const { run, id, speech, dir, audio } = setupDraft();
  assert.equal(run("--narrate", id, "--approve", "invalid").status, 1);
  assert.equal(speech().status, 0);
  assert.equal(speech().status, 0);
  assert.ok(
    JSON.parse(readFileSync(join(dir, "audio.json"), "utf8")).items.every(
      (i: { reused: boolean }) => i.reused,
    ),
  );
  const file = join(dir, "script.json");
  const script = JSON.parse(readFileSync(file, "utf8"));
  script.scenes[0].narration += " Changed.";
  writeFileSync(file, JSON.stringify(script));
  assert.equal(speech().status, 1);
  assert.equal(audio().complete, false);
  assert.equal(run("--fixture", "broken").status, 1);
});

test("time a repeated phrase after a multibyte character", () => {
  const line = "☀️ gas, gas";
  const board = structuredClone(examples.solar.plan.storyboard[0]);
  board.cues[0].phrase = "gas";
  board.cues[0].occurrence = 2;
  const alignment = {
    characters: [...line],
    character_start_times_seconds: [...line].map((_, i) => i / 10),
    character_end_times_seconds: [...line].map((_, i) => (i + 1) / 10),
  };
  assert.equal(timedCues(line, board, alignment)[0].frame, 24);
  assert.throws(() =>
    timedCues(line, board, {
      ...alignment,
      character_start_times_seconds: [0],
    }),
  );
});
