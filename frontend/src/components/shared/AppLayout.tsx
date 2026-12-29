import { Suspense, useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getCurrentUser } from "@/features/auth/token-storage";
import { NativeNotifications } from "@/features/push/NativeNotifications";
import { useAppearanceSync } from "@/features/settings/hooks";
import { useWallpaper } from "@/features/settings/use-wallpaper";
import { preloadWhenIdle } from "@/lib/pages";
import { cn } from "@/lib/utils";

import { AppSidebar } from "./AppSidebar";
import { AppTopbar } from "./AppTopbar";
import { sectionsForRole, titleForPath } from "./nav-config";

const wave = (index: number) => ({ animationDelay: `${index * 0.15}s` });

/**
 * Shown while a page's own code is still downloading. The real page title is
 * already visible; only what is still loading is grey.
 */
function PageLoading({ title }: { title?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="mx-auto max-w-6xl"
    >
      <span className="sr-only">Chargement de la page…</span>
      <div aria-hidden>
        <div className="mb-6 space-y-2">
          {title && (
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          )}
          <Skeleton className="h-4 w-48" style={wave(0)} />
        </div>
        <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton
              key={index}
              className="h-24 rounded-xl"
              style={wave(index + 1)}
            />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" style={wave(5)} />
      </div>
    </div>
  );
}

/** Frame of every signed-in page: sidebar, top bar and the page itself. */
export function AppLayout() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const user = getCurrentUser();
  useAppearanceSync();
  const wallpaper = useWallpaper();
  const role = user?.role;

  // Once the page on screen is shown: the other pages of the menu, for instant clicks.
  // Once per sign-in: the first page is enough to choose what to load.
  const [firstPath] = useState(pathname);
  useEffect(() => {
    if (!role) return;
    const paths = sectionsForRole(role).flatMap((section) =>
      section.items.flatMap((item) => (item.to ? [item.to] : [])),
    );
    preloadWhenIdle([...paths, "/profil", "/parametres"], firstPath);
  }, [role, firstPath]);

  if (!user) return <Navigate to="/connexion" replace />;

  return (
    <TooltipProvider>
      <NativeNotifications />
      <div
        className={cn("min-h-svh bg-fixed", wallpaper.className)}
        style={wallpaper.style}
      >
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">
          <AppSidebar user={user} />
        </aside>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent
            side="left"
            className="w-72 border-none p-0"
            showCloseButton={false}
          >
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">
              Navigation principale de l'application
            </SheetDescription>
            <AppSidebar user={user} onNavigate={() => setMenuOpen(false)} />
          </SheetContent>
        </Sheet>

        <div className="flex min-h-svh flex-col lg:pl-64">
          <AppTopbar
            title={titleForPath(pathname)}
            user={user}
            onOpenMenu={() => setMenuOpen(true)}
          />
          <main className="flex-1 p-4 sm:p-7">
            <Suspense fallback={<PageLoading title={titleForPath(pathname)} />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </div>
      <Toaster
        position="bottom-right"
        duration={4000}
        style={
          {
            "--normal-bg": "hsl(var(--popover))",
            "--normal-text": "hsl(var(--popover-foreground))",
            "--normal-border": "hsl(var(--border))",
          } as React.CSSProperties
        }
      />
    </TooltipProvider>
  );
}
