import { z } from "zod";
export const registry = {
  labeledDiagram: ["highlight", "reveal", "zoom"],
  pathAnimation: ["connect", "move", "reverse"],
  signalComparison: ["highlightInput", "revealOutput"],
  network: ["request", "respond"],
  prediction: ["predict", "compare", "adjust"],
  rayDiagram: ["emit", "scatter"],
  forces: ["exhaust", "thrust"],
  worksheet: ["highlight", "bold"],
  code: ["type", "highlight", "run"],
} as const;
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/);
const phrase = z.string().trim().min(1).max(160);
const plain = z.string().trim().min(1).max(500);
export const evidence = z.strictObject({
  id,
  excerpt: z.string().trim().min(1).max(8000),
  source: plain,
});
export const brief = z
  .strictObject({
    topic: plain,
    audience: phrase.default("Beginners"),
    duration: z
      .union([z.literal(30), z.literal(45), z.literal(60)])
      .default(45),
    sources: z.array(evidence).max(10).default([]),
  })
  .superRefine((b, c) => {
    if (new Set(b.sources.map((x) => x.id)).size !== b.sources.length)
      c.addIssue({ code: "custom", message: "Duplicate evidence ID" });
  });
export const script = z.strictObject({
  objective: phrase,
  claims: z
    .array(z.strictObject({ id, statement: plain, sourceIds: z.array(id) }))
    .min(1)
    .max(30),
  scenes: z
    .array(z.strictObject({ id, narration: plain, claimIds: z.array(id) }))
    .min(3)
    .max(15),
});
export const storyboard = z
  .array(
    z.strictObject({
      id,
      component: id,
      before: plain,
      after: plain,
      cues: z
        .array(
          z.strictObject({
            phrase,
            occurrence: z.number().int().positive(),
            action: id,
          }),
        )
        .min(1)
        .max(6),
    }),
  )
  .min(3)
  .max(15);
export const plan = z.strictObject({ script, storyboard });
export type Brief = z.infer<typeof brief>;
export type Plan = z.infer<typeof plan>;

function phraseOffsets(line: string, phrase: string) {
  const tokens = (s: string) => Array.from(s.matchAll(/[\p{L}\p{N}]+/gu));
  const words = tokens(line),
    key = tokens(phrase);
  return key.length
    ? words
        .filter((_, i) =>
          key.every(
            (w, j) => words[i + j]?.[0].toLowerCase() === w[0].toLowerCase(),
          ),
        )
        .map((m) => m.index)
    : [];
}
export function occurrences(line: string, phrase: string) {
  return phraseOffsets(line, phrase).length;
}
export function timedCues(
  text: string,
  board: Plan["storyboard"][number],
  raw: unknown,
) {
  const a = z
    .object({
      characters: z.array(z.string().min(1)),
      character_start_times_seconds: z.array(z.number().nonnegative()),
      character_end_times_seconds: z.array(z.number().nonnegative()),
    })
    .parse(raw);
  const {
    characters,
    character_start_times_seconds: starts,
    character_end_times_seconds: ends,
  } = a;
  if (
    characters.join("") !== text ||
    characters.length !== starts.length ||
    characters.length !== ends.length ||
    starts.some(
      (s, i) =>
        s > ends[i] || (i > 0 && (s < starts[i - 1] || ends[i] < ends[i - 1])),
    )
  )
    throw Error("Invalid alignment for " + board.id);
  const offsets = new Map<number, number>();
  let pos = 0;
  characters.forEach((ch, i) => {
    offsets.set(pos, starts[i]);
    pos += ch.length;
  });
  return board.cues.map((c) => {
    const offset = phraseOffsets(text, c.phrase)[c.occurrence - 1];
    const seconds = offsets.get(offset);
    if (seconds === undefined) throw Error("Cannot time cue in " + board.id);
    return { ...c, seconds, frame: Math.round(seconds * 30) };
  });
}
export function validate(b: Brief, raw: unknown) {
  const errors: string[] = [],
    review: string[] = [];
  const parsed = plan.safeParse(raw);
  if (!parsed.success)
    return {
      errors: parsed.error.issues.map(
        (i) => i.path.join(".") + " " + i.message,
      ),
      review,
    };
  const { script: s, storyboard: boards } = parsed.data;
  const claims = new Set<string>(),
    scenes = new Set<string>();
  for (const c of s.claims) {
    if (claims.has(c.id)) errors.push("Duplicate claim " + c.id);
    claims.add(c.id);
    if (!c.sourceIds.length) review.push(c.id + " has no evidence");
    else review.push(c.id + " verify against " + c.sourceIds.join(", "));
    for (const ref of c.sourceIds)
      if (!b.sources.some((x) => x.id === ref))
        errors.push(c.id + " unknown evidence " + ref);
  }
  if (boards.length !== s.scenes.length) errors.push("Scene count mismatch");
  s.scenes.forEach((scene, i) => {
    const k = scene.id;
    if (scenes.has(k)) errors.push("Duplicate scene " + k);
    scenes.add(k);
    if (!scene.claimIds.length) review.push(k + " check for unmapped claims");
    for (const ref of scene.claimIds)
      if (!claims.has(ref)) errors.push(k + " unknown claim " + ref);
    const board = boards[i];
    if (!board || board.id !== k) {
      errors.push(k + " missing or out of order");
      return;
    }
    if (!Object.hasOwn(registry, board.component)) {
      errors.push(k + " unsupported component " + board.component);
      return;
    }
    const actions: readonly string[] =
      registry[board.component as keyof typeof registry];
    if (board.before === board.after) errors.push(k + " no visual change");
    for (const cue of board.cues) {
      if (!actions.includes(cue.action))
        errors.push(k + " unsupported action " + cue.action);
      if (occurrences(scene.narration, cue.phrase) < cue.occurrence)
        errors.push(k + " missing phrase " + cue.phrase);
    }
  });
  const words = s.scenes.reduce(
    (sum, row) => sum + row.narration.split(/\s+/).length,
    0,
  );
  const estimatedSeconds = Math.round((words * 60) / 140);
  if (Math.abs(estimatedSeconds - b.duration) > b.duration * 0.1)
    review.push("Check duration against " + b.duration + "s target");
  return { errors, review, estimatedSeconds, plan: parsed.data };
}
export function table(p: Plan) {
  const escape = (s: string) =>
    s
      .replaceAll("|", "\\|")
      .replace(/[\r\n]/g, " ")
      .replaceAll("<", "&lt;");
  return [
    "# " + escape(p.script.objective),
    "",
    "|Scene|Narration|Visual change|Speech cues|Claims|",
    "|---|---|---|---|---|",
    ...p.script.scenes.map((s, i) => {
      const v = p.storyboard[i];
      return (
        "|" +
        [
          s.id,
          s.narration,
          v.component + " — " + v.before + " → " + v.after,
          v.cues
            .map((c) => c.phrase + " #" + c.occurrence + " → " + c.action)
            .join(", "),
          s.claimIds.join(", "),
        ]
          .map(escape)
          .join("|") +
        "|"
      );
    }),
    "",
    "## Check these claims",
    "",
    ...p.script.claims.map(
      (c) =>
        "- " +
        escape(
          c.id +
            " — " +
            c.statement +
            " (" +
            (c.sourceIds.join(", ") || "unsupported") +
            ")",
        ),
    ),
  ].join("\n");
}
