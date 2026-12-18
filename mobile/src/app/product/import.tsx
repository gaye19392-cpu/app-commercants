import { router } from "expo-router";
import { CheckCircle2, Download, FileSpreadsheet, Info, Upload } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button, Card, ErrorText, Notice, Screen } from "@/components";
import { applyImport, pickImportFile, shareTemplate, type PickedFile } from "@/data/productImport";
import { TEMPLATE_HEADERS, type Change, type ImportField } from "@/domain/productImport";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type T = ReturnType<typeof useTranslation>["t"];

const FIELDS: ImportField[] = ["name", "sellPrice", "buyPrice", "stock", "threshold", "unit", "category", "wholesalePrice", "wholesaleMinQty", "barcode"];
const REQUIRED = new Set<ImportField>(["name", "sellPrice"]);
const SHOWN = 30;
const ERRORS = ["unreadable", "old_xls", "no_header", "too_many"];

/**
 * Import Excel des produits : modèle à télécharger (avec le stock actuel), choix du fichier,
 * aperçu (nouveaux, mis à jour, lignes ignorées et pourquoi), puis import en une fois.
 */
export default function ProductImportScreen() {
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [done, setDone] = useState<{ created: number; updated: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    setBusy(true);
    setError(null);
    try {
      const file = await pickImportFile(shopId);
      if (file) setPicked(file);
    } catch (e) {
      haptic.error();
      const code = (e as Error).message;
      setError(t(`product_import.err_${ERRORS.includes(code) ? code : "unreadable"}`));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!picked) return;
    setDone(applyImport(shopId, picked.plan));
    haptic.success();
  };

  if (done) {
    return (
      <Screen
        key="done"
        title={t("product_import.title")}
        back
        speech={`${t("product_import.done_title")}. ${t("product_import.done_text", done)}`}
        footer={<Button testID="import-see-stock" label={t("product_import.see_stock")} onPress={() => router.back()} />}
      >
        <DoneView created={done.created} updated={done.updated} />
      </Screen>
    );
  }

  if (picked) {
    const { plan } = picked;
    const count = plan.creates.length + plan.updates.length;
    return (
      <Screen
        key="preview"
        title={t("product_import.title")}
        back
        speech={`${t("product_import.count_new")} ${plan.creates.length}. ${t("product_import.count_updated")} ${plan.updates.length}. ${t("product_import.count_errors")} ${plan.errors.length}.`}
        footer={
          <View style={{ gap: 8 }}>
            <Button
              testID="import-confirm"
              icon={Upload}
              label={count ? t("product_import.confirm", { count }) : t("product_import.nothing")}
              disabled={count === 0}
              onPress={confirm}
            />
            <Button testID="import-pick-other" variant="ghost" label={t("product_import.pick_other")} loading={busy} onPress={pick} />
          </View>
        }
      >
        <AppText variant="bodySm" color="textSecondary" numberOfLines={1}>{t("product_import.file", { name: picked.name })}</AppText>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Preview picked={picked} />
      </Screen>
    );
  }

  return (
    <Screen
      key="intro"
      title={t("product_import.title")}
      back
      speech={t("product_import.speech")}
      footer={<Button testID="import-pick" icon={Upload} label={t("product_import.pick")} loading={busy} onPress={pick} />}
    >
      <Intro shopId={shopId} />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Screen>
  );
}

function Intro({ shopId }: { shopId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const steps = [
    { title: t("product_import.step_template"), hint: t("product_import.step_template_hint") },
    { title: t("product_import.step_fill"), hint: t("product_import.step_fill_hint") },
    { title: t("product_import.step_pick"), hint: t("product_import.step_pick_hint") },
  ];
  const download = () =>
    shareTemplate(shopId, { title: t("product_import.template_title"), hint: t("product_import.template_hint") }).catch(() => haptic.error());

  return (
    <>
      <View style={[styles.hero, { backgroundColor: theme.colors.primary }]}>
        <View style={[styles.heroIcon, { backgroundColor: "rgba(255,255,255,0.18)" }]}>
          <FileSpreadsheet size={26} color={theme.colors.onPrimary} />
        </View>
        <AppText variant="h2" color="onPrimary">{t("product_import.hero_title")}</AppText>
        <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.75 }}>{t("product_import.hero_text")}</AppText>
      </View>

      <Card>
        <View style={{ gap: 14 }}>
          {steps.map((s, i) => (
            <View key={s.title} style={styles.step}>
              <View style={[styles.stepNum, { backgroundColor: theme.colors.primarySoft }]}>
                <AppText variant="bodyMd" color="primary" style={styles.bold}>{i + 1}</AppText>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyMd" style={styles.semi}>{s.title}</AppText>
                <AppText variant="bodySm" color="textSecondary">{s.hint}</AppText>
              </View>
            </View>
          ))}
          <Button testID="import-template" variant="secondary" icon={Download} label={t("product_import.download_template")} onPress={download} />
        </View>
      </Card>

      <Card>
        <AppText variant="bodyMd" style={[styles.semi, { marginBottom: 8 }]}>{t("product_import.columns")}</AppText>
        {FIELDS.map((f, i) => (
          <View key={f} style={[styles.colRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}>
            <AppText variant="bodySm" style={{ flex: 1 }}>{TEMPLATE_HEADERS[i]}</AppText>
            {REQUIRED.has(f) ? (
              <View style={[styles.pill, { backgroundColor: theme.colors.primarySoft }]}>
                <AppText variant="caption" color="primary" style={styles.semi}>{t("product_import.required")}</AppText>
              </View>
            ) : null}
          </View>
        ))}
      </Card>

      <Notice icon={Info} tone="surfaceMuted" color="textSecondary">{t("product_import.same_name")}</Notice>
    </>
  );
}

