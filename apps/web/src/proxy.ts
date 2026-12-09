import { NextResponse, type NextRequest } from "next/server";

const RT = "mb_rt";

/**
 * Route protection. This is only a UX redirect: real authorization happens in the API on every
 * request. Signed-in users skip the auth pages; signed-out users are sent to login from /app.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const signedIn = req.cookies.has(RT);
  if ((pathname.startsWith("/app") || pathname.startsWith("/admin") || pathname === "/change-password") && !signedIn) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  if ((pathname === "/login" || pathname === "/register") && signedIn) {
    const url = req.nextUrl.clone();
    url.pathname = "/app";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/admin/:path*", "/change-password", "/login", "/register"] };
