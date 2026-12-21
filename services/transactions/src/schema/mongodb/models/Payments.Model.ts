// PaymentsModel.ts
import { InferSchemaType, model, Schema, Types } from "mongoose";
import { CollectionNameEnum } from "../../../infrastructure/CollectionNameEnum";
import { TransactionStatusEnum } from "../../../infrastructure/TransactionStatusEnum";
import { PaymentCategoryEnum } from "../../../infrastructure/PaymentCategoryEnum";

const paymentsSchema = new Schema({
    total: { type: Number },
    paymentMethod: { type: String },
    transactionStatus: {
        type: String, enum: [
            TransactionStatusEnum.PENDING,
            TransactionStatusEnum.APPROVED,
            TransactionStatusEnum.CANCELLED
        ], default: TransactionStatusEnum.PENDING
    },
    paymentCategory: {
        type: String,
        enum: [
            PaymentCategoryEnum.CHARGE_PERIOD,
            PaymentCategoryEnum.LIQUIDATION,
            PaymentCategoryEnum.RENEWAL,
            PaymentCategoryEnum.FIRST_CHARGE,
            PaymentCategoryEnum.MORATORY
        ],
        default: PaymentCategoryEnum.CHARGE_PERIOD
    },
    creditId: { type: Schema.Types.ObjectId, ref: "Credits", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customers", required: true },
    transactionId: { type: Schema.Types.ObjectId, ref: "Transactions", required: true }
}, { timestamps: true });

// Índice para buscar los pagos de un crédito por fecha
paymentsSchema.index({ creditId: 1, createdAt: 1 });

export type IPayments = InferSchemaType<typeof paymentsSchema> & { _id?: Types.ObjectId };

export const PaymentsModel = model<IPayments>(CollectionNameEnum.PAYMENTS, paymentsSchema);