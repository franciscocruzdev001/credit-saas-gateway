import { CreationStatusEnum } from "./CreationStatusEnum";
import { PaymentCategoryEnum } from "./PaymentCategoryEnum";

export const TransactionSubTypeEnum = {
  ...CreationStatusEnum,
  ...PaymentCategoryEnum,
  ...{EXPENSE: "expense"}
} as const;

export type TransactionSubType = typeof TransactionSubTypeEnum[keyof typeof TransactionSubTypeEnum];
