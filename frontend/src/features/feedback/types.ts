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
