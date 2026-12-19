/** Envoie le code d'invitation à l'employé (WhatsApp, SMS… au choix du téléphone). */
import { Share } from "react-native";

import type { InviteOut } from "@/api";
import { i18n } from "@/i18n";

export function shareInvite(invite: InviteOut, shopName: string): void {
  const message = i18n.t("staff.share_message", { name: invite.name, shop: shopName, code: invite.code });
  void Share.share({ message }).catch(() => undefined);
}
