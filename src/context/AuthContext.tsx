import {
  type UsersLoginPostRequest,
  type UserSafe,
} from "@office-manager/api-client";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createUsersApi } from "@/api/client";
import { isSessionInvalid } from "@/api/errors";
import {
  stopBackgroundAttendanceMonitoring,
  syncBackgroundAttendanceSnapshot,
} from "@/services/backgroundBeacon";
import {
  authenticateWithBiometrics,
  canUseBiometrics,
} from "@/services/biometrics";
import { credentialStorage } from "@/storage/credentialStorage";
import { tokenStorage } from "@/storage/tokenStorage";

/**
 * - checking: 起動して、保存しているログインを確かめている
 * - signedOut: ログインしていない
 * - signedIn: ログインしている
 * - unreachable: ログインはしているが、サーバーに繋がらなかった（もう一度試せる）
 */
type AuthStatus = "checking" | "signedOut" | "signedIn" | "unreachable";

type AuthContextValue = {
  status: AuthStatus;
  user: UserSafe | null;
  token: string | null;
  signIn: (credentials: UsersLoginPostRequest) => Promise<void>;
  signOut: (options?: { forgetCredentials?: boolean }) => Promise<void>;
  /** 画面で取り直したユーザー情報を反映する */
  setUserState: (user: UserSafe | null) => void;
  /** サーバーに繋がらなかったとき（unreachable）に、もう一度試す */
  retry: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [status, setStatus] = useState<AuthStatus>("checking");
  const [user, setUser] = useState<UserSafe | null>(null);
  const [token, setToken] = useState<string | null>(null);

  /**
   * アプリを開いたとき、保存しているログインを使う（Face ID などで本人か確かめてから）。
   * 「もう一度試す」のときは、Face ID は済んでいるので飛ばす。
   */
  const loadSession = useCallback(async (skipBiometrics = false) => {
    setStatus("checking");
    const stored = await tokenStorage.get();
    if (!stored) {
      await stopBackgroundAttendanceMonitoring();
      setToken(null);
      setUser(null);
      setStatus("signedOut");
      return;
    }
    try {
      // 生体認証を使えない・失敗・キャンセルなら、保存しているログインを消してログイン画面に戻す
      if (
        canUseBiometrics &&
        !skipBiometrics &&
        !(await authenticateWithBiometrics("Face IDでロック解除")).ok
      ) {
        await Promise.all([tokenStorage.remove(), credentialStorage.remove()]);
        setToken(null);
        setUser(null);
        setStatus("signedOut");
        return;
      }

      const api = createUsersApi(stored);
      const profile = await api.usersMeGet();
      await syncBackgroundAttendanceSnapshot(stored, profile.user);
      setToken(stored);
      setUser(profile.user);
      setStatus("signedIn");
    } catch (error) {
      console.warn("Failed to restore session", error);
      if (isSessionInvalid(error)) {
        // トークンが無効・ユーザーが削除された → ログインし直してもらう
        await tokenStorage.remove();
        setToken(null);
        setUser(null);
        setStatus("signedOut");
        return;
      }
      // 電波が悪い・サーバーが一時的に失敗した → ログインは消さずに、もう一度試せるようにする
      setToken(stored);
      setStatus("unreachable");
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const signIn = useCallback(
    async ({ email, password }: UsersLoginPostRequest) => {
      const normalizedEmail = String(email ?? "").trim();
      const normalizedPassword = String(password ?? "").trim();
      if (!normalizedEmail || !normalizedPassword) {
        throw new Error("Invalid credentials provided");
      }
      const api = createUsersApi();
      const payload: UsersLoginPostRequest = {
        email: normalizedEmail,
        password: normalizedPassword,
      };
      const result = await api.usersLoginPost({
        usersLoginPostRequest: payload,
      });
      await Promise.all([
        tokenStorage.set(result.token),
        credentialStorage.set(payload),
      ]);
      await syncBackgroundAttendanceSnapshot(result.token, result.user);
      setToken(result.token);
      setUser(result.user);
      setStatus("signedIn");
    },
    []
  );

  const signOut = useCallback(
    async (options?: { forgetCredentials?: boolean }) => {
      const tasks = [tokenStorage.remove()];
      if (options?.forgetCredentials) {
        tasks.push(credentialStorage.remove());
      }
      await Promise.all(tasks);
      await stopBackgroundAttendanceMonitoring();
      setToken(null);
      setUser(null);
      setStatus("signedOut");
    },
    []
  );

  const setUserState = useCallback(
    (next: UserSafe | null) => {
      if (token && next) {
        void syncBackgroundAttendanceSnapshot(token, next);
      }
      setUser(next);
      setStatus(next ? "signedIn" : "signedOut");
    },
    [token]
  );

  const retry = useCallback(() => loadSession(true), [loadSession]);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, token, signIn, signOut, setUserState, retry }),
    [signIn, signOut, status, token, user, setUserState, retry]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth は AuthProvider の中で使ってください");
  return context;
};
