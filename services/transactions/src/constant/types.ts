export type typeSymbol = {
    TransactionService: symbol;
    ExpenseService: symbol;
    MongoGateway: symbol;
    LoggerGateway: symbol;
    TransactionMongoModel: symbol;
    WalletsMongoModel: symbol;
    CreditMongoModel: symbol;
    PaymentsMongoModel: symbol;
    TransactionChangeStatusBatchLogsMongoModel: symbol;
    CompanyExpensesMongoModel: symbol;
}

export const TYPES: typeSymbol = {
    TransactionService: Symbol.for("TransactionService"),
    ExpenseService: Symbol.for("ExpenseService"),
    MongoGateway: Symbol.for("MongoGateway"),
    LoggerGateway: Symbol.for("LoggerGateway"),
    TransactionMongoModel: Symbol.for("TransactionMongoModel"),
    WalletsMongoModel: Symbol.for("WalletsMongoModel"),
    CreditMongoModel: Symbol.for("CreditMongoModel"),
    PaymentsMongoModel: Symbol.for("PaymentsMongoModel"),
    TransactionChangeStatusBatchLogsMongoModel: Symbol.for("TransactionChangeStatusBatchLogsMongoModel"),
    CompanyExpensesMongoModel: Symbol.for("CompanyExpensesMongoModel")
}