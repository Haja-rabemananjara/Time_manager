import { fetchAll } from "@/features/planning/api";
import type { User } from "@/features/users/types";
import { apiFetch } from "@/lib/api-client";

import type { Team, TeamInput, TeamMember } from "./types";

/** Error whose message the page can show as it is. */
export class TeamError extends Error {}

async function send<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    // Errors come as {"error": {"message"}} (exception handler) or {"detail"}.
    throw new TeamError(
      body.error?.message ?? body.detail ?? "L'opération a échoué. Réessayez.",
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const getTeams = () => fetchAll<Team>("/v1/teams/");
export const getTeam = (id: string) => send<Team>(`/v1/teams/${id}/`);

export const getMembers = (teamId: string) =>
  send<TeamMember[]>(`/v1/teams/${teamId}/members/`);

export const getUsers = () => fetchAll<User>("/v1/users/");

export const createTeam = (input: TeamInput) =>
  send<Team>("/v1/teams/", { method: "POST", body: JSON.stringify(input) });

export const updateTeam = ({ id, ...input }: { id: string } & TeamInput) =>
  send<Team>(`/v1/teams/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });

export const deleteTeam = (id: string) =>
  send<void>(`/v1/teams/${id}/`, { method: "DELETE" });

export const addMember = ({ teamId, userId }: MemberChange) =>
  send<TeamMember>(`/v1/teams/${teamId}/members/`, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });

export const removeMember = ({ teamId, userId }: MemberChange) =>
  send<void>(`/v1/teams/${teamId}/members/${userId}/`, { method: "DELETE" });

type MemberChange = { teamId: string; userId: string };
