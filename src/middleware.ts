import { NextResponse, type NextRequest } from "next/server"

const SESSION_COOKIE = "stratus_session"

/**
 * Optimistic route protection: no session cookie means no access, so the
 * redirect happens before any rendering. The cookie's validity is checked
 * server-side in the protected layout (`requireUser`), which is the actual
 * security boundary, and again in every Server Action.
 */
export function middleware(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next()

  const { pathname, search } = request.nextUrl
  const url = request.nextUrl.clone()
  url.pathname = "/sign-in"
  url.search = ""
  if (pathname !== "/" && pathname !== "/dashboard") {
    url.searchParams.set("next", `${pathname}${search}`)
  }
  return NextResponse.redirect(url)
}

export const config = {
  matcher: [
    "/",
    "/dashboard/:path*",
    "/files/:path*",
    "/search/:path*",
    "/shared/:path*",
    "/trash/:path*",
  ],
}
