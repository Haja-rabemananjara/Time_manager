type Person = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
};

export type CorrectionStatus = "pending" | "approved" | "rejected";

/** One request, as GET /v1/corrections/ gives it. */
export type Correction = {
  id: string;
  requester: Person;
  reviewer: Person | null;
  original_clock: string | null;
  resulting_clock: string | null;
  proposed_clock_in: string;
  proposed_clock_out: string;
  reason: string;
  status: CorrectionStatus;
  created_at: string;
  decided_at: string | null;
  decision_comment: string;
};

export type CorrectionDraft = {
  original_clock_id: string;
  proposed_clock_in: string;
  proposed_clock_out: string;
  reason: string;
};
