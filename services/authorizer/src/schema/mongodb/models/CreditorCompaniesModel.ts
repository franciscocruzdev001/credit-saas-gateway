import { InferSchemaType, model, Schema, Types } from "mongoose";
import { CollectionNameEnum } from "../../../infrastructure/CollectionNameEnum";
import { OldDayEnum } from "../../../infrastructure/OldDayEnum";
import { CommissionActivityEnum } from "../../../infrastructure/CommissionActivityEnum";
import { ChargeFrequencyEnum } from "../../../infrastructure/ChargeFrequencyEnum";

// 1. Define your Mongoose Schema
const creditorCompaniesSchema = new Schema({
    companyName: { type: String },
    socialReason: { type: String },
    phoneNumber: { type: String },
    email: { type: String },
    chargeRules: [{
        type: new Schema({
            chargeFrequency: { type: String },
            chargePeriods: { type: Number, required: true },
            chargeDay: {
                type: String, enum: [
                    OldDayEnum.MONDAY,
                    OldDayEnum.TUESDAY,
                    OldDayEnum.WEDNESDAY,
                    OldDayEnum.THURSDAY,
                    OldDayEnum.FRIDAY,
                    OldDayEnum.SATURDAY,
                    OldDayEnum.SUNDAY
                ]
            },
            renovationPeriod: { type: Number },
            comissionRate: { type: Number },
            firstCharge: {type: Boolean ,default: false },
            latePaymentCharge: { type: Number, required: false }
        }, { _id: false })
    }],
    // Reglas de pago a cobradores Por ahora solo comisiones por actividad.
    paymentRules: {
        type: new Schema({
            commissions: [{
                type: new Schema({
                    activity: {
                        type: String, required: true, enum: [
                            CommissionActivityEnum.COLLECTED_CARD,
                            CommissionActivityEnum.NEW_CREDIT,
                            CommissionActivityEnum.RENEWAL,
                            CommissionActivityEnum.SLOW_PAY_REACTIVATION,
                            CommissionActivityEnum.SLOW_PAY_COLLECTED_CARD
                        ]
                    },
                    chargeFrequency: {
                        type: String, required: false, enum: [
                            ChargeFrequencyEnum.DAILY,
                            ChargeFrequencyEnum.WEEKLY
                        ]
                    },
                    amount: { type: Number, required: true },
                    // Solo clavos: pagos necesarios para que aplique la comisión
                    minPayments: { type: Number, required: false }
                }, { _id: false })
            }]
        }, { _id: false }),
        required: false
    }
}, { timestamps: true });

// 2. Automatically generate/infer the TypeScript interface/type
export type ICreditorCompanies = InferSchemaType<typeof creditorCompaniesSchema> & { _id?: Types.ObjectId };

export const CreditorCompaniesModel = model<ICreditorCompanies>(CollectionNameEnum.CREDITOR_COMPANIES, creditorCompaniesSchema);

