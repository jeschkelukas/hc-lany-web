// Content collections: news articles (migrated from the old website, new ones written by hand).
// Frontmatter follows NewsFrontmatter in src/lib/schema.ts.
import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const pair = z.tuple([z.number(), z.number()]);

const news = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/news" }),
  schema: ({ image }) => z.object({
    title: z.string(),
    date: z.coerce.string(),
    category: z.enum(["hc-lany", "bnb-cup", "klub", "ostatni"]).default("hc-lany"),
    sourceUrl: z.string().optional(),
    cover: image().optional(),
    coverAlt: z.string().optional(),
    excerpt: z.string().optional(),
    /** Slug of the game this article belongs to (new articles); migrated reports are matched automatically. */
    match: z.string().optional(),
    report: z.object({
      matchDate: z.string().nullable().optional(),
      opponent: z.string(),
      score: pair,
      periods: z.array(pair).nullable().optional(),
      penalties: pair.nullable().optional(),
      goals: z.array(z.object({ scorer: z.string(), assists: z.array(z.string()).default([]) })).default([]),
      raw: z.array(z.string()).default([]),
    }).optional(),
  }),
});

export const collections = { news };
