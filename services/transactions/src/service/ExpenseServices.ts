import { defer, forkJoin, iif, map, mergeMap, Observable, of } from "rxjs";
import { inject, injectable } from "inversify";
import { get, isEmpty, isEqual, isUndefined } from "lodash";
import { QueryFilter, Types, UpdateQuery } from "mongoose";
import { TYPES } from "../constant/types";
import { IExpenseService } from "../repository/IExpenseService";
import { ILoggerGateway } from "../repository/ILoggerGateway";
import { CompanyExpensesMongoModel } from "../gateway/CompanyExpensesMongoModel";
import { TransactionMongoModel } from "../gateway/TransactionMongoModel";
import { WalletsMongoModel } from "../gateway/WalletsMongoModel";
import { CompanyExpenses } from "../types/CompanyExpenses";
import { AuthorizationContext } from "../types/AuthorizationContext";
import { WalletBasicInformation } from "../types/WalletBasicInformation";
import { IWallets } from "../schema/mongodb/models/Wallets.Model";
import { TransactionStatusEnum } from "../infrastructure/TransactionStatusEnum";
import { TransactionTypeEnum } from "../infrastructure/TransactionTypeEnum";
import { CurrencyEnum } from "../infrastructure/CurrencyEnum";
import { ExpenseCategoryEnum } from "../infrastructure/ExpenseCategoryEnum";
import { TRANSACTION_EFFECTS, TRANSACTION_PENDING_OPERATION_WALLET_BUILD, UpdateOperation } from "../infrastructure/catologs/TrasactionEffectsCatalog";
import { TransactionSubTypeEnum, TransactionSubType } from "../infrastructure/TransactionSubtypeEnum";

@injectable()
export class ExpenseServices implements IExpenseService {
    private readonly _logger: ILoggerGateway;
    private readonly _companyExpensesMongoModel: CompanyExpensesMongoModel;
    private readonly _transactionMongoModel: TransactionMongoModel;
    private readonly _walletsMongoModel: WalletsMongoModel;

    constructor(
        @inject(TYPES.LoggerGateway) logger: ILoggerGateway,
        @inject(TYPES.CompanyExpensesMongoModel) companyExpensesMongoModel: CompanyExpensesMongoModel,
        @inject(TYPES.TransactionMongoModel) transactionMongoModel: TransactionMongoModel,
        @inject(TYPES.WalletsMongoModel) walletsMongoModel: WalletsMongoModel
    ) {
        this._logger = logger;
        this._companyExpensesMongoModel = companyExpensesMongoModel;
        this._transactionMongoModel = transactionMongoModel;
        this._walletsMongoModel = walletsMongoModel;
    }

    public createCompanyExpense(
        expenseData: CompanyExpenses,
        authorizationContext: AuthorizationContext
    ): Observable<boolean> {
        const creditorCompanyId: string = get(authorizationContext, "creditorCompanyId", "");
        const userId: string = get(authorizationContext, "userId", "");
        const userWalletId: string = get(authorizationContext, "walletId", "");
        const userAccountNumber: string = get(authorizationContext, "accountNumber", "");

        const amountTransaction: number = get(expenseData, "total", 0);
        const currency: string = get(expenseData, "currency", CurrencyEnum.MXN);
        const expenseCategory: string = get(expenseData, "expenseCategory", "");

        return of(true).pipe(
            mergeMap(() =>
                this._processNewTrasaction(
                    TransactionTypeEnum.WITHDRAWAL,
                    // source account: la wallet del cobrador (JWT)
                    {
                        userId: userId,
                        walletId: userWalletId,
                        accountNumber: userAccountNumber
                    },
                    undefined,
                    {
                        amountTransaction: amountTransaction,
                        currency: currency,
                        descripcion: `GASTO - ${expenseCategory}`.trim(),
                        creditorCompanyId: creditorCompanyId,
                        // Marca el retiro como gasto para que al aprobarlo se apruebe también en company_expenses
                        transactionSubType: TransactionSubTypeEnum.EXPENSE
                    }
                )

                ),
          mergeMap((transactionResult: { approveOperation: boolean, transactionId: string }) =>
                    iif(() => transactionResult.approveOperation && !isEmpty(transactionResult.transactionId),
                        defer(() =>
                            this._companyExpensesMongoModel.create({
                                createdAt: new Date(),
                                updatedAt: new Date(),
                                creditorCompanyId: new Types.ObjectId(creditorCompanyId),
                                userId: new Types.ObjectId(userId),
                                total: amountTransaction,
                                currency: currency,
                                transactionId: new Types.ObjectId(transactionResult.transactionId),
                                expenseCategory: expenseCategory as ExpenseCategoryEnum,
                                transactionStatus: TransactionStatusEnum.PENDING
                            })
                        ),
                        // Sin saldo suficiente o falló la transacción: no se crea el gasto
                        of("")
                    )
                ),
                // 5. true si se creó el gasto
                map((expenseId: string) => !isEmpty(expenseId))
            );
    }


