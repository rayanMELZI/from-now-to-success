"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import * as apiClient from "./api";
import { recallUser, rememberUser, useRememberedUser } from "./offline";
import type { UserInfo } from "./types";

interface AuthState {
  user: UserInfo | null;
  loading: boolean;
  /**
   * While the session is still being restored: the account this device last
   * showed, so chrome like the header can paint now instead of popping in —
   * and shoving the page down — once the refresh answers. Null otherwise.
   */
  pendingUser: UserInfo | null;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * The session restore, started the moment this module runs in the browser
 * instead of in an effect after hydration — the whole app waits on this one
 * round trip, so it should not also wait for React to boot first. Taken once:
 * a later mount asks again like before.
 */
let earlyRefresh: Promise<UserInfo | null> | null =
  typeof window === "undefined" ? null : apiClient.tryRefresh();
// The effect attaches its own handlers; this only keeps an early network
// failure from surfacing as an unhandled rejection before it does.
earlyRefresh?.catch(() => {});

/**
 * The account the page load restored — null when signed out or unreachable.
 * Lets a page opened cold ask for its data the moment the session is back,
 * instead of after React has drawn the page around it.
 */
export const bootSession: Promise<UserInfo | null> = (earlyRefresh ?? Promise.resolve(null))
  .catch(() => null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const remembered = useRememberedUser();
  const pendingUser = loading && !user ? remembered : null;

  // On first load, try to restore the session from the refresh cookie.
  useEffect(() => {
    const restoring = earlyRefresh ?? apiClient.tryRefresh();
    earlyRefresh = null;
    // Landing the session re-renders the whole page under it; as a transition
    // React builds that in slices instead of one long main-thread block.
    restoring
      .then((restored) => {
        rememberUser(restored);
        startTransition(() => {
          setUser(restored);
          setLoading(false);
        });
      })
      .catch(() => {
        // No network: fall back to the last account this device showed, so the
        // app opens on cached data instead of bouncing everyone to /login.
        startTransition(() => {
          setUser(recallUser());
          setLoading(false);
        });
      });
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const loggedIn = await apiClient.login(email, password);
      setUser(loggedIn);
      rememberUser(loggedIn);
      router.push("/");
    },
    [router],
  );

  const register = useCallback(
    async (username: string, email: string, password: string) => {
      const registered = await apiClient.register(username, email, password);
      setUser(registered);
      rememberUser(registered);
      router.push("/");
    },
    [router],
  );

  const logout = useCallback(async () => {
    await apiClient.logout();
    rememberUser(null);
    setUser(null);
    router.push("/login");
  }, [router]);

  const refreshUser = useCallback(async () => {
    const fresh = await apiClient.api<UserInfo>("/api/users/me");
    setUser(fresh);
    rememberUser(fresh);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, pendingUser, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Wrap a page that requires login; redirects to /login otherwise. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex flex-1 items-center justify-center text-ink-faint">
        Loading…
      </div>
    );
  }
  return <>{children}</>;
}
