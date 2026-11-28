import { appendDigits, formatAmount, formatDay, formatLocalPhone, formatPhone, isValidSenegalMobile } from "@/lib/format";

const NBSP = " ";

describe("formatAmount", () => {
  it.each([
    [0, `0${NBSP}F`],
    [500, `500${NBSP}F`],
    [18500, `18${NBSP}500${NBSP}F`],
    [1250000, `1${NBSP}250${NBSP}000${NBSP}F`],
    [-3500, `-3${NBSP}500${NBSP}F`],
  ])("%d → %s", (amount, expected) => {
    expect(formatAmount(amount)).toBe(expected);
  });

  it("peut omettre la devise", () => {
    expect(formatAmount(2500, false)).toBe(`2${NBSP}500`);
  });
});

describe("appendDigits (pavé numérique)", () => {
  it("ajoute, efface et ignore les zéros de tête", () => {
    expect(appendDigits("", "0")).toBe("0");
    expect(appendDigits("0", "5")).toBe("5");
    expect(appendDigits("25", "000")).toBe("25000");
    expect(appendDigits("25000", "back")).toBe("2500");
  });
  it("plafonne à 9 chiffres", () => {
    expect(appendDigits("123456789", "1")).toBe("123456789");
  });
});

describe("numéros sénégalais", () => {
  it("formate 77 123 45 67", () => {
    expect(formatLocalPhone("771234567")).toBe("77 123 45 67");
  });
  it.each(["771234567", "781234567", "701234567", "761234567", "751234567"])("%s est valide", (n) => {
    expect(isValidSenegalMobile(n)).toBe(true);
  });
  it.each(["331234567", "77123456", "7712345678", ""])("%s est refusé", (n) => {
    expect(isValidSenegalMobile(n)).toBe(false);
  });
});

describe("dates et téléphones affichés", () => {
  it("formatDay", () => {
    const now = new Date("2026-11-28T10:00:00Z");
    expect(formatDay("2026-06-10", now)).toBe("10 juin");
    expect(formatDay("2027-01-03", now)).toBe("3 janv. 2027");
  });
  it("formatPhone", () => {
    expect(formatPhone("+221771234567")).toBe("+221 77 123 45 67");
    expect(formatPhone("+33612345678")).toBe("+33612345678");
  });
});
