type Entered = { names: string };

// A couple's names are joined with " & "; a soloist has just one.
export function isSolo({ names }: Entered) {
  return names !== "" && !names.includes(" & ");
}

// "2 páry · 3 sóla"; only what is there.
export function enteredText(entered: Entered[]) {
  const solos = entered.filter(isSolo).length;
  const couples = entered.length - solos;

  return [
    couples > 0 && (couples === 1 ? "1 pár" : couples < 5 ? `${couples} páry` : `${couples} párů`),
    solos > 0 && (solos === 1 ? "1 sólo" : solos < 5 ? `${solos} sóla` : `${solos} sól`),
  ]
    .filter(Boolean)
    .join(" · ");
}
