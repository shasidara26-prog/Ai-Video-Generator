import { z } from "zod";

export const brian = "nPczCjzI2devNBz1zQrb";
export const ratios = ["9:16", "16:9", "1:1"] as const;
export const durations = [30, 45, 60] as const;
export const styles = [
  "animated_diagram",
  "infographic",
  "kinetic_text",
] as const;
export const limits = {
  title: 120,
  content: 20000,
  sources: 10,
  source: 500,
  excerpt: 8000,
};
const text = (max: number) => z.string().max(max).regex(/\S/);
const source = z.strictObject({
  id: z.string().regex(/^[\w-]{1,100}$/),
  source: text(limits.source),
  excerpt: text(limits.excerpt),
});
export const projectInput = z.strictObject({
  title: text(limits.title).transform((value) => value.trim()),
  brief: z.strictObject({
    inputType: z.enum(["topic", "text"]),
    content: text(limits.content),
    audience: text(100),
    sources: z
      .array(source)
      .max(limits.sources)
      .refine((items) => new Set(items.map((s) => s.id)).size === items.length),
    settings: z.strictObject({
      aspectRatio: z.enum(ratios).default("9:16"),
      targetSeconds: z.literal(durations),
      style: z.enum(styles),
      voiceId: z.enum([brian, "none"]),
      subtitles: z.boolean(),
    }),
  }),
});
export type ProjectInput = z.infer<typeof projectInput>;

export const projectFilters = z.strictObject({
  q: z
    .string()
    .trim()
    .max(limits.title)
    .regex(/^[^\0]*$/)
    .default(""),
  format: z.enum(ratios).optional(),
  sort: z.enum(["updated", "oldest", "title"]).default("updated"),
  state: z.literal("draft").optional(),
});
export type ProjectFilters = z.infer<typeof projectFilters>;
export type LibraryItem = {
  id: string;
  title: string;
  revision: number;
  state: "draft";
  updatedAt: string;
  aspectRatio: ProjectInput["brief"]["settings"]["aspectRatio"];
  targetSeconds: ProjectInput["brief"]["settings"]["targetSeconds"];
};
export type ProjectPage = { items: LibraryItem[]; nextCursor?: string };
