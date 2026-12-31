import { z } from "zod";

export const reasonLimit = 300;
export const memberReason = z
  .string()
  .max(reasonLimit, "Use no more than 300 characters.")
  .trim()
  .min(
    5,
    "Enter at least 5 characters, excluding leading and trailing spaces.",
  );
