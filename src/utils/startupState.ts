export type StartupProfile = 'standard' | 'lite';

export type BuildMilestoneId = 'engine' | 'world' | 'rides' | 'launch';

export interface BuildStageProgress {
  step: number;
  total: number;
  percent: number;
  milestone: BuildMilestoneId;
  label: string;
  detail: string;
  profile: StartupProfile;
}

export const BUILD_MILESTONES: { id: BuildMilestoneId; label: string }[] = [
  { id: 'engine', label: 'Engine' },
  { id: 'world', label: 'Park Grounds' },
  { id: 'rides', label: 'Mythic Rides' },
  { id: 'launch', label: 'First Frame' },
];

export function getInitialStartupProfile(): StartupProfile {
  try {
    if (typeof window === 'undefined') return 'standard';
    const params = new URLSearchParams(window.location.search);
    return params.get('startup') === 'lite' ? 'lite' : 'standard';
  } catch {
    return 'standard';
  }
}
