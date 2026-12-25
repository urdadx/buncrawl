import * as v from "valibot";

/** What the landing page's Run button passes along: the address, the settings, and "start now". */
export const linkSchema = v.object({
  url: v.optional(v.fallback(v.optional(v.string()), undefined)),
  options: v.optional(v.unknown()),
  run: v.optional(v.fallback(v.optional(v.boolean()), undefined)),
});

export type PlaygroundLink = v.InferOutput<typeof linkSchema>;
