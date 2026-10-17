import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase session cookie and sends signed-out page visits to /login.
// API routes verify the session themselves; this is not the authorization check.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await sb.auth.getUser();
  const path = request.nextUrl.pathname;
  // TA6 M2 account pages work signed out; /auth/password itself is refused by its API without an e-mail link session.
  const open = ["/login", "/signup", "/forgot", "/auth/", "/api/"].some((p) => path.startsWith(p));
  if (!data.user && !open) {
    // Back to the requested page after login (e.g. /?c=<conversation>); the login page accepts only same-origin paths.
    const to = new URL("/login", request.url);
    if (path !== "/" || request.nextUrl.search) to.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
