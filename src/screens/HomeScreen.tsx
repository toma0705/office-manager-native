import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Alert,
  AppState,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { EnteredUser } from "@office-manager/api-client";
import { StatusTitle } from "@/components/home/StatusTitle";
import { EnteredUsersList } from "@/components/home/EnteredUsersList";
import { UserSidebar } from "@/components/home/UserSidebar";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { useAuth } from "@/context/AuthContext";
import { createUsersApi } from "@/api/client";
import { isSessionInvalid } from "@/api/errors";
import { TEST_MODE } from "@/constants/config";
import type { RootStackParamList } from "@/navigation/AppNavigator";
import {
  ensureBackgroundAttendanceMonitoring,
  onBackgroundAttendanceChanged,
} from "@/services/backgroundBeacon";
import { monitoringMessage } from "@/services/beacon/monitoringMessage";
import { colors } from "@/theme/colors";
import { getOfficeBeacon } from "@/constants/beacon";

export const HomeScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, token, signOut, setUserState } = useAuth();
  const [enteredUsers, setEnteredUsers] = useState<EnteredUser[]>([]);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [locationMessage, setLocationMessage] =
    useState("ビーコンを確認しています...");
  const backgroundSetupAttemptedRef = useRef(false);
  // 最新の在室状況を取れなかったか（電波が悪いときなど）
  const [loadFailed, setLoadFailed] = useState(false);

  const entered = Boolean(user?.entered);

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      const api = createUsersApi(token);
      const response = await api.usersMeGet();
      setEnteredUsers(response.enteredUsers ?? []);
      setUserState(response.user);
      setLoadFailed(false);
    } catch (error) {
      console.warn("Failed to load home data", error);
      if (isSessionInvalid(error)) {
        // トークンが無効・ユーザーが削除された → ログインし直してもらう
        Alert.alert(
          "ログインの有効期限が切れました",
          "もう一度ログインしてください。",
          [{ text: "OK", onPress: () => void signOut() }]
        );
        return;
      }
      // 電波が悪いなど一時的な失敗 → ログアウトせず、画面に出すだけ（前面に戻ったときなどに取り直す）
      setLoadFailed(true);
    }
  }, [setUserState, signOut, token]);

  useEffect(
    () =>
      onBackgroundAttendanceChanged(() => {
        void fetchData();
      }),
    [fetchData]
  );

  // 画面を開いたとき・アプリが前面に戻ったときに最新の在室状況を取得する
  useFocusEffect(
    useCallback(() => {
      void fetchData();
      const subscription = AppState.addEventListener("change", state => {
        if (state === "active") void fetchData();
      });
      return () => subscription.remove();
    }, [fetchData])
  );

  useEffect(() => {
    if (!user || !token || backgroundSetupAttemptedRef.current) return;
    backgroundSetupAttemptedRef.current = true;

    const setup = async () => {
      const result = await ensureBackgroundAttendanceMonitoring(token, user);
      setLocationMessage(monitoringMessage(result, Platform.OS));
    };

    void setup();
  }, [token, user]);

  useEffect(() => {
    if (!user?.office) return;
    if (!getOfficeBeacon(user.office))
      setLocationMessage(`${user.office.name} はまだ自動入退室の対象外です。`);
  }, [user?.office]);

  const handleLogout = useCallback(async () => {
    await signOut();
  }, [signOut]);

  const handleDeleteAccount = useCallback(async () => {
    if (!user || !token) return;
    Alert.alert(
      "確認",
      "本当にアカウントを削除しますか？この操作は元に戻せません。",
      [
        { text: "キャンセル", style: "cancel" },
        {
          text: "削除する",
          style: "destructive",
          onPress: async () => {
            try {
              await createUsersApi(token).usersIdDelete({ id: user.id });
              await signOut({ forgetCredentials: true });
            } catch (error) {
              console.error("Failed to delete account", error);
              Alert.alert("削除失敗", "アカウントの削除に失敗しました。");
            }
          },
        },
      ]
    );
  }, [signOut, token, user]);

  const enteredCount = useMemo(() => enteredUsers.length, [enteredUsers]);
  if (!user) {
    return (
      <View style={styles.centered}>
        <Text>読み込み中...</Text>
      </View>
    );
  }

  const listHeader = (
    <View style={styles.headerContainer}>
      <View style={styles.topControls}>
        <Button
          title="すべてのユーザーを見る"
          variant="secondary"
          onPress={() => navigation.navigate("Users")}
          leftIcon={
            <PlatformIcon
              ios="person.2.fill"
              android="users"
              color={colors.primaryDark}
            />
          }
        />
        <TouchableOpacity onPress={() => setSidebarOpen(true)}>
          <Avatar uri={user.iconFileName} alt={user.name} size={72} />
        </TouchableOpacity>
      </View>

      <StatusTitle entered={entered} />
      <Text style={styles.locationStatus}>{locationMessage}</Text>
      {loadFailed && (
        <Text style={styles.loadError}>
          最新の在室状況を取得できませんでした。電波の状態を確かめてください。
        </Text>
      )}
      {TEST_MODE && (
        <Text style={styles.testModeNotice}>
          テストモード: 検知と記録の結果をこの端末に通知します
        </Text>
      )}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{user.office.name}</Text>
        <Text style={[styles.sectionTitle, styles.sectionSubtitle]}>
          入室中ユーザー ({enteredCount}人)
        </Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <EnteredUsersList
        users={enteredUsers}
        header={listHeader}
        contentContainerStyle={styles.listContent}
      />

      <UserSidebar
        visible={isSidebarOpen}
        user={user}
        onClose={() => setSidebarOpen(false)}
        onLogout={handleLogout}
        onDelete={handleDeleteAccount}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 32,
    gap: 24,
  },
  headerContainer: {
    gap: 24,
  },
  topControls: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 24,
  },
  locationStatus: {
    marginTop: -8,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  loadError: {
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  testModeNotice: {
    textAlign: "center",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    color: colors.danger,
  },
  sectionHeader: {
    alignSelf: "center",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.secondary,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
  },
  sectionSubtitle: {
    marginTop: 4,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
