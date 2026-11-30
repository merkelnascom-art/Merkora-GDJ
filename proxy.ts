import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values) {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        values.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Refresh the auth token before protected server routes read the user.
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const pathname = request.nextUrl.pathname;
    const isAdminLogin = pathname === "/admin/login";
    const isAuthRoute = pathname === "/auth" || pathname.startsWith("/auth/callback") || pathname.startsWith("/auth/reset-password");
    const isProtectedRoute = pathname.startsWith("/account") || pathname.startsWith("/admin") || pathname.startsWith("/api/");
    if (isProtectedRoute && !isAdminLogin && !isAuthRoute) {
      const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json({ error: "security_check_unavailable" }, { status: 503 });
        }
        const retryUrl = request.nextUrl.clone();
        retryUrl.pathname = pathname.startsWith("/admin") ? "/admin/login" : "/auth";
        retryUrl.search = "";
        retryUrl.searchParams.set("mfa", "required");
        retryUrl.searchParams.set("next", pathname + request.nextUrl.search);
        return NextResponse.redirect(retryUrl);
      }
      if (assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json({ error: "mfa_required" }, { status: 401 });
        }
        const challengeUrl = request.nextUrl.clone();
        challengeUrl.pathname = pathname.startsWith("/admin") ? "/admin/login" : "/auth";
        challengeUrl.search = "";
        challengeUrl.searchParams.set("mfa", "required");
        challengeUrl.searchParams.set("next", pathname + request.nextUrl.search);
        return NextResponse.redirect(challengeUrl);
      }
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
