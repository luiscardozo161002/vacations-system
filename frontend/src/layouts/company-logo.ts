import type { CurrentUser } from '@vacations/sdk';

export const companyLogoOf = (user: CurrentUser | null | undefined): string | null => {
  if (!user || user.role.role_code === 'SUPERUSER') return null;
  const logos = new Set(user.branches.map((branch) => branch.company_logo));
  return logos.size === 1 ? [...logos][0] : null;
};