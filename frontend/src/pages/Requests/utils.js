export const formatBudgetRange = (minBudget, maxBudget) => {
  const hasMin = minBudget !== null && minBudget !== undefined && minBudget !== '';
  const hasMax = maxBudget !== null && maxBudget !== undefined && maxBudget !== '';
  const fmt = (val) => `₹${Number(val).toLocaleString('en-IN')}`;

  if (hasMin && hasMax) return `${fmt(minBudget)} – ${fmt(maxBudget)}`;
  if (hasMin) return `From ${fmt(minBudget)}`;
  if (hasMax) return `Up to ${fmt(maxBudget)}`;
  return 'Flexible Budget';
};

export const formatRequestDate = (isoString) => {
  if (!isoString) return 'Recently';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};
