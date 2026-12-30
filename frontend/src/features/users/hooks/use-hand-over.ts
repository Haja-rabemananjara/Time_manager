import { useQuery, useQueryClient } from "@tanstack/react-query";

import { getTeams, getUsers, updateTeam } from "@/features/teams/api";

import type { User } from "../types";

const TEAMS = ["teams"];

/** The teams a person leads, and who could lead them once the person is gone. */
export function useHandOver(user: User) {
  const client = useQueryClient();
  const teams = useQuery({
    queryKey: TEAMS,
    queryFn: getTeams,
    enabled: user.role !== "employee",
  });
  const led = (teams.data ?? []).filter((team) => team.manager?.id === user.id);
  const people = useQuery({
    queryKey: ["users", "all"],
    queryFn: getUsers,
    enabled: led.length > 0,
  });

  /** One team after the other: if one fails, those already done stay valid. */
  async function handOver(managerId: string) {
    try {
      for (const { id, name, description } of led) {
        await updateTeam({ id, name, description, manager_id: managerId });
      }
    } finally {
      await client.invalidateQueries({ queryKey: TEAMS });
    }
  }

  return {
    led,
    managers: (people.data ?? []).filter(
      (person) =>
        person.is_active && person.role !== "employee" && person.id !== user.id,
    ),
    isLoading: teams.isLoading || people.isLoading,
    handOver,
  };
}
