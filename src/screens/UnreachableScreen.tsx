import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import { colors } from "@/theme/colors";

/**
 * 起動したときにサーバーに繋がらなかった画面。
 * ログインは消していないので、「もう一度試す」で繋がればそのままホームに進める。
 */
export const UnreachableScreen: React.FC = () => {
  const { retry, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <View style={styles.root}>
      <Text style={styles.title}>サーバーに繋がりませんでした</Text>
      <Text style={styles.message}>
        電波の状態を確かめて、もう一度お試しください。ログインし直す必要はありません。
      </Text>
      <Button
        title="もう一度試す"
        onPress={handleRetry}
        loading={retrying}
        fullWidth
      />
      <Button
        title="ログアウト"
        variant="secondary"
        onPress={() => signOut()}
        disabled={retrying}
        fullWidth
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    gap: 16,
    padding: 24,
    backgroundColor: colors.background,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    color: colors.text,
  },
  message: {
    textAlign: "center",
    lineHeight: 20,
    color: colors.mutedText,
    marginBottom: 16,
  },
});
