/**
 * Code of every page, loaded on demand. The menu loads a page ahead (code,
 * then data) as soon as the pointer or the focus rests on its link, and the
 * code of every page in the menu once the browser is idle: a click then
 * shows the page without waiting.
 */
export const PAGE_LOADERS = {
  "/accueil": () => import("@/features/home/HomePage"),
  "/pointages": () => import("@/features/clocks/MyClocksPage"),
  "/planning": () => import("@/features/planning/PlanningPage"),
  "/demandes": () => import("@/features/requests/RequestsPage"),
  "/bureau": () => import("@/features/office/OfficePage"),
  "/manager": () => import("@/features/manager/ManagerPage"),
  "/equipes": () => import("@/features/teams/pages/TeamsListPage"),
  "/utilisateurs": () => import("@/features/users/UsersPage"),
  "/audit": () => import("@/features/audit/AuditPage"),
  "/cloture": () => import("@/features/corrections/ClosingPage"),
  "/feedback": () => import("@/features/feedback/FeedbackPage"),
  "/parametres-entreprise": () =>
    import("@/features/company-settings/CompanySettingsPage"),
  "/rapports": () => import("@/features/reports/ReportsPage"),
  "/assistant": () => import("@/features/assistant/AssistantPage"),
  "/profil": () => import("@/features/account/AccountPage"),
  "/parametres": () => import("@/features/settings/SettingsPage"),
} as const;

export type PagePath = keyof typeof PAGE_LOADERS;

const isPage = (path: string): path is PagePath => path in PAGE_LOADERS;

/** Loads the code of a page; the browser keeps it, so a second call costs nothing. */
export function preloadPageCode(path: string): Promise<unknown> {
  return isPage(path)
    ? PAGE_LOADERS[path]().catch(() => undefined)
    : Promise.resolve();
}

/** Loads the code and the data of a page. A failure is silent: the page will retry. */
export function preloadPage(path: string): void {
  void preloadPageCode(path);
  void import("./page-data")
    .then(({ prefetchPageData }) => prefetchPageData(path))
    .catch(() => undefined);
}

type IdleWindow = Window & {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout: number },
  ) => number;
};

/**
 * Once the browser has nothing else to do, page by page in menu order: its
 * code, then its data. One page at a time, so the page on screen keeps the
 * network first and the first pages of the menu are ready soonest. The data
 * then waits in the cache: a click shows it at once, and the page refreshes
 * it quietly.
 */
export function preloadWhenIdle(paths: string[], current: string): void {
  const idle = (window as IdleWindow).requestIdleCallback;
  const run = () => {
    const data = import("./page-data");
    void paths
      .filter((path) => path !== current)
      .reduce<Promise<unknown>>(
        (previous, path) =>
          previous
            .then(() => preloadPageCode(path))
            .then(() => data)
            .then(({ prefetchPageData }) => prefetchPageData(path))
            .catch(() => undefined),
        Promise.resolve(),
      );
  };
  if (idle) idle(run, { timeout: 3000 });
  else window.setTimeout(run, 1500);
}
