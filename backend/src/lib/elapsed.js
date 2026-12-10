const parts = (isoDate) => isoDate.split('-').map(Number);

const elapsed = (from, to) => {
  const [fromYear, fromMonth, fromDay] = parts(from);
  const [toYear, toMonth, toDay] = parts(to);
  const months = Math.max(0, (toYear - fromYear) * 12 + (toMonth - fromMonth) - (toDay < fromDay ? 1 : 0));
  return { years: Math.floor(months / 12), months: months % 12 };
};

const tenure = (from, to) => {
  const { years, months } = elapsed(from, to);
  const shown = [];
  if (years) shown.push(`${years} ${years === 1 ? 'año' : 'años'}`);
  if (months || !years) shown.push(`${months} ${months === 1 ? 'mes' : 'meses'}`);
  return shown.join(' ');
};

module.exports = { elapsed, tenure };
