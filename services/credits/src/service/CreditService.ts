import { defer, forkJoin, iif, map, mergeMap, Observable, of, throwError } from "rxjs";
import { inject, injectable } from "inversify";
import { IMongoGateway } from "../repository/IMongoGateway";
import { TYPES } from "../constant/types";
import { Document, Filter } from 'mongodb';
import { ICreditService } from "../repository/ICreditService";
import { CollectionNameEnum } from "../infrastructure/CollectionNameEnum";
import { FiltersItems as FilterItemsCustomers, SearchCustomersRequest } from "../types/SearchCustomersRequest";
import { SearchCustomersByEmployeeRequest } from "../types/SearchCustomersByEmployeeRequest";
import { defaultTo, filter, get, isEmpty, isEqual, isNil, isObject, isUndefined, omitBy } from "lodash"
import { FiltersItems as FilterItemsCredits, SearchCreditsRequest } from "../types/SearchCreditsRequest"
import { CreditMongoModel } from "../gateway/CreditMongoModel";
import { QueryOptions, Types } from "mongoose";
import { ICredits, ICreditsWithCustomerBasicInformation } from "../schema/mongodb/models/CreditsModel";
import { CustomersMongoModel } from "../gateway/CutomersMongoModel";
import { QueryFilter } from "mongoose";
import { UserRoleEnum } from "../infrastructure/UserRoleEnum";
import { UserRoleEmployeeCatalog } from "../infrastructure/catalogs/UserRoleCatalogs";
import { UserRoleEmployeeTotalsCatalog } from "../infrastructure/catalogs/UserRoleEmployeeTotalsCatalog";
import { UserRoleCustomerSearchCatalog } from "../infrastructure/catalogs/UserRoleCustomerSearchCatalog";
import { SearchCreditsByEmployeeRequest } from "../types/SearchCreditsByEmployeeRequest";
import { ICustomers } from "../schema/mongodb/models/Customers.Model";
import { PaymentsMongoModel } from "../gateway/PaymentsMongoModel";
import { IPayments } from "../schema/mongodb/models/Payments.Model";
import { GetPaymentRequest } from "../types/GetPaymentRequest";
import { WalletsMongoModel } from "../gateway/WalletsMongoModel";
import { IWallets } from "../schema/mongodb/models/Wallets.Model";
import { GetWalletRequest } from "../types/GetWalletRequest";
import { TransactionStatusEnum } from "../infrastructure/TransactionStatusEnum";
import { Customers } from "../types/Customers";
import { ChargeRules, Credits } from "../types/Credits";
import { TransactionTypeEnum } from "../infrastructure/TransactionTypeEnum";
import { WalletBasicInformation } from "../types/WalletBasicInformation";
import { CurrencyEnum } from "../infrastructure/CurrencyEnum";
import { CustomerStatusEnum } from "../infrastructure/CustomerStatusEnum";
import { TransactionMongoModel } from "../gateway/TransactionMongoModel";
import { TRANSACTION_EFFECTS, TRANSACTION_PENDING_OPERATION_WALLET_BUILD, UpdateOperation } from "../infrastructure/catalogs/TrasactionEffectsCatalog";
import { UpdateQuery } from "mongoose";
import { generateAcccountNumberWallet } from "../infrastructure/utils/ProcessDataCreditsUtils";
import { WalletStatusEnum } from "../infrastructure/WalletStatusEnum";
import { CreditStatusEnum } from "../infrastructure/CreditStatusEnum";
import { chargeFrequencyEnum } from "../infrastructure/ChargeFrequencyEnum";
import { OldDayEnum } from "../infrastructure/OldDayEnum";
import { ChargeFrequencyDateCatalog } from "../infrastructure/catalogs/ChargeFrequencyDateCatalog";
import { Payments } from "../types/Payments";
import { AuthorizationContext, Commissions } from "../types/AuthorizationContext";
import { CreditSummaryRow } from "../types/CreditSummaryRow";
import { CommissionActivityEnum } from "../infrastructure/CommissionActivityEnum";
import { GetCreditTotalsRequest } from "../types/GetCreditTotalsRequest";
import { ILoggerGateway } from "../repository/ILoggerGateway";
import { PaymentCategoryEnum } from "../infrastructure/PaymentCategoryEnum";
import { CreationStatusEnum } from "../infrastructure/CreationStatusEnum";
import { GetCreditSummaryRequest } from "../types/GetCreditSummaryRequest";
import { UserRoleEmployeeSummaryCatalog } from "../infrastructure/catalogs/UserRoleEmployeeSummaryCatalog";
import { GetCreditPaymentsAndIncidentsRequest } from "../types/GetCreditPaymentsAndIncidentsRequest";
import { UserRoleCreditPaymentsAndIncidentsCatalog } from "../infrastructure/catalogs/UserRoleCreditPaymentsAndIncidentsCatalog";
import { Contact } from "../types/Customers";
import { ParsedCustomer } from "../types/ParsedCustomer";
import { CustomerDuplicateMatch } from "../types/CustomerDuplicateMatch";
import { CustomerIssueSeverityEnum } from "../infrastructure/CustomerIssueSeverityEnum";
import { tokenizeCustomer } from "../infrastructure/customerAnalyzer/CustomerLexer";
import { parseCustomer } from "../infrastructure/customerAnalyzer/CustomerParser";
import { findDuplicateCustomers } from "../infrastructure/customerAnalyzer/CustomerSemantic";

