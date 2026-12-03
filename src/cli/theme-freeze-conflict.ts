/** A deck changed while its theme was being pinned (CLI-013); the caller is told its version. */
export class ThemeFreezeConflict extends Error {
  constructor(
    message: string,
    readonly version: string,
  ) {
    super(message)
  }
}
