import type { Department } from '@vacations/sdk';
import { formatCode } from '../../utils/format';

export interface Option {
  value: string;
  label: string;
}

const unique = (options: Option[]): Option[] => [...new Map(options.map((option) => [option.value, option])).values()];

export const orgOptions = (departments: Department[], companyId: string, branchId: string, currentId: string) => {
  const inCompany = departments.filter((department) => !companyId || String(department.company_id) === companyId);
  const inBranch = inCompany.filter((department) => !branchId || String(department.branch_id) === branchId);

  return {
    companies: unique(
      departments
        .filter((department) => department.company_id !== null)
        .map((department) => ({ value: String(department.company_id), label: department.company_folio ?? '' })),
    ),
    branches: unique(
      inCompany.map((department) => ({
        value: String(department.branch_id),
        label: `${department.branch_name ?? ''} (${formatCode(department.branch_code ?? '')})`,
      })),
    ),
    departments: inBranch
      .filter((department) => department.status === 'active' || String(department.department_id) === currentId)
      .map((department) => ({ value: String(department.department_id), label: department.department_name })),
  };
};