@injectable()
export class CreditService implements ICreditService {
    private readonly _mongodb: IMongoGateway;
    private readonly _logger: ILoggerGateway;
    private readonly _creditMongoModel: CreditMongoModel;
    private readonly _customerMongoModel: CustomersMongoModel;
    private readonly _paymentsMongoModel: PaymentsMongoModel;
    private readonly _walletsMongoModel: WalletsMongoModel;
    private readonly _transactionsMongoModel: TransactionMongoModel;

    constructor(
        @inject(TYPES.MongoGateway) mongodb: IMongoGateway,
        @inject(TYPES.LoggerGateway) logger: ILoggerGateway,
        @inject(TYPES.CreditMongoModel) creditMongoModel: CreditMongoModel,
        @inject(TYPES.CustomersMongoModel) customersMongoModel: CustomersMongoModel,
        @inject(TYPES.PaymentsMongoModel) paymentsMongoModel: PaymentsMongoModel,
        @inject(TYPES.WalletsMongoModel) walletsMongoModel: WalletsMongoModel,
        @inject(TYPES.TransactionMongoModel) transactionsMongoModel: TransactionMongoModel,
    ) {
        this._mongodb = mongodb;
        this._logger = logger;
        this._creditMongoModel = creditMongoModel;
        this._customerMongoModel = customersMongoModel;
        this._paymentsMongoModel = paymentsMongoModel;
        this._walletsMongoModel = walletsMongoModel;
        this._transactionsMongoModel = transactionsMongoModel;
    }

    // Regresa los ids del crédito y del cliente (en vez de solo un boolean) para
    // que el front pueda registrar el primer cobro (firstCharge) con
    // createPaymentsByEmployee. Si no se pudo crear, ambos vienen vacíos ("").
    public createCreditsByEmployee(
        creditCustomer: {
            customer?: Customers,
            credit: Credits
        },
        authorizationContext: AuthorizationContext
    ): Observable<{ creditId: string, customerId: string }> {
        const customer: Customers | undefined = get(creditCustomer, "customer", undefined);
        const creditorCompanyId: string = get(authorizationContext, "creditorCompanyId", "");
        const userId: string = get(authorizationContext, "userId", "");
        const userWalletId: string = get(authorizationContext, "walletId", "");
        const userAccountNumber: string = get(authorizationContext, "accountNumber", "");
        // Nombre del cliente para la descripción de la transacción —  si no viene, la descripción queda sin nombre.
        const customerName: string = get(creditCustomer.credit, "customerName", "").trim();

        return of(true).pipe(
            // Paso nuevo: si el formulario trae cliente, verificar si ya existe;
            // si no trae, se usa el customerId que eligió la app
            mergeMap(() => {
                if (!isUndefined(customer)) {
                    return this._findExistingCustomer(customer, creditorCompanyId, userId);
                }

                return of(get(creditCustomer.credit, "customerId", ""));
            }),
            mergeMap((customerId: string) =>
                //Validate if customer form contain info
                iif(() => !isUndefined(customer) && isEmpty(customerId),
                    //if customer form contain info, create customer withou wallet
                    this._processCustomer(customer as Customers),
                    //else customer form empty, get wallet info from customerId on credits form
                    this._loadWalletInfo(CollectionNameEnum.CUSTOMERS, { customerId })
                )
            ),
            mergeMap((customerTransactionalInfo: WalletBasicInformation) =>
                //Process transaccion - validate if it can create movement
                forkJoin([
                    of(customerTransactionalInfo),
                    this._processNewTrasaction(
                        // TransactionType - movements
                        TransactionTypeEnum.CREDIT,
                        // source account
                        {
                            userId: userId,
                            walletId: userWalletId,
                            accountNumber: userAccountNumber
                        },
                        //Destination account
                        customerTransactionalInfo,
                        //Transaction information
                        {
                            amountTransaction: get(creditCustomer.credit, "creditAmount", 0),
                            currency: CurrencyEnum.MXN,
                            descripcion: `CREDIT - ${customerName}`.trim(),
                            creditorCompanyId: creditorCompanyId,
                            optional: {
                                transactionSubType: get(creditCustomer.credit, "creationStatus", CreationStatusEnum.NEW) as CreationStatusEnum
                            }
                        }
                    )
                ])
            ),
            mergeMap((transactionResult: [WalletBasicInformation, { approveOperation: boolean, transactionId: string }]) => {
                //If transaction operation create, create credit
                console.log("Transaction result", transactionResult);

                const creditAmount: number = get(creditCustomer.credit, "creditAmount", 0);
                const chargeDay = get(creditCustomer.credit, "chargeRules.chargeDay", OldDayEnum.MONDAY) as OldDayEnum;
                const latePaymentCharge: number | undefined = get(creditCustomer.credit, "chargeRules.latePaymentCharge");
                const chargeRules = {
                    chargeFrequency: get(creditCustomer.credit, "chargeRules.chargeFrequency", chargeFrequencyEnum.WEEKLY) as chargeFrequencyEnum,
                    chargePeriods: get(creditCustomer.credit, "chargeRules.chargePeriods", 1),
                    ...(chargeDay ? { chargeDay } : {}),
                    renovationPeriod: get(creditCustomer.credit, "chargeRules.renovationPeriod", 1),
                    comissionRate: get(creditCustomer.credit, "chargeRules.comissionRate", 1),
                    firstCharge: get(creditCustomer.credit, "chargeRules.firstCharge", false),
                    // Opcional: se copia de la regla elegida solo si la trae (mismo criterio que chargeDay)
                    ...(latePaymentCharge !== undefined && latePaymentCharge !== null ? { latePaymentCharge } : {})
                };
                const creationStatus: CreationStatusEnum = get(creditCustomer.credit, "creationStatus", CreationStatusEnum.NEW) as CreationStatusEnum;


                const computedCreditData = this._fillCreditsDataFromChargeRules(creditAmount, chargeRules);

                return iif(() => transactionResult[1].approveOperation && !isEmpty(transactionResult[1].transactionId),
                    //if transaction approve operation is true, create credit
                    defer(() => this._creditMongoModel.create({
                        createdAt: new Date(),
                        updatedAt: new Date(),
                        creditorCompanyId: new Types.ObjectId(creditorCompanyId),
                        userId: new Types.ObjectId(userId),
                        customerId: new Types.ObjectId(transactionResult[0].customerId),
                        transactionId: new Types.ObjectId(transactionResult[1].transactionId),
                        // El "!" es porque _fillCreditsDataFromChargeRules regresa
                        // Partial<ICredits> (tipo amplio), pero en la práctica estos
                        // 4 campos siempre vienen — la función nunca los omite.
                        startDateChargeConfig: computedCreditData.startDateChargeConfig!,
                        admissionDate: new Date(),
                        expirationDate: computedCreditData.expirationDate!,
                        creditAmount: creditAmount,
                        amountDue: computedCreditData.amountDue!,
                        amountPaid: 0,
                        fixedCharge: computedCreditData.fixedCharge!,
                        creditAmountWithMoratory: creditAmount, //Actualizar en base a las faltas
                        // Monto acumulado de moratorios (opcional); arranca en 0
                        amountMoratory: 0,
                        // Lo abonado al cargo por faltas; arranca en 0
                        amountPaidMoratory: 0,
                        status: CreditStatusEnum.CHARGE_PROCESS,
                        creationStatus: creationStatus,
                        transactionStatus: TransactionStatusEnum.PENDING,
                        chargeRules: chargeRules,

                    })).pipe(
                        // create() regresa el creditId ("" si falló). Se arma la
                        // respuesta aquí y no al final de la cadena porque
                        // transactionResult (donde está el customerId, sea cliente
                        // nuevo o existente) solo existe dentro de este mergeMap.
                        map((creditId: string) => ({
                            creditId: creditId,
                            customerId: !isEmpty(creditId) ? transactionResult[0].customerId ?? "" : ""
                        }))
                    ),
                    //else transaction not approved (ej. saldo insuficiente): no se crea
                    //el crédito y se regresan los ids vacíos
                    of({ creditId: "", customerId: "" })
                )
            })
        );
    }

