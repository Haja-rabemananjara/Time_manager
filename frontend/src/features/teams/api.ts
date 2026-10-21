import { getAccessToken } from "@/features/auth/token-storage";
import type { Team, TeamFormValues, User } from "./schema";

const API_URL = import.meta.env.VITE_API_URL ?? "/api";
const BASE_URL = `${API_URL}/v1`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = getAccessToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.status === 204 ? (undefined as T) : res.json();
}

export const getTeams = () => request<Team[]>("/teams");
export const getTeam = (id: string) => request<Team>(`/teams/${id}`);
export const getUsers = () => request<User[]>("/users");
export const createTeam = (body: TeamFormValues) =>
  request<Team>("/teams", { method: "POST", body: JSON.stringify(body) });
export const updateTeam = ({ id, ...body }: { id: string } & TeamFormValues) =>
  request<Team>(`/teams/${id}`, { method: "PUT", body: JSON.stringify(body) });
export const deleteTeam = (id: string) =>
  request<void>(`/teams/${id}`, { method: "DELETE" });