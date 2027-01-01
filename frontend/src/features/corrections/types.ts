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
  /** null for a day nobody clocked. */
  original_clock: string | null;
  original_clock_in: string | null;
  /** null for a forgotten departure too. */
  original_clock_out: string | null;
  resulting_clock: string | null;
  proposed_clock_in: string;
  proposed_clock_out: string;
  reason: string;
  status: CorrectionStatus;
  created_at: string;
  decided_at: string | null;
  decision_comment: string;
};

/** One manager of GET /v1/corrections/closing/; null when the admins decide. */
export type ClosingGroup = {
  manager: Person | null;
  corrections: Pick<
    Correction,
    | "id"
    | "requester"
    | "proposed_clock_in"
    | "proposed_clock_out"
    | "created_at"
  >[];
  /** Forgotten departures the person has not declared yet. */
  undeclared: number;
  reminded_today: boolean;
};

export type ClosingReport = {
  until: string;
  total_corrections: number;
  total_undeclared: number;
  /** Too old to be corrected: nobody can declare them any more. */
  total_expired: number;
  groups: ClosingGroup[];
};

export type CorrectionDraft = {
  original_clock_id: string | null;
  proposed_clock_in: string;
  proposed_clock_out: string;
  reason: string;
};