    public createPaymentsByEmployee(paymentRequest: Payments, authorizationContext: AuthorizationContext): Observable<boolean> {
        const amountTransaction: number = get(paymentRequest, "total", 0);
        const creditorCompanyId: string = get(authorizationContext, "creditorCompanyId", "");
        const userId: string = get(authorizationContext, "userId", "");
        const userWalletId: string = get(authorizationContext, "walletId", "");
        const userAccountNumber: string = get(authorizationContext, "accountNumber", "");
        // Nombre del cliente para la descripción de la transacción — si no viene, la descripción queda sin nombre.
        const customerName: string = get(paymentRequest, "customerName", "").trim();

        return of(true).pipe(
            mergeMap(() =>
                this._loadWalletInfo(CollectionNameEnum.CUSTOMERS, { customerId: paymentRequest.customerId })
            ),
            mergeMap((customerTransactionalInfo: WalletBasicInformation) =>
                this._processNewTrasaction(
                    // TransactionType - movements
                    TransactionTypeEnum.PAYMENT,
                    // source account
                    customerTransactionalInfo,
                    //Destination account
                    {
                        userId: userId,
                        walletId: userWalletId,
                        accountNumber: userAccountNumber
                    },
                    //Transaction information
                    {
                        amountTransaction: amountTransaction,
                        currency: CurrencyEnum.MXN,
                        descripcion: `PAGO - ${customerName}`.trim(),
                        creditorCompanyId: creditorCompanyId,
                        optional: {
                            creditIdSource: paymentRequest.creditId,
                            transactionSubType: get(paymentRequest, "paymentCategory", PaymentCategoryEnum.CHARGE_PERIOD) as PaymentCategoryEnum
                        }
                    }
                )
            ),
            mergeMap((transactionResult: { approveOperation: boolean, transactionId: string }) =>
                //If transaction operation create, create credit
                iif(() => transactionResult.approveOperation && !isEmpty(transactionResult.transactionId),
                    //if transaction approve operation is true, create credit
                    defer(() =>
                        this._paymentsMongoModel.create({
                            createdAt: new Date(),
                            updatedAt: new Date(),
                            creditId: new Types.ObjectId(paymentRequest.creditId),
                            customerId: new Types.ObjectId(paymentRequest.customerId),
                            transactionId: new Types.ObjectId(transactionResult.transactionId),
                            total: amountTransaction,
                            paymentMethod: "cash",
                            transactionStatus: TransactionStatusEnum.PENDING,
                            paymentCategory: get(paymentRequest, "paymentCategory", PaymentCategoryEnum.CHARGE_PERIOD) as PaymentCategoryEnum
                        })
                    ),
                    //else transaction approve operation is true, create credit
                    of("")
                )
            ),
            map((paymentId: string) =>
                !isEmpty(paymentId) ? true : false
            )
        );
    }
    public searchCredits(
        searchCreditsData: SearchCreditsRequest
    ): Observable<Object> {
        const salto = (get(searchCreditsData, "pagination.pageNumber", 1)) * get(searchCreditsData, "pagination.limit", 0)
        

        console.log("searchCredits-searchCreditsData: ", searchCreditsData);
        console.log("searchCredits-salto: ", salto);
        return of(1).pipe(
            mergeMap(() =>
                this._searchCredits(
                    this._buildSearchFiltersByCredits(searchCreditsData.filtersItems,),
                    {
                        skip: salto,
                        limit: get(searchCreditsData, "pagination.limit", 0)
                    }
                )
            ),
        );
    }

