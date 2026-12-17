/** Family password rule (Elston, 14 Dec): at least 8 characters with letters, numbers and a symbol. */
export function passwordProblems(pw: string): string[] {
  const problems: string[] = []
  if (pw.length < 8) problems.push('at least 8 characters')
  if (!/[A-Za-z]/.test(pw)) problems.push('a letter')
  if (!/[0-9]/.test(pw)) problems.push('a number')
  if (!/[^A-Za-z0-9]/.test(pw)) problems.push('a symbol')
  return problems
}
