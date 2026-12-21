export interface AuthorizationContext {
    accountNumber?:    string;
    creditorCompanyId: string;
    paymentRules?:     PaymentRules;
    roles?:            string[];
    userId:            string;
    walletId?:         string;
}

export interface PaymentRules {
    commissions?: Commissions[];
}

export interface Commissions {
    activity:         string;
    amount:           number;
    chargeFrequency?: string;
    minPayments?:     number;
}