    public searchCreditsByEmployee(
        searchCreditsData: SearchCreditsByEmployeeRequest,
        authorizationContext: AuthorizationContext
    ): Observable<Object> {
        const userRole = get(authorizationContext, "roles.0") as UserRoleEnum;
        const salto = (get(searchCreditsData, "pagination.pageNumber", 1)) * get(searchCreditsData, "pagination.limit", 0);
        const filtersByRole: {
            creditsFilters: QueryFilter<ICredits>,
            customerFilters: QueryFilter<ICustomers>
        } = UserRoleEmployeeCatalog[userRole]!(searchCreditsData.filtersItems, authorizationContext);
        console.log("searchCreditsByEmployee-searchCreditsData: ", searchCreditsData);
        console.log("searchCreditsByEmployee-salto: ", salto);
        console.log("searchCreditsByEmployee-filtersByRole: ", filtersByRole);
        return of(1).pipe(
            mergeMap(() =>
                this._creditMongoModel.findCreditsJoinCustomer(
                    filtersByRole.creditsFilters,
                    filtersByRole.customerFilters,
                    {
                        skip: salto,
                        limit: get(searchCreditsData, "pagination.limit", 0)
                    }
                )
            ),
        );
    }

    public getCreditTotals(
        request: GetCreditTotalsRequest,
        authorizationContext: AuthorizationContext
    ): Observable<Object> {
        const userRole = get(authorizationContext, "roles.0") as UserRoleEnum;
        const startDate = new Date(request.fromTimestamp);
        const endDate = new Date(request.toTimestamp);

        const creditFiltersForTotals: QueryFilter<ICredits> =
            UserRoleEmployeeTotalsCatalog[userRole]!(request.filtersItems, authorizationContext, startDate, endDate);

        console.log("getCreditTotals - startDate:", startDate.toISOString());
        console.log("getCreditTotals - endDate:", endDate.toISOString());
        console.log("getCreditTotals - creditFilters:", creditFiltersForTotals);

        return of(1).pipe(
            mergeMap(() =>
                this._creditMongoModel.getCreditTotals(
                    creditFiltersForTotals,
                    startDate,
                    endDate
                )
            )
        );
    }

    public getCreditSummary(
        request: GetCreditSummaryRequest,
        authorizationContext: AuthorizationContext
    ): Observable<Object> {
        const userRole = get(authorizationContext, "roles.0") as UserRoleEnum;
        const startDate = new Date(request.fromTimestamp);
        const endDate = new Date(request.toTimestamp);

        const creditFiltersForSummary: QueryFilter<ICredits> =
            UserRoleEmployeeSummaryCatalog[userRole]!(request.filtersItems, authorizationContext, startDate, endDate);

        console.log("getCreditSummary - startDate:", startDate.toISOString());
        console.log("getCreditSummary - endDate:", endDate.toISOString());
        console.log("getCreditSummary - creditFilters:", creditFiltersForSummary);

        return of(1).pipe(
            mergeMap(() =>
                this._creditMongoModel.getCreditSummary(
                    creditFiltersForSummary,
                    startDate,
                    endDate
                )
            ),
            // Las reglas de pago vienen del token (authorizationContext), 
            map((summary: Object) =>
                this._calculateCommissions(
                    summary as CreditSummaryRow[],
                    get(authorizationContext, "paymentRules.commissions", []) as Commissions[]
                )
            )
        );
    }

    public searchCustomer(
        searchCustomerData: SearchCustomersRequest
    ): Observable<Object> {

        const dbName: string = "admin";
        const salto = (get(searchCustomerData, "pagination.pageNumber", 1)) * get(searchCustomerData, "pagination.limit", 0)

        console.log("searchCustomer-searchCustomerData: ", searchCustomerData);
        console.log("searchCustomer-salto: ", salto);
        return of(1).pipe(
            mergeMap(() =>
                this._customerMongoModel.findDocuments(
                    this._buildSearchFiltersByCustomers(searchCustomerData.filtersItems),
                    {
                        skip: salto,
                        limit: get(searchCustomerData, "pagination.limit", 0)
                    }
                )
            ),
            map((dataResponse: { documents: Document[], totalDocuments: number }) => ({
                total: dataResponse.totalDocuments,
                records: dataResponse.documents
            }))
        );
    }


    public searchCustomersByEmployee(
        searchCustomerData: SearchCustomersByEmployeeRequest,
        authorizationContext: AuthorizationContext
    ): Observable<Object> {
        const userRole = get(authorizationContext, "roles.0") as UserRoleEnum;
        const customerFilters: QueryFilter<ICustomers> = UserRoleCustomerSearchCatalog[userRole]!(
            searchCustomerData.filtersItems,
            authorizationContext
        );
        const limit: number = get(searchCustomerData, "pagination.limit", 0);
        const salto = (get(searchCustomerData, "pagination.pageNumber", 0)) * limit;

        return of(1).pipe(
            mergeMap(() =>
                this._customerMongoModel.findDocuments(
                    customerFilters,
                    {
                        skip: salto,
                        limit
                    }
                )
            ),
            map((dataResponse: { documents: Document[], totalDocuments: number }) => ({
                total: dataResponse.totalDocuments,
                records: dataResponse.documents
            }))
        );
    }


