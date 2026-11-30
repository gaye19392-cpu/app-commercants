import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ban, Flag, Phone, Send, ShieldCheck } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from "react-native";

import type { ChatMessage, Conversation, UserReportReason } from "@/api";
import { AppText, Card, ErrorText, ListingLine, Screen } from "@/components";
import { errorCode, market } from "@/data/market";
import { looksLikeSecret } from "@/domain/marketplace";
import { useTranslation } from "@/i18n";
import { newId } from "@/lib/ids";
import { askPushOnce } from "@/lib/notifications";
import { useTheme } from "@/theme";

const POLL_MS = 5000;

/** Discussion acheteur / vendeur. Le numéro n'est montré que s'il est partagé. */
export default function ChatScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  const refresh = useCallback(async () => {
    try {
      const thread = await market.thread(id);
      setConv(thread.conversation);
      setMessages(thread.messages);
      setError(null);
    } catch (e) {
      setError(t(`market.error_${errorCode(e) === "network" ? "network" : "generic"}`));
    }
  }, [id, t]);

  // Nouveaux messages toutes les 5 secondes tant que l'écran est ouvert.
  useFocusEffect(
    useCallback(() => {
      void refresh();
      const timer = setInterval(() => void refresh(), POLL_MS);
      return () => clearInterval(timer);
    }, [refresh]),
  );
  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  const send = async (body: string) => {
    const message = { id: newId(), body };
    setText("");
    // Affichage immédiat ; jamais en double si la liste du serveur le contient déjà.
    setMessages((m) => (m.some((x) => x.id === message.id) ? m : [...m, { ...message, mine: true, created_at: new Date().toISOString() }]));
    try {
      await market.send(id, message);
      askPushOnce(); // être prévenu de la réponse
    } catch {
      setError(t("market.error_network"));
      setText(body);
      setMessages((m) => m.filter((x) => x.id !== message.id));
    }
  };

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    if (looksLikeSecret(body)) {
      Alert.alert(t("market.secret_title"), t("market.secret_text"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("market.send_anyway"), onPress: () => void send(body) },
      ]);
      return;
    }
    void send(body);
  };

  const share = () =>
    Alert.alert(t("market.share_phone"), t("market.share_phone_question"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("market.share"), onPress: () => void market.sharePhone(id).then(setConv) },
    ]);

  const act = (run: () => Promise<Conversation>, done?: string) =>
    void run()
      .then((c) => {
        setConv(c);
        if (done) Alert.alert(t("market.report_user"), done);
      })
      .catch(() => setError(t("market.error_generic")));

  const name = conv?.other_name ?? "";
  const block = () =>
    Alert.alert(t("market.block_title", { name }), t("market.block_question"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("market.block"), style: "destructive", onPress: () => act(() => market.block(id)) },
    ]);
  const report = () =>
    Alert.alert(t("market.report_user"), t("market.report_user_question", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      ...(["scam", "harassment", "inappropriate"] as UserReportReason[]).map((reason) => ({
        text: t(`market.report_user_${reason}`),
        onPress: () => act(() => market.reportUser(id, reason), t("market.report_user_done", { name })),
      })),
    ]);

  const composer = (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 14, borderRadius: theme.radius.full, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
        <TextInput
          testID="chat-input"
          value={text}
          onChangeText={setText}
          placeholder={t("market.message_placeholder")}
          placeholderTextColor={theme.colors.textSecondary}
          accessibilityLabel={t("market.message_placeholder")}
          maxLength={1000}
          multiline
          style={[theme.type.bodyMd, { flex: 1, paddingVertical: 10, color: theme.colors.text, maxHeight: 100 }]}
        />
        <Pressable testID="chat-send" accessibilityRole="button" accessibilityLabel={t("market.send")} onPress={submit} style={{ padding: 12 }}>
          <Send size={22} color={theme.colors.primary} />
        </Pressable>
      </View>
      <AppText variant="caption" color="textSecondary" align="center">{t("market.never_share_pin")}</AppText>
    </View>
  );

  return (
    <Screen
      title={t("market.chat_title")}
      back
      subtitle={null}
      scroll={false}
      footer={
        conv && !conv.can_write ? (
          <View testID="chat-closed" style={{ gap: 8, alignItems: "center" }}>
            <AppText color="textSecondary" align="center">
              {conv.blocked_by_me ? t("market.blocked_banner", { name }) : t("market.chat_closed")}
            </AppText>
            {conv.blocked_by_me ? (
              <Pressable testID="chat-unblock" accessibilityRole="button" onPress={() => act(() => market.unblock(id))} style={{ padding: 8 }}>
                <AppText color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.unblock")}</AppText>
              </Pressable>
            ) : null}
          </View>
        ) : (
          composer
        )
      }
    >
      <ScrollView ref={scroll} contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>
        {conv ? (
          <Card>
            <ListingLine item={conv.listing} />
            <AppText variant="caption" color="textSecondary" style={{ marginTop: 6 }}>
              {t(conv.my_role === "buyer" ? "market.with_seller" : "market.with_buyer", { name: conv.other_name })}
            </AppText>
            {conv.can_write ? (
              <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
                <Pressable testID="chat-block" accessibilityRole="button" onPress={block} style={{ flexDirection: "row", gap: 4, alignItems: "center", paddingVertical: 4 }}>
                  <Ban size={14} color={theme.colors.textSecondary} />
                  <AppText variant="caption" color="textSecondary">{t("market.block")}</AppText>
                </Pressable>
                <Pressable testID="chat-report" accessibilityRole="button" onPress={report} style={{ flexDirection: "row", gap: 4, alignItems: "center", paddingVertical: 4 }}>
                  <Flag size={14} color={theme.colors.textSecondary} />
                  <AppText variant="caption" color="textSecondary">{t("market.report_user")}</AppText>
                </Pressable>
              </View>
            ) : null}
          </Card>
        ) : null}
        {messages.map((m) => (
          <View
            key={m.id}
            style={{
              alignSelf: m.mine ? "flex-end" : "flex-start",
              maxWidth: "82%",
              padding: 12,
              borderRadius: 16,
              borderBottomRightRadius: m.mine ? 4 : 16,
              borderBottomLeftRadius: m.mine ? 16 : 4,
              backgroundColor: m.mine ? theme.colors.primarySoft : theme.colors.surface,
              borderWidth: m.mine ? 0 : 1,
              borderColor: theme.colors.border,
            }}
          >
            <AppText>{m.body}</AppText>
            <AppText variant="caption" color="textSecondary">
              {new Date(m.created_at).toLocaleTimeString("fr-SN", { hour: "2-digit", minute: "2-digit" })}
            </AppText>
          </View>
        ))}
        {conv?.other_phone ? (
          <Card style={{ gap: 6 }}>
            <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.phone_shared_by", { name: conv.other_name })}</AppText>
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{conv.other_phone}</AppText>
            <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`tel:${conv.other_phone}`)} style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <Phone size={16} color={theme.colors.primary} />
              <AppText variant="bodySm" color="primary">{t("market.call")}</AppText>
            </Pressable>
          </Card>
        ) : null}
        {conv && conv.can_write && !conv.my_phone_shared ? (
          <Pressable accessibilityRole="button" onPress={share} style={{ flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "center", padding: 8 }}>
            <ShieldCheck size={16} color={theme.colors.primary} />
            <AppText variant="bodySm" color="primary">{t("market.share_phone")}</AppText>
          </Pressable>
        ) : conv?.my_phone_shared ? (
          <AppText variant="caption" color="textSecondary" align="center">{t("market.you_shared")}</AppText>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </ScrollView>
    </Screen>
  );
}
