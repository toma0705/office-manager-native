/**
 * API のエラーの見分け方
 */
import { ResponseError } from "@office-manager/api-client";

/**
 * ログインし直す必要があるエラーか。
 * - 401: トークンが不正・期限切れ
 * - 404: ユーザーが削除された
 * 通信できなかった・サーバーが一時的に失敗した（500 など）ときは false。
 * そのときにログアウトすると、電波が悪いだけでログインし直しになってしまうため。
 */
export const isSessionInvalid = (error: unknown) =>
  error instanceof ResponseError &&
  (error.response.status === 401 || error.response.status === 404);
