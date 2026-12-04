import type { PackageInterest } from '../../analytics/metrics';
import type { HeroFxChoice } from '../../projects/projectBriefing';

export type BriefingStepNumber = 1 | 2 | 3 | 4 | 5 | 6;

export interface BriefingStepDef {
  id: BriefingStepNumber;
  label: string;
  numberedLabel: string;
}

export const BRIEFING_STEPS: readonly BriefingStepDef[] = [
  { id: 1, label: 'Área', numberedLabel: '1. Área' },
  { id: 2, label: 'Identidade', numberedLabel: '2. Identidade' },
  { id: 3, label: 'Contato', numberedLabel: '3. Contato' },
  { id: 4, label: 'Conteúdo', numberedLabel: '4. Conteúdo' },
  { id: 5, label: 'Visual', numberedLabel: '5. Visual' },
  { id: 6, label: 'Escopo', numberedLabel: '6. Escopo' },
] as const;

export const FX_LABELS: Record<HeroFxChoice, string> = {
  hibrido: 'Híbrido',
  constelacao: 'Constelação',
  grade3d: 'Grade 3D',
  aurora: 'Aurora',
  estatico: 'Fundo estático',
};

export const PACKAGE_INTEREST_CHOICES: readonly PackageInterest[] = [
  'essencial',
  'profissional',
  'completo',
  'nao_definido',
] as const;
