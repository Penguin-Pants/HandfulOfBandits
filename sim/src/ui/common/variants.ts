// Names of the saved test setups. The file name is the ID; a player sees what the setup changes.
const NAMES: Readonly<Record<string, string>> = {
  "dd25-setup-police": "Extra Police in Siirt and Bitlis",
  "dd25-variant-a": "State needs 43, PKK needs 38, with extra Police",
  "dd25-variant-b": "State needs 46, PKK needs 35, with extra Police",
  "dd25-thresholds-43-38": "State needs 43, PKK needs 38",
  "dd25-thresholds-46-35": "State needs 46, PKK needs 35",
};

export function variantName(id: string): string {
  const name = NAMES[id] ?? id.replaceAll("-", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
}
