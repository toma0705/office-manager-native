/**
 * アプリを開いたときの、保存しているログインの扱い
 */
import { ResponseError } from "@office-manager/api-client";
import { act, render, waitFor } from "@testing-library/react-native";
import React from "react";
import { Text } from "react-native";
import { AuthProvider, useAuth } from "../AuthContext";

const mockUsersMeGet = jest.fn();
jest.mock("@/api/client", () => ({
  createUsersApi: () => ({ usersMeGet: mockUsersMeGet }),
}));
jest.mock("@/services/backgroundBeacon", () => ({
  stopBackgroundAttendanceMonitoring: jest.fn(),
  syncBackgroundAttendanceSnapshot: jest.fn(),
}));
jest.mock("@/services/biometrics", () => ({
  canUseBiometrics: true,
  authenticateWithBiometrics: jest.fn(async () => ({ ok: true })),
}));

import { tokenStorage } from "@/storage/tokenStorage";

const biometrics = jest.requireMock("@/services/biometrics");
const user = {
  id: 7,
  name: "テスト",
  email: "t@example.com",
  iconFileName: "",
  officeId: 1,
  office: { id: 1, code: "OKAYAMA", name: "岡山オフィス" },
};

let auth: ReturnType<typeof useAuth>;
const Probe = () => {
  auth = useAuth();
  return <Text>{auth.status}</Text>;
};
const renderApp = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await tokenStorage.set("saved-token");
});

it("サーバーに繋がれば、そのままログインした状態になる", async () => {
  mockUsersMeGet.mockResolvedValue({ user, enteredUsers: [] });
  const screen = renderApp();
  await waitFor(() => expect(screen.getByText("signedIn")).toBeTruthy());
});

it("通信できなかったときは、ログインを消さずに「もう一度試す」にする", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  mockUsersMeGet.mockRejectedValueOnce(new TypeError("Network request failed"));
  const screen = renderApp();
  await waitFor(() => expect(screen.getByText("unreachable")).toBeTruthy());
  await expect(tokenStorage.get()).resolves.toBe("saved-token");

  // もう一度試すと、Face ID を聞き直さずに繋がる
  mockUsersMeGet.mockResolvedValueOnce({ user, enteredUsers: [] });
  await act(() => auth.retry());
  await waitFor(() => expect(screen.getByText("signedIn")).toBeTruthy());
  expect(biometrics.authenticateWithBiometrics).toHaveBeenCalledTimes(1);
});

it("サーバーが 500 を返したときも、ログインを消さない", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  mockUsersMeGet.mockRejectedValueOnce(
    new ResponseError(new Response("", { status: 500 }), "error")
  );
  const screen = renderApp();
  await waitFor(() => expect(screen.getByText("unreachable")).toBeTruthy());
  await expect(tokenStorage.get()).resolves.toBe("saved-token");
});

it("トークンが無効（401）なら、ログインを消してログイン画面にする", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  mockUsersMeGet.mockRejectedValueOnce(
    new ResponseError(new Response("", { status: 401 }), "error")
  );
  const screen = renderApp();
  await waitFor(() => expect(screen.getByText("signedOut")).toBeTruthy());
  await expect(tokenStorage.get()).resolves.toBeNull();
});
