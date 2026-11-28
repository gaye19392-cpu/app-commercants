import { router } from "expo-router";
import { Hammer } from "lucide-react-native";

import { useTranslation } from "@/i18n";

import { Button } from "./Button";
import { EmptyState } from "./Misc";
import { Screen } from "./Screen";

/** Écran des modules qui arrivent dans les phases suivantes. */
export function ComingSoon({ title, back = true }: { title: string; back?: boolean }) {
  const { t } = useTranslation();
  return (
    <Screen title={title} back={back} speech={`${title}. ${t("comingSoon.text")}`}>
      <EmptyState
        icon={Hammer}
        title={t("comingSoon.title")}
        text={t("comingSoon.text")}
        action={back ? <Button variant="soft" label={t("common.back")} onPress={() => router.back()} /> : undefined}
      />
    </Screen>
  );
}