function changeText(t: T, c: Change): string {
  const money = c.field === "sellPrice" || c.field === "buyPrice" || c.field === "wholesalePrice";
  const fmt = (v: number | string | null) => (v === null || v === "" ? t("product_import.empty_value") : money ? formatAmount(Number(v)) : String(v));
  return t("product_import.change", { field: t(`product_import.col_${c.field}`), from: fmt(c.from), to: fmt(c.to) });
}

function Preview({ picked: { plan } }: { picked: PickedFile }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const tiles = [
    { id: "new", label: t("product_import.count_new"), value: plan.creates.length, bg: theme.colors.primarySoft, fg: theme.colors.primary },
    { id: "updated", label: t("product_import.count_updated"), value: plan.updates.length, bg: theme.colors.surfaceMuted, fg: theme.colors.text },
    { id: "errors", label: t("product_import.count_errors"), value: plan.errors.length, bg: plan.errors.length ? theme.colors.dangerSoft : theme.colors.surfaceMuted, fg: plan.errors.length ? theme.colors.danger : theme.colors.textSecondary },
  ];
  const more = (n: number) =>
    n > SHOWN ? <AppText variant="bodySm" color="textSecondary" style={{ paddingTop: 8 }}>{t("product_import.more", { count: n - SHOWN })}</AppText> : null;

  return (
    <>
      <View style={styles.tiles}>
        {tiles.map((x) => (
          <View key={x.id} testID={`import-count-${x.id}`} style={[styles.tile, { backgroundColor: x.bg }]}>
            <AppText variant="h2" style={{ color: x.fg }}>{x.value}</AppText>
            <AppText variant="caption" style={{ color: x.fg }} numberOfLines={1}>{x.label}</AppText>
          </View>
        ))}
      </View>

      {plan.unchanged ? <AppText variant="bodySm" color="textSecondary">{t("product_import.unchanged", { count: plan.unchanged })}</AppText> : null}

      {plan.creates.length ? (
        <Section title={t("product_import.new_section")}>
          {plan.creates.slice(0, SHOWN).map((p, i) => (
            <Line key={p.line} first={i === 0} testID="import-new-row" title={p.name} lines={[t("product_import.new_line", { price: formatAmount(p.sellPrice), count: p.stockQty })]} />
          ))}
          {more(plan.creates.length)}
        </Section>
      ) : null}

      {plan.updates.length ? (
        <Section title={t("product_import.update_section")}>
          {plan.updates.slice(0, SHOWN).map((u, i) => (
            <Line key={u.line} first={i === 0} testID="import-update-row" title={u.name} lines={u.changes.map((c) => changeText(t, c))} />
          ))}
          {more(plan.updates.length)}
        </Section>
      ) : null}

      {plan.errors.length ? (
        <Section title={t("product_import.error_section")}>
          {plan.errors.slice(0, SHOWN).map((e, i) => (
            <Line
              key={e.line}
              first={i === 0}
              testID="import-error-row"
              title={[t("product_import.line", { line: e.line }), e.name].filter(Boolean).join(" · ")}
              lines={[t(`product_import.reason_${e.reason}`)]}
              danger
            />
          ))}
          {more(plan.errors.length)}
        </Section>
      ) : null}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <AppText variant="bodyMd" style={[styles.semi, { marginBottom: 4 }]}>{title}</AppText>
      {children}
    </Card>
  );
}

function Line({ title, lines, first, danger, testID }: { title: string; lines: string[]; first: boolean; danger?: boolean; testID: string }) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.line, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}>
      <AppText variant="bodySm" style={styles.semi} numberOfLines={1}>{title}</AppText>
      {lines.map((l) => (
        <AppText key={l} variant="bodySm" color={danger ? "danger" : "textSecondary"}>{l}</AppText>
      ))}
    </View>
  );
}

function DoneView({ created, updated }: { created: number; updated: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View testID="import-done" style={styles.done}>
      <View style={[styles.doneIcon, { backgroundColor: theme.colors.primarySoft }]}>
        <CheckCircle2 size={44} color={theme.colors.primary} />
      </View>
      <AppText variant="h2" align="center">{t("product_import.done_title")}</AppText>
      <AppText variant="bodyMd" color="textSecondary" align="center">{t("product_import.done_text", { created, updated })}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 20, padding: 18, gap: 8 },
  heroIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  step: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  stepNum: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  colRow: { flexDirection: "row", alignItems: "center", paddingVertical: 9, gap: 8 },
  pill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 10, alignItems: "center", gap: 2 },
  line: { paddingVertical: 9, gap: 2 },
  done: { alignItems: "center", gap: 12, paddingTop: 40 },
  doneIcon: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
