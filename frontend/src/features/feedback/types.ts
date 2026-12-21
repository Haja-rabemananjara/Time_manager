export type FeedbackCategory = "bug" | "idea" | "other";
export type FeedbackStatus = "new" | "read" | "done";

export const MESSAGE_MAX_LENGTH = 2000;

export const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: "Un problème",
  idea: "Une idée",
  other: "Autre chose",
};

export type FeedbackDraft = {
  category: FeedbackCategory;
  message: string;
};

export type SentFeedback = FeedbackDraft & {
  id: string;
  status: FeedbackStatus;
  created_at: string;
};

export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "Nouveau",
  read: "Lu",
  done: "Traité",
};

/** One remark as the admins read it (see backend FeedbackSerializer). */
export type Feedback = SentFeedback & {
  page: string;
  author: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  } | null;
};

export type FeedbackPage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: Feedback[];
};

/** Server-side filters; an empty string means "all". */
export type FeedbackFilters = {
  status: FeedbackStatus | "";
  category: FeedbackCategory | "";
};

export const PAGE_SIZE = 20;

/** Short names for the admins' list and filters. */
export const CATEGORY_NAMES: Record<FeedbackCategory, string> = {
  bug: "Problème",
  idea: "Idée",
  other: "Autre",
};

export const EMPTY_FILTERS: FeedbackFilters = { status: "", category: "" };
