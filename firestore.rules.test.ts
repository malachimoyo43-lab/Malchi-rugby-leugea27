// Dirty Dozen Security Rules Verification Spec for Malachi Rugby
// Verifies all 12 adversarial payloads fail with PERMISSION_DENIED under firestore.rules.

export interface SecurityTestCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  uid: string;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-user PII profile read',
    path: '/userProfiles/user_victim',
    operation: 'get',
    uid: 'user_attacker',
    emailVerified: true,
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Unverified email write attempt',
    path: '/userProfiles/user_unverified',
    operation: 'create',
    uid: 'user_unverified',
    emailVerified: false,
    payload: { ownerId: 'user_unverified', displayName: 'Test', treasury: 12000 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Shadow ghost field injection (isAdmin)',
    path: '/userProfiles/user_a',
    operation: 'create',
    uid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_a', isAdmin: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'OwnerId identity spoofing',
    path: '/userProfiles/user_a',
    operation: 'create',
    uid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_victim', displayName: 'Spoof' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Client-forged createdAt timestamp',
    path: '/userProfiles/user_a',
    operation: 'create',
    uid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_a', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Negative treasury poisoning',
    path: '/userProfiles/user_a',
    operation: 'update',
    uid: 'user_a',
    emailVerified: true,
    payload: { treasury: -99999 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Invalid clubTier enum poisoning',
    path: '/userProfiles/user_a',
    operation: 'update',
    uid: 'user_a',
    emailVerified: true,
    payload: { clubTier: 'invalid_tier' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Profile list query scraping',
    path: '/userProfiles',
    operation: 'list',
    uid: 'user_a',
    emailVerified: true,
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Path ID poisoning on squad document',
    path: '/userProfiles/user_a/squads/bad$id..script',
    operation: 'create',
    uid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_a', nationId: 'bad$id' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Oversized market array exhaustion',
    path: '/userProfiles/user_a/market/pool',
    operation: 'create',
    uid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_a', players: new Array(100).fill({}) },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Mutate immutable ownerId on squad update',
    path: '/userProfiles/user_a/squads/rainbow_nation_26',
    operation: 'update',
    uid: 'user_a',
    emailVerified: true,
    payload: { ownerId: 'user_b' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Overwrite completed tournament results',
    path: '/userProfiles/user_a/tournaments/tourn_done',
    operation: 'update',
    uid: 'user_a',
    emailVerified: true,
    payload: { championId: 'rainbow_nation_26', completed: true },
    expected: 'PERMISSION_DENIED'
  }
];
