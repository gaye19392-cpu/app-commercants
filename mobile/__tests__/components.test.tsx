import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { Button } from "@/components/Button";
import { ChoiceCard } from "@/components/ChoiceCard";
import { NumPad } from "@/components/NumPad";
import { PinPad } from "@/components/PinPad";
import { ChipGroup, UndoBanner, WeekBars } from "@/components/Sales";
import { ThemeProvider } from "@/theme";

jest.mock("@/i18n", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const wrap = async (ui: ReactNode) => render(<ThemeProvider>{ui}</ThemeProvider>);

describe("composants du design system", () => {
  it("NumPad envoie les touches, y compris 000 et effacer", async () => {
    const onKey = jest.fn();
    await wrap(<NumPad onKey={onKey} backLabel="effacer" />);
    await fireEvent.press(screen.getByTestId("numpad-7"));
    await fireEvent.press(screen.getByTestId("numpad-000"));
    await fireEvent.press(screen.getByLabelText("effacer"));
    expect(onKey.mock.calls.map((c) => c[0])).toEqual(["7", "000", "back"]);
  });

  it("NumPad masque 000 pour les codes", async () => {
    await wrap(<NumPad onKey={jest.fn()} showTripleZero={false} backLabel="effacer" />);
    expect(screen.queryByTestId("numpad-000")).toBeNull();
  });

  it("PinPad appelle onComplete après 4 chiffres puis se vide", async () => {
    const onComplete = jest.fn();
    await wrap(<PinPad onComplete={onComplete} backLabel="effacer" />);
    for (const k of ["1", "2", "3", "4"]) await fireEvent.press(screen.getByTestId(`numpad-${k}`));
    expect(onComplete).toHaveBeenCalledWith("1234");
    expect(screen.getByLabelText("0 / 4")).toBeTruthy();
  });

  it("Button désactivé n'appelle pas onPress et l'annonce", async () => {
    const onPress = jest.fn();
    await wrap(<Button label="Continuer" onPress={onPress} disabled />);
    const button = screen.getByRole("button", { name: "Continuer" });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("ChoiceCard expose l'état sélectionné aux lecteurs d'écran", async () => {
    const onPress = jest.fn();
    await wrap(<ChoiceCard title="Français" selected onPress={onPress} />);
    const card = screen.getByRole("radio", { name: "Français" });
    expect(card.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalled();
  });
});


describe("composants des ventes", () => {
  it("ChipGroup : un seul moyen de paiement sélectionné", async () => {
    const onChange = jest.fn();
    await wrap(
      <ChipGroup value="cash" onChange={onChange} options={[{ value: "cash", label: "Espèces" }, { value: "wave", label: "Wave" }]} />,
    );
    expect(screen.getByRole("radio", { name: "Espèces" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("radio", { name: "Wave" }));
    expect(onChange).toHaveBeenCalledWith("wave");
  });

  it("UndoBanner : « Annuler » puis disparition automatique", async () => {
    jest.useFakeTimers();
    const onUndo = jest.fn();
    const onHide = jest.fn();
    await wrap(<UndoBanner message="Vente enregistrée" undoLabel="Annuler" onUndo={onUndo} onHide={onHide} durationMs={5000} />);
    await fireEvent.press(screen.getByTestId("undo"));
    expect(onUndo).toHaveBeenCalled();
    jest.advanceTimersByTime(5000);
    expect(onHide).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("WeekBars : le graphique est lisible par un lecteur d'écran", async () => {
    await wrap(
      <WeekBars
        salesLabel="Ventes"
        expensesLabel="Dépenses"
        data={[{ date: "2026-11-28", initial: "S", sales: 42000, expenses: 23500 }]}
      />,
    );
    expect(screen.getByLabelText(/Ventes \/ Dépenses : S 42.000.F/)).toBeTruthy();
  });
});
