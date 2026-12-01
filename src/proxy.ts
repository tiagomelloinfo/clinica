import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/cadastro"];

/** Checagem otimista: sem cookie de sessão, manda para o login. A validação real ocorre no servidor. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = request.cookies.has("clinica_session");
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));
  if (!hasSession && !isPublic && pathname !== "/") {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