    //busca todos los documentos de payments cuyo campo creditId apunte a este crédito
    public getPaymentByCredit(
        request: GetPaymentRequest
    ): Observable<Object> {
        const creditId: string = get(request, "creditId", "");
        const status: string[] = get(request, "status", []);

        console.log("getPaymentHistoryByCredit-request: ", request);

        if (isEmpty(creditId)) {
            return throwError(() => new Error('creditId es requerido'));
        }

        return of(1).pipe(
            mergeMap(() =>
                this._paymentsMongoModel.findDocuments(
                    {
                        creditId: new Types.ObjectId(creditId),
                        // Historial de pagos: por default trae pendientes + aprobados
                        // (antes no filtraba, pero tampoco se podía pedir explícitamente
                        // "solo pendientes" o "solo aprobados" desde el caller)
                        transactionStatus: {
                            $in: !isEmpty(status) ? status : [TransactionStatusEnum.PENDING, TransactionStatusEnum.APPROVED]
                        }
                    } as unknown as QueryFilter<IPayments>,
                    // Siempre ordenados por fecha del pago (del más antiguo al más reciente)
                    { sort: { createdAt: 1 } }
                )
            ),
            map((dataResponse: { documents: IPayments[], totalDocuments: number }) => ({
                total: dataResponse.totalDocuments,
                records: dataResponse.documents
            }))

        );
    }

    // Historial de un crédito: pagos confirmados (> $0) e incidencias (faltas).
    public getCreditPaymentsAndIncidents(
        request: GetCreditPaymentsAndIncidentsRequest,
        authorizationContext: AuthorizationContext
    ): Observable<Object> {
        const userRole = get(authorizationContext, "roles.0") as UserRoleEnum;
        const creditFilters: QueryFilter<ICredits> =
            UserRoleCreditPaymentsAndIncidentsCatalog[userRole]!(request, authorizationContext);

        return of(1).pipe(
            mergeMap(() => this._creditMongoModel.getCreditPaymentsAndIncidents(creditFilters))
        );
    }

    //busca el documento de wallets con su  propio _id .
    public getWalletInfo(request: GetWalletRequest): Observable<Object> {
        const walletId: string = get(request, "walletId", "");
        const userId: string = get(request, "userId", "");

        if (isEmpty(walletId) && isEmpty(userId)) {
            return throwError(() => new Error('walletId o userId es requerido'));
        }

        const filter = !isEmpty(walletId)
            ? { _id: new Types.ObjectId(walletId) }
            : { userId: new Types.ObjectId(userId) };

        return of(1).pipe(
            mergeMap(() =>
                this._walletsMongoModel.findDocuments(filter as unknown as QueryFilter<IWallets>)
            ),
            map((dataResponse: { documents: IWallets[], totalDocuments: number }) => ({
                total: dataResponse.totalDocuments,
                records: dataResponse.documents
            }))
        );
    }

    private _processNewTrasaction(
        transactionType: TransactionTypeEnum,
        sourceAccount: WalletBasicInformation,
        destinationAccount: WalletBasicInformation,
        transacionBasicInformation: {
            amountTransaction: number,
            currency: string,
            descripcion: string,
            creditorCompanyId: string,
            optional: {
                creditIdSource?: string,
                transactionSubType?: CreationStatusEnum | PaymentCategoryEnum
            }
        }
    ): Observable<{
        approveOperation: boolean,
        transactionId: string
    }> {
        const amountTransaction: number = transacionBasicInformation.amountTransaction;
        const transactionEffects: {
            sourceAccount: UpdateOperation,
            destinationAccount: UpdateOperation
        } = TRANSACTION_EFFECTS[transactionType];
        /*
            CREDIT: ACTUALIZA WALLET DE ORIGEN y WALLET DESTINO
            WITHDRAWAL: ACTUALIZA SOLO LA WALLET DE ORIGEN
            TRANSFER: ACTUALIZA LA WALLET DE ORIGEN Y LA WALLET DESTINO
            DEPOSIT: ACTUALIZA LA WALLET DESTINO
            PAYMENT: ACTUALIZA LA WALLET DESTINO, ACA IGNORA ACTUALIZAR LA WALLET ORIGEN PUESTO QUE ES UN INGRESO EN EFECTIVO
         */
        console.log(sourceAccount, "sourceAcount")
        console.log(destinationAccount, "destination")
        return of(true).pipe(
            // Income movements pendingIncomesBalance - Expenses movements pendingExpensesBalance
            mergeMap(() => {
                const transactionOperationSourceAccount: {
                    queryfilter: QueryFilter<IWallets>,
                    updateQuery: UpdateQuery<IWallets>
                } = TRANSACTION_PENDING_OPERATION_WALLET_BUILD[transactionEffects.sourceAccount.operation](sourceAccount.walletId, sourceAccount.accountNumber, amountTransaction);
                const transactionOperationDestinationAccount: {
                    queryfilter: QueryFilter<IWallets>,
                    updateQuery: UpdateQuery<IWallets>
                } = TRANSACTION_PENDING_OPERATION_WALLET_BUILD[transactionEffects.destinationAccount.operation](destinationAccount.walletId, destinationAccount.accountNumber, amountTransaction);

                return forkJoin({
                    // SourceAccount: Expenses movements (CREDIT, WITHDRAWAL, TRANSFER-OUT ) - pendingIncomesBalance
                    sourceAccountWalletCheckUpdate: transactionEffects.sourceAccount.update ?
                        this._walletsMongoModel.updateOne(transactionOperationSourceAccount.queryfilter, transactionOperationSourceAccount.updateQuery) : of(false),
                    // DestinationAccount: Income movements (DEPOSIT, PAYMENT, TRANSFER-IN ) - pendingIncomesBalance
                    destinationAccountWalletCheckUpdate: transactionEffects.destinationAccount.update ?
                        this._walletsMongoModel.updateOne(transactionOperationDestinationAccount.queryfilter, transactionOperationDestinationAccount.updateQuery) : of(false),
                })
            }),
            map((walletsProcessOperation: { sourceAccountWalletCheckUpdate: boolean, destinationAccountWalletCheckUpdate: boolean }) =>
                // Expenses movements (DEPOSIT, PAYMENT, TRANSFER-IN ) - pendingIncomesBalance
                this._checkValidUpdateWalletsByTransactionEffects(walletsProcessOperation, transactionEffects)
            ),
            mergeMap((resultWalletsApprovedOperation: boolean) =>
                //Validate if update pending balance on wallet
                iif(() => resultWalletsApprovedOperation,
                    //if pending balance on wallet update, create transaction
                    forkJoin({
                        approveOperation: of(resultWalletsApprovedOperation),
                        transactionId: this._transactionsMongoModel.create({
                            createdAt: new Date(),
                            updatedAt: new Date(),
                            transactionType: transactionType,
                            ...transacionBasicInformation.optional.transactionSubType ? {
                                transactionSubType: transacionBasicInformation.optional.transactionSubType
                            } : {},
                            status: TransactionStatusEnum.PENDING,
                            total: amountTransaction,
                            description: transacionBasicInformation.descripcion,
                            currency: transacionBasicInformation.currency,
                            creditorCompanyId: new Types.ObjectId(transacionBasicInformation.creditorCompanyId),
                            sourceAccount: {
                                walletId: new Types.ObjectId(sourceAccount.walletId),
                                accountNumber: sourceAccount.accountNumber
                            },
                            destinationAccount: {
                                walletId: new Types.ObjectId(destinationAccount.walletId),
                                accountNumber: destinationAccount.accountNumber
                            },
                            ...transacionBasicInformation.optional.creditIdSource ? {
                                creditIdSource: new Types.ObjectId(transacionBasicInformation.optional.creditIdSource),
                            } : {}
                        })
                    }),
                    //else pending balance on wallet not update, get false and empty transactionId
                    of({
                        approveOperation: resultWalletsApprovedOperation,
                        transactionId: ""
                    })
                )
            )
        );
    }

