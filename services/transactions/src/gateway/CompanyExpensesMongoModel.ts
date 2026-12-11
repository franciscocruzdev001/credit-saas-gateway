import { inject, injectable } from "inversify";
import { CompanyExpensesModel, ICompanyExpenses } from "../schema/mongodb/models/companyExpensesModel";
import { BaseMongoModel } from "./BaseMongoModel";
import { TYPES } from "../constant/types";
import { ILoggerGateway } from "../repository/ILoggerGateway";

@injectable()
export class CompanyExpensesMongoModel extends BaseMongoModel<ICompanyExpenses> {
  constructor(@inject(TYPES.LoggerGateway) logger: ILoggerGateway) {
    // Inyectamos explícitamente el modelo Mongoose de gastos a la clase superior
    super(CompanyExpensesModel, logger);
  }
}
