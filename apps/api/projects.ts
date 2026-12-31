import { z } from "zod";
import {
  projectFilters,
  ratios,
  durations,
  type LibraryItem,
  type ProjectPage,
} from "../../packages/runtime/project.ts";
import mongoose, { Schema } from "mongoose";
import { createHash } from "node:crypto";
import type { ProjectInput } from "../../packages/runtime/project.ts";

const workspaceId = { type: Schema.Types.ObjectId, required: true };
const projects = new Schema(
  {
    workspaceId,
    title: { type: String, required: true },
    aspectRatio: { type: String, enum: ratios, required: true },
    targetSeconds: { type: Number, enum: durations, required: true },
    revision: { type: Number, default: 1 },
    state: { type: String, default: "draft" },
    creationKey: { type: String, required: true },
    creationDigest: { type: String, required: true },
  },
  { timestamps: true },
);
projects.index({ workspaceId: 1, creationKey: 1 }, { unique: true });
projects.index({ workspaceId: 1, updatedAt: -1, _id: -1 });
const titleCollation = { locale: "en", strength: 2 } as const;
projects.index({ workspaceId: 1, aspectRatio: 1, updatedAt: -1, _id: -1 });
projects.index(
  { workspaceId: 1, title: 1, _id: 1 },
  { collation: titleCollation },
);
projects.index(
  { workspaceId: 1, aspectRatio: 1, title: 1, _id: 1 },
  { collation: titleCollation },
);
export const Project = mongoose.model("Project", projects);

const versions = new Schema(
  {
    workspaceId,
    projectId: { type: Schema.Types.ObjectId, required: true },
    revision: { type: Number, required: true },
    brief: { type: Schema.Types.Mixed, required: true },
    planDigest: { type: String, required: true },
    claims: [Schema.Types.Mixed],
    scenes: [Schema.Types.Mixed],
  },
  { timestamps: true, collection: "videoVersions" },
);
versions.index({ workspaceId: 1, projectId: 1, revision: 1 }, { unique: true });
export const VideoVersion = mongoose.model("VideoVersion", versions);
const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function createDraft(
  workspaceId: string,
  creationKey: string,
  input: ProjectInput,
) {
  const filter = { workspaceId, creationKey };
  const creationDigest = fingerprint(input);
  const existing = await Project.findOne(filter);
  async function insert() {
    try {
      return await mongoose.connection.transaction(async (session) => {
        const project = await new Project({
          ...filter,
          title: input.title,
          aspectRatio: input.brief.settings.aspectRatio,
          targetSeconds: input.brief.settings.targetSeconds,
          creationDigest,
        }).save({ session });
        const snapshot = { brief: input.brief, claims: [], scenes: [] };
        await new VideoVersion({
          ...snapshot,
          workspaceId,
          projectId: project._id,
          revision: 1,
          planDigest: fingerprint(snapshot),
        }).save({ session });
        return project;
      });
    } catch (error) {
      // The other transaction may have won a concurrent retry.
      if (!(
        error instanceof mongoose.mongo.MongoServerError && error.code === 11000
      ))
        throw error;
      const winner = await Project.findOne(filter);
      if (!winner) throw error;
      return winner;
    }
  }
  const project = existing ?? (await insert());
  if (project.creationDigest !== creationDigest) return null;
  return {
    id: project.id,
    title: input.title,
    revision: 1,
    state: "draft",
    updatedAt: project.createdAt,
  };
}

// Upgrade pre-library drafts once, preserving their original edit times and cursor order.
export async function backfillProjectSummaries() {
  const missing = {
    state: "draft",
    deletedAt: null,
    $or: [{ aspectRatio: null }, { targetSeconds: null }],
  };
  const drafts = Project.find(missing)
    .select("_id workspaceId revision")
    .lean()
    .cursor();
  for await (const draft of drafts) {
    const { _id, workspaceId, revision } = draft;
    const head = await VideoVersion.findOne({
      projectId: _id,
      workspaceId,
      revision,
    })
      .select("brief.settings.aspectRatio brief.settings.targetSeconds")
      .lean();
    if (!head) continue;
    const { aspectRatio, targetSeconds } = head.brief.settings;
    await Project.updateOne(
      { ...missing, _id, workspaceId, revision },
      { $set: { aspectRatio, targetSeconds } },
      { timestamps: false, runValidators: true },
    );
  }
}

export const libraryQuery = projectFilters.extend({
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.number().max(100))
    .default(25),
  cursor: z
    .string()
    .regex(/^[\w-]{1,1500}$/)
    .optional(),
});
const boundary = z.strictObject({
  scope: z.string(),
  id: z.string().regex(/^[a-f0-9]{24}$/),
  value: z.string().max(120),
});

export async function listProjects(
  workspaceId: string,
  query: z.infer<typeof libraryQuery>,
): Promise<ProjectPage | null> {
  const { cursor, limit, ...filters } = query;
  const scope = fingerprint([workspaceId, filters]);
  const owner = new mongoose.Types.ObjectId(workspaceId);
  const field = filters.sort === "title" ? "title" : "updatedAt";
  const direction = filters.sort === "updated" ? -1 : 1;
  const match: Record<string, unknown> = {
    workspaceId: owner,
    deletedAt: null,
    state: "draft",
    aspectRatio: { $ne: null },
    targetSeconds: { $ne: null },
  };
  if (filters.q)
    match.title = {
      $regex: filters.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  if (cursor) {
    try {
      const edge = boundary.parse(
        JSON.parse(Buffer.from(cursor, "base64url").toString()),
      );
      if (edge.scope !== scope) return null;
      const value = field === "title" ? edge.value : new Date(edge.value);
      if (value instanceof Date && !Number.isFinite(value.getTime()))
        return null;
      const op = direction === 1 ? "$gt" : "$lt";
      match.$or = [
        { [field]: { [op]: value } },
        { [field]: value, _id: { [op]: new mongoose.Types.ObjectId(edge.id) } },
      ];
    } catch {
      return null;
    }
  }
  if (filters.format) match.aspectRatio = filters.format;
  const pipeline: mongoose.PipelineStage[] = [
    { $match: match },
    { $sort: { [field]: direction, _id: direction } },
    { $limit: limit + 1 },
    {
      $project: {
        _id: 0,
        id: { $toString: "$_id" },
        title: 1,
        revision: 1,
        state: 1,
        updatedAt: { $dateToString: { date: "$updatedAt" } },
        aspectRatio: 1,
        targetSeconds: 1,
      },
    },
  ];
  const aggregate = Project.aggregate<LibraryItem>(pipeline);
  if (field === "title") aggregate.collation(titleCollation);
  const items = await aggregate.exec();
  if (items.length <= limit) return { items };
  items.pop();
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: Buffer.from(
      JSON.stringify({ scope, id: last.id, value: last[field] }),
    ).toString("base64url"),
  };
}
