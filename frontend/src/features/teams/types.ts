import type { Role } from "@/features/auth/jwt";

/** A person as embedded by the teams API, manager or member. */
export type TeamPerson = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  is_active: boolean;
};

/** One team of GET /v1/teams/. */
export type Team = {
  id: string;
  name: string;
  description: string;
  manager: TeamPerson | null;
  member_count: number;
  created_at: string;
};

/** One membership of GET /v1/teams/{id}/members/. */
export type TeamMember = {
  id: string;
  user: TeamPerson;
  joined_at: string;
  left_at: string | null;
};

/** Body of POST /v1/teams/ and PATCH /v1/teams/{id}/. */
export type TeamInput = {
  name: string;
  description: string;
  manager_id: string;
};
