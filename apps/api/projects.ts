import mongoose, { Schema } from "mongoose";
import { createHash } from "node:crypto";
import type { ProjectInput } from "../../packages/runtime/project.ts";

const workspaceId = { type: Schema.Types.ObjectId, required: true };
const projects = new Schema(
  {
    workspaceId,
    title: { type: String, required: true },
    revision: { type: Number, default: 1 },
    state: { type: String, default: "draft" },
    creationKey: { type: String, required: true },
    creationDigest: { type: String, required: true },
  },
  { timestamps: true },
);
projects.index({ workspaceId: 1, creationKey: 1 }, { unique: true });
projects.index({ workspaceId: 1, updatedAt: -1, _id: -1 });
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
