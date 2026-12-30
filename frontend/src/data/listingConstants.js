export const LISTING_CONDITIONS = [
  { value: 'NEW', label: 'New' },
  { value: 'LIKE_NEW', label: 'Like new' },
  { value: 'GOOD', label: 'Good' },
  { value: 'FAIR', label: 'Fair' },
];

export const CONDITION_LABELS = Object.fromEntries(
  LISTING_CONDITIONS.map((item) => [item.value, item.label])
);

export const CAMPUS_PICKUP_SUGGESTIONS = [
  'Main Gate',
  'Central Library',
  'Zakir Hostel',
  'Nek Chand Tower',
  'Govind Hostel',
  'Academic Block B1',
  'Academic Block C1',
  'D-Block',
  'Food Court',
  'Sports Complex',
];
