import type { ReactNode } from "react";

import { useMediaQuery } from "../hooks/use-media-query";
import { LoginBrandPanel } from "./LoginBrandPanel";
import { LoginMobileHeader } from "./LoginMobileHeader";

type AuthLayoutProps = {
  title: string;
  intro: string;
  children: ReactNode;
};

/** The frame of the pages open before the sign-in: the brand, then the form. */
export function AuthLayout({ title, intro, children }: AuthLayoutProps) {
  // Only one of the two brand areas is mounted: no hidden clock or weather request.
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  return (
    <div className="flex min-h-svh flex-col bg-background lg:flex-row">
      {isDesktop ? <LoginBrandPanel /> : <LoginMobileHeader />}

      <main className="relative flex flex-1 justify-center overflow-clip bg-background px-6 pt-6 pb-10 sm:px-10 md:items-center lg:items-center lg:justify-start lg:px-12 lg:py-12 xl:px-20">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full bg-primary-soft blur-3xl"
        />
        <div className="relative w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1.5 mb-6 text-sm text-muted-foreground lg:mb-8">
            {intro}
          </p>
          {children}
        </div>
      </main>
    </div>
  );
}
