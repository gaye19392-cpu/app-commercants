import {
  BookOpen,
  Bus,
  Home,
  MoreHorizontal,
  Package,
  User,
  Utensils,
  Zap,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useState } from "react";

import {
  AmountCard,
  AppText,
  Button,
  CategoryGrid,
  ChipGroup,
  ErrorText,
  LOGO_ONLY,
  NumPad,
  PaymentIcon,
  Screen,
  Segmented,
  TextField,
  UndoBanner,
} from "@/components";
import { cancelExpense, recordExpense, type CashMethod, type ExpenseCategory, type Wallet } from "@/data/sales";
import { useBilingual, useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits } from "@/lib/format";
import { useSession } from "@/store/session";

const CATEGORIES: { value: ExpenseCategory; icon: LucideIcon }[] = [
  { value: "goods", icon: Package },
  { value: "transport", icon: Bus },
  { value: "rent", icon: Home },
  { value: "electricity", icon: Zap },
  { value: "salary", icon: User },
  { value: "food", icon: Utensils },
  { value: "school", icon: BookOpen },
  { value: "other", icon: MoreHorizontal },
];

const CASH_METHODS: CashMethod[] = ["cash", "wave", "orange_money"];

/** Écran 12 · Nouvelle dépense : portefeuille commerce ou maison (question 10). */
export default function NewExpenseScreen() {
  const { t } = useTranslation();
  const bi = useBilingual();
  const shopId = useSession((s) => s.shop!.id);
  const [wallet, setWallet] = useState<Wallet>("business");
  const [digits, setDigits] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [note, setNote] = useState("");
  // Gardé d'une dépense à l'autre : on paie souvent de la même caisse.
  const [method, setMethod] = useState<CashMethod>("cash");
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const amount = Number(digits || 0);

  const save = () => {
    if (!category) return setError(t("expense.choose_category"));
    const id = recordExpense({ shopId, amount, category, wallet, note, method });
    haptic.success();
    setLast(id);
    setMessage(t("expense.saved"));
    setDigits("");
    setCategory(null);
    setNote("");
  };
  const undo = () => {
    if (last && cancelExpense(last)) setMessage(t("expense.cancelled"));
    setLast(null);
  };
  const hide = useCallback(() => {
    setMessage(null);
    setLast(null);
  }, []);

  const label = bi("expense.amount_label");
  return (
    <Screen
      title={t("expense.title")}
      back
      speech={t("expense.speech")}
      footer={<Button testID="expense-save" label={t("expense.save")} disabled={amount <= 0} onPress={save} />}
    >
      <Segmented<Wallet>
        value={wallet}
        onChange={setWallet}
        options={[
          { value: "business", label: t("expense.business") },
          { value: "personal", label: t("expense.personal") },
        ]}
      />
      <AmountCard testID="expense-amount" align="left" label={label.primary} secondary={label.secondary} amount={amount} />
      {message ? <UndoBanner message={message} undoLabel={last ? t("common.cancel") : ""} onUndo={undo} onHide={hide} /> : null}
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
      <AppText variant="h2">{t("expense.for_what")}</AppText>
      <CategoryGrid
        value={category}
        onChange={(c) => {
          setError(null);
          setCategory(c);
        }}
        options={CATEGORIES.map((c) => ({ ...c, label: t(`category.${c.value}`) }))}
      />
      <ErrorText>{error}</ErrorText>
      <AppText variant="h2">{t("expense.paid_with")}</AppText>
      <ChipGroup<CashMethod>
        value={method}
        onChange={setMethod}
        options={CASH_METHODS.map((m) => {
          const logoOnly = LOGO_ONLY.includes(m);
          return { value: m, label: t(`payment.${m}`), iconOnly: logoOnly, icon: <PaymentIcon method={m} size={logoOnly ? 44 : 30} /> };
        })}
      />
      <TextField label={t("expense.note")} placeholder={t("expense.note_placeholder")} value={note} onChangeText={setNote} maxLength={200} />
    </Screen>
  );
}
