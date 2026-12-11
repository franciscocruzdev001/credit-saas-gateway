import { Observable } from 'rxjs';
import { CompanyExpenses } from '../types/CompanyExpenses';
import { AuthorizationContext } from '../types/AuthorizationContext';

export interface IExpenseService {
  /**
    * Create a company expense registered by an employee — nace en PENDING,
    * queda a la espera de aprobación por un admin
    */
  createCompanyExpense(
    expenseData: CompanyExpenses,
    authorizationContext: AuthorizationContext
  ): Observable<boolean>
}
