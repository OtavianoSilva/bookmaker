import { z } from "zod";

const JsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(), z.number(), z.boolean(), z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

export const BookDocumentSchema = z.object({
  type: z.literal("doc"),
  content: z.array(z.record(z.string(), JsonValueSchema)).default([]),
});

export const BookInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subtitle: z.string().trim().max(300).nullable().optional(),
  author: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  language: z.string().trim().min(2).max(20).default("pt-BR"),
});

export const BookSectionInputSchema = z.object({
  type: z.enum([
    "TITLE_PAGE", "COPYRIGHT", "DEDICATION", "EPIGRAPH", "TABLE_OF_CONTENTS",
    "PART", "CHAPTER", "SECTION", "EPILOGUE", "ACKNOWLEDGMENTS", "ABOUT_AUTHOR", "APPENDIX",
  ]),
  title: z.string().trim().min(1).max(200),
  position: z.number().int().nonnegative(),
  content: BookDocumentSchema,
});

export type BookDocument = z.infer<typeof BookDocumentSchema>;
export type BookInput = z.infer<typeof BookInputSchema>;
export type BookSectionInput = z.infer<typeof BookSectionInputSchema>;