    // Paso antes del create: verifica si el cliente del formulario ya existe entre los clientes
    // del mismo cobrador. Regresa el customerId del existente, o "" si no existe.
    // Existe = ERROR del semantic (nombre idéntico, o nombre parecido + mismo teléfono).
    // creditorCompanyId y userId vienen del JWT (authorizationContext), no del body.
    private _findExistingCustomer(
        customer: Customers,
        creditorCompanyId: string,
        userId: string
    ): Observable<string> {
        return of(true).pipe(
            // 1. Traer los clientes del mismo cobrador en la misma empresa
            mergeMap(() =>
                this._customerMongoModel.findDocuments({
                    creditorCompanyId: new Types.ObjectId(creditorCompanyId),
                    userId: new Types.ObjectId(userId)
                })
            ),
            // 2. Pasarlos por lexer → parser → semantic y quedarse con el customerId del primer ERROR
            map(({ documents }: { documents: ICustomers[] }) => {
                const candidates: Record<string, ParsedCustomer> = Object.fromEntries(
                    documents.map((doc: ICustomers) => [
                        String(get(doc, "_id", "")),
                        parseCustomer(tokenizeCustomer(get(doc, "contact", {}) as Contact))
                    ])
                );
                const duplicate: CustomerDuplicateMatch | undefined =
                    findDuplicateCustomers(parseCustomer(tokenizeCustomer(customer.contact)), candidates)
                        .find((match: CustomerDuplicateMatch) => match.severity === CustomerIssueSeverityEnum.ERROR);

                console.log(duplicate
                    ? `Cliente existente encontrado: ${duplicate.displayName} (${duplicate.customerId}) [${duplicate.reasons.join(", ")}]`
                    : "Cliente nuevo: no se encontró duplicado, se crea");

                return duplicate ? duplicate.customerId : "";
            })
        );
    }

    private _processCustomer(customer: Customers): Observable<WalletBasicInformation> {
        return of(true).pipe(
            mergeMap(() =>
                this._customerMongoModel.create({
                    createdAt: new Date(),
                    updatedAt: new Date(),
                    creditorCompanyId: new Types.ObjectId(customer.creditorCompanyId),
                    userId: new Types.ObjectId(customer.userId),
                    status: CustomerStatusEnum.ACTIVE,
                    threeWordsUbication: customer.threeWordsUbication,
                    contact: customer.contact,
                    ...(customer.aval ? {
                        aval: {
                            // customerId solo si el aval ya es un customer registrado
                            ...(!isEmpty(customer.aval.customerId) ? {
                                customerId: new Types.ObjectId(customer.aval.customerId)
                            } : {}),
                            contact: customer.aval.contact
                        }
                    } : {})
                })
            ),
            mergeMap((customerId: string) => {
                const accountNumber: string = generateAcccountNumberWallet(false);
                console.log("accountNumber", accountNumber)
                console.log("customerId", customerId)
                return iif(() => !isEmpty(customerId),
                    forkJoin({
                        customerId: of(customerId),
                        walletId: this._walletsMongoModel.create({
                            createdAt: new Date(),
                            updatedAt: new Date(),
                            customerId: new Types.ObjectId(customerId),
                            status: WalletStatusEnum.ACTIVE,
                            accountNumber: accountNumber,
                            firmBalance: 0,
                            pendingIncomesBalance: 0,
                            pendingExpensesBalance: 0
                        }),
                        accountNumber: of(accountNumber)
                    }),
                    of({
                        customerId: "",
                        walletId: "",
                        accountNumber: ""
                    })
                )
            })
        );
    }