    private _processNewTrasaction(
        transactionType: TransactionTypeEnum,
        sourceAccount: WalletBasicInformation | undefined,
        destinationAccount: WalletBasicInformation | undefined,
        transacionBasicInformation: {
            amountTransaction: number,
            currency: string,
            descripcion: string,
            creditorCompanyId: string,
            transactionSubType?: TransactionSubType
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

        return of(true).pipe(
            // Income movements pendingIncomesBalance - Expenses movements pendingExpensesBalance
            mergeMap(() => {
                const transactionOperationSourceAccount: {
                    queryfilter: QueryFilter<IWallets>,
                    updateQuery: UpdateQuery<IWallets>
                } = TRANSACTION_PENDING_OPERATION_WALLET_BUILD[transactionEffects.sourceAccount.operation](
                    get(sourceAccount, "walletId", ""),
                    get(sourceAccount, "accountNumber", ""),
                    amountTransaction
                );
                const transactionOperationDestinationAccount: {
                    queryfilter: QueryFilter<IWallets>,
                    updateQuery: UpdateQuery<IWallets>
                } = TRANSACTION_PENDING_OPERATION_WALLET_BUILD[transactionEffects.destinationAccount.operation](
                    get(destinationAccount, "walletId", ""),
                    get(destinationAccount, "accountNumber", ""),
                    amountTransaction
                );

                return forkJoin({
                    // SourceAccount: Expenses movements (CREDIT, WITHDRAWAL, TRANSFER-OUT ) - pendingExpensesBalance
                    sourceAccountWalletCheckUpdate: transactionEffects.sourceAccount.update ?
                        this._walletsMongoModel.updateOne(transactionOperationSourceAccount.queryfilter, transactionOperationSourceAccount.updateQuery) : of(false),
                    // DestinationAccount: Income movements (DEPOSIT, PAYMENT, TRANSFER-IN ) - pendingIncomesBalance
                    destinationAccountWalletCheckUpdate: transactionEffects.destinationAccount.update ?
                        this._walletsMongoModel.updateOne(transactionOperationDestinationAccount.queryfilter, transactionOperationDestinationAccount.updateQuery) : of(false),
                })
            }),
            map((walletsProcessOperation: { sourceAccountWalletCheckUpdate: boolean, destinationAccountWalletCheckUpdate: boolean }) =>
                this._checkValidUpdateWalletsByTransactionEffects(walletsProcessOperation, transactionEffects)
            ),
            mergeMap((resultWalletsApprovedOperation: boolean) =>
                //Validate if update pending balance on wallet
                iif(() => resultWalletsApprovedOperation,
                    //if pending balance on wallet update, create transaction
                    forkJoin({
                        approveOperation: of(resultWalletsApprovedOperation),
                        transactionId: this._transactionMongoModel.create({
                            createdAt: new Date(),
                            updatedAt: new Date(),
                            transactionType: transactionType,
                            status: TransactionStatusEnum.PENDING,
                            total: amountTransaction,
                            description: transacionBasicInformation.descripcion,
                            currency: transacionBasicInformation.currency,
                            creditorCompanyId: new Types.ObjectId(transacionBasicInformation.creditorCompanyId),
                            // Subtipo opcional (ej. "expense" para gastos); si no viene no se guarda
                            ...!isUndefined(transacionBasicInformation.transactionSubType) ? {
                                transactionSubType: transacionBasicInformation.transactionSubType
                            } : {},
                            ...!isUndefined(sourceAccount) ? {
                                sourceAccount: {
                                    walletId: new Types.ObjectId(sourceAccount.walletId),
                                    accountNumber: sourceAccount.accountNumber
                                }
                            } : {},
                            ...!isUndefined(destinationAccount) ? {
                                destinationAccount: {
                                    walletId: new Types.ObjectId(destinationAccount.walletId),
                                    accountNumber: destinationAccount.accountNumber
                                }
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

    // Copia de TransactionService._checkValidUpdateWalletsByTransactionEffects
    // (la usa _processNewTrasaction para validar que las wallets se movieron).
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
}
