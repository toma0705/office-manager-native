import { ResponseError } from "@office-manager/api-client";
import { isSessionInvalid } from "../errors";

const responseError = (status: number) =>
  new ResponseError(new Response("", { status }), "error");

describe("isSessionInvalid", () => {
  it.each([401, 404])("%i ならログインし直しが必要", status => {
    expect(isSessionInvalid(responseError(status))).toBe(true);
  });

  it.each([500, 502, 503])(
    "%i（サーバーの一時的な失敗）ならログインはそのまま",
    status => {
      expect(isSessionInvalid(responseError(status))).toBe(false);
    }
  );

  it("通信できなかったときもログインはそのまま", () => {
    expect(isSessionInvalid(new TypeError("Network request failed"))).toBe(
      false
    );
  });
});
