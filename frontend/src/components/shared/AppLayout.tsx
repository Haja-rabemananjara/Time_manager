import { Suspense, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getCurrentUser } from "@/features/auth/token-storage";

import { AppSidebar } from "./AppSidebar";
import { AppTopbar } from "./AppTopbar";
import { titleForPath } from "./nav-config";

/** Shown while a page's own code is still downloading. */
function PageLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="py-16 text-center text-sm text-muted-foreground"
    >
      Chargement de la page…
    </div>
  );
}

/** Frame of every signed-in page: sidebar, top bar and the page itself. */
export function AppLayout() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const user = getCurrentUser();

  if (!user) return <Navigate to="/connexion" replace />;

  return (
    <TooltipProvider>
      <div className="min-h-svh bg-background">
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
            <Suspense fallback={<PageLoading />}>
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