    private _loadWalletInfo(entity: CollectionNameEnum, queryfilter: QueryFilter<IWallets>): Observable<WalletBasicInformation> {
        return of(true).pipe(
            mergeMap(() =>
                this._walletsMongoModel.findOneDocument(queryfilter)
            ),
            map((wallet: IWallets | undefined) => {
                const objectIdWalletId: Types.ObjectId | undefined = get(defaultTo(wallet, {}), "_id", undefined);

                return {
                    ...isEqual(entity, CollectionNameEnum.CUSTOMERS) ? {
                        customerId: "" + get(queryfilter, "customerId", "")
                    } : {},
                    ...isEqual(entity, CollectionNameEnum.USERS) ? {
                        userId: "" + get(queryfilter, "userId", "")
                    } : {},
                    walletId: !isUndefined(objectIdWalletId) ? objectIdWalletId.toString() : "",
                    accountNumber: get(defaultTo(wallet, {}), "accountNumber", "")
                }
                /*const objectIdUserId: Types.ObjectId | undefined = get(defaultTo(wallet, {}), "userId", undefined);
                const objectIdCustomerId: Types.ObjectId | undefined = get(defaultTo(wallet, {}), "customerId", undefined);

                return !isUndefined(wallet) ? {
                    userId: !isUndefined(objectIdUserId) ? objectIdUserId.toString() : undefined,
                    customerId: !isUndefined(objectIdCustomerId) ? objectIdCustomerId.toString() : undefined,
                    accountNumber: get(wallet, "accountNumber", ""),
                    status: get(wallet, "status", ""),
                    totalAmount: get(wallet, "totalAmount", 0),
                } as Wallets : {
                    accountNumber: "",
                    status: "",
                    totalAmount: 0
                } as Wallets*/
            })
        );
    }

    private _checkValidUpdateWalletsByTransactionEffects(
        walletsProcessOperation: {
            sourceAccountWalletCheckUpdate: boolean,
            destinationAccountWalletCheckUpdate: boolean
        },
        transactionEffects: {
            sourceAccount: UpdateOperation,
            destinationAccount: UpdateOperation
        }
    ): boolean {
        return isEqual(walletsProcessOperation.sourceAccountWalletCheckUpdate, transactionEffects.sourceAccount.update) &&
            isEqual(walletsProcessOperation.destinationAccountWalletCheckUpdate, transactionEffects.destinationAccount.update) ? true : false;
    }

    private _searchCredits(queryFilter: QueryFilter<ICredits>, options?: QueryOptions): Observable<Object> {
        //Validar filtros vacios si no trae ningun filtro rechazar
        return of(1).pipe(
            mergeMap(() =>
                this._creditMongoModel.findCreditsJoinCustomerAndEmployee(queryFilter, {}, options ?? {})
            ),
            map((dataResponse: { documents: ICreditsWithCustomerBasicInformation[], totalDocuments: number }) => {
                console.log("this._creditMongoModel.findCreditsJoinCustomerAndEmployee-dataResponse", dataResponse);
                return {
                    total: dataResponse.totalDocuments,
                    records: dataResponse.documents
                }
            })
        );
    }

    private _buildSearchFiltersByCustomers(filters: FilterItemsCustomers): QueryFilter<ICustomers> {
        const generalSearch: string = get(filters, "generalSearch", "");
        const queryFilter = {
            //status: get(searchCustomerData, "status", undefined),
            status: isEmpty(get(filters, "status", [])) ? undefined : {
                $in: get(filters, "status", []),
            },
            creditorCompanyId: new Types.ObjectId(get(filters, "creditorCompanyId", "")),
            // Mismo criterio de búsqueda que ya usa UserRoleCustomerSearchCatalog
            // (searchCustomersByEmployee, mobile) — nombre, apellido o teléfono.
            $or: !isEmpty(generalSearch) ? [
                { "contact.name": { $regex: new RegExp(generalSearch, 'i') } },
                { "contact.lastName": { $regex: new RegExp(generalSearch, 'i') } },
                { "contact.phoneNumber": { $regex: new RegExp(generalSearch, 'i') } },
            ] : undefined
        }
        console.log("buildSearchFiltersByCustomers-queryFilter:", queryFilter);
        return omitBy(queryFilter,
            (value) => {
                return isNil(value) || isUndefined(value) || (isObject(value) && isEmpty(value));
            }
        )
    }

    private _buildSearchFiltersByCredits(filters: FilterItemsCredits): QueryFilter<ICredits> {
        console.log("buildSearchFiltersByCredits-filters:", filters);
        const userId: string = get(filters, "userId", "");
        const customerId: string = get(filters, "customerId", "");
        const chargeFrequency: string[] = get(filters, "chargeFrequency", []);
        //manejamos como number el  startDateCreated endDateCreated igual que en transactions para filtrar por fecha 
        const startDateCreated: number | undefined = get(filters, "createdRangeDate.startDate", undefined);
        const endDateCreated: number | undefined = get(filters, "createdRangeDate.endDate", undefined);
        return {
            creditorCompanyId: new Types.ObjectId(get(filters, "creditorCompanyId", "000000000000000000000000")),
            ...omitBy({
                userId: !isEmpty(userId) ? new Types.ObjectId(userId) : undefined,
                customerId: !isEmpty(customerId) ? new Types.ObjectId(customerId) : undefined,
                "chargeRules.chargeFrequency": !isEmpty(chargeFrequency) ? { $in: chargeFrequency } : undefined,
                status: isEmpty(get(filters, "status", [])) ? undefined : {
                    $in: get(filters, "status", []),
                },
                transactionStatus: isEmpty(get(filters, "transactionStatus", [])) ? undefined : {
                    $in: get(filters, "transactionStatus", []),
                },
                admissionDate: (!isNil(startDateCreated) || !isNil(endDateCreated)) ? omitBy({
                    $gte: !isNil(startDateCreated) ? new Date(startDateCreated) : undefined,
                    $lte: !isNil(endDateCreated) ? new Date(endDateCreated) : undefined,
                }, isUndefined) : undefined
            },
                (value) => {
                    return isNil(value) || isUndefined(value) || (isObject(value) && isEmpty(value));
                }
            )
        }
    }

