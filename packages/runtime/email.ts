import { z } from "zod";

export const email = z.string().trim().toLowerCase().max(254).email();
