import { z } from "zod";
import { ContextSelector, SnapshotBinding, type ContextRef, type Annotation, type EvidenceFact } from "./context";

export const ACTIONS = [
  "ASK",
  "GUIDE_ME",
  "CHECK_ANALYSIS",
  "PRACTICE",
  "EXPLAIN_CHART",
  "EXPLAIN_DIRECTLY",
  "EXIT_GUIDE",
  "RESUME_GUIDE",
] as const;
export type Action = (typeof ACTIONS)[number];

export const MODES = ["QUESTION", "EXPLAIN_CHART", "GUIDE", "CHECK_ANALYSIS", "PRACTICE"] as const;
export type Mode = (typeof MODES)[number];

export const LEARNING_STATES = [
  "READY",
  "NEEDS_CONTEXT",
  "AWAITING_REASONING",
  "AWAITING_ANSWER",
  "FEEDBACK",
  "COMPLETE",
] as const;

export const SOURCE_TYPES = ["TEXT_ONLY", "PLATFORM_DATA", "UPLOADED_IMAGE"] as const;

const Pending = z
  .object({
    mode: z.enum(["GUIDE", "PRACTICE", "CHECK_ANALYSIS"]),
    question: z.string().min(1),
    step: z.number().int().min(0), // 0 = clarification before step 1
    // CLARIFICATION: a question about what the user wants before the requested mode starts; never graded.
    kind: z.enum(["QUESTION", "CLARIFICATION"]).optional(),
    context_binding: SnapshotBinding.optional(),
  })
  .strict();
export type Pending = z.infer<typeof Pending>;

export const LearningState = z
  .object({
    mode: z.enum(MODES),
    learning_state: z.enum(LEARNING_STATES),
    pending: Pending.nullable(),
    suspended_pending: Pending.nullable(),
  })
  .strict();
export type LearningState = z.infer<typeof LearningState>;

export const INITIAL_STATE: LearningState = {
  mode: "QUESTION",
  learning_state: "READY",
  pending: null,
  suspended_pending: null,
};

// TA1 only binds TEXT_ONLY; the server builds the ContextRef, the client never supplies metadata.
export const TEXT_ONLY_CONTEXT = {
  context_id: "ctx_text",
  snapshot_id: null,
  source_type: "TEXT_ONLY",
  symbol: null,
  timeframe: null,
  captured_at: null,
  market_time: null,
  timezone: null,
  data_status: null,
} as const;

export const TurnRequest = z
  .object({
    client_turn_id: z.uuid(),
    expected_state_version: z.number().int().min(0),
    action: z.enum(ACTIONS),
    message: z.string().max(4000),
    contexts: z.array(ContextSelector).max(1).default([]),
    preferences_revision: z.number().int().min(0),
  })
  .strict();
export type TurnRequest = z.infer<typeof TurnRequest>;

export const TURN_INTENTS = ["ANSWER_TO_PENDING", "NEW_QUESTION", "OUT_OF_SCOPE", "NEEDS_CLARIFICATION"] as const;
export type TurnIntent = (typeof TURN_INTENTS)[number];
export const ASSESSMENTS = ["CORRECT", "PARTIAL", "INCORRECT"] as const;
export const SECTION_KINDS = [
  "SUMMARY",
  "OBSERVATION",
  "INTERPRETATION",
  "SCENARIO",
  "INVALIDATION",
  "LEARNING_NOTE",
  "FEEDBACK",
] as const;

// What the model returns. It proposes intent/assessment only; mode and state are backend-owned.
export const TutorDraft = z
  .object({
    turn_intent: z.enum(TURN_INTENTS),
    assessment: z.enum(ASSESSMENTS).nullable(),
    sections: z
      .array(
        z
          .object({
            kind: z.enum(SECTION_KINDS),
            text: z.string().min(1).max(3000),
            context_ids: z.array(z.string()).max(2),
            evidence_refs: z.array(z.string()).max(5),
          })
          .strict(),
      )
      .min(1)
      .max(6),
    follow_up: z.string().min(1).max(500).nullable(),
    evidence_refs: z.array(z.string()).max(5),
    annotation_proposals: z
      .array(z.object({ evidence_ref: z.string(), label: z.string() }).strict())
      .max(3),
    uncertainties: z.array(z.string().max(500)).max(5),
  })
  .strict();
export type TutorDraft = z.infer<typeof TutorDraft>;

export const TURN_STATUSES = ["COMPLETED", "NEEDS_CONTEXT", "OUT_OF_SCOPE", "FAILED"] as const;
export type TurnStatus = (typeof TURN_STATUSES)[number];

export type Content = {
  mode: Mode;
  assessment: TutorDraft["assessment"];
  sections: TutorDraft["sections"];
  follow_up: string | null;
  evidence_refs: string[];
  uncertainties: string[];
};

export type Envelope = {
  request_id: string;
  turn_id: string;
  conversation_id: string;
  status: TurnStatus;
  contexts: ContextRef[];
  preferences_revision: number;
  knowledge_version: string;
  response_schema_version: number;
  content: Content | null;
  annotations: Annotation[];
  evidence?: EvidenceFact[];
  state: LearningState;
  state_version: number;
  error: null | { code: string; message: string; retryable: boolean };
};

export const RESPONSE_SCHEMA_VERSION = 2;

const ALLOWED_KEYWORDS = new Set([
  "type", "title", "description", "properties", "required", "additionalProperties",
  "enum", "format", "minimum", "maximum", "items", "prefixItems", "minItems", "maxItems",
]);

// zod JSON Schema → documented Gemini structured-output subset (nullable as type arrays, no $schema/anyOf).
export function toProviderSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toProviderSchema);
  if (!node || typeof node !== "object") return node;
  const n = node as Record<string, unknown>;
  if (Array.isArray(n.anyOf)) {
    const nonNull = n.anyOf.filter((s) => (s as { type?: string }).type !== "null");
    if (nonNull.length === 1 && n.anyOf.length === 2) {
      const inner = toProviderSchema(nonNull[0]) as Record<string, unknown>;
      return { ...inner, type: [inner.type, "null"] };
    }
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(n)) {
    if (!ALLOWED_KEYWORDS.has(k)) continue;
    if (k === "properties") {
      out[k] = Object.fromEntries(Object.entries(v as object).map(([p, s]) => [p, toProviderSchema(s)]));
    } else out[k] = toProviderSchema(v);
  }
  return out;
}

export const DRAFT_JSON_SCHEMA = toProviderSchema(z.toJSONSchema(TutorDraft));
