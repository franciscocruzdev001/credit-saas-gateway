export interface CompanyExpenses {
    creditorCompanyId:  string;
    currency?:          string;
    expenseCategory?:   string;
    total:              number;
    transactionId?:     string;
    transactionStatus?: string;
    userId:             string;
}
