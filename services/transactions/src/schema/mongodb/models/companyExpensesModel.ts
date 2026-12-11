// companyExpensesModel.ts
import { InferSchemaType, model, Schema, Types } from "mongoose";
import { CollectionNameEnum } from "../../../infrastructure/CollectionNameEnum";
import { TransactionStatusEnum } from "../../../infrastructure/TransactionStatusEnum";
import { ExpenseCategoryEnum } from "../../../infrastructure/ExpenseCategoryEnum";

// Gastos de la empresa registrados por un cobrador/usuario.
const companyExpensesSchema = new Schema({
    creditorCompanyId: { type: Schema.Types.ObjectId, ref: "CreditorCompanies", required: true },
    // Usuario (cobrador) que registró el gasto
    userId: { type: Schema.Types.ObjectId, ref: "Users", required: true },
    // Transacción (retiro) que generó el gasto
    transactionId: { type: Schema.Types.ObjectId, ref: "Transactions", required: true },
    total: { type: Number, required: true },
    currency: { type: String, required: false },
    transactionStatus: {
        type: String, enum: [
            TransactionStatusEnum.PENDING,
            TransactionStatusEnum.APPROVED,
            TransactionStatusEnum.CANCELLED
        ], default: TransactionStatusEnum.PENDING, required: false
    },
    expenseCategory: {
        type: String, enum: [
            ExpenseCategoryEnum.GASOLINE,
            ExpenseCategoryEnum.MOTORCYCLE,
            ExpenseCategoryEnum.GENERAL
        ], required: false
    },
}, { timestamps: true }); // createdAt / updatedAt

export type ICompanyExpenses = InferSchemaType<typeof companyExpensesSchema> & { _id?: Types.ObjectId };

export const CompanyExpensesModel = model<ICompanyExpenses>(CollectionNameEnum.COMPANY_EXPENSES, companyExpensesSchema);
