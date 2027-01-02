export type ToolkitTeamSize = 2 | 3 | 4;

/**
 * Reparte elementos presentes en equipos aleatorios equilibrados evitando
 * equipos de 1 persona cuando hay >= 3 participantes (SPEC-21 §4.4).
 */
export function buildBalancedTeams<T>(
  members: readonly T[],
  teamSize: ToolkitTeamSize,
  rng: () => number = Math.random,
): T[][] {
  const count = members.length;
  if (count < 2) return [];

  const shuffled = [...members];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const current = shuffled[i];
    const swap = shuffled[j];
    if (current !== undefined && swap !== undefined) {
      shuffled[i] = swap;
      shuffled[j] = current;
    }
  }

  if (count <= teamSize) {
    return [shuffled];
  }

  const teams: T[][] = [];
  for (let i = 0; i < shuffled.length; i += teamSize) {
    teams.push(shuffled.slice(i, i + teamSize));
  }

  const lastTeam = teams[teams.length - 1];
  const firstTeam = teams[0];
  if (lastTeam && firstTeam && lastTeam.length === 1 && teams.length >= 2) {
    const orphan = lastTeam.pop();
    if (orphan !== undefined) {
      firstTeam.push(orphan);
    }
    teams.pop();
  }

  return teams;
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function containsHtmlTags(text: string): boolean {
  return /<[^>]*>/.test(text);
}
