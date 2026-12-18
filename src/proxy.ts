import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_INTERNAL_PREFIXES = [
  '/dashboard',
  '/customers',
  '/leads',
  '/contacts',
  '/companies',
  '/deals',
  '/quotations',
  '/bookings',
  '/visas',
  '/invoices',
  '/accounting',
  '/expenses',
  '/suppliers',
  '/marketing',
  '/campaigns',
  '/calendar',
  '/ai-studio',
  '/ai-tools',
  '/seo',
  '/shorts',
  '/social-accounts',
  '/social-marketing',
  '/automations',
  '/reports',
  '/analytics',
  '/tasks',
  '/forms',
  '/integrations',
  '/settings',
  '/workspaces',
  '/desk', '/agent',
];

export async function proxy(request: NextRequest) {
  // Supabase may send email links to the site root when a redirect isn't
  // allowlisted. Let the verifier distinguish signup from password recovery.
  const { pathname, searchParams } = request.nextUrl;
  if ((pathname === '/' || pathname === '/login') &&
      (searchParams.has('code') || searchParams.get('type') === 'recovery' || searchParams.get('error_code') === 'otp_expired')) {
    const target = request.nextUrl.clone();
    target.pathname = '/reset-password';
    return NextResponse.redirect(target);
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  // If Supabase is not configured, allow navigation to setup screens without redirect loops
  if (!url || !anonKey || url.includes('your-project-ref') || anonKey.includes('your-anon-key-here')) {
    return supabaseResponse;
  }

  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const path = request.nextUrl.pathname;

    const isAuthPage =
      path.startsWith('/login') ||
      path.startsWith('/register');

    const isProtectedInternalPage = PROTECTED_INTERNAL_PREFIXES.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`)
    );

    const isProtectedCustomerPortalPage =
      path === '/portal/account' || path.startsWith('/portal/account/');

    if (!user && isProtectedInternalPage) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/login';
      redirectUrl.searchParams.set('redirectedFrom', path);
      return NextResponse.redirect(redirectUrl);
    }

    if (!user && isProtectedCustomerPortalPage) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/portal/login';
      redirectUrl.searchParams.set('redirectedFrom', path);
      return NextResponse.redirect(redirectUrl);
    }

    if (user && isAuthPage) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/dashboard';
      return NextResponse.redirect(redirectUrl);
    }
  } catch (err) {
    console.error('Proxy auth check error:', err);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
