import type { LicenseType } from '../types';

export const LICENSE_LABELS: Record<LicenseType, string> = {
  none: 'Inget körkort / förarbevis',
  a_traktor: 'A-traktor (AM-traktor)',
  moped_klass_2: 'Moped klass 2 (Förarbevis)',
  am: 'AM-körkort (Moped klass 1)',
  b_kort: 'B-körkort (Personbil)',
};

export const LICENSE_SHORT: Record<LicenseType, string> = {
  none: '',
  a_traktor: 'A-traktor',
  moped_klass_2: 'Moped klass 2',
  am: 'AM',
  b_kort: 'B-körkort',
};
