export interface CreditorCompanies {
    chargeRules?:  ChargeRules[];
    companyName?:  string;
    created?:      number;
    email?:        string;
    paymentRules?: PaymentRules;
    phoneNumber?:  string;
    socialReason?: string;
}

export interface ChargeRules {
    chargeDay?:         string;
    chargeFrequency?:   string;
    chargePeriods?:     string;
    comissionRate?:     number;
    firstCharge?:       boolean;
    latePaymentCharge?: number;
    renovationPeriod?:  number;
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
