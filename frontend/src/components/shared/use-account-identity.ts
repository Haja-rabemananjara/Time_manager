import { useQuery } from "@tanstack/react-query";

import { meQuery } from "@/features/account/hooks/use-me";
import type { TokenClaims } from "@/features/auth/jwt";
import { fullName, userInitials } from "@/features/users/types";

import { initialsFromEmail } from "./nav-config";

const FIVE_MINUTES = 5 * 60_000;

/**
 * The name and initials shown in the menu and the top bar: those of the
 * profile, like on "Mon profil". The e-mail stands in while it loads.
 */
export function useAccountIdentity(user: TokenClaims) {
  const { data: me } = useQuery({ ...meQuery(), staleTime: FIVE_MINUTES });
  const sameUser = me && (!user.user_id || String(me.id) === user.user_id);
  const name = sameUser ? fullName(me) : "";

  return name
    ? { name, initials: userInitials(me!) }
    : { name: user.email, initials: initialsFromEmail(user.email) };
}
