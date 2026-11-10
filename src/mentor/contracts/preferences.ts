import { z } from "zod";

export const FOCUS_TOPICS = [
  "market_structure",
  "support_resistance",
  "indicators",
  "risk_management",
  "psychology",
  "price_action",
] as const;

export const Preferences = z
  .object({
    schema_version: z.literal(1),
    // Optional for existing immutable preference revisions; no level means beginner.
    learning_level: z.enum(["beginner", "intermediate", "expert"]).optional(),
    explanation_style: z.enum(["simple", "balanced", "technical"]),
    response_length: z.enum(["concise", "standard", "detailed"]),
    step_by_step: z.boolean(),
    ask_before_answer: z.boolean(),
    challenge_reasoning: z.boolean(),
    risk_focus: z.boolean(),
    suggest_exercises: z.boolean(),
    focus_topics: z
      .array(z.enum(FOCUS_TOPICS))
      .max(6)
      .refine((a) => new Set(a).size === a.length, "focus_topics harus unik"),
    // Plain text: no control characters except newline/tab.
    additional_instruction: z
      .string()
      .max(500)
      .refine((s) => !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s), "Hanya teks biasa"),
  })
  .strict();
export type Preferences = z.infer<typeof Preferences>;

export const DEFAULT_PREFERENCES: Preferences = {
  schema_version: 1,
  learning_level: "beginner",
  explanation_style: "balanced",
  response_length: "concise",
  step_by_step: true,
  ask_before_answer: false,
  challenge_reasoning: true,
  risk_focus: true,
  suggest_exercises: false,
  focus_topics: ["market_structure", "support_resistance"],
  additional_instruction: "",
};

// revision 0 = defaults, never saved.
export const PreferencesPut = z
  .object({ config: Preferences, expected_revision: z.number().int().min(0) })
  .strict();
