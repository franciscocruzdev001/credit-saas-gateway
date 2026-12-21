import { QueryFilter, Types } from "mongoose";
import { UserRoleEnum } from "../UserRoleEnum";
import { ICredits } from "../../schema/mongodb/models/CreditsModel";
import { get, isEmpty, isNil, isObject, isUndefined, omitBy } from "lodash";
import { FiltersItems } from "../../types/SearchCreditsByEmployeeRequest";
import { ICustomers } from "../../schema/mongodb/models/Customers.Model";
import { CreditStatusEnum } from "../CreditStatusEnum";
import { TransactionStatusEnum } from "../TransactionStatusEnum";
import { AuthorizationContext } from "../../types/AuthorizationContext";
import { chargeFrequencyEnum } from "../ChargeFrequencyEnum";
import { ChargeFrequencyDateCatalog } from "./ChargeFrequencyDateCatalog";

export const UserRoleEmployeeCatalog: Record<string, (filters: FiltersItems ,  authorizationContext: AuthorizationContext) => {
    creditsFilters: QueryFilter<ICredits>,
    customerFilters: QueryFilter<ICustomers>
}> = {
    [UserRoleEnum.MANAGER]: (filters: FiltersItems, authorizationContext: AuthorizationContext) => {
        const generalSearch: string = get(filters, "generalSearch", "");
        const userId: string = get(filters, "userId", "");
        const chargeFrequency: string[] = get(filters, "chargeFrequency", []);
        const creditId: string = get(filters, "creditId", "");
        const transactionId: string = get(filters, "transactionId", "");
        const withoutPaymentInPeriod: boolean = get(filters, "withoutPaymentInPeriod", false);
        const creditOrConditions = [
            ...(!isEmpty(creditId) ? [{ _id: new Types.ObjectId(creditId) }] : []),
            ...(!isEmpty(transactionId) ? [{ transactionId: new Types.ObjectId(transactionId) }] : [])
        ];
        // Inicio del periodo de cobro vigente: hoy (daily) y último lunes (weekly)
        const dailyPeriodStart: Date = ChargeFrequencyDateCatalog[chargeFrequencyEnum.DAILY]!({}).startDateChargeConfig;
        const weeklyPeriodStart: Date = ChargeFrequencyDateCatalog[chargeFrequencyEnum.WEEKLY]!({}).startDateChargeConfig;
        // Sin pago aprobado en el periodo; null también cubre a los que no tienen el campo
        const withoutPaymentCondition = {
            $or: [
                { lastPaymentDateApproved: null },
                { "chargeRules.chargeFrequency": chargeFrequencyEnum.DAILY, lastPaymentDateApproved: { $lt: dailyPeriodStart } },
                { "chargeRules.chargeFrequency": chargeFrequencyEnum.WEEKLY, lastPaymentDateApproved: { $lt: weeklyPeriodStart } }
            ]
        };
        return {
            creditsFilters: {
                creditorCompanyId: new Types.ObjectId(get(authorizationContext, "creditorCompanyId", "000000000000000000000000")),
                status: CreditStatusEnum.CHARGE_PROCESS,
                transactionStatus: TransactionStatusEnum.APPROVED,
                ...omitBy({
                    //status: get(searchCreditsData, "status", undefined),
                    userId: !isEmpty(userId) ? new Types.ObjectId(userId) : undefined,
                    // Se normaliza a minúsculas porque chargeRules.chargeFrequency se
                    // guarda en minúsculas (ej. "weekly", "daily") en la base de datos
                    "chargeRules.chargeFrequency": !isEmpty(chargeFrequency) ? { $in: chargeFrequency.map((f) => f.toLowerCase()) } : undefined,
                    // Navegación desde Transacciones
                    $or: creditOrConditions.length > 0 ? creditOrConditions : undefined,
                    // Va en $and para no sobrescribir el $or de arriba
                    $and: withoutPaymentInPeriod ? [withoutPaymentCondition] : undefined
                }, (value) => {
                    return isNil(value) || isUndefined(value) || (isObject(value) && isEmpty(value));
                }) as QueryFilter<ICredits>
            },
            customerFilters: {
                ...omitBy({
                    //userId: new Types.ObjectId(get(filters, "userId", ""))
                    $or: !isEmpty(generalSearch) ? [
                        { "contact.name": { $regex: new RegExp(generalSearch, 'i') } },
                        { "contact.lastName": { $regex: new RegExp(generalSearch, 'i') } },
                        { "contact.address": { $regex: new RegExp(generalSearch, 'i') } },
                        { "contact.phoneNumber": { $regex: new RegExp(generalSearch, 'i') } },
                    ] : undefined
                }, (value) => {
                    return isNil(value) || isUndefined(value) || (isObject(value) && isEmpty(value));
                }) as QueryFilter<ICustomers>
            }
        }
    },
    [UserRoleEnum.CREDIT_COLLECTOR]: (filters: FiltersItems, authorizationContext: AuthorizationContext) => {
        const generalSearch: string = get(filters, "generalSearch", "");
        const chargeFrequency: string[] = get(filters, "chargeFrequency", []);
        const creditId: string = get(filters, "creditId", "");
        const transactionId: string = get(filters, "transactionId", "");
        const withoutPaymentInPeriod: boolean = get(filters, "withoutPaymentInPeriod", false);
        const creditOrConditions = [
            ...(!isEmpty(creditId) ? [{ _id: new Types.ObjectId(creditId) }] : []),
            ...(!isEmpty(transactionId) ? [{ transactionId: new Types.ObjectId(transactionId) }] : [])
        ];
        // Inicio del periodo de cobro vigente: hoy (daily) y último lunes (weekly)
        const dailyPeriodStart: Date = ChargeFrequencyDateCatalog[chargeFrequencyEnum.DAILY]!({}).startDateChargeConfig;
        const weeklyPeriodStart: Date = ChargeFrequencyDateCatalog[chargeFrequencyEnum.WEEKLY]!({}).startDateChargeConfig;
        // Sin pago aprobado en el periodo; null también cubre a los que no tienen el campo
        const withoutPaymentCondition = {
            $or: [
                { lastPaymentDateApproved: null },
                { "chargeRules.chargeFrequency": chargeFrequencyEnum.DAILY, lastPaymentDateApproved: { $lt: dailyPeriodStart } },
                { "chargeRules.chargeFrequency": chargeFrequencyEnum.WEEKLY, lastPaymentDateApproved: { $lt: weeklyPeriodStart } }
            ]
        };
        return {
            creditsFilters: {
                // CREDIT_COLLECTOR: creditorCompanyId y userId salen exclusivamente del
                // JWT — nunca del request, sin importar lo que venga en filters.
                creditorCompanyId: new Types.ObjectId(get(authorizationContext, "creditorCompanyId", "000000000000000000000000")),
                userId: new Types.ObjectId(get(authorizationContext, "userId", "000000000000000000000000")),
                status: CreditStatusEnum.CHARGE_PROCESS,
                transactionStatus: TransactionStatusEnum.APPROVED,
                ...omitBy({
                    // Se normaliza a minúsculas por la misma razón que en MANAGER
                    "chargeRules.chargeFrequency": !isEmpty(chargeFrequency) ? { $in: chargeFrequency.map((f) => f.toLowerCase()) } : undefined,
                    // Navegación desde Transacciones
                    $or: creditOrConditions.length > 0 ? creditOrConditions : undefined,
                    // Va en $and para no sobrescribir el $or de arriba
                    $and: withoutPaymentInPeriod ? [withoutPaymentCondition] : undefined
                }, (value) => {
                    return isNil(value) || isUndefined(value) || (isObject(value) && isEmpty(value));
                }) as QueryFilter<ICredits>
            },
            customerFilters: {
                ...omitBy({
                    //userId: new Types.ObjectId(get(filters, "userId", ""))
                    $or: !isEmpty(generalSearch) ? [
                        { "contact.name": { $regex: new RegExp(generalSearch, 'i') } },
                        { "contact.lastName": { $regex: new RegExp(generalSearch, 'i') } },
                        { "contact.address": { $regex: new RegExp(generalSearch, 'i') } },
                        { "contact.phoneNumber": { $regex: new RegExp(generalSearch, 'i') } },
                    ] : undefined
                }, (value) => {
                    return isNil(value) || isUndefined(value) || (isObject(value) && isEmpty(value));
                }) as QueryFilter<ICustomers>
            }
        }
    }
}

// ADMIN reutiliza el mismo filtro que MANAGER (visibilidad total de la empresa)
UserRoleEmployeeCatalog[UserRoleEnum.ADMIN] = UserRoleEmployeeCatalog[UserRoleEnum.MANAGER]!;
