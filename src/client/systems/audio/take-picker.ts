/** Chooses which recorded take of a cue to play, never the same one twice. */
export class TakePicker {
  private readonly last = new Map<string, string>();

  constructor(private readonly random: () => number = Math.random) {}

  public pick(id: string, takes: readonly string[]): string {
    const previous = this.last.get(id);
    const fresh =
      takes.length > 1 ? takes.filter((take) => take !== previous) : takes;
    const take = fresh[Math.floor(this.random() * fresh.length)];
    this.last.set(id, take);
    return take;
  }
}