    private _fillCreditsDataFromChargeRules(creditAmount: number, chargeRules: ChargeRules): Partial<ICredits> {
        const chargeFrequency: string = get(chargeRules, "chargeFrequency", chargeFrequencyEnum.WEEKLY);
        const comissionRate: number = get(chargeRules, "comissionRate", 0);
        const chargePeriods: number = get(chargeRules, "chargePeriods", 1);

        const amountDue: number = creditAmount + (creditAmount * comissionRate);
        const fixedCharge: number = amountDue / chargePeriods;

        const creditsDatesData = ChargeFrequencyDateCatalog[chargeFrequency]!(chargeRules);

        return {
            ...creditsDatesData,
            amountDue,
            fixedCharge
        };
    }

    // Por cada frecuencia multiplica los conteos del resumen por su regla de pago.
    // Si no hay regla para una actividad, esa comisión da $0.
    private _calculateCommissions(
        summary: CreditSummaryRow[],
        commissions: Commissions[]
    ) {
        return summary.map((row) => {
            const getAmount = (activity: CommissionActivityEnum) =>
                get(
                    commissions.find(
                        (rule) =>
                            rule.activity === activity &&
                            rule.chargeFrequency === row.chargeFrequency
                    ),
                    "amount",
                    0
                );
            const collectedCard = row.collected * getAmount(CommissionActivityEnum.COLLECTED_CARD);
            const newCredit = row.new * getAmount(CommissionActivityEnum.NEW_CREDIT);
            const renewal = row.renewed * getAmount(CommissionActivityEnum.RENEWAL);

            return {
                ...row,
                commissions: {
                    collectedCard,
                    newCredit,
                    renewal,
                    total: collectedCard + newCredit + renewal
                }
            };
        });
    }





    /***
     * quicktype -s schema ./src/schema/search_customers_request.json --just-types --lang ts -o ./src/types/SearchCustomersRequest.ts
     */

    /***
     * quicktype -s schema ./src/schema/search_employees_request.json --just-types --lang ts -o ./src/types/SearchEmployeesRequest.ts
     * quicktype -s schema ./src/schema/search_transactions.request.json --just-types --lang ts -o ./src/types/SearchTransactionsRequest.ts
     * quicktype -s schema ./src/schema/credit_table.json --just-types --lang ts -o ./src/types/CreditTable.ts
     * quicktype -s schema ./src/schema/credit_table.json --just-types --lang ts -o ./src/types/CreditTable.ts
     * quicktype -s schema ./src/schema/get_payment_request.json --just-types --lang ts -o ./src/types/GetPayment.ts
     * quicktype -s schema ./src/schema/get_credit_totals_request.json --just-types --lang ts -o ./src/types/GetCreditTotals.ts
     * 
     * 
     * 
     * quicktype -s schema ./src/schema/search_credits_request.json --just-types --lang ts -o ./src/types/SearchCreditsRequest.ts
     * quicktype -s schema ./src/schema/search_customer_request.json --just-types --lang ts -o ./src/types/SearchCreditsRequest.ts
     * quicktype -s schema ./src/schema/search_transactions --just-types --lang ts -o ./src/types/SearchCreditsRequest.ts
     * quicktype -s schema ./src/schema/credits.json --just-types --lang ts -o ./src/types/Credits.ts
     * quicktype -s schema ./src/schema/mongodb/schema/users.json --just-types --lang ts -o ./src/types/Users.ts
     * quicktype -s schema ./src/schema/mongodb/schema/transactions.json --just-types --lang ts -o ./src/types/Transactions.ts
     * quicktype -s schema ./src/schema/mongodb/schema/charge_report_logs_.json --just-types --lang ts -o ./src/types/ChargeReportLogsts.ts
     * quicktype -s schema ./src/schema/mongodb/schema/creditor_companies.json --just-types --lang ts -o ./src/types/CreditorCompanies.ts
     * quicktype -s schema ./src/schema/mongodb/schema/credits.json --just-types --lang ts -o ./src/types/Credits.ts
     * quicktype -s schema ./src/schema/mongodb/schema/customers.json --just-types --lang ts -o ./src/types/Customers.ts
     * quicktype -s schema ./src/schema/mongodb/schema/late_payment_feeLogs.json --just-types --lang ts -o ./src/types/LatePaymentFeelogs.ts
     * quicktype -s schema ./src/schema/mongodb/schema/wallets.json --just-types --lang ts -o ./src/types/Wallets.ts
     * quicktype -s schema ./src/schema/mongodb/schema/transactions.json --just-types --lang ts -o ./src/types/Transactions.ts
     * quicktype -s schema ./src/schema/mongodb/schema/search_employees_request.json --just-types --lang ts -o ./src/types/SearchEmployeesRequest.ts
     * quicktype -s schema ./src/schema/transaction_basic_approve_info.json --just-types --lang ts -o ./src/types/TransactionBasicApproveInfo.ts
     */
}