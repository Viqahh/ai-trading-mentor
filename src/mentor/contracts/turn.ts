import { z } from "zod";
import { ContextSelector, SnapshotBinding, type ContextRef, type Annotation, type EvidenceFact, type ImageTurnInfo } from "./context";

export const ACTIONS = [
  "ASK",
  "GUIDE_ME",
  "CHECK_ANALYSIS",
  "PRACTICE",
  "EXPLAIN_CHART",
  "EXPLAIN_DIRECTLY",
  "EXIT_GUIDE",
  "RESUME_GUIDE",
  "RESOLVE_IMAGE_METADATA", // TA3 §4.6: answers a METADATA pending; the tutor then runs the original action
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

export const METADATA_FIELDS = ["symbol", "timeframe"] as const;
export const MetadataConflict = z.object({
  field: z.enum(METADATA_FIELDS), claimed: z.string().min(1).max(20), label_id: z.string().regex(/^lbl-\d{1,3}$/),
  label_text: z.string().min(1).max(80), observation_id: z.uuid(),
}).strict();
export type MetadataConflict = z.infer<typeof MetadataConflict>;
/** A lesson/clarification question (the only kinds a METADATA question can interrupt). */
const LessonPending = z
  .object({
    mode: z.enum(["GUIDE", "PRACTICE", "CHECK_ANALYSIS"]),
    question: z.string().min(1),
    step: z.number().int().min(0),
    kind: z.enum(["QUESTION", "CLARIFICATION"]).optional(),
    context_binding: SnapshotBinding.optional(),
  })
  .strict();
const Pending = z
  .object({
    mode: z.enum(MODES),
    question: z.string().min(1),
    step: z.number().int().min(0), // 0 = clarification before step 1
    // CLARIFICATION: a question about what the user wants before the requested mode starts; never graded.
    // METADATA (TA3): user claim ≠ label read from the image; answered only by RESOLVE_IMAGE_METADATA or EXIT_GUIDE.
    kind: z.enum(["QUESTION", "CLARIFICATION", "METADATA"]).optional(),
    context_binding: SnapshotBinding.optional(),
    // METADATA: the interrupted action and the learning state it ran against; RESOLVE restores that state exactly.
    origin: z.object({
      action: z.enum(ACTIONS), message: z.string().max(4000),
      mode: z.enum(MODES), learning_state: z.enum(LEARNING_STATES), pending: LessonPending.nullable(),
    }).strict().optional(),
    conflicts: z.array(MetadataConflict).min(1).max(2).optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    const metadata = p.kind === "METADATA";
    if (metadata !== Boolean(p.origin && p.conflicts && p.context_binding))
      ctx.addIssue({ code: "custom", message: "origin/conflicts/context_binding hanya dan wajib untuk pending METADATA" });
    if (!metadata && !["GUIDE", "PRACTICE", "CHECK_ANALYSIS"].includes(p.mode))
      ctx.addIssue({ code: "custom", message: "mode QUESTION/EXPLAIN_CHART hanya untuk pending METADATA" });
  });
export type Pending = z.infer<typeof Pending>;
export type LessonPending = z.infer<typeof LessonPending>;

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
    // RESOLVE_IMAGE_METADATA only. observation_id + fields identify the pending conflict (snapshot/observation are immutable).
    resolution: z.object({
      observation_id: z.uuid(),
      choices: z.array(z.object({ field: z.enum(METADATA_FIELDS), choice: z.enum(["LABEL", "CLAIM", "UNKNOWN"]) }).strict()).min(1).max(2),
    }).strict().nullable().default(null),
  })
  .strict();
export type TurnRequest = z.infer<typeof TurnRequest>;

// HELP_WITH_PENDING (D-78): the user is stuck on the waiting question ("aku masih bingung", asks what it means); stay on that
// step, ungraded, instead of leaving the lesson (NEW_QUESTION) or forcing an assessment.
export const TURN_INTENTS = ["ANSWER_TO_PENDING", "NEW_QUESTION", "OUT_OF_SCOPE", "NEEDS_CLARIFICATION", "HELP_WITH_PENDING"] as const;
export type TurnIntent = (typeof TURN_INTENTS)[number];
export const ASSESSMENTS = ["CORRECT", "PARTIAL", "INCORRECT"] as const;
/** D-89: after a graded Practice the user may pick one of these; each is sent as the message of an ordinary PRACTICE turn. */
export const PRACTICE_NEXT = { similar: "Coba soal serupa", next: "Latihan berikutnya" } as const;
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
  image?: ImageTurnInfo;
  news?: import("../news").NewsResult;
  /** D-94: set on a clarifying news turn; the next turn may continue it */ news_request?: import("../news").NewsRequest;
  /** Package A audit: the prompt versions this turn actually used (tutor always; news synthesis only when it ran) */ prompt_versions?: { tutor: string; news?: string; market?: string };
  /** D-99: server-computed market snapshot analysis (card source); numbers in text come only from here */ market?: import("../market/chat").MarketPayload;
  state: LearningState;
  state_version: number;
  error: null | { code: string; message: string; retryable: boolean };
};

export const RESPONSE_SCHEMA_VERSION = 3; // 3: HELP_WITH_PENDING in the draft schema (D-78)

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

/** Provider-neutral (zod JSON Schema); each adapter converts it to its own documented subset. */
export const DRAFT_JSON_SCHEMA = z.toJSONSchema(TutorDraft);
